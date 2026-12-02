import "server-only";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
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
 * Deletes an object from storage (idempotent).
 */
export async function deleteStoredObject(key: string): Promise<void> {
  await getS3Client().send(
    new DeleteObjectCommand({
      Bucket: getEnv().S3_BUCKET,
      Key: key,
    }),
  );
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
