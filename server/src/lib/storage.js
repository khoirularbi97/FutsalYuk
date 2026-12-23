import crypto from 'node:crypto';
import {
  CreateBucketCommand, DeleteObjectCommand, GetObjectCommand, HeadBucketCommand, PutObjectCommand, S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

/**
 * Object storage S3-compatible: Neon Object Storage (default), Cloudflare R2, atau AWS S3.
 * Variabel S3_* diutamakan; kalau kosong dipakai nama standar AWS_* yang ditulis
 * `neon env pull` / dashboard Neon (AWS_ENDPOINT_URL_S3, AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY).
 */
const env = process.env;
const ENDPOINT = env.S3_ENDPOINT || env.AWS_ENDPOINT_URL_S3 || '';
const REGION = env.S3_REGION || env.AWS_REGION || 'auto';
const KEY_ID = env.S3_ACCESS_KEY_ID || env.AWS_ACCESS_KEY_ID || '';
const SECRET = env.S3_SECRET_ACCESS_KEY || env.AWS_SECRET_ACCESS_KEY || '';
export const BUCKET = env.S3_BUCKET || '';
const PUBLIC_URL = (env.S3_PUBLIC_URL || '').replace(/\/$/, '');

export const storageEnabled = Boolean(BUCKET && KEY_ID && SECRET);

const s3 = storageEnabled
  ? new S3Client({
      region: REGION,
      endpoint: ENDPOINT || undefined,
      // Neon Object Storage dan R2 memakai alamat path-style (endpoint/bucket/key).
      forcePathStyle: Boolean(ENDPOINT),
      credentials: { accessKeyId: KEY_ID, secretAccessKey: SECRET },
    })
  : null;

export const IMAGE_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

const newKey = (prefix, contentType) => `${prefix}/${crypto.randomUUID()}.${IMAGE_TYPES[contentType]}`;

/** Unggah lewat server (dipakai aplikasi): tidak perlu mengatur CORS di bucket. */
export async function putImage(prefix, contentType, body) {
  if (!IMAGE_TYPES[contentType]) return null;
  const key = newKey(prefix, contentType);
  await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: key, Body: body, ContentType: contentType, CacheControl: 'public, max-age=31536000, immutable' }));
  return key;
}

/** URL upload langsung dari browser (5 menit). Butuh aturan CORS di bucket. */
export async function presignUpload(prefix, contentType) {
  if (!IMAGE_TYPES[contentType]) return null;
  const key = newKey(prefix, contentType);
  const url = await getSignedUrl(s3, new PutObjectCommand({ Bucket: BUCKET, Key: key, ContentType: contentType }), { expiresIn: 300 });
  return { key, url };
}

/** URL baca foto: lewat domain publik bila ada, selain itu presigned GET 1 jam (bucket tetap privat). */
export async function photoUrl(key) {
  if (!storageEnabled) return null;
  if (PUBLIC_URL) return `${PUBLIC_URL}/${key}`;
  return getSignedUrl(s3, new GetObjectCommand({ Bucket: BUCKET, Key: key }), { expiresIn: 3600 });
}

export async function deleteObject(key) {
  if (!storageEnabled) return;
  await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }));
}

/** Pastikan bucket ada (buat bila belum), lalu uji tulis-baca-hapus. Dipakai `npm run storage:check`. */
export async function checkStorage() {
  if (!storageEnabled) throw new Error('Isi S3_BUCKET dan kredensial (S3_* atau AWS_*) dulu');
  try {
    await s3.send(new HeadBucketCommand({ Bucket: BUCKET }));
  } catch (err) {
    if (err?.$metadata?.httpStatusCode !== 404 && err?.name !== 'NotFound' && err?.name !== 'NoSuchBucket') throw err;
    await s3.send(new CreateBucketCommand({ Bucket: BUCKET }));
    console.log(`Bucket "${BUCKET}" dibuat.`);
  }
  const key = `healthcheck/${Date.now()}.txt`;
  await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: key, Body: 'ok', ContentType: 'text/plain' }));
  const url = await photoUrl(key);
  const res = await fetch(url);
  const text = await res.text();
  await deleteObject(key);
  if (text !== 'ok') throw new Error(`Baca ulang gagal (HTTP ${res.status})`);
  return { endpoint: ENDPOINT || 'AWS S3', bucket: BUCKET, readVia: PUBLIC_URL ? 'domain publik' : 'presigned URL' };
}

/* ===== Berkas privat (dokumen perizinan) ===== */
export const DOC_TYPES = { ...IMAGE_TYPES, 'application/pdf': 'pdf' };

export async function putPrivate(prefix, contentType, body) {
  const key = `${prefix}/${crypto.randomUUID()}.${DOC_TYPES[contentType]}`;
  await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: key, Body: body, ContentType: contentType, CacheControl: 'private, no-store' }));
  return key;
}

/** Selalu presigned GET singkat, tidak pernah lewat domain publik. */
export async function privateUrl(key, seconds = 300) {
  return getSignedUrl(s3, new GetObjectCommand({ Bucket: BUCKET, Key: key }), { expiresIn: seconds });
}
