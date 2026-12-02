import "server-only";
import {
  LIMITS,
  computeExpiresAt,
  isInlinePreviewMime,
  normalizeShareCode,
} from "@/domain/limits";
import { err, ok, type Result } from "@/domain/result";
import {
  accessLinkShareSchema,
  createShareSchema,
  redeemShareCodeSchema,
  type CreatedShareDto,
  type PublicShareMetaDto,
  type RedeemedShareDto,
  type ShareSummaryDto,
} from "@/domain/schemas";
import {
  incrementFailureLock,
  isFailureLocked,
} from "../cache/valkey";
import { getItemById, getOwnedItemById } from "../data/items";
import {
  consumeShareDownload,
  createShare,
  findActiveShareByCodeHash,
  findShareByTokenHash,
  getShareById,
  incrementShareFailedAttempts,
  listSharesByItemId,
  revokeShareById,
} from "../data/shares";
import type { ItemRow, ShareRow } from "../db/schema";
import {
  generateShareToken,
  generateSixDigitCode,
  hashPin,
  hashShareSecret,
  verifyPin,
} from "../security/crypto";
import { buildContentDisposition, presignGetObject } from "../storage/objectStorage";
import type { UsecaseError } from "./items";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fail(
  status: number,
  code: string,
  message: string,
): Result<never, UsecaseError> {
  return err({ status, code, message });
}

function toShareSummaryDto(row: ShareRow): ShareSummaryDto {
  return {
    id: row.id,
    itemId: row.itemId,
    mode: row.mode,
    hasPin: Boolean(row.pinHash),
    maxDownloads: row.maxDownloads ?? null,
    downloadCount: row.downloadCount,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

function isItemActiveAndUnexpired(item: ItemRow | null, now: Date): item is ItemRow {
  if (!item || item.status !== "active") {
    return false;
  }
  if (item.expiresAt && item.expiresAt.getTime() <= now.getTime()) {
    return false;
  }
  return true;
}

async function buildRedeemedDto(
  item: ItemRow,
  consumedShare: ShareRow,
): Promise<RedeemedShareDto> {
  const sizeBytes = item.verifiedSize ?? item.declaredSize;
  const remainingDownloads =
    consumedShare.maxDownloads !== null
      ? Math.max(0, consumedShare.maxDownloads - consumedShare.downloadCount)
      : null;
  const expiresAt = consumedShare.expiresAt
    ? consumedShare.expiresAt.toISOString()
    : null;

  if (item.kind === "text") {
    return {
      kind: "text",
      textBody: item.textBody ?? "",
      fileName: null,
      mimeType: "text/plain; charset=utf-8",
      sizeBytes,
      isInlinePreview: false,
      downloadUrl: null,
      previewUrl: null,
      expiresAt,
      remainingDownloads,
    };
  }

  const mimeType = item.mimeType ?? "application/octet-stream";
  const fileName = item.fileName ?? "download";
  const inlineSafe = isInlinePreviewMime(mimeType);

  let downloadUrl: string | null = null;
  let previewUrl: string | null = null;

  if (item.objectKey) {
    downloadUrl = await presignGetObject({
      key: item.objectKey,
      expiresInSeconds: 300,
      responseContentDisposition: buildContentDisposition(fileName, false),
    });

    if (inlineSafe) {
      previewUrl = await presignGetObject({
        key: item.objectKey,
        expiresInSeconds: 300,
        responseContentDisposition: buildContentDisposition(fileName, true),
      });
    }
  }

  return {
    kind: "file",
    textBody: null,
    fileName,
    mimeType,
    sizeBytes,
    isInlinePreview: inlineSafe,
    downloadUrl,
    previewUrl,
    expiresAt,
    remainingDownloads,
  };
}

/**
 * Creates a 6-digit code share or public link share for an owned active item.
 */
export async function createUserShare(
  ownerId: string,
  rawInput: unknown,
  baseUrl: string,
): Promise<Result<CreatedShareDto, UsecaseError>> {
  const parsed = createShareSchema.safeParse(rawInput);
  if (!parsed.success) {
    return fail(400, "VALIDATION_ERROR", "유효하지 않은 공유 생성 요청입니다.");
  }

  const { itemId, mode, maxDownloads, ttlSeconds, pin } = parsed.data;
  const item = await getOwnedItemById(itemId, ownerId);
  const now = new Date();

  if (!item || item.status === "deleted") {
    return fail(404, "NOT_FOUND", "공유할 항목을 찾을 수 없습니다.");
  }
  if (!isItemActiveAndUnexpired(item, now)) {
    return fail(410, "ITEM_EXPIRED", "만료되었거나 사용할 수 없는 항목입니다.");
  }

  const pinHash = pin ? hashPin(pin) : null;

  if (mode === "code") {
    const requestedTtlMs =
      ttlSeconds !== undefined && ttlSeconds !== null
        ? Math.min(ttlSeconds * 1000, LIMITS.SHARE_CODE_TTL_MS)
        : LIMITS.SHARE_CODE_TTL_MS;
    const expiresAt = computeExpiresAt(now, requestedTtlMs);

    let code = "";
    let codeHash = "";
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const candidate = generateSixDigitCode();
      const candidateHash = hashShareSecret("code", candidate);
      const collision = await findActiveShareByCodeHash(candidateHash, now);
      if (!collision) {
        code = candidate;
        codeHash = candidateHash;
        break;
      }
    }

    if (!code || !codeHash) {
      return fail(503, "CODE_GENERATION_FAILED", "공유 코드를 생성하지 못했습니다.");
    }

    const created = await createShare({
      itemId,
      mode: "code",
      codeHash,
      tokenHash: null,
      pinHash,
      maxDownloads: maxDownloads ?? null,
      expiresAt,
    });

    return ok({
      ...toShareSummaryDto(created),
      code,
    });
  }

  let linkTtlMs: number = LIMITS.SHARE_LINK_DEFAULT_TTL_MS;
  if (ttlSeconds !== undefined && ttlSeconds !== null) {
    const requestedMs = ttlSeconds * 1000;
    linkTtlMs = Math.min(
      Math.max(requestedMs, LIMITS.SHARE_LINK_MIN_TTL_MS),
      LIMITS.SHARE_LINK_MAX_TTL_MS,
    );
  }
  const expiresAt = computeExpiresAt(now, linkTtlMs);
  const token = generateShareToken();
  const tokenHash = hashShareSecret("token", token);

  const created = await createShare({
    itemId,
    mode: "link",
    codeHash: null,
    tokenHash,
    pinHash,
    maxDownloads: maxDownloads ?? null,
    expiresAt,
  });

  const normalizedBaseUrl = baseUrl.replace(/\/+$/, "");
  return ok({
    ...toShareSummaryDto(created),
    token,
    shareUrl: `${normalizedBaseUrl}/s/${token}`,
  });
}

/**
 * Lists active shares for an owned item.
 */
export async function listUserItemShares(
  ownerId: string,
  itemId: string,
): Promise<Result<ShareSummaryDto[], UsecaseError>> {
  if (!UUID_REGEX.test(itemId)) {
    return fail(400, "INVALID_ID", "유효하지 않은 항목 ID입니다.");
  }

  const item = await getOwnedItemById(itemId, ownerId);
  if (!item || item.status === "deleted") {
    return fail(404, "NOT_FOUND", "항목을 찾을 수 없습니다.");
  }

  const rows = await listSharesByItemId(itemId, new Date());
  return ok(rows.map(toShareSummaryDto));
}

/**
 * Revokes an active share owned by the authenticated user.
 */
export async function revokeUserShare(
  ownerId: string,
  shareId: string,
): Promise<Result<{ shareId: string }, UsecaseError>> {
  if (!UUID_REGEX.test(shareId)) {
    return fail(400, "INVALID_ID", "유효하지 않은 공유 ID입니다.");
  }

  const share = await getShareById(shareId);
  if (!share) {
    return fail(404, "NOT_FOUND", "공유를 찾을 수 없습니다.");
  }

  const item = await getOwnedItemById(share.itemId, ownerId);
  if (!item) {
    return fail(404, "NOT_FOUND", "공유를 찾을 수 없습니다.");
  }

  await revokeShareById(shareId, new Date());
  return ok({ shareId });
}

/**
 * Redeems a 6-digit share code, enforcing IP failure locks, PIN checks, and download limits.
 */
export async function redeemShareByCode(
  rawInput: unknown,
  clientIp: string,
): Promise<Result<RedeemedShareDto, UsecaseError>> {
  const lockKey = `share:redeem:lock:${clientIp}`;
  const lockState = await isFailureLocked(
    lockKey,
    LIMITS.SHARE_REDEEM_MAX_FAILURES_PER_IP,
  );
  if (lockState.locked) {
    return fail(
      429,
      "RATE_LIMITED",
      `오입력 횟수를 초과했습니다. ${lockState.retryAfterSeconds}초 후 다시 시도해 주세요.`,
    );
  }

  const parsed = redeemShareCodeSchema.safeParse(rawInput);
  if (!parsed.success) {
    return fail(400, "VALIDATION_ERROR", "유효한 6자리 공유 코드를 입력해 주세요.");
  }

  const normalized = normalizeShareCode(parsed.data.code);
  if (!normalized.ok) {
    return fail(400, "INVALID_SHARE_CODE", "6자리 영문/숫자 코드 형식이어야 합니다.");
  }

  const now = new Date();
  const codeHash = hashShareSecret("code", normalized.value);
  const share = await findActiveShareByCodeHash(codeHash, now);

  if (!share) {
    const updatedLock = await incrementFailureLock(
      lockKey,
      LIMITS.SHARE_REDEEM_MAX_FAILURES_PER_IP,
      LIMITS.SHARE_REDEEM_LOCK_WINDOW_SEC,
    );
    if (updatedLock.locked) {
      return fail(
        429,
        "RATE_LIMITED",
        `오입력 횟수를 초과했습니다. ${updatedLock.retryAfterSeconds}초 후 다시 시도해 주세요.`,
      );
    }
    return fail(404, "SHARE_NOT_FOUND", "유효하지 않거나 만료된 공유 코드입니다.");
  }

  if (
    share.maxDownloads !== null &&
    share.downloadCount >= share.maxDownloads
  ) {
    return fail(410, "SHARE_EXHAUSTED", "다운로드 가능 횟수가 모두 소진되었습니다.");
  }

  const item = await getItemById(share.itemId);
  if (!isItemActiveAndUnexpired(item, now)) {
    return fail(410, "ITEM_EXPIRED", "만료되었거나 삭제된 항목입니다.");
  }

  if (share.pinHash) {
    if (!parsed.data.pin) {
      return fail(401, "PIN_REQUIRED", "PIN 입력이 필요합니다.");
    }
    if (!verifyPin(parsed.data.pin, share.pinHash)) {
      await incrementShareFailedAttempts(share.id, now);
      await incrementFailureLock(
        lockKey,
        LIMITS.SHARE_REDEEM_MAX_FAILURES_PER_IP,
        LIMITS.SHARE_REDEEM_LOCK_WINDOW_SEC,
      );
      return fail(403, "INVALID_PIN", "PIN이 일치하지 않습니다.");
    }
  }

  const consumed = await consumeShareDownload(share.id, now);
  if (!consumed) {
    return fail(410, "SHARE_EXHAUSTED", "만료되었거나 다운로드 횟수가 소진되었습니다.");
  }

  const dto = await buildRedeemedDto(item, consumed);
  return ok(dto);
}

/**
 * Fetches non-consuming public metadata for a link share token.
 * Hides filename, MIME type, and size when PIN protection is enabled.
 */
export async function getPublicLinkShareMeta(
  token: string,
): Promise<PublicShareMetaDto> {
  const trimmed = token.trim();
  if (!trimmed) {
    return {
      status: "not_found",
      requiresPin: false,
      kind: null,
      fileName: null,
      mimeType: null,
      sizeBytes: null,
      isInlinePreview: false,
      expiresAt: null,
      remainingDownloads: null,
    };
  }

  const now = new Date();
  const tokenHash = hashShareSecret("token", trimmed);
  const share = await findShareByTokenHash(tokenHash);
  if (!share) {
    return {
      status: "not_found",
      requiresPin: false,
      kind: null,
      fileName: null,
      mimeType: null,
      sizeBytes: null,
      isInlinePreview: false,
      expiresAt: null,
      remainingDownloads: null,
    };
  }

  if (
    share.revokedAt !== null ||
    share.failedAttempts >= LIMITS.SHARE_CODE_MAX_FAILURES ||
    (share.maxDownloads !== null && share.downloadCount >= share.maxDownloads)
  ) {
    return {
      status: "revoked",
      requiresPin: false,
      kind: null,
      fileName: null,
      mimeType: null,
      sizeBytes: null,
      isInlinePreview: false,
      expiresAt: share.expiresAt ? share.expiresAt.toISOString() : null,
      remainingDownloads: 0,
    };
  }

  if (share.expiresAt && share.expiresAt.getTime() <= now.getTime()) {
    return {
      status: "expired",
      requiresPin: false,
      kind: null,
      fileName: null,
      mimeType: null,
      sizeBytes: null,
      isInlinePreview: false,
      expiresAt: share.expiresAt.toISOString(),
      remainingDownloads: null,
    };
  }

  const item = await getItemById(share.itemId);
  if (!item || item.status === "deleted") {
    return {
      status: "not_found",
      requiresPin: false,
      kind: null,
      fileName: null,
      mimeType: null,
      sizeBytes: null,
      isInlinePreview: false,
      expiresAt: null,
      remainingDownloads: null,
    };
  }

  if (
    item.status === "expired" ||
    (item.expiresAt && item.expiresAt.getTime() <= now.getTime())
  ) {
    return {
      status: "expired",
      requiresPin: false,
      kind: null,
      fileName: null,
      mimeType: null,
      sizeBytes: null,
      isInlinePreview: false,
      expiresAt: item.expiresAt ? item.expiresAt.toISOString() : null,
      remainingDownloads: null,
    };
  }

  if (item.status !== "active") {
    return {
      status: "not_found",
      requiresPin: false,
      kind: null,
      fileName: null,
      mimeType: null,
      sizeBytes: null,
      isInlinePreview: false,
      expiresAt: null,
      remainingDownloads: null,
    };
  }

  const requiresPin = Boolean(share.pinHash);
  const remainingDownloads =
    share.maxDownloads !== null
      ? Math.max(0, share.maxDownloads - share.downloadCount)
      : null;

  if (requiresPin) {
    return {
      status: "active",
      requiresPin: true,
      kind: null,
      fileName: null,
      mimeType: null,
      sizeBytes: null,
      isInlinePreview: false,
      expiresAt: share.expiresAt ? share.expiresAt.toISOString() : null,
      remainingDownloads,
    };
  }

  const mimeType = item.mimeType ?? (item.kind === "text" ? "text/plain" : "application/octet-stream");
  const sizeBytes = item.verifiedSize ?? item.declaredSize;
  return {
    status: "active",
    requiresPin: false,
    kind: item.kind,
    fileName: item.fileName ?? null,
    mimeType,
    sizeBytes,
    isInlinePreview: item.kind === "file" && isInlinePreviewMime(mimeType),
    expiresAt: share.expiresAt ? share.expiresAt.toISOString() : null,
    remainingDownloads,
  };
}

/**
 * Unlocks and consumes a public link share download/view.
 */
export async function accessPublicLinkShare(
  token: string,
  rawInput: unknown,
  clientIp: string,
): Promise<Result<RedeemedShareDto, UsecaseError>> {
  const lockKey = `share:link:lock:${clientIp}`;
  const lockState = await isFailureLocked(
    lockKey,
    LIMITS.SHARE_REDEEM_MAX_FAILURES_PER_IP,
  );
  if (lockState.locked) {
    return fail(
      429,
      "RATE_LIMITED",
      `오입력 횟수를 초과했습니다. ${lockState.retryAfterSeconds}초 후 다시 시도해 주세요.`,
    );
  }

  const parsed = accessLinkShareSchema.safeParse(rawInput ?? {});
  if (!parsed.success) {
    return fail(400, "VALIDATION_ERROR", "유효하지 않은 요청입니다.");
  }

  const trimmed = token.trim();
  if (!trimmed) {
    return fail(404, "SHARE_NOT_FOUND", "공유 링크를 찾을 수 없습니다.");
  }

  const now = new Date();
  const tokenHash = hashShareSecret("token", trimmed);
  const share = await findShareByTokenHash(tokenHash);
  if (!share) {
    return fail(404, "SHARE_NOT_FOUND", "공유 링크를 찾을 수 없습니다.");
  }

  if (
    share.revokedAt !== null ||
    share.failedAttempts >= LIMITS.SHARE_CODE_MAX_FAILURES
  ) {
    return fail(410, "SHARE_REVOKED", "만료되었거나 철회된 공유 링크입니다.");
  }

  if (share.expiresAt && share.expiresAt.getTime() <= now.getTime()) {
    return fail(410, "SHARE_EXPIRED", "만료된 공유 링크입니다.");
  }

  if (
    share.maxDownloads !== null &&
    share.downloadCount >= share.maxDownloads
  ) {
    return fail(410, "SHARE_EXHAUSTED", "다운로드 가능 횟수가 모두 소진되었습니다.");
  }

  const item = await getItemById(share.itemId);
  if (!isItemActiveAndUnexpired(item, now)) {
    return fail(410, "ITEM_EXPIRED", "만료되었거나 삭제된 항목입니다.");
  }

  if (share.pinHash) {
    if (!parsed.data.pin) {
      return fail(401, "PIN_REQUIRED", "PIN 입력이 필요합니다.");
    }
    if (!verifyPin(parsed.data.pin, share.pinHash)) {
      await incrementShareFailedAttempts(share.id, now);
      await incrementFailureLock(
        lockKey,
        LIMITS.SHARE_REDEEM_MAX_FAILURES_PER_IP,
        LIMITS.SHARE_REDEEM_LOCK_WINDOW_SEC,
      );
      return fail(403, "INVALID_PIN", "PIN이 일치하지 않습니다.");
    }
  }

  const consumed = await consumeShareDownload(share.id, now);
  if (!consumed) {
    return fail(410, "SHARE_EXHAUSTED", "만료되었거나 다운로드 횟수가 소진되었습니다.");
  }

  const dto = await buildRedeemedDto(item, consumed);
  return ok(dto);
}
