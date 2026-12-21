import crypto from 'node:crypto';
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

/**
 * Object storage S3-compatible: Neon Object Storage, Cloudflare R2 atau AWS S3.
 * Cukup ganti S3_ENDPOINT dan kredensialnya, kode tetap sama.
 */
const { S3_ENDPOINT, S3_REGION = 'auto', S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_PUBLIC_URL } = process.env;

export const storageEnabled = Boolean(S3_BUCKET && S3_ACCESS_KEY_ID && S3_SECRET_ACCESS_KEY);

const s3 = storageEnabled
  ? new S3Client({
      region: S3_REGION,
      endpoint: S3_ENDPOINT || undefined,
      forcePathStyle: Boolean(S3_ENDPOINT),
      credentials: { accessKeyId: S3_ACCESS_KEY_ID, secretAccessKey: S3_SECRET_ACCESS_KEY },
    })
  : null;

const TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** URL upload sementara (5 menit) supaya browser mengunggah langsung ke bucket, bukan lewat server. */
export async function presignUpload(prefix, contentType) {
  const ext = TYPES[contentType];
  if (!ext) return null;
  const key = `${prefix}/${crypto.randomUUID()}.${ext}`;
  const url = await getSignedUrl(s3, new PutObjectCommand({ Bucket: S3_BUCKET, Key: key, ContentType: contentType }), { expiresIn: 300 });
  return { key, url };
}

/** URL baca foto: lewat domain publik bila ada, selain itu presigned GET 1 jam. */
export async function photoUrl(key) {
  if (!storageEnabled) return null;
  if (S3_PUBLIC_URL) return `${S3_PUBLIC_URL.replace(/\/$/, '')}/${key}`;
  return getSignedUrl(s3, new GetObjectCommand({ Bucket: S3_BUCKET, Key: key }), { expiresIn: 3600 });
}
