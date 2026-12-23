import crypto from 'node:crypto';
import { HttpError } from './util.js';
import { DOC_TYPES, deleteObject, privateUrl, putPrivate, storageEnabled } from './storage.js';

/** Dokumen perizinan mitra. required = wajib sebelum diajukan; badge = syarat lencana "Terverifikasi". */
export const DOC_KINDS = {
  ktp:        { label: 'KTP penanggung jawab', required: true },
  bank:       { label: 'Foto buku tabungan / mutasi rekening', required: true },
  nib:        { label: 'NIB (OSS)', required: false, badge: true },
  hak_tempat: { label: 'Bukti hak tempat (sertifikat / surat sewa)', required: false, badge: true },
  selfie_ktp: { label: 'Foto pemilik memegang KTP', required: false },
};
/** Berkas identitas dihapus otomatis sekian hari setelah keputusan akhir. */
export const PURGE_KINDS = ['ktp', 'selfie_ktp'];
export const PURGE_DAYS = 30;

/** Cek isi berkas, bukan hanya Content-Type dari klien. */
export function sniff(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (buf.toString('latin1', 0, 5) === '%PDF-') return 'application/pdf';
  return null;
}

/** Simpan berkas: bucket privat bila tersedia, selain itu di database. */
export async function storeDoc(venueId, kind, buf) {
  const type = sniff(buf);
  if (!type || !DOC_TYPES[type]) throw new HttpError(400, 'Berkas harus JPG, PNG, WebP, atau PDF');
  if (storageEnabled) return { type, key: await putPrivate(`private/venues/${venueId}/docs/${kind}`, type, buf), data: null };
  return { type, key: null, data: buf };
}

export async function dropFile(doc) {
  if (doc?.file_key) await deleteObject(doc.file_key).catch((e) => console.error('Hapus berkas gagal', e.message));
}

/* Tautan baca sementara untuk berkas di database: HMAC(id.exp), berlaku 5 menit. */
const secret = () => process.env.JWT_SECRET || 'dev-secret';
const sign = (id, exp) => crypto.createHmac('sha256', secret()).update(`doc:${id}.${exp}`).digest('base64url');
export function verifyDocLink(id, exp, sig) {
  if (!/^\d+$/.test(String(exp)) || Number(exp) < Date.now() / 1000 || typeof sig !== 'string') return false;
  const good = Buffer.from(sign(id, exp));
  const got = Buffer.from(sig);
  return good.length === got.length && crypto.timingSafeEqual(good, got);
}
export async function docUrl(doc, apiBase) {
  if (doc.purged_at || (!doc.file_key && !doc.file_data_present)) return null;
  if (doc.file_key) return privateUrl(doc.file_key);
  const exp = Math.floor(Date.now() / 1000) + 300;
  return `${apiBase}/public/docs/${doc.id}?exp=${exp}&sig=${sign(doc.id, exp)}`;
}
export const apiBase = (req) => (process.env.PUBLIC_API_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');

/** Kolom aman untuk dikirim ke klien (tanpa isi berkas). */
export const DOC_COLS = `id, venue_id, kind, content_type, file_name, size, status, note, uploaded_at, reviewed_at, purged_at,
  (file_key IS NOT NULL OR file_data IS NOT NULL) AS file_data_present, file_key`;
export const publicDoc = ({ file_key: _k, file_data_present: _p, ...d }) => ({ ...d, label: DOC_KINDS[d.kind]?.label });

export const maskAccount = (no) => (no ? `•••• ${String(no).slice(-4)}` : null);

export async function logEvent(db, venueId, actorId, action, note = null) {
  await db.query(`INSERT INTO venue_events (venue_id, actor_id, action, note) VALUES ($1,$2,$3,$4)`, [venueId, actorId, action, note]);
}

/** Lencana "Terverifikasi": venue aktif dan semua dokumen badge diterima. */
export async function refreshBadge(db, venueId) {
  const need = Object.entries(DOC_KINDS).filter(([, k]) => k.badge).map(([k]) => k);
  await db.query(
    `UPDATE venues v SET verified = (v.status = 'aktif' AND
       (SELECT count(*) FROM venue_documents d WHERE d.venue_id = v.id AND d.kind = ANY($2) AND d.status = 'diterima') = cardinality($2::text[]))
      WHERE v.id = $1`, [venueId, need]);
}

/** Kelengkapan sebelum diajukan / disetujui. Mengembalikan daftar kekurangan (kosong = lengkap). */
export async function checklist(db, venue, { forApproval = false } = {}) {
  const missing = [];
  const { rows: docs } = await db.query(`SELECT kind, status, (file_key IS NOT NULL OR file_data IS NOT NULL OR purged_at IS NOT NULL) AS has FROM venue_documents WHERE venue_id = $1`, [venue.id]);
  const by = Object.fromEntries(docs.map((d) => [d.kind, d]));
  for (const [kind, k] of Object.entries(DOC_KINDS)) {
    if (!k.required) continue;
    const d = by[kind];
    if (!d || !d.has) missing.push(`Unggah ${k.label}`);
    else if (d.status === 'ditolak') missing.push(`Perbaiki ${k.label}`);
    else if (forApproval && d.status !== 'diterima') missing.push(`${k.label} belum diperiksa`);
  }
  const { rows: bank } = await db.query(`SELECT 1 FROM venue_bank_accounts WHERE venue_id = $1`, [venue.id]);
  if (!bank[0]) missing.push('Isi data rekening pencairan');
  if (storageEnabled) {  // foto venue butuh object storage; tanpa itu syarat ini dilewati
    const { rows: ph } = await db.query(`SELECT count(*)::int AS n FROM venue_photos WHERE venue_id = $1`, [venue.id]);
    if (!ph[0].n) missing.push('Unggah minimal 1 foto venue');
  }
  if (venue.lat == null || venue.lng == null) missing.push('Tandai titik lokasi di peta');
  return missing;
}
