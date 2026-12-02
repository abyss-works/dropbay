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
