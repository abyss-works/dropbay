import type {
  CreatedShareDto,
  CreateShareInput,
  RedeemedShareDto,
  ShareSummaryDto,
} from "@/domain/schemas";
import {
  ApiRequestError,
  type AnonDropResult,
  type ShareApi,
  type UploadProgressOptions,
} from "../api/types";

type AnonPresignResponse = {
  itemId: string;
  uploadUrl: string;
  uploadToken: string;
  expiresAt: string;
};

async function parseJsonOrThrow<T>(response: Response): Promise<T> {
  const payload = (await response.json().catch(() => ({}))) as {
    message?: string;
    error?: string;
  };
  if (!response.ok) {
    throw new ApiRequestError(
      response.status,
      payload.error ?? `HTTP_${response.status}`,
      payload.message ?? payload.error ?? `HTTP ${response.status}`,
    );
  }
  return payload as T;
}

function uploadBlobWithXhr(params: {
  url: string;
  body: Blob;
  contentType?: string;
  onProgress?: (loaded: number) => void;
  signal?: AbortSignal;
}): Promise<void> {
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
        resolve();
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

export const httpShareApi: ShareApi = {
  async listItemShares(itemId: string): Promise<ShareSummaryDto[]> {
    const res = await fetch(
      `/api/shares?itemId=${encodeURIComponent(itemId)}`,
      { cache: "no-store" },
    );
    const data = await parseJsonOrThrow<{ shares: ShareSummaryDto[] }>(res);
    return data.shares;
  },

  async createShare(input: CreateShareInput): Promise<CreatedShareDto> {
    const res = await fetch("/api/shares", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    const data = await parseJsonOrThrow<{ share: CreatedShareDto }>(res);
    return data.share;
  },

  async revokeShare(shareId: string): Promise<{ shareId: string }> {
    const res = await fetch(`/api/shares/${encodeURIComponent(shareId)}`, {
      method: "DELETE",
    });
    return parseJsonOrThrow<{ shareId: string }>(res);
  },

  async redeemCode(code: string, pin?: string): Promise<RedeemedShareDto> {
    const res = await fetch("/api/shares/redeem", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(pin ? { code, pin } : { code }),
    });
    return parseJsonOrThrow<RedeemedShareDto>(res);
  },

  async accessLink(token: string, pin?: string): Promise<RedeemedShareDto> {
    const res = await fetch(
      `/api/shares/link/${encodeURIComponent(token)}/access`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pin ? { pin } : {}),
      },
    );
    return parseJsonOrThrow<RedeemedShareDto>(res);
  },

  async createAnonTextDrop(
    textBody: string,
    turnstileToken?: string,
  ): Promise<AnonDropResult> {
    const res = await fetch("/api/anon/items/text", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        turnstileToken ? { textBody, turnstileToken } : { textBody },
      ),
    });
    return parseJsonOrThrow<AnonDropResult>(res);
  },

  async uploadAnonFileDrop(
    file: File,
    options?: UploadProgressOptions & { turnstileToken?: string },
  ): Promise<AnonDropResult> {
    const mimeType = file.type || "application/octet-stream";
    const presignRes = await fetch("/api/anon/uploads/presign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fileName: file.name || "file",
        mimeType,
        declaredSize: file.size,
        ...(options?.turnstileToken
          ? { turnstileToken: options.turnstileToken }
          : {}),
      }),
      signal: options?.signal,
    });
    const presigned = await parseJsonOrThrow<AnonPresignResponse>(presignRes);

    await uploadBlobWithXhr({
      url: presigned.uploadUrl,
      body: file,
      contentType: mimeType,
      onProgress: (loaded) => {
        if (file.size > 0) {
          options?.onProgress?.(
            Math.min(100, Math.round((loaded / file.size) * 100)),
          );
        }
      },
      signal: options?.signal,
    });

    const completeRes = await fetch(
      `/api/anon/uploads/${encodeURIComponent(presigned.itemId)}/complete`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uploadToken: presigned.uploadToken }),
        signal: options?.signal,
      },
    );
    return parseJsonOrThrow<AnonDropResult>(completeRes);
  },
};
