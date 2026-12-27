import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env';
import { hmac, safeEqual } from '../lib/crypto';

export interface ObjectStorage {
  put(key: string, body: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
  signedUrl(key: string): Promise<string>;
}

const KEY = /^[a-f0-9-]{36}\.jpg$/;

class LocalStorage implements ObjectStorage {
  private file(key: string) {
    if (!KEY.test(key)) throw new Error('Invalid storage key');
    return path.resolve(env.LOCAL_STORAGE_DIR, key);
  }
  async put(key: string, body: Buffer) {
    await mkdir(path.resolve(env.LOCAL_STORAGE_DIR), { recursive: true });
    await writeFile(this.file(key), body);
  }
  get = (key: string) => readFile(this.file(key));
  remove = (key: string) => rm(this.file(key), { force: true });
  async signedUrl(key: string) {
    // Expiry is rounded to the window so repeated reads of one page produce a cacheable URL.
    const w = env.SIGNED_URL_TTL_SECONDS;
    const exp = (Math.floor(Date.now() / 1000 / w) + 2) * w;
    return `/api/v1/files/${key}?exp=${exp}&sig=${hmac(env.FILE_SIGNING_SECRET, `${key}:${exp}`)}`;
  }
}

export function verifyLocalSignature(key: string, exp: string, sig: string) {
  if (!KEY.test(key) || !/^\d{10}$/.test(exp) || Number(exp) * 1000 < Date.now()) return false;
  return safeEqual(sig, hmac(env.FILE_SIGNING_SECRET, `${key}:${exp}`));
}

class S3Storage implements ObjectStorage {
  private client = new S3Client({
    region: env.S3_REGION,
    endpoint: env.S3_ENDPOINT,
    forcePathStyle: env.S3_FORCE_PATH_STYLE,
    ...(env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY
      ? { credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY } }
      : {}),
  });
  private at = (key: string) => ({ Bucket: env.S3_BUCKET!, Key: `photos/${key}` });
  async put(key: string, body: Buffer) {
    await this.client.send(new PutObjectCommand({ ...this.at(key), Body: body, ContentType: 'image/jpeg' }));
  }
  async get(key: string) {
    const r = await this.client.send(new GetObjectCommand(this.at(key)));
    return Buffer.from(await r.Body!.transformToByteArray());
  }
  async remove(key: string) {
    await this.client.send(new DeleteObjectCommand(this.at(key)));
  }
  signedUrl = (key: string) =>
    getSignedUrl(this.client, new GetObjectCommand(this.at(key)), { expiresIn: env.SIGNED_URL_TTL_SECONDS });
}

export const storage: ObjectStorage = env.STORAGE_DRIVER === 's3' ? new S3Storage() : new LocalStorage();
