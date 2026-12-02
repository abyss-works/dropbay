import type {
  ItemDto,
  ItemsListResponse,
  RealtimeItemEvent,
} from "@/domain/schemas";
import type {
  ClipboardApi,
  RealtimeConnectionStatus,
  UploadProgressOptions,
} from "../api/types";

const MULTIPART_CONCURRENCY = 3;

type PresignResponse =
  | {
      itemId: string;
      mode: "single";
      uploadUrl: string;
      expiresAt: string | null;
    }
  | {
      itemId: string;
      mode: "multipart";
      uploadId: string;
      partSizeBytes: number;
      parts: Array<{ partNumber: number; uploadUrl: string }>;
      expiresAt: string | null;
    };

async function parseJsonOrThrow<T>(response: Response): Promise<T> {
  const payload = (await response.json().catch(() => ({}))) as {
    message?: string;
    error?: string;
  };
  if (!response.ok) {
    throw new Error(payload.message ?? payload.error ?? `HTTP ${response.status}`);
  }
  return payload as T;
}

function uploadBlobWithXhr(params: {
  url: string;
  body: Blob;
  contentType?: string;
  onProgress?: (loaded: number) => void;
  signal?: AbortSignal;
}): Promise<{ etag: string | null }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", params.url);
    if (params.contentType) {
      xhr.setRequestHeader("Content-Type", params.contentType);
    }

    const handleAbort = () => {
      xhr.abort();
      reject(new DOMException("Upload aborted", "AbortError"));
    };

    if (params.signal) {
      if (params.signal.aborted) {
        reject(new DOMException("Upload aborted", "AbortError"));
        return;
      }
      params.signal.addEventListener("abort", handleAbort, { once: true });
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && params.onProgress) {
        params.onProgress(event.loaded);
      }
    };

    xhr.onload = () => {
      params.signal?.removeEventListener("abort", handleAbort);
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve({ etag: xhr.getResponseHeader("ETag") });
      } else {
        reject(new Error(`Storage upload failed (${xhr.status})`));
      }
    };

    xhr.onerror = () => {
      params.signal?.removeEventListener("abort", handleAbort);
      reject(new Error("Network error during upload"));
    };

    xhr.onabort = () => {
      params.signal?.removeEventListener("abort", handleAbort);
      reject(new DOMException("Upload aborted", "AbortError"));
    };

    xhr.send(params.body);
  });
}

async function abortUploadOnServer(
  itemId: string,
  uploadId?: string,
): Promise<void> {
  await fetch(`/api/uploads/${encodeURIComponent(itemId)}/abort`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(uploadId ? { uploadId } : {}),
  }).catch(() => undefined);
}

export const httpClipboardApi: ClipboardApi = {
  async listItems(): Promise<ItemsListResponse> {
    const res = await fetch("/api/items", { cache: "no-store" });
    return parseJsonOrThrow<ItemsListResponse>(res);
  },

  async createTextItem(
    textBody: string,
  ): Promise<{ item: ItemDto; usedBytes: number }> {
    const res = await fetch("/api/items/text", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ textBody }),
    });
    return parseJsonOrThrow<{ item: ItemDto; usedBytes: number }>(res);
  },

  async uploadFile(
    file: File,
    options?: UploadProgressOptions,
  ): Promise<{ item: ItemDto; usedBytes: number }> {
    const mimeType = file.type || "application/octet-stream";
    const presignRes = await fetch("/api/uploads/presign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fileName: file.name || "file",
        mimeType,
        declaredSize: file.size,
      }),
      signal: options?.signal,
    });
    const presigned = await parseJsonOrThrow<PresignResponse>(presignRes);

    try {
      if (presigned.mode === "single") {
        await uploadBlobWithXhr({
          url: presigned.uploadUrl,
          body: file,
          contentType: mimeType,
          onProgress: (loaded) => {
            if (file.size > 0) {
              options?.onProgress?.(Math.min(100, Math.round((loaded / file.size) * 100)));
            }
          },
          signal: options?.signal,
        });

        const completeRes = await fetch(
          `/api/uploads/${encodeURIComponent(presigned.itemId)}/complete`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({}),
            signal: options?.signal,
          },
        );
        return parseJsonOrThrow<{ item: ItemDto; usedBytes: number }>(completeRes);
      }

      const partLoaded = Array.from(
        { length: presigned.parts.length },
        () => 0,
      );
      const completedParts: Array<{ partNumber: number; etag: string }> = [];
      let nextIndex = 0;

      const reportAggregateProgress = () => {
        if (file.size <= 0) return;
        const totalLoaded = partLoaded.reduce((acc, value) => acc + value, 0);
        options?.onProgress?.(
          Math.min(100, Math.round((totalLoaded / file.size) * 100)),
        );
      };

      const worker = async () => {
        while (nextIndex < presigned.parts.length) {
          const currentIndex = nextIndex;
          nextIndex += 1;
          const part = presigned.parts[currentIndex];
          if (!part) continue;

          const start = (part.partNumber - 1) * presigned.partSizeBytes;
          const end = Math.min(start + presigned.partSizeBytes, file.size);
          const chunk = file.slice(start, end);

          const result = await uploadBlobWithXhr({
            url: part.uploadUrl,
            body: chunk,
            onProgress: (loaded) => {
              partLoaded[currentIndex] = loaded;
              reportAggregateProgress();
            },
            signal: options?.signal,
          });

          partLoaded[currentIndex] = chunk.size;
          reportAggregateProgress();

          if (!result.etag) {
            throw new Error(`Missing ETag for part ${part.partNumber}`);
          }
          completedParts.push({
            partNumber: part.partNumber,
            etag: result.etag,
          });
        }
      };

      const workerCount = Math.min(
        MULTIPART_CONCURRENCY,
        presigned.parts.length,
      );
      await Promise.all(Array.from({ length: workerCount }, () => worker()));

      const completeRes = await fetch(
        `/api/uploads/${encodeURIComponent(presigned.itemId)}/complete`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            uploadId: presigned.uploadId,
            parts: completedParts,
          }),
          signal: options?.signal,
        },
      );
      return parseJsonOrThrow<{ item: ItemDto; usedBytes: number }>(completeRes);
    } catch (error) {
      await abortUploadOnServer(
        presigned.itemId,
        presigned.mode === "multipart" ? presigned.uploadId : undefined,
      );
      throw error;
    }
  },

  async deleteItem(
    itemId: string,
  ): Promise<{ itemId: string; usedBytes: number }> {
    const res = await fetch(`/api/items/${encodeURIComponent(itemId)}`, {
      method: "DELETE",
    });
    return parseJsonOrThrow<{ itemId: string; usedBytes: number }>(res);
  },

  async getDownloadUrl(
    itemId: string,
    inline: boolean,
  ): Promise<{ url: string; fileName: string; mimeType: string; inline: boolean }> {
    const query = inline ? "?inline=1" : "";
    const res = await fetch(
      `/api/items/${encodeURIComponent(itemId)}/download${query}`,
      { cache: "no-store" },
    );
    return parseJsonOrThrow<{
      url: string;
      fileName: string;
      mimeType: string;
      inline: boolean;
    }>(res);
  },

  subscribeEvents(handlers: {
    onEvent: (event: RealtimeItemEvent) => void;
    onStatusChange: (status: RealtimeConnectionStatus) => void;
  }): () => void {
    handlers.onStatusChange("connecting");
    const source = new EventSource("/api/events/stream");

    const handleMessage = (rawEvent: MessageEvent<string>) => {
      try {
        const parsed = JSON.parse(rawEvent.data) as RealtimeItemEvent;
        handlers.onEvent(parsed);
      } catch {
        // Ignore malformed SSE payloads.
      }
    };

    source.onopen = () => {
      handlers.onStatusChange("connected");
    };

    source.onerror = () => {
      handlers.onStatusChange(
        source.readyState === EventSource.CLOSED
          ? "disconnected"
          : "connecting",
      );
    };

    source.addEventListener("item.created", handleMessage as EventListener);
    source.addEventListener("item.deleted", handleMessage as EventListener);
    source.addEventListener("resync", handleMessage as EventListener);

    return () => {
      source.removeEventListener("item.created", handleMessage as EventListener);
      source.removeEventListener("item.deleted", handleMessage as EventListener);
      source.removeEventListener("resync", handleMessage as EventListener);
      source.close();
      handlers.onStatusChange("disconnected");
    };
  },
};
