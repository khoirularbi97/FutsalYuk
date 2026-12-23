import { HttpError, nowWib } from './util.js';
import { isPro } from './plan.js';

/**
 * Aturan saldo mitra
 * - Masuk saldo: bagian sewa yang dibayar ONLINE lewat aplikasi (DP atau lunas) + potongan promo yang ditanggung platform.
 *   Biaya layanan milik FutsalYuk; uang walk-in/kasir sudah dipegang mitra, jadi tidak masuk saldo.
 * - Booking batal: yang masuk saldo = bagian online dikurangi refund ke pemain (tidak pernah negatif).
 * - Tertahan sampai H+1 setelah jam main selesai (masa keluhan/refund), lalu tersedia.
 * - Tersedia = dana yang sudah lepas − penarikan berstatus diminta/dibayar. Bisa minus kalau refund datang
 *   setelah dana ditarik; kekurangannya otomatis terpotong dari pencairan berikutnya.
 */
export const HOLD_DAYS = 1;

const EARNINGS = `
  SELECT b.id, b.code, b.customer_name, b.play_date, b.start_hour, b.duration, b.status, b.pay_type, b.paid_at,
         CASE WHEN b.pay_type = 'dp' THEN round(b.total / 2.0) ELSE b.total END::int AS online,
         CASE WHEN b.status = 'aktif' AND b.promo_funded_by = 'platform' THEN b.discount ELSE 0 END::int AS subsidy,
         COALESCE(b.refund_amount, 0)::int AS refund,
         ((b.play_date + make_interval(hours => b.start_hour + b.duration)) AT TIME ZONE 'Asia/Jakarta') + make_interval(days => ${HOLD_DAYS}) AS release_at
    FROM bookings b
   WHERE b.venue_id = $1 AND b.source = 'app' AND b.paid_at IS NOT NULL AND b.status IN ('aktif', 'batal')`;

export async function settings(db) {
  const { rows } = await db.query(`SELECT key, value FROM settings WHERE key IN ('payout_fee','payout_min')`);
  const s = Object.fromEntries(rows.map((r) => [r.key, Number(r.value)]));
  return { fee: s.payout_fee ?? 2500, min: s.payout_min ?? 50000 };
}

/** Ringkasan saldo satu venue. */
export async function balance(db, venueId) {
  const { rows: [s] } = await db.query(`
    WITH e AS (${EARNINGS}), a AS (SELECT GREATEST(0, online + subsidy - refund) AS amount, release_at FROM e)
    SELECT COALESCE(sum(amount) FILTER (WHERE release_at > now()), 0)::bigint AS pending,
           COALESCE(sum(amount) FILTER (WHERE release_at <= now()), 0)::bigint AS released,
           COALESCE(sum(amount), 0)::bigint AS earned,
           (SELECT COALESCE(sum(amount), 0) FROM payouts p WHERE p.venue_id = $1 AND p.status IN ('diminta','dibayar'))::bigint AS withdrawn,
           (SELECT COALESCE(sum(amount), 0) FROM payouts p WHERE p.venue_id = $1 AND p.status = 'diminta')::bigint AS in_process,
           (SELECT COALESCE(sum(net), 0) FROM payouts p WHERE p.venue_id = $1 AND p.status = 'dibayar')::bigint AS paid_out
      FROM a`, [venueId]);
  const n = (x) => Number(x);
  return {
    pending: n(s.pending), released: n(s.released), earned: n(s.earned), withdrawn: n(s.withdrawn),
    in_process: n(s.in_process), paid_out: n(s.paid_out), available: n(s.released) - n(s.withdrawn),
  };
}

export async function entries(db, venueId, limit = 60) {
  const { rows } = await db.query(
    `SELECT *, GREATEST(0, online + subsidy - refund) AS amount, release_at <= now() AS released
       FROM (${EARNINGS}) e ORDER BY play_date DESC, start_hour DESC LIMIT ${Number(limit)}`, [venueId]);
  return rows;
}

/** Biaya tarik manual: gratis untuk Pro, selain itu sesuai pengaturan. Pencairan mingguan selalu gratis. */
export const feeFor = (venue, kind, conf) => (kind === 'mingguan' || isPro(venue) ? 0 : conf.fee);

/**
 * Buat permintaan penarikan di dalam transaksi `c` (venue dikunci FOR UPDATE supaya tidak dobel).
 * amount = yang dipotong dari saldo; net = amount − fee.
 */
export async function createPayout(c, venueId, { kind, amount, userId }) {
  const { rows: [v] } = await c.query(`SELECT * FROM venues WHERE id = $1 FOR UPDATE`, [venueId]);
  if (!v) throw new HttpError(404, 'Venue tidak ditemukan');
  if (v.status !== 'aktif') throw new HttpError(409, v.status === 'dibekukan' ? 'Venue sedang dibekukan; penarikan dana ditahan' : 'Venue belum aktif');
  const { rows: [bank] } = await c.query(`SELECT * FROM venue_bank_accounts WHERE venue_id = $1`, [venueId]);
  if (!bank) throw new HttpError(409, 'Isi rekening pencairan dulu di menu Verifikasi');
  if (!bank.verified) throw new HttpError(409, 'Rekening pencairan belum diverifikasi admin');
  const { rows: open } = await c.query(`SELECT 1 FROM payouts WHERE venue_id = $1 AND status = 'diminta' AND kind = 'manual'`, [venueId]);
  if (kind === 'manual' && open.length) throw new HttpError(409, 'Masih ada penarikan yang sedang diproses');
  const conf = await settings(c);
  const bal = await balance(c, venueId);
  if (amount < conf.min) throw new HttpError(400, `Minimal penarikan Rp${conf.min.toLocaleString('id-ID')}`);
  if (amount > bal.available) throw new HttpError(400, `Saldo tersedia hanya Rp${Math.max(0, bal.available).toLocaleString('id-ID')}`);
  const fee = feeFor(v, kind, conf);
  if (amount - fee <= 0) throw new HttpError(400, 'Nominal terlalu kecil setelah biaya');
  const { rows: [p] } = await c.query(
    `INSERT INTO payouts (venue_id, kind, amount, fee, net, bank_name, account_name, account_no, requested_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [venueId, kind, amount, fee, amount - fee, bank.bank_name, bank.account_name, bank.account_no, userId || null]);
  return { payout: p, venue: v };
}

/** Senin mulai 08.00 WIB: buat pencairan mingguan gratis untuk setiap venue yang saldonya cukup (sekali per minggu). */
export async function weeklyPayouts(db, tx) {
  const { date, hour } = nowWib();
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
  if (dow !== 1 || hour < 8) return [];
  const { rows: venues } = await db.query(
    `SELECT v.id FROM venues v JOIN venue_bank_accounts b ON b.venue_id = v.id AND b.verified
      WHERE v.status = 'aktif' AND NOT EXISTS (
        SELECT 1 FROM payouts p WHERE p.venue_id = v.id AND p.kind = 'mingguan' AND (p.created_at AT TIME ZONE 'Asia/Jakarta')::date = $1::date)`, [date]);
  const made = [];
  const conf = await settings(db);
  for (const { id } of venues) {
    const bal = await balance(db, id);
    if (bal.available < conf.min) continue;
    try { made.push(await tx((c) => createPayout(c, id, { kind: 'mingguan', amount: bal.available }))); }
    catch (e) { console.error('[pencairan mingguan]', id, e.message); }
  }
  return made;
}

export const mask = (no) => `•••• ${String(no).slice(-4)}`;
export const publicPayout = (p) => { const { account_no, ...rest } = p; return { ...rest, account_masked: mask(account_no) }; };
