import crypto from 'node:crypto';
import { HttpError, nowWib } from './util.js';

/**
 * Paket mitra.
 *  - Gratis: tampil di aplikasi, terima booking online, kelola jadwal, venue, harga dasar, ulasan, pelunasan DP.
 *  - Pro: kasir walk-in, scan tiket & check-in, rekap & tutup kas, promo venue, aturan tarif (malam/akhir pekan).
 * Venue baru mendapat uji coba Pro 30 hari. Saat Pro habis, promo venue dan aturan tarif berhenti berlaku
 * (data tetap tersimpan dan aktif lagi begitu Pro diperpanjang).
 */
export const PRO_FEATURES = [
  'Kasir walk-in & bayar nanti',
  'Scan tiket QR & check-in',
  'Rekap kas harian & tutup kas',
  'Promo venue (jam sepi, kode voucher)',
  'Tarif malam / akhir pekan / per jam',
  'Tarik dana kapan saja tanpa biaya',
];
export const FREE_FEATURES = [
  'Tampil di aplikasi FutsalYuk',
  'Terima booking & pembayaran online',
  'Jadwal, foto, fasilitas, lokasi',
  'Harga dasar per lapangan',
  'Ulasan & notifikasi',
  'Pencairan dana mingguan otomatis (gratis)',
];

export const isPro = (v, today = nowWib().date) => Boolean(v?.plan_until && v.plan_until >= today);

export function planInfo(v, { paidBefore = false } = {}) {
  const today = nowWib().date;
  const pro = isPro(v, today);
  const daysLeft = v.plan_until ? Math.round((Date.parse(v.plan_until) - Date.parse(today)) / 86400_000) + 1 : 0;
  return {
    pro, plan_until: v.plan_until || null, days_left: pro ? daysLeft : 0,
    status: pro ? (paidBefore ? 'pro' : 'trial') : 'free',
  };
}

/** Lempar 402 kalau venue bukan Pro. Klien memakai code 'pro_required' untuk menampilkan ajakan upgrade. */
export function requirePro(v, feature) {
  if (isPro(v)) return;
  const e = new HttpError(402, `${feature} termasuk fitur Pro. Aktifkan paket Pro di menu Paket untuk memakainya.`);
  e.code = 'pro_required';
  throw e;
}

export async function proPrice(db) {
  const { rows } = await db.query(`SELECT value FROM settings WHERE key = 'pro_price_month'`);
  return Number(rows[0]?.value ?? 99000);
}

/** Pilihan paket: 3 bulan hemat 10%, 12 bulan bayar 10 bulan. */
export function packages(price) {
  const round = (n) => Math.round(n / 1000) * 1000;
  return [
    { months: 1, amount: price, label: '1 bulan', save: 0 },
    { months: 3, amount: round(price * 3 * 0.9), label: '3 bulan', save: price * 3 - round(price * 3 * 0.9) },
    { months: 12, amount: price * 10, label: '12 bulan', save: price * 2 },
  ];
}

export const invoiceCode = (venueId) => `PRO-${venueId}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

/**
 * Tandai invoice lunas & perpanjang Pro (idempoten: hanya invoice 'pending' yang diproses).
 * Kalau Pro masih aktif, perpanjangan dihitung dari tanggal berakhir; kalau sudah habis, dari hari ini.
 */
export async function activateInvoice(c, invoiceId, { providerRef = null } = {}) {
  const today = nowWib().date;
  const { rows: [inv] } = await c.query(`SELECT * FROM plan_invoices WHERE id = $1 FOR UPDATE`, [invoiceId]);
  if (!inv || inv.status !== 'pending') return { status: inv?.status || 'missing', invoice: inv };
  const { rows: [v] } = await c.query(`SELECT * FROM venues WHERE id = $1 FOR UPDATE`, [inv.venue_id]);
  const from = v.plan_until && v.plan_until >= today ? addDays(v.plan_until, 1) : today;
  const to = addDays(addMonths(from, inv.months), -1);
  await c.query(`UPDATE venues SET plan_until = $2 WHERE id = $1`, [v.id, to]);
  const { rows: [paid] } = await c.query(
    `UPDATE plan_invoices SET status = 'paid', paid_at = now(), period_from = $2, period_to = $3, provider_ref = COALESCE($4, provider_ref)
      WHERE id = $1 RETURNING *`, [inv.id, from, to, providerRef]);
  return { status: 'paid', invoice: paid, venue: { ...v, plan_until: to } };
}

export function addDays(date, n) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
}
export function addMonths(date, n) {
  const d = new Date(`${date}T00:00:00Z`);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.toISOString().slice(0, 10);
}
