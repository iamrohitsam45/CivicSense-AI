import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import type { PhotoDto } from '@civicsense/shared-types';
import { Attachment, type AttachmentDoc } from '../db/models';
import { sha256 } from '../lib/crypto';
import { AppError, notFound } from '../lib/errors';
import { imageFingerprint } from '../ai/embeddings';
import { storage } from './index';

const MAX_DIMENSION = 2048;
const MAX_PIXELS = 50_000_000;
const ALLOWED = new Set(['jpeg', 'png', 'webp']);

/**
 * The uploaded bytes are never stored. They are decoded and re-encoded, which proves the file really is an
 * image, drops EXIF (including GPS and device data) and discards anything appended to the file.
 */
export async function sanitizeImage(input: Buffer) {
  try {
    const img = sharp(input, { limitInputPixels: MAX_PIXELS, failOn: 'error' });
    const meta = await img.metadata();
    if (!meta.format || !ALLOWED.has(meta.format)) throw new Error('unsupported');
    return await img
      .rotate()
      .resize({ width: MAX_DIMENSION, height: MAX_DIMENSION, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#fff' })
      .toColourspace('srgb')
      .jpeg({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
  } catch {
    throw new AppError(415, 'INVALID_IMAGE', 'Upload a valid JPEG, PNG or WebP image');
  }
}

export async function storeImage(ownerId: string, input: Buffer): Promise<AttachmentDoc> {
  const { data, info } = await sanitizeImage(input);
  const key = `${randomUUID()}.jpg`;
  await storage.put(key, data);
  return Attachment.create({
    owner: ownerId,
    key,
    width: info.width,
    height: info.height,
    bytes: data.length,
    sha256: sha256(data),
    fingerprint: await imageFingerprint(data),
  });
}

export const toPhotoDto = async (a: Pick<AttachmentDoc, '_id' | 'key' | 'width' | 'height'>): Promise<PhotoDto> => ({
  id: String(a._id),
  url: await storage.signedUrl(a.key),
  width: a.width,
  height: a.height,
});

/** Only the uploader may attach a photo, and a photo belongs to at most one complaint. */
export async function claimPhotos(ownerId: string, ids: string[], complaintId: string) {
  if (!ids.length) return;
  const unique = [...new Set(ids)];
  const found = await Attachment.countDocuments({ _id: { $in: unique }, owner: ownerId, complaint: { $in: [null, complaintId] } });
  if (found !== unique.length) throw notFound('Photo');
  await Attachment.updateMany({ _id: { $in: unique }, owner: ownerId }, { $set: { complaint: complaintId } });
}
