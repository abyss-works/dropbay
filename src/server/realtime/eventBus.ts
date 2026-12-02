import "server-only";
import { EventEmitter } from "node:events";
import { Client } from "pg";
import type { RealtimeItemEvent } from "@/domain/schemas";
import {
  publishRealtimeMessage,
  subscribeRealtimeChannel,
} from "../cache/valkey";
import { getEnv } from "../config/env";
import { getPool } from "../db/client";

const REALTIME_CHANNEL = "dropbay_items";
const PG_NOTIFY_MAX_BYTES = 7500;
const BASE_RECONNECT_MS = 500;
const MAX_RECONNECT_MS = 15_000;

type NotifyPayload = {
  ownerId: string;
  event: RealtimeItemEvent;
};

const emitter = new EventEmitter();
emitter.setMaxListeners(0);

let listenClient: Client | null = null;
let connectingPromise: Promise<void> | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let reconnectAttempt = 0;
let hasConnectedOnce = false;

let valkeyUnsubscribe: (() => Promise<void>) | null = null;
let valkeyConnectingPromise: Promise<void> | null = null;
let valkeyReconnectTimer: ReturnType<typeof setTimeout> | null = null;
let valkeyReconnectAttempt = 0;

function broadcastGlobalResync(): void {
  for (const eventName of emitter.eventNames()) {
    if (typeof eventName === "string" && eventName.startsWith("user:")) {
      emitter.emit(eventName, { type: "resync" } satisfies RealtimeItemEvent);
    }
  }
}

function handleIncomingPayload(rawPayload: string): void {
  try {
    const parsed = JSON.parse(rawPayload) as NotifyPayload;
    if (parsed.ownerId && parsed.event) {
      emitter.emit(`user:${parsed.ownerId}`, parsed.event);
    }
  } catch {
    // Ignore malformed payloads.
  }
}

function buildEventPayload(ownerId: string, event: RealtimeItemEvent): string {
  const rawPayload = JSON.stringify({ ownerId, event } satisfies NotifyPayload);
  if (Buffer.byteLength(rawPayload, "utf8") > PG_NOTIFY_MAX_BYTES) {
    return JSON.stringify({
      ownerId,
      event: { type: "resync" },
    } satisfies NotifyPayload);
  }
  return rawPayload;
}

function scheduleReconnect(): void {
  if (reconnectTimer) {
    return;
  }
  const delay = Math.min(
    BASE_RECONNECT_MS * 2 ** reconnectAttempt,
    MAX_RECONNECT_MS,
  );
  reconnectAttempt += 1;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    void ensureListenClient();
  }, delay);
  if (typeof reconnectTimer.unref === "function") {
    reconnectTimer.unref();
  }
}

function scheduleValkeyReconnect(): void {
  if (valkeyReconnectTimer) {
    return;
  }
  const delay = Math.min(
    BASE_RECONNECT_MS * 2 ** valkeyReconnectAttempt,
    MAX_RECONNECT_MS,
  );
  valkeyReconnectAttempt += 1;
  valkeyReconnectTimer = setTimeout(() => {
    valkeyReconnectTimer = null;
    void ensureValkeySubscriber();
  }, delay);
  if (typeof valkeyReconnectTimer.unref === "function") {
    valkeyReconnectTimer.unref();
  }
}

async function ensureValkeySubscriber(): Promise<void> {
  if (valkeyUnsubscribe) {
    return;
  }
  if (valkeyConnectingPromise) {
    return valkeyConnectingPromise;
  }

  valkeyConnectingPromise = (async () => {
    try {
      valkeyUnsubscribe = await subscribeRealtimeChannel(
        REALTIME_CHANNEL,
        handleIncomingPayload,
        broadcastGlobalResync,
      );
      valkeyReconnectAttempt = 0;
    } catch {
      valkeyUnsubscribe = null;
      scheduleValkeyReconnect();
    } finally {
      valkeyConnectingPromise = null;
    }
  })();

  return valkeyConnectingPromise;
}

async function teardownClient(client: Client): Promise<void> {
  if (listenClient === client) {
    listenClient = null;
  }
  try {
    await client.end();
  } catch {
    // Ignore cleanup errors on broken sockets.
  }
}

async function ensureListenClient(): Promise<void> {
  if (listenClient) {
    return;
  }
  if (connectingPromise) {
    return connectingPromise;
  }

  connectingPromise = (async () => {
    const client = new Client({
      connectionString: getEnv().DATABASE_URL,
    });

    client.on("notification", (msg) => {
      if (msg.channel !== REALTIME_CHANNEL || !msg.payload) {
        return;
      }
      handleIncomingPayload(msg.payload);
    });

    client.on("error", () => {
      void teardownClient(client).then(() => {
        scheduleReconnect();
      });
    });

    client.on("end", () => {
      if (listenClient === client) {
        listenClient = null;
        scheduleReconnect();
      }
    });

    try {
      await client.connect();
      await client.query(`LISTEN ${REALTIME_CHANNEL}`);
      listenClient = client;
      const isReconnect = hasConnectedOnce;
      hasConnectedOnce = true;
      reconnectAttempt = 0;
      if (isReconnect) {
        broadcastGlobalResync();
      }
    } catch {
      await teardownClient(client);
      scheduleReconnect();
    } finally {
      connectingPromise = null;
    }
  })();

  return connectingPromise;
}

/**
 * Publishes an item realtime event for an owner across all app instances.
 */
export async function publishItemEvent(
  ownerId: string,
  event: RealtimeItemEvent,
): Promise<void> {
  const payload = buildEventPayload(ownerId, event);
  if (getEnv().REALTIME_TRANSPORT === "valkey") {
    await publishRealtimeMessage(REALTIME_CHANNEL, payload);
    return;
  }
  await getPool().query("SELECT pg_notify($1, $2)", [REALTIME_CHANNEL, payload]);
}

/**
 * Subscribes to realtime item events for a specific owner and returns an unsubscribe callback.
 */
export function subscribeUserEvents(
  ownerId: string,
  listener: (event: RealtimeItemEvent) => void,
): () => void {
  const channel = `user:${ownerId}`;
  emitter.on(channel, listener);
  if (getEnv().REALTIME_TRANSPORT === "valkey") {
    void ensureValkeySubscriber();
  } else {
    void ensureListenClient();
  }

  return () => {
    emitter.off(channel, listener);
  };
}
