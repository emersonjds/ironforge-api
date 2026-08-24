import { loadEnv } from '../src/shared/config/env.js';
import { createStorage } from '../src/shared/storage/s3.js';

const storage = createStorage(loadEnv());

if (!storage) {
  console.log('storage not configured');
  process.exit(1);
}

const key = `checks/storage-${Date.now()}.mp4`;
const payload = Buffer.from('fake video bytes for the storage round trip');

const uploadUrl = await storage.presignPut(key, 'video/mp4', 300);
const put = await fetch(uploadUrl, {
  method: 'PUT',
  headers: { 'content-type': 'video/mp4' },
  body: payload,
});

console.log('PUT', put.status);
console.log('exists before download:', await storage.objectExists(key));

const downloadUrl = await storage.presignGet(key, 300);
const get = await fetch(downloadUrl);
const body = Buffer.from(await get.arrayBuffer());

console.log('GET', get.status, 'bytes match:', body.equals(payload));
console.log('missing key reports absent:', !(await storage.objectExists('checks/does-not-exist')));
