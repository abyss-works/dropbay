import "server-only";
import { randomUUID } from "node:crypto";
import {
  LIMITS,
  computeExpiresAt,
  getUtf8ByteLength,
  sanitizeDownloadFilename,
  validateUploadCandidate,
} from "@/domain/limits";
import { err, ok, type Result } from "@/domain/result";
import {
  anonCompleteUploadSchema,
  anonPresignUploadSchema,
  anonTextDropSchema,
} from "@/domain/schemas";
import { checkFixedWindowRateLimit } from "../cache/valkey";
import {
  confirmAnonUpload,
  createAnonActiveTextItem,
  createAnonPendingFileItem,
  getItemById,
  markItemCleaned,
} from "../data/items";
import { createShare, findActiveShareByCodeHash } from "../data/shares";
import {
  generateSixDigitCode,
  hashShareSecret,
  verifySignedToken,
} from "../security/crypto";
import { verifyTurnstileToken } from "../security/turnstile";
import {
  deleteStoredObject,
  headObjectMetadata,
  presignPutObject,
} from "../storage/objectStorage";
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

async function generateUniqueShareCode(
  now: Date,
): Promise<{ code: string; codeHash: string } | null> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = generateSixDigitCode();
    const codeHash = hashShareSecret("code", code);
    const existing = await findActiveShareByCodeHash(codeHash, now);
    if (!existing) {
      return { code, codeHash };
    }
  }
  return null;
}

export type AnonDropResult = {
  itemId: string;
  code: string;
  expiresAt: string;
};

/**
 * Creates an anonymous temporary text drop (max 20KB, 10-minute TTL) and returns a 6-digit share code.
 */
export async function createAnonTextDrop(
  rawInput: unknown,
  clientIp: string,
): Promise<Result<AnonDropResult, UsecaseError>> {
  const rate = await checkFixedWindowRateLimit(
    `anon:drop:${clientIp}`,
    LIMITS.ANON_RATE_LIMIT_MAX,
    LIMITS.ANON_RATE_LIMIT_WINDOW_SEC,
  );
  if (!rate.allowed) {
    return fail(
      429,
      "RATE_LIMITED",
      `요청이 너무 많습니다. ${rate.resetSeconds}초 후 다시 시도해 주세요.`,
    );
  }

  const parsed = anonTextDropSchema.safeParse(rawInput);
  if (!parsed.success) {
    return fail(400, "VALIDATION_ERROR", "유효하지 않은 텍스트 입력입니다.");
  }

  const turnstile = await verifyTurnstileToken(
    parsed.data.turnstileToken,
    clientIp,
  );
  if (!turnstile.ok) {
    return fail(403, "TURNSTILE_FAILED", "봇 검증에 실패했습니다.");
  }

  const sizeBytes = getUtf8ByteLength(parsed.data.textBody);
  const candidate = validateUploadCandidate({
    authenticated: false,
    kind: "text",
    sizeBytes,
  });
  if (!candidate.ok) {
    return fail(
      400,
      "SIZE_LIMIT_EXCEEDED",
      "비로그인 텍스트는 1B 이상 20KB 이하만 전송할 수 있습니다.",
    );
  }

  const now = new Date();
  const expiresAt =
    computeExpiresAt(now, LIMITS.ANON_TTL_MS) ??
    new Date(now.getTime() + LIMITS.ANON_TTL_MS);

  const generated = await generateUniqueShareCode(now);
  if (!generated) {
    return fail(503, "CODE_GENERATION_FAILED", "공유 코드를 생성하지 못했습니다.");
  }

  const item = await createAnonActiveTextItem({
    textBody: parsed.data.textBody,
    declaredSize: sizeBytes,
    expiresAt,
  });

  await createShare({
    itemId: item.id,
    mode: "code",
    codeHash: generated.codeHash,
    tokenHash: null,
    pinHash: null,
    maxDownloads: 1,
    expiresAt,
  });

  return ok({
    itemId: item.id,
    code: generated.code,
    expiresAt: expiresAt.toISOString(),
  });
}

export type AnonPresignResult = {
  itemId: string;
  uploadUrl: string;
  uploadToken: string;
  expiresAt: string;
};

/**
 * Reserves an anonymous temporary file drop (max 20MB, 10-minute TTL) and issues a presigned PUT URL.
 */
export async function presignAnonFileDrop(
  rawInput: unknown,
  clientIp: string,
): Promise<Result<AnonPresignResult, UsecaseError>> {
  const rate = await checkFixedWindowRateLimit(
    `anon:drop:${clientIp}`,
    LIMITS.ANON_RATE_LIMIT_MAX,
    LIMITS.ANON_RATE_LIMIT_WINDOW_SEC,
  );
  if (!rate.allowed) {
    return fail(
      429,
      "RATE_LIMITED",
      `요청이 너무 많습니다. ${rate.resetSeconds}초 후 다시 시도해 주세요.`,
    );
  }

  const parsed = anonPresignUploadSchema.safeParse(rawInput);
  if (!parsed.success) {
    return fail(400, "VALIDATION_ERROR", "유효하지 않은 파일 업로드 요청입니다.");
  }

  const turnstile = await verifyTurnstileToken(
    parsed.data.turnstileToken,
    clientIp,
  );
  if (!turnstile.ok) {
    return fail(403, "TURNSTILE_FAILED", "봇 검증에 실패했습니다.");
  }

  const { fileName, mimeType, declaredSize } = parsed.data;
  const candidate = validateUploadCandidate({
    authenticated: false,
    kind: "file",
    sizeBytes: declaredSize,
  });
  if (!candidate.ok) {
    return fail(
      400,
      "SIZE_LIMIT_EXCEEDED",
      "비로그인 파일은 최대 20MB까지 전송할 수 있습니다.",
    );
  }

  const itemId = randomUUID();
  const safeName = sanitizeDownloadFilename(fileName);
  const objectKey = `anon/${itemId}`;
  const now = new Date();
  const expiresAt =
    computeExpiresAt(now, LIMITS.ANON_TTL_MS) ??
    new Date(now.getTime() + LIMITS.ANON_TTL_MS);

  await createAnonPendingFileItem({
    id: itemId,
    fileName: safeName,
    mimeType,
    declaredSize,
    objectKey,
    expiresAt,
  });

  try {
    const uploadUrl = await presignPutObject({
      key: objectKey,
      contentType: mimeType,
      contentLength: declaredSize,
      expiresInSeconds: 300,
    });
    const uploadToken = hashShareSecret("upload", itemId);
    return ok({
      itemId,
      uploadUrl,
      uploadToken,
      expiresAt: expiresAt.toISOString(),
    });
  } catch (error) {
    await markItemCleaned(itemId, "deleted").catch(() => undefined);
    throw error;
  }
}

/**
 * Verifies an anonymous file upload via uploadToken and HEAD metadata, then issues a 6-digit share code.
 */
export async function completeAnonFileDrop(
  itemId: string,
  rawInput: unknown,
  _clientIp: string,
): Promise<Result<AnonDropResult, UsecaseError>> {
  if (!UUID_REGEX.test(itemId)) {
    return fail(400, "INVALID_ID", "유효하지 않은 항목 ID입니다.");
  }

  const parsed = anonCompleteUploadSchema.safeParse(rawInput);
  if (!parsed.success) {
    return fail(400, "VALIDATION_ERROR", "유효하지 않은 업로드 완료 요청입니다.");
  }

  if (!verifySignedToken("upload", itemId, parsed.data.uploadToken)) {
    return fail(403, "INVALID_UPLOAD_TOKEN", "업로드 토큰이 유효하지 않습니다.");
  }

  const item = await getItemById(itemId);
  if (
    !item ||
    item.ownerId !== null ||
    item.kind !== "file" ||
    item.status !== "pending" ||
    !item.objectKey
  ) {
    return fail(404, "NOT_FOUND", "대기 중인 임시 업로드 항목을 찾을 수 없습니다.");
  }

  const now = new Date();
  if (item.expiresAt && item.expiresAt.getTime() <= now.getTime()) {
    await deleteStoredObject(item.objectKey).catch(() => undefined);
    await markItemCleaned(itemId, "expired").catch(() => undefined);
    return fail(410, "EXPIRED", "만료된 임시 업로드 항목입니다.");
  }

  const head = await headObjectMetadata(item.objectKey);
  if (
    !head ||
    head.contentLength !== item.declaredSize ||
    head.contentLength > LIMITS.ANON_FILE_MAX_BYTES
  ) {
    await deleteStoredObject(item.objectKey).catch(() => undefined);
    await markItemCleaned(itemId, "deleted").catch(() => undefined);
    return fail(
      409,
      "UPLOAD_VERIFICATION_FAILED",
      "업로드된 파일 크기가 선언된 크기와 일치하지 않습니다.",
    );
  }

  const generated = await generateUniqueShareCode(now);
  if (!generated) {
    return fail(503, "CODE_GENERATION_FAILED", "공유 코드를 생성하지 못했습니다.");
  }

  const confirmed = await confirmAnonUpload(itemId, head.contentLength);
  if (!confirmed) {
    return fail(404, "NOT_FOUND", "대기 중인 임시 업로드 항목을 찾을 수 없습니다.");
  }

  const expiresAt =
    confirmed.expiresAt ?? new Date(now.getTime() + LIMITS.SHARE_CODE_TTL_MS);

  await createShare({
    itemId: confirmed.id,
    mode: "code",
    codeHash: generated.codeHash,
    tokenHash: null,
    pinHash: null,
    maxDownloads: 1,
    expiresAt,
  });

  return ok({
    itemId: confirmed.id,
    code: generated.code,
    expiresAt: expiresAt.toISOString(),
  });
}
