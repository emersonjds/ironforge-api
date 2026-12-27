import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  type S3ClientConfig,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { Env } from '../config/env.js';

export type Storage = {
  presignPut(
    key: string,
    contentType: string,
    contentLength: number,
    expiresInSeconds: number,
  ): Promise<string>;
  presignGet(key: string, expiresInSeconds: number): Promise<string>;
  objectSize(key: string): Promise<number | null>;
};

/**
 * STORAGE_ENDPOINT presence is what tells the client apart: unset means
 * AWS S3 (resolve the regional endpoint, virtual-hosted style); set means a
 * self-hosted or S3-compatible endpoint (MinIO, Cloudflare R2), which needs
 * path-style requests unless STORAGE_FORCE_PATH_STYLE overrides it.
 */
export function resolveStorageClientConfig(env: Env): S3ClientConfig | null {
  if (!env.STORAGE_ACCESS_KEY || !env.STORAGE_SECRET_KEY) {
    return null;
  }

  return {
    endpoint: env.STORAGE_ENDPOINT,
    region: env.STORAGE_REGION,
    forcePathStyle: env.STORAGE_FORCE_PATH_STYLE ?? Boolean(env.STORAGE_ENDPOINT),
    // The SDK default signs the checksum of an empty body into presigned PUT urls.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    credentials: {
      accessKeyId: env.STORAGE_ACCESS_KEY,
      secretAccessKey: env.STORAGE_SECRET_KEY,
    },
  };
}

const HEAD_TIMEOUT_MS = 5000;

export function createStorage(env: Env): Storage | null {
  const config = resolveStorageClientConfig(env);

  if (!config) {
    return null;
  }

  const client = new S3Client(config);
  const bucket = env.STORAGE_BUCKET;

  return {
    presignPut(key, contentType, contentLength, expiresInSeconds) {
      return getSignedUrl(
        client,
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          ContentType: contentType,
          ContentLength: contentLength,
        }),
        // Without this the signature omits content-type, and MinIO and S3
        // reject a PUT whose header does not match what was signed.
        { expiresIn: expiresInSeconds, signableHeaders: new Set(['content-type']) },
      );
    },

    presignGet(key, expiresInSeconds) {
      return getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: key }), {
        expiresIn: expiresInSeconds,
      });
    },

    async objectSize(key) {
      try {
        const head = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }), {
          abortSignal: AbortSignal.timeout(HEAD_TIMEOUT_MS),
        });

        return head.ContentLength ?? null;
      } catch {
        return null;
      }
    },
  };
}
