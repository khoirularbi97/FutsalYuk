import { HttpError, nowWib } from './util.js';

export const METHODS = { tunai: 'Tunai', qris: 'QRIS venue', transfer: 'Transfer' };

/** Kas yang sudah ditutup tidak boleh berubah lagi. */
export async function assertOpen(c, venueId, date = nowWib().date) {
  const { rows } = await c.query(`SELECT 1 FROM cash_closings WHERE venue_id = $1 AND biz_date = $2`, [venueId, date]);
  if (rows.length) throw new HttpError(409, 'Kas hari ini sudah ditutup. Buka kembali di menu Rekap kas untuk mencatat pembayaran.');
}

/** Baca pilihan pembayaran dari kasir: { method, tendered, cashier_name }. */
export function readPayment(p, due) {
  if (!p || typeof p !== 'object') throw new HttpError(400, 'Pilih cara bayar (tunai, QRIS venue, atau transfer)');
  const method = String(p.method || '');
  if (!METHODS[method]) throw new HttpError(400, 'Cara bayar tidak valid');
  let tendered = null;
  if (method === 'tunai') {
    tendered = p.tendered == null || p.tendered === '' ? due : Number(p.tendered);
    if (!Number.isInteger(tendered) || tendered < due) throw new HttpError(400, `Uang diterima kurang dari tagihan Rp${due.toLocaleString('id-ID')}`);
    if (tendered > due + 5_000_000) throw new HttpError(400, 'Uang diterima tidak wajar, periksa lagi');
  }
  const cashierName = p.cashier_name ? String(p.cashier_name).trim().slice(0, 40) || null : null;
  return { method, tendered, change: tendered == null ? 0 : tendered - due, cashierName };
}

export async function recordPayment(c, { venueId, bookingId, method, amount, tendered = null, kind = 'bayar', cashierId, cashierName, note = null }) {
  const { rows } = await c.query(
    `INSERT INTO cash_payments (venue_id, booking_id, method, kind, amount, tendered, cashier_id, cashier_name, note, biz_date)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [venueId, bookingId, method, kind, amount, tendered, cashierId, cashierName, note, nowWib().date],
  );
  return rows[0];
}

/** Uang yang diterima kasir untuk satu booking, dikelompokkan per cara bayar (bersih setelah refund). */
export async function onsiteByMethod(c, bookingId) {
  const { rows } = await c.query(
    `SELECT method, sum(amount)::int AS net FROM cash_payments WHERE booking_id = $1 GROUP BY method HAVING sum(amount) > 0`, [bookingId]);
  return rows;
}
