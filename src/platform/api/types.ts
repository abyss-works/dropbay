import type {
  ItemDto,
  ItemsListResponse,
  RealtimeItemEvent,
} from "@/domain/schemas";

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
