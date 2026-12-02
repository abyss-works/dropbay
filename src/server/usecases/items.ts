import "server-only";
import { randomUUID } from "node:crypto";
import {
  LIMITS,
  computeExpiresAt,
  computeMultipartPartCount,
  getUtf8ByteLength,
  isInlinePreviewMime,
  sanitizeDownloadFilename,
  shouldUseMultipart,
} from "@/domain/limits";
import { err, ok, type Result } from "@/domain/result";
import {
  abortUploadSchema,
  completeUploadSchema,
  createTextItemSchema,
  presignUploadSchema,
  type ItemDto,
  type ItemsListResponse,
} from "@/domain/schemas";
import {
  confirmUploadWithQuota,
  createActiveTextItemWithQuota,
  createPendingFileItemWithQuota,
  getOwnedItemById,
  getOwnerUsedBytes,
  listActiveItemsByOwner,
  markOwnedItemDeleted,
} from "../data/items";
import type { ItemRow } from "../db/schema";
import { publishItemEvent } from "../realtime/eventBus";
import {
  abortMultipartUpload,
  buildContentDisposition,
  completeMultipartUpload,
  createMultipartUpload,
  deleteStoredObject,
  headObjectMetadata,
  presignGetObject,
  presignPutObject,
  presignUploadPart,
} from "../storage/objectStorage";

export type UsecaseError = {
  status: number;
  code: string;
  message: string;
};

function fail(status: number, code: string, message: string): Result<never, UsecaseError> {
  return err({ status, code, message });
}

function toItemDto(row: ItemRow): ItemDto {
  const sizeBytes = row.verifiedSize ?? row.declaredSize;
  const mimeType = row.mimeType ?? null;
  return {
    id: row.id,
    kind: row.kind,
    textBody: row.kind === "text" ? row.textBody : null,
    fileName: row.fileName ?? null,
    mimeType,
    sizeBytes,
    isInlinePreview:
      row.kind === "file" && mimeType !== null && isInlinePreviewMime(mimeType),
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

/**
 * Lists active clipboard items and current account storage usage for an owner.
 */
export async function listUserItems(ownerId: string): Promise<ItemsListResponse> {
  const now = new Date();
  const [rows, usedBytes] = await Promise.all([
    listActiveItemsByOwner(ownerId, now, LIMITS.MAX_LIST_ITEMS),
    getOwnerUsedBytes(ownerId, now),
  ]);

  return {
    items: rows.map(toItemDto),
    usedBytes,
    quotaBytes: LIMITS.AUTH_ACCOUNT_QUOTA_BYTES,
  };
}

/**
 * Creates a text clipboard item for an authenticated user and broadcasts it.
 */
export async function createUserTextItem(
  ownerId: string,
  rawInput: unknown,
): Promise<Result<{ item: ItemDto; usedBytes: number }, UsecaseError>> {
  const parsed = createTextItemSchema.safeParse(rawInput);
  if (!parsed.success) {
    return fail(400, "VALIDATION_ERROR", "유효하지 않은 텍스트 입력입니다.");
  }

  const declaredSize = getUtf8ByteLength(parsed.data.textBody);
  if (declaredSize <= 0 || declaredSize > LIMITS.AUTH_TEXT_MAX_BYTES) {
    return fail(
      400,
      "SIZE_LIMIT_EXCEEDED",
      "텍스트 크기는 1B 이상 100KB 이하이어야 합니다.",
    );
  }

  const now = new Date();
  const expiresAt = computeExpiresAt(now, LIMITS.DEFAULT_AUTH_TTL_MS);

  const created = await createActiveTextItemWithQuota({
    ownerId,
    textBody: parsed.data.textBody,
    declaredSize,
    expiresAt,
    quotaBytes: LIMITS.AUTH_ACCOUNT_QUOTA_BYTES,
    now,
  });

  if (!created.ok) {
    return fail(413, "QUOTA_EXCEEDED", "계정 저장 용량(2GB)을 초과했습니다.");
  }

  const dto = toItemDto(created.value.item);
  await publishItemEvent(ownerId, {
    type: "item.created",
    item: dto,
    usedBytes: created.value.usedBytes,
  }).catch(() => undefined);

  return ok({ item: dto, usedBytes: created.value.usedBytes });
}

export type PresignUploadResult =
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

/**
 * Reserves quota with a pending item and returns direct S3 presigned upload URL(s).
 */
export async function presignUserUpload(
  ownerId: string,
  rawInput: unknown,
): Promise<Result<PresignUploadResult, UsecaseError>> {
  const parsed = presignUploadSchema.safeParse(rawInput);
  if (!parsed.success) {
    return fail(400, "VALIDATION_ERROR", "유효하지 않은 업로드 요청입니다.");
  }

  const { fileName, mimeType, declaredSize } = parsed.data;
  const itemId = randomUUID();
  const safeName = sanitizeDownloadFilename(fileName);
  const objectKey = `u/${ownerId}/${itemId}`;
  const now = new Date();
  const expiresAt = computeExpiresAt(now, LIMITS.DEFAULT_AUTH_TTL_MS);

  const reserved = await createPendingFileItemWithQuota({
    id: itemId,
    ownerId,
    fileName: safeName,
    mimeType,
    declaredSize,
    objectKey,
    expiresAt,
    quotaBytes: LIMITS.AUTH_ACCOUNT_QUOTA_BYTES,
    now,
  });

  if (!reserved.ok) {
    return fail(413, "QUOTA_EXCEEDED", "계정 저장 용량(2GB)을 초과했습니다.");
  }

  let uploadId: string | null = null;
  try {
    if (!shouldUseMultipart(declaredSize)) {
      const uploadUrl = await presignPutObject({
        key: objectKey,
        contentType: mimeType,
        contentLength: declaredSize,
        expiresInSeconds: 3600,
      });

      return ok({
        itemId,
        mode: "single",
        uploadUrl,
        expiresAt: expiresAt ? expiresAt.toISOString() : null,
      });
    }

    const createdUploadId = await createMultipartUpload({
      key: objectKey,
      contentType: mimeType,
    });
    uploadId = createdUploadId;
    const partCount = computeMultipartPartCount(
      declaredSize,
      LIMITS.MULTIPART_PART_SIZE_BYTES,
    );
    const parts = await Promise.all(
      Array.from({ length: partCount }, async (_, index) => {
        const partNumber = index + 1;
        const uploadUrl = await presignUploadPart({
          key: objectKey,
          uploadId: createdUploadId,
          partNumber,
          expiresInSeconds: 3600,
        });
        return { partNumber, uploadUrl };
      }),
    );

    return ok({
      itemId,
      mode: "multipart",
      uploadId: createdUploadId,
      partSizeBytes: LIMITS.MULTIPART_PART_SIZE_BYTES,
      parts,
      expiresAt: expiresAt ? expiresAt.toISOString() : null,
    });
  } catch (error) {
    if (uploadId) {
      await abortMultipartUpload({ key: objectKey, uploadId }).catch(() => undefined);
    }
    await markOwnedItemDeleted(itemId, ownerId).catch(() => undefined);
    throw error;
  }
}

/**
 * Verifies uploaded object metadata, promotes pending item to active, and notifies listeners.
 */
export async function completeUserUpload(
  ownerId: string,
  itemId: string,
  rawInput: unknown,
): Promise<Result<{ item: ItemDto; usedBytes: number }, UsecaseError>> {
  if (!isValidUuid(itemId)) {
    return fail(400, "INVALID_ID", "유효하지 않은 항목 ID입니다.");
  }

  const parsed = completeUploadSchema.safeParse(rawInput ?? {});
  if (!parsed.success) {
    return fail(400, "VALIDATION_ERROR", "유효하지 않은 업로드 완료 요청입니다.");
  }

  const item = await getOwnedItemById(itemId, ownerId);
  if (!item || item.kind !== "file" || item.status !== "pending" || !item.objectKey) {
    return fail(404, "NOT_FOUND", "대기 중인 업로드 항목을 찾을 수 없습니다.");
  }

  const expectsMultipart = shouldUseMultipart(item.declaredSize);
  const hasUploadId = parsed.data.uploadId !== undefined;
  const hasParts = parsed.data.parts !== undefined;

  if (expectsMultipart && (!hasUploadId || !hasParts)) {
    return fail(
      400,
      "VALIDATION_ERROR",
      "멀티파트 업로드 완료에는 uploadId와 parts가 필요합니다.",
    );
  }
  if (!expectsMultipart && (hasUploadId || hasParts)) {
    return fail(
      400,
      "VALIDATION_ERROR",
      "단일 업로드 완료에는 uploadId나 parts를 전달할 수 없습니다.",
    );
  }

  if (expectsMultipart && parsed.data.uploadId && parsed.data.parts) {
    try {
      await completeMultipartUpload({
        key: item.objectKey,
        uploadId: parsed.data.uploadId,
        parts: parsed.data.parts,
      });
    } catch {
      await abortMultipartUpload({
        key: item.objectKey,
        uploadId: parsed.data.uploadId,
      }).catch(() => undefined);
      await markOwnedItemDeleted(itemId, ownerId).catch(() => undefined);
      return fail(
        409,
        "MULTIPART_COMPLETE_FAILED",
        "멀티파트 업로드를 완료할 수 없습니다.",
      );
    }
  }

  const head = await headObjectMetadata(item.objectKey);
  if (!head || head.contentLength !== item.declaredSize) {
    await deleteStoredObject(item.objectKey).catch(() => undefined);
    await markOwnedItemDeleted(itemId, ownerId).catch(() => undefined);
    return fail(
      409,
      "UPLOAD_VERIFICATION_FAILED",
      "업로드된 파일 크기가 선언된 크기와 일치하지 않습니다.",
    );
  }

  const confirmed = await confirmUploadWithQuota({
    id: itemId,
    ownerId,
    verifiedSize: head.contentLength,
    quotaBytes: LIMITS.AUTH_ACCOUNT_QUOTA_BYTES,
    now: new Date(),
  });

  if (!confirmed.ok) {
    if (confirmed.error === "QUOTA_EXCEEDED") {
      await deleteStoredObject(item.objectKey).catch(() => undefined);
      await markOwnedItemDeleted(itemId, ownerId).catch(() => undefined);
      return fail(413, "QUOTA_EXCEEDED", "계정 저장 용량(2GB)을 초과했습니다.");
    }
    return fail(404, "NOT_FOUND", "대기 중인 업로드 항목을 찾을 수 없습니다.");
  }

  const dto = toItemDto(confirmed.value.item);
  await publishItemEvent(ownerId, {
    type: "item.created",
    item: dto,
    usedBytes: confirmed.value.usedBytes,
  }).catch(() => undefined);

  return ok({ item: dto, usedBytes: confirmed.value.usedBytes });
}

/**
 * Aborts an in-progress upload and cleans up storage/DB state.
 */
export async function abortUserUpload(
  ownerId: string,
  itemId: string,
  rawInput: unknown,
): Promise<Result<{ aborted: true }, UsecaseError>> {
  if (!isValidUuid(itemId)) {
    return fail(400, "INVALID_ID", "유효하지 않은 항목 ID입니다.");
  }

  const parsed = abortUploadSchema.safeParse(rawInput ?? {});
  if (!parsed.success) {
    return fail(400, "VALIDATION_ERROR", "유효하지 않은 업로드 취소 요청입니다.");
  }

  const item = await getOwnedItemById(itemId, ownerId);
  if (!item) {
    return fail(404, "NOT_FOUND", "항목을 찾을 수 없습니다.");
  }
  if (item.status === "deleted") {
    return ok({ aborted: true });
  }
  if (item.status !== "pending") {
    return fail(409, "INVALID_STATE", "이미 완료된 업로드는 취소할 수 없습니다.");
  }

  if (item.objectKey) {
    if (parsed.data.uploadId) {
      await abortMultipartUpload({
        key: item.objectKey,
        uploadId: parsed.data.uploadId,
      }).catch(() => undefined);
    }
    await deleteStoredObject(item.objectKey).catch(() => undefined);
  }

  await markOwnedItemDeleted(itemId, ownerId);
  return ok({ aborted: true });
}

/**
 * Issues a 5-minute presigned download/preview URL for an owned active file item.
 */
export async function getUserItemDownload(
  ownerId: string,
  itemId: string,
  requestInline: boolean,
): Promise<
  Result<
    { url: string; fileName: string; mimeType: string; inline: boolean },
    UsecaseError
  >
> {
  if (!isValidUuid(itemId)) {
    return fail(400, "INVALID_ID", "유효하지 않은 항목 ID입니다.");
  }

  const item = await getOwnedItemById(itemId, ownerId);
  if (!item || item.status === "deleted") {
    return fail(404, "NOT_FOUND", "항목을 찾을 수 없습니다.");
  }

  if (
    item.status === "expired" ||
    (item.expiresAt && item.expiresAt.getTime() <= Date.now())
  ) {
    return fail(410, "ITEM_EXPIRED", "만료된 항목입니다.");
  }

  if (item.status !== "active" || item.kind !== "file" || !item.objectKey) {
    return fail(404, "NOT_FOUND", "다운로드할 수 있는 파일이 아닙니다.");
  }

  const mimeType = item.mimeType ?? "application/octet-stream";
  const fileName = item.fileName ?? "download";
  const inline = requestInline && isInlinePreviewMime(mimeType);
  const disposition = buildContentDisposition(fileName, inline);

  const url = await presignGetObject({
    key: item.objectKey,
    expiresInSeconds: 300,
    responseContentDisposition: disposition,
  });

  return ok({ url, fileName, mimeType, inline });
}

/**
 * Deletes an owned item and its underlying object, then broadcasts deletion.
 */
export async function deleteUserItem(
  ownerId: string,
  itemId: string,
): Promise<Result<{ itemId: string; usedBytes: number }, UsecaseError>> {
  if (!isValidUuid(itemId)) {
    return fail(400, "INVALID_ID", "유효하지 않은 항목 ID입니다.");
  }

  const existing = await getOwnedItemById(itemId, ownerId);
  if (!existing || existing.status === "deleted") {
    return fail(404, "NOT_FOUND", "항목을 찾을 수 없습니다.");
  }

  const deleted = await markOwnedItemDeleted(itemId, ownerId);
  if (!deleted) {
    return fail(404, "NOT_FOUND", "항목을 찾을 수 없습니다.");
  }

  if (deleted.objectKey) {
    await deleteStoredObject(deleted.objectKey).catch(() => undefined);
  }

  const usedBytes = await getOwnerUsedBytes(ownerId, new Date());
  await publishItemEvent(ownerId, {
    type: "item.deleted",
    itemId,
    usedBytes,
  }).catch(() => undefined);

  return ok({ itemId, usedBytes });
}
