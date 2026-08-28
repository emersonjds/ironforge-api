import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  type S3ClientConfig,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { formatUrl } from '@aws-sdk/core/util';
import { SignatureV4MultiRegion } from '@aws-sdk/signature-v4-multi-region';
import { getEndpointFromInstructions } from '@smithy/core/endpoints';
import { HttpRequest } from '@smithy/core/protocols';
import type { FinalizeRequestMiddleware } from '@smithy/types';
import type { Env } from '../config/env.js';

export type StoredObject = {
  sizeBytes: number;
  contentType: string | null;
};

export type Storage = {
  presignPut(
    key: string,
    contentType: string,
    contentLength: number,
    expiresInSeconds: number,
  ): Promise<string>;
  /**
   * `download` forces the response headers so a browser can never render an
   * uploaded file inline with a type the athlete's client chose; it is
   * optional only so tooling that just needs a byte-for-byte round trip
   * (`scripts/check-storage.ts`) is not forced to supply it.
   */
  presignGet(
    key: string,
    expiresInSeconds: number,
    download?: { contentType: string; fileName: string },
  ): Promise<string>;
  objectSize(key: string): Promise<number | null>;
  headObject(key: string): Promise<StoredObject | null>;
};

/**
 * `getSignedUrl` from `@aws-sdk/s3-request-presigner` unconditionally treats
 * `content-type` as unsignable (see S3RequestPresigner.prepareRequest), so a
 * presigned PUT built with it never actually constrains the type the client
 * uploads with — only `content-length` ends up in `X-Amz-SignedHeaders`.
 * There is no public option to override that. This mirrors what
 * `getSignedUrl` does internally (intercept the client's own middleware
 * stack right before it would sign the request) but signs with the generic
 * `SignatureV4MultiRegion` instead, which has no such S3-specific
 * exclusion — so `content-type` ends up in the signature, and MinIO/S3
 * reject a PUT whose Content-Type header does not match what was signed.
 */
async function presignPutWithContentType(
  client: S3Client,
  command: PutObjectCommand,
  expiresInSeconds: number,
): Promise<string> {
  const endpoint = await getEndpointFromInstructions(command.input, command.constructor, client.config);
  const authScheme = endpoint.properties?.authSchemes?.[0] as
    | { signingName?: string; signingRegion?: string }
    | undefined;

  const signer = new SignatureV4MultiRegion({
    ...client.config,
    signingName: authScheme?.signingName,
    region: async () => authScheme?.signingRegion,
  });

  let presignedUrl: URL | undefined;

  const signingMiddleware =
    () =>
    async (args: { request: unknown }): Promise<{ response: unknown; output: unknown }> => {
      const { request } = args;

      if (!HttpRequest.isInstance(request)) {
        throw new Error('Request to be presigned is not a valid HTTP request.');
      }

      delete request.headers['amz-sdk-invocation-id'];
      delete request.headers['amz-sdk-request'];
      delete request.headers['x-amz-user-agent'];
      request.headers['x-amz-content-sha256'] = 'UNSIGNED-PAYLOAD';

      const expectedHost = `${request.hostname}${request.port != null ? `:${request.port}` : ''}`;

      if (!request.headers.host || (request.headers.host === request.hostname && request.port != null)) {
        request.headers.host = expectedHost;
      }

      presignedUrl = await signer.presign(request, {
        expiresIn: expiresInSeconds,
        signingRegion: authScheme?.signingRegion,
      });

      return { response: {}, output: { $metadata: { httpStatusCode: 200 } } };
    };

  const stack = client.middlewareStack.clone();
  stack.addRelativeTo(signingMiddleware, {
    name: 'presignInterceptMiddleware',
    relation: 'before',
    toMiddleware: 'awsAuthMiddleware',
    override: true,
  });

  const handler = command.resolveMiddleware(stack, client.config, {});

  await handler({ input: command.input });

  if (!presignedUrl) {
    throw new Error('Failed to build a presigned url for the upload.');
  }

  return formatUrl(presignedUrl);
}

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
    credentials: {
      accessKeyId: env.STORAGE_ACCESS_KEY,
      secretAccessKey: env.STORAGE_SECRET_KEY,
    },
  };
}

export function createStorage(env: Env): Storage | null {
  const config = resolveStorageClientConfig(env);

  if (!config) {
    return null;
  }

  const client = new S3Client(config);
  const bucket = env.STORAGE_BUCKET;

  async function headObject(key: string): Promise<StoredObject | null> {
    try {
      const head = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));

      if (head.ContentLength == null) {
        return null;
      }

      return { sizeBytes: head.ContentLength, contentType: head.ContentType ?? null };
    } catch {
      return null;
    }
  }

  return {
    presignPut(key, contentType, contentLength, expiresInSeconds) {
      return presignPutWithContentType(
        client,
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          ContentType: contentType,
          ContentLength: contentLength,
        }),
        expiresInSeconds,
      );
    },

    presignGet(key, expiresInSeconds, download) {
      return getSignedUrl(
        client,
        new GetObjectCommand({
          Bucket: bucket,
          Key: key,
          ResponseContentType: download?.contentType,
          ResponseContentDisposition: download
            ? `attachment; filename="${download.fileName}"`
            : undefined,
        }),
        { expiresIn: expiresInSeconds },
      );
    },

    async objectSize(key) {
      const object = await headObject(key);

      return object?.sizeBytes ?? null;
    },

    headObject,
  };
}
