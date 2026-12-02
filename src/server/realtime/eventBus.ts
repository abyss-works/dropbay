import "server-only";
import { EventEmitter } from "node:events";
import { Client } from "pg";
import type { RealtimeItemEvent } from "@/domain/schemas";
import { getEnv } from "../config/env";
import { getPool } from "../db/client";

const PG_CHANNEL = "dropbay_items";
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

function broadcastGlobalResync(): void {
  for (const eventName of emitter.eventNames()) {
    if (typeof eventName === "string" && eventName.startsWith("user:")) {
      emitter.emit(eventName, { type: "resync" } satisfies RealtimeItemEvent);
    }
  }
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
      if (msg.channel !== PG_CHANNEL || !msg.payload) {
        return;
      }
      try {
        const parsed = JSON.parse(msg.payload) as NotifyPayload;
        if (parsed.ownerId && parsed.event) {
          emitter.emit(`user:${parsed.ownerId}`, parsed.event);
        }
      } catch {
        // Ignore malformed payloads.
      }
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
      await client.query(`LISTEN ${PG_CHANNEL}`);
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
 * Publishes an item realtime event for an owner across all app instances via PostgreSQL NOTIFY.
 */
export async function publishItemEvent(
  ownerId: string,
  event: RealtimeItemEvent,
): Promise<void> {
  const rawPayload = JSON.stringify({ ownerId, event } satisfies NotifyPayload);
  const payload =
    Buffer.byteLength(rawPayload, "utf8") > PG_NOTIFY_MAX_BYTES
      ? JSON.stringify({
          ownerId,
          event: { type: "resync" },
        } satisfies NotifyPayload)
      : rawPayload;
  await getPool().query("SELECT pg_notify($1, $2)", [PG_CHANNEL, payload]);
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
  void ensureListenClient();

  return () => {
    emitter.off(channel, listener);
  };
}
