import { z } from "zod";
import { LIMITS } from "./limits";

export const createTextItemSchema = z.object({
  textBody: z.string().min(1).max(LIMITS.AUTH_TEXT_MAX_BYTES),
});

export const presignUploadSchema = z.object({
  fileName: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().min(1).max(255),
  declaredSize: z.number().int().positive().max(LIMITS.AUTH_FILE_MAX_BYTES),
});

export const completeUploadSchema = z.object({
  uploadId: z.string().min(1).optional(),
  parts: z
    .array(
      z.object({
        partNumber: z.number().int().min(1).max(10000),
        etag: z.string().min(1),
      }),
    )
    .min(1)
    .optional(),
});

export const abortUploadSchema = z.object({
  uploadId: z.string().min(1).optional(),
});

export const createShareSchema = z.object({
  itemId: z.string().uuid(),
  mode: z.enum(["code", "link"]),
  maxDownloads: z.number().int().positive().max(1000).nullable().optional(),
  ttlSeconds: z.number().int().positive().max(30 * 24 * 60 * 60).nullable().optional(),
  pin: z.string().regex(/^\d{4,8}$/).nullable().optional(),
});

export const redeemShareCodeSchema = z.object({
  code: z.string().trim().min(6).max(16),
  pin: z.string().regex(/^\d{4,8}$/).optional(),
});

export const anonTextDropSchema = z.object({
  textBody: z.string().min(1),
  turnstileToken: z.string().optional(),
});

export const anonPresignUploadSchema = z.object({
  fileName: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().min(1).max(255),
  declaredSize: z.number().int().positive().max(LIMITS.ANON_FILE_MAX_BYTES),
  turnstileToken: z.string().optional(),
});

export const anonCompleteUploadSchema = z.object({
  uploadToken: z.string().min(1),
});

export const accessLinkShareSchema = z.object({
  pin: z.string().regex(/^\d{4,8}$/).optional(),
});

export type CreateTextItemInput = z.infer<typeof createTextItemSchema>;
export type PresignUploadInput = z.infer<typeof presignUploadSchema>;
export type CompleteUploadInput = z.infer<typeof completeUploadSchema>;
export type AbortUploadInput = z.infer<typeof abortUploadSchema>;
export type CreateShareInput = z.infer<typeof createShareSchema>;
export type RedeemShareCodeInput = z.infer<typeof redeemShareCodeSchema>;
export type AnonTextDropInput = z.infer<typeof anonTextDropSchema>;
export type AnonPresignUploadInput = z.infer<typeof anonPresignUploadSchema>;
export type AnonCompleteUploadInput = z.infer<typeof anonCompleteUploadSchema>;
export type AccessLinkShareInput = z.infer<typeof accessLinkShareSchema>;

export type ShareSummaryDto = {
  id: string;
  itemId: string;
  mode: "code" | "link";
  hasPin: boolean;
  maxDownloads: number | null;
  downloadCount: number;
  expiresAt: string | null;
  createdAt: string;
};

export type CreatedShareDto = ShareSummaryDto & {
  code?: string;
  token?: string;
  shareUrl?: string;
};

export type PublicShareMetaDto = {
  status: "active" | "expired" | "revoked" | "not_found";
  requiresPin: boolean;
  kind: "text" | "file" | null;
  fileName: string | null;
  mimeType: string | null;
  sizeBytes: number | null;
  isInlinePreview: boolean;
  expiresAt: string | null;
  remainingDownloads: number | null;
};

export type RedeemedShareDto = {
  kind: "text" | "file";
  textBody: string | null;
  fileName: string | null;
  mimeType: string | null;
  sizeBytes: number;
  isInlinePreview: boolean;
  downloadUrl: string | null;
  previewUrl: string | null;
  expiresAt: string | null;
  remainingDownloads: number | null;
};

export type ItemDto = {
  id: string;
  kind: "text" | "file";
  textBody: string | null;
  fileName: string | null;
  mimeType: string | null;
  sizeBytes: number;
  isInlinePreview: boolean;
  expiresAt: string | null;
  createdAt: string;
};

export type ItemsListResponse = {
  items: ItemDto[];
  usedBytes: number;
  quotaBytes: number;
};

export type RealtimeItemEvent =
  | { type: "item.created"; item: ItemDto; usedBytes: number }
  | { type: "item.deleted"; itemId: string; usedBytes: number }
  | { type: "resync" };
