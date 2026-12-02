import "server-only";
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  UploadPartCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { sanitizeDownloadFilename } from "@/domain/limits";
import { getEnv } from "../config/env";

let s3ClientInstance: S3Client | null = null;

function getS3Client(): S3Client {
  if (!s3ClientInstance) {
    const env = getEnv();
    s3ClientInstance = new S3Client({
      endpoint: env.S3_ENDPOINT,
      region: env.S3_REGION,
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
      credentials: {
        accessKeyId: env.S3_ACCESS_KEY_ID,
        secretAccessKey: env.S3_SECRET_ACCESS_KEY,
      },
    });
  }
  return s3ClientInstance;
}

/**
 * Generates a presigned PUT URL for direct client-to-storage upload.
 */
export async function presignPutObject(params: {
  key: string;
  contentType: string;
  contentLength: number;
  expiresInSeconds?: number;
}): Promise<string> {
  const command = new PutObjectCommand({
    Bucket: getEnv().S3_BUCKET,
    Key: params.key,
    ContentType: params.contentType,
    ContentLength: params.contentLength,
  });

  return getSignedUrl(getS3Client(), command, {
    expiresIn: params.expiresInSeconds ?? 300,
  });
}

/**
 * Generates a presigned GET URL for downloading or previewing an object.
 */
export async function presignGetObject(params: {
  key: string;
  expiresInSeconds?: number;
  responseContentDisposition?: string;
}): Promise<string> {
  const command = new GetObjectCommand({
    Bucket: getEnv().S3_BUCKET,
    Key: params.key,
    ResponseContentDisposition: params.responseContentDisposition,
  });

  return getSignedUrl(getS3Client(), command, {
    expiresIn: params.expiresInSeconds ?? 300,
  });
}

function isNotFoundError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const err = error as {
    name?: string;
    Code?: string;
    $metadata?: { httpStatusCode?: number };
  };
  return (
    err.name === "NotFound" ||
    err.name === "NoSuchKey" ||
    err.Code === "NotFound" ||
    err.Code === "NoSuchKey" ||
    err.$metadata?.httpStatusCode === 404
  );
}

/**
 * Reads object metadata (content length and ETag) via HEAD request.
 * Returns null only when the object does not exist (404 / NotFound / NoSuchKey).
 */
export async function headObjectMetadata(key: string): Promise<{
  contentLength: number;
  etag: string | null;
} | null> {
  try {
    const res = await getS3Client().send(
      new HeadObjectCommand({
        Bucket: getEnv().S3_BUCKET,
        Key: key,
      }),
    );
    return {
      contentLength: res.ContentLength ?? 0,
      etag: res.ETag ?? null,
    };
  } catch (error: unknown) {
    if (isNotFoundError(error)) {
      return null;
    }
    throw error;
  }
}

/**
 * Deletes an object from storage (idempotent for missing objects).
 */
export async function deleteStoredObject(key: string): Promise<void> {
  try {
    await getS3Client().send(
      new DeleteObjectCommand({
        Bucket: getEnv().S3_BUCKET,
        Key: key,
      }),
    );
  } catch (error: unknown) {
    if (isNotFoundError(error)) {
      return;
    }
    throw error;
  }
}

/**
 * Verifies object storage bucket accessibility for health checks.
 */
export async function checkStorageHealth(): Promise<boolean> {
  await getS3Client().send(
    new HeadBucketCommand({
      Bucket: getEnv().S3_BUCKET,
    }),
  );
  return true;
}

/**
 * Initiates an S3 multipart upload and returns its uploadId.
 */
export async function createMultipartUpload(params: {
  key: string;
  contentType: string;
}): Promise<string> {
  const res = await getS3Client().send(
    new CreateMultipartUploadCommand({
      Bucket: getEnv().S3_BUCKET,
      Key: params.key,
      ContentType: params.contentType,
    }),
  );
  if (!res.UploadId) {
    throw new Error("Failed to initiate multipart upload");
  }
  return res.UploadId;
}

/**
 * Generates a presigned URL for uploading a single multipart chunk.
 */
export async function presignUploadPart(params: {
  key: string;
  uploadId: string;
  partNumber: number;
  expiresInSeconds?: number;
}): Promise<string> {
  const command = new UploadPartCommand({
    Bucket: getEnv().S3_BUCKET,
    Key: params.key,
    UploadId: params.uploadId,
    PartNumber: params.partNumber,
  });

  return getSignedUrl(getS3Client(), command, {
    expiresIn: params.expiresInSeconds ?? 3600,
  });
}

/**
 * Completes an S3 multipart upload with sorted part ETags.
 */
export async function completeMultipartUpload(params: {
  key: string;
  uploadId: string;
  parts: Array<{ partNumber: number; etag: string }>;
}): Promise<void> {
  const sortedParts = [...params.parts]
    .sort((a, b) => a.partNumber - b.partNumber)
    .map((part) => ({
      PartNumber: part.partNumber,
      ETag: part.etag,
    }));

  await getS3Client().send(
    new CompleteMultipartUploadCommand({
      Bucket: getEnv().S3_BUCKET,
      Key: params.key,
      UploadId: params.uploadId,
      MultipartUpload: {
        Parts: sortedParts,
      },
    }),
  );
}

/**
 * Aborts an S3 multipart upload and cleans up uploaded parts.
 */
export async function abortMultipartUpload(params: {
  key: string;
  uploadId: string;
}): Promise<void> {
  await getS3Client().send(
    new AbortMultipartUploadCommand({
      Bucket: getEnv().S3_BUCKET,
      Key: params.key,
      UploadId: params.uploadId,
    }),
  );
}

/**
 * Builds an RFC 5987-safe Content-Disposition header value.
 */
export function buildContentDisposition(
  fileName: string,
  inline: boolean,
): string {
  const safeName = sanitizeDownloadFilename(fileName);
  const asciiFallback = safeName.replace(/[^\x20-\x7e]/g, "_") || "download";
  const encoded = encodeURIComponent(safeName).replace(
    /['()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  const disposition = inline ? "inline" : "attachment";
  return `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}
