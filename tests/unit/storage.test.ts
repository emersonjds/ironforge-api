import { describe, expect, it } from 'vitest';
import { loadEnv } from '../../src/shared/config/env.js';
import { createStorage, resolveStorageClientConfig } from '../../src/shared/storage/s3.js';
import { TEST_ENV } from '../helpers/env.js';

function envWith(overrides: Partial<NodeJS.ProcessEnv>) {
  return loadEnv({ ...TEST_ENV, ...overrides } as NodeJS.ProcessEnv);
}

describe('resolveStorageClientConfig', () => {
  it('returns null when credentials are missing, whatever the provider', () => {
    expect(resolveStorageClientConfig(envWith({ STORAGE_ENDPOINT: 'http://localhost:9000' }))).toBeNull();
  });

  it('uses path-style and keeps the endpoint for MinIO / self-hosted setups', () => {
    const config = resolveStorageClientConfig(
      envWith({
        STORAGE_ENDPOINT: 'http://localhost:9000',
        STORAGE_ACCESS_KEY: 'key',
        STORAGE_SECRET_KEY: 'secret',
      }),
    );

    expect(config).toMatchObject({ endpoint: 'http://localhost:9000', forcePathStyle: true });
  });

  it('omits the endpoint and disables path-style for AWS S3', () => {
    const config = resolveStorageClientConfig(
      envWith({ STORAGE_ACCESS_KEY: 'key', STORAGE_SECRET_KEY: 'secret' }),
    );

    expect(config).toMatchObject({ endpoint: undefined, forcePathStyle: false });
  });

  it('uses path-style for Cloudflare R2, driven by its endpoint being set', () => {
    const config = resolveStorageClientConfig(
      envWith({
        STORAGE_ENDPOINT: 'https://account-id.r2.cloudflarestorage.com',
        STORAGE_ACCESS_KEY: 'key',
        STORAGE_SECRET_KEY: 'secret',
      }),
    );

    expect(config).toMatchObject({
      endpoint: 'https://account-id.r2.cloudflarestorage.com',
      forcePathStyle: true,
    });
  });

  it('lets STORAGE_FORCE_PATH_STYLE override the endpoint-based default', () => {
    const config = resolveStorageClientConfig(
      envWith({
        STORAGE_ENDPOINT: 'http://localhost:9000',
        STORAGE_ACCESS_KEY: 'key',
        STORAGE_SECRET_KEY: 'secret',
        STORAGE_FORCE_PATH_STYLE: 'false',
      }),
    );

    expect(config).toMatchObject({ forcePathStyle: false });
  });
});

describe('createStorage', () => {
  it('signs an upload url without a checksum the uploading client never computed', async () => {
    const storage = createStorage(
      envWith({
        STORAGE_ENDPOINT: 'http://localhost:9000',
        STORAGE_ACCESS_KEY: 'key',
        STORAGE_SECRET_KEY: 'secret',
      }),
    );

    const uploadUrl = await storage?.presignPut('videos/squat.mp4', 'video/mp4', 23, 60);

    expect(uploadUrl).toContain('X-Amz-Signature');
    expect(uploadUrl).not.toContain('checksum');
  });
});
