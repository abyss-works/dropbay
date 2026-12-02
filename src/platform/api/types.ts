import type {
  CreatedShareDto,
  CreateShareInput,
  ItemDto,
  ItemsListResponse,
  RealtimeItemEvent,
  RedeemedShareDto,
  ShareSummaryDto,
} from "@/domain/schemas";

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
  }
}

export type AnonDropResult = {
  itemId: string;
  code: string;
  expiresAt: string;
};

export type RealtimeConnectionStatus =
  | "connecting"
  | "connected"
  | "disconnected";

export type UploadProgressOptions = {
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
};

export interface ClipboardApi {
  listItems(): Promise<ItemsListResponse>;
  createTextItem(textBody: string): Promise<{ item: ItemDto; usedBytes: number }>;
  uploadFile(
    file: File,
    options?: UploadProgressOptions,
  ): Promise<{ item: ItemDto; usedBytes: number }>;
  deleteItem(itemId: string): Promise<{ itemId: string; usedBytes: number }>;
  getDownloadUrl(
    itemId: string,
    inline: boolean,
  ): Promise<{ url: string; fileName: string; mimeType: string; inline: boolean }>;
  subscribeEvents(handlers: {
    onEvent: (event: RealtimeItemEvent) => void;
    onStatusChange: (status: RealtimeConnectionStatus) => void;
  }): () => void;
}

export interface BrowserClipboardPort {
  copyText(text: string): Promise<boolean>;
  readText(): Promise<string | null>;
}

export interface AuthClientPort {
  signInWithGoogle(): Promise<void>;
  signInDev(): Promise<void>;
  signOut(): Promise<void>;
}

export interface ShareApi {
  listItemShares(itemId: string): Promise<ShareSummaryDto[]>;
  createShare(input: CreateShareInput): Promise<CreatedShareDto>;
  revokeShare(shareId: string): Promise<{ shareId: string }>;
  redeemCode(code: string, pin?: string): Promise<RedeemedShareDto>;
  accessLink(token: string, pin?: string): Promise<RedeemedShareDto>;
  createAnonTextDrop(
    textBody: string,
    turnstileToken?: string,
  ): Promise<AnonDropResult>;
  uploadAnonFileDrop(
    file: File,
    options?: UploadProgressOptions & { turnstileToken?: string },
  ): Promise<AnonDropResult>;
}
