import "server-only";
import Redis from "ioredis";
import { getEnv } from "../config/env";

let valkeyClient: Redis | null = null;

function resetValkeyClient(): void {
  if (valkeyClient) {
    valkeyClient.disconnect();
    valkeyClient = null;
  }
}

function getValkeyClient(): Redis {
  if (valkeyClient && valkeyClient.status === "end") {
    valkeyClient = null;
  }
  if (!valkeyClient) {
    valkeyClient = new Redis(getEnv().VALKEY_URL, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      connectTimeout: 2000,
      retryStrategy: () => null,
    });
    valkeyClient.on("error", () => {
      // Fail-open cache: connection errors are handled per-operation.
    });
  }
  return valkeyClient;
}

/**
 * Pings Valkey and returns whether the cache is reachable.
 * Never throws; failures are treated as degraded (fail-open) and allow recovery on subsequent calls.
 */
export async function pingValkey(): Promise<boolean> {
  try {
    const client = getValkeyClient();
    if (client.status === "wait") {
      await client.connect();
    }
    const pong = await client.ping();
    return pong === "PONG";
  } catch {
    if (valkeyClient?.status === "end") {
      resetValkeyClient();
    }
    return false;
  }
}

const FIXED_WINDOW_SCRIPT = `
local current = redis.call("INCR", KEYS[1])
if current == 1 then
  redis.call("EXPIRE", KEYS[1], tonumber(ARGV[1]))
end
local ttl = redis.call("TTL", KEYS[1])
if ttl < 0 then
  redis.call("EXPIRE", KEYS[1], tonumber(ARGV[1]))
  ttl = tonumber(ARGV[1])
end
return { current, ttl }
`;

async function runFixedWindowCounter(
  key: string,
  windowSeconds: number,
): Promise<{ count: number; ttl: number } | null> {
  try {
    const client = getValkeyClient();
    if (client.status === "wait") {
      await client.connect();
    }
    const result = (await client.eval(
      FIXED_WINDOW_SCRIPT,
      1,
      key,
      String(windowSeconds),
    )) as [number | string, number | string];
    return {
      count: Number(result[0] ?? 0),
      ttl: Math.max(0, Number(result[1] ?? windowSeconds)),
    };
  } catch {
    if (valkeyClient?.status === "end") {
      resetValkeyClient();
    }
    return null;
  }
}

export type RateLimitCheckResult = {
  allowed: boolean;
  remaining: number;
  resetSeconds: number;
  degraded: boolean;
};

/**
 * Enforces an atomic fixed-window rate limit using a Lua script in Valkey.
 * Fails open when Valkey is unavailable.
 */
export async function checkFixedWindowRateLimit(
  key: string,
  maxRequests: number,
  windowSeconds: number,
): Promise<RateLimitCheckResult> {
  const res = await runFixedWindowCounter(key, windowSeconds);
  if (!res) {
    return {
      allowed: true,
      remaining: maxRequests,
      resetSeconds: windowSeconds,
      degraded: true,
    };
  }

  return {
    allowed: res.count <= maxRequests,
    remaining: Math.max(0, maxRequests - res.count),
    resetSeconds: res.ttl,
    degraded: false,
  };
}

export type FailureLockResult = {
  locked: boolean;
  count: number;
  retryAfterSeconds: number;
  degraded: boolean;
};

/**
 * Atomically increments a failure counter and reports whether the lock threshold is reached.
 * Fails open when Valkey is unavailable.
 */
export async function incrementFailureLock(
  key: string,
  maxFailures: number,
  windowSeconds: number,
): Promise<FailureLockResult> {
  const res = await runFixedWindowCounter(key, windowSeconds);
  if (!res) {
    return {
      locked: false,
      count: 0,
      retryAfterSeconds: 0,
      degraded: true,
    };
  }

  return {
    locked: res.count >= maxFailures,
    count: res.count,
    retryAfterSeconds: res.ttl,
    degraded: false,
  };
}

/**
 * Checks whether a failure lock key has reached maxFailures without incrementing it.
 * Fails open when Valkey is unavailable.
 */
export async function isFailureLocked(
  key: string,
  maxFailures: number,
): Promise<{ locked: boolean; retryAfterSeconds: number; degraded: boolean }> {
  try {
    const client = getValkeyClient();
    if (client.status === "wait") {
      await client.connect();
    }
    const rawCount = await client.get(key);
    const count = rawCount ? Number(rawCount) : 0;
    if (!Number.isFinite(count) || count < maxFailures) {
      return { locked: false, retryAfterSeconds: 0, degraded: false };
    }
    const ttl = await client.ttl(key);
    return {
      locked: true,
      retryAfterSeconds: Math.max(1, ttl),
      degraded: false,
    };
  } catch {
    if (valkeyClient?.status === "end") {
      resetValkeyClient();
    }
    return { locked: false, retryAfterSeconds: 0, degraded: true };
  }
}

/**
 * Publishes a realtime message to a Valkey Pub/Sub channel.
 */
export async function publishRealtimeMessage(
  channel: string,
  payload: string,
): Promise<void> {
  const client = getValkeyClient();
  if (client.status === "wait") {
    await client.connect();
  }
  await client.publish(channel, payload);
}

/**
 * Subscribes to a Valkey Pub/Sub channel using a dedicated subscriber connection.
 * Returns an async unsubscribe/disconnect callback.
 */
export async function subscribeRealtimeChannel(
  channel: string,
  onMessage: (payload: string) => void,
  onReconnect?: () => void,
): Promise<() => Promise<void>> {
  const subscriber = new Redis(getEnv().VALKEY_URL, {
    lazyConnect: true,
    enableOfflineQueue: false,
    connectTimeout: 2000,
    retryStrategy: (times) => Math.min(500 * 2 ** Math.min(times, 5), 15_000),
  });

  let closed = false;
  let hasConnectedOnce = false;

  subscriber.on("error", () => {
    // Connection errors are handled via retryStrategy and onReconnect.
  });

  subscriber.on("message", (msgChannel: string, message: string) => {
    if (!closed && msgChannel === channel) {
      onMessage(message);
    }
  });

  subscriber.on("ready", () => {
    if (closed) {
      return;
    }
    if (hasConnectedOnce) {
      onReconnect?.();
    }
    hasConnectedOnce = true;
  });

  try {
    await subscriber.connect();
    await subscriber.subscribe(channel);
  } catch (error) {
    closed = true;
    subscriber.disconnect();
    throw error;
  }

  return async () => {
    if (closed) {
      return;
    }
    closed = true;
    try {
      await subscriber.unsubscribe(channel);
      await subscriber.quit();
    } catch {
      subscriber.disconnect();
    }
  };
}

/**
 * Closes the Valkey client if initialized.
 */
export async function closeValkey(): Promise<void> {
  if (valkeyClient) {
    try {
      await valkeyClient.quit();
    } catch {
      valkeyClient.disconnect();
    } finally {
      valkeyClient = null;
    }
  }
}
