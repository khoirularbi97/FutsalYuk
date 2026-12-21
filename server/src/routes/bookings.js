import { Router } from 'express';
import { query, tx } from '../db.js';
import { auth } from '../lib/auth.js';
import { cancelBooking, createBooking, dueNow, expireHolds, markPaid, refundFor } from '../lib/bookings.js';
import { HttpError, ah, int, isDate } from '../lib/util.js';
import { provider } from '../payments/index.js';

const r = Router();

export const BOOKING_SELECT = `
  SELECT b.*, v.name AS venue_name, v.area AS venue_area, c.name AS court_name
    FROM bookings b JOIN venues v ON v.id = b.venue_id JOIN courts c ON c.id = b.court_id`;

const amountDue = (b) => dueNow(b) + b.service_fee;

/** Info pembayaran yang sudah tersimpan (tagihan dibuat sekali saat booking). */
const paymentInfo = (b) => ({
  amount: amountDue(b),
  provider: b.payment_provider,
  reference: b.payment_ref,
  qr_string: b.payment_qr,
  qr_url: b.payment_qr_url,
  expires_at: b.hold_expires_at,
  sandbox: b.payment_provider === 'midtrans' && process.env.MIDTRANS_IS_PRODUCTION !== 'true',
});

/** Pemain membuat booking (1–6 jam berurutan). Slot ditahan 10 menit sampai bayar. */
r.post('/', auth('pemain'), ah(async (req, res) => {
  const { court_id, date, start_hour, duration = 1, pay_type = 'dp' } = req.body || {};
  if (!isDate(date)) throw new HttpError(400, 'Tanggal tidak valid');
  if (!['dp', 'lunas'].includes(pay_type)) throw new HttpError(400, 'Jenis pembayaran tidak valid');
  await expireHolds();
  const b = await tx((c) => createBooking(c, {
    courtId: int(court_id, 'court_id'),
    date,
    startHour: int(start_hour, 'start_hour', { min: 0, max: 23 }),
    duration: int(duration, 'duration', { min: 1, max: 6 }),
    payType: pay_type,
    userId: req.user.id,
    name: req.user.name,
    source: 'app',
  }));
  let charge;
  try {
    charge = await provider().createCharge({ ...b, customer_name: req.user.name }, amountDue(b));
  } catch (err) {
    // Tagihan gagal dibuat: lepas lagi slotnya supaya tidak tertahan 10 menit.
    await tx(async (c) => {
      await c.query(`UPDATE bookings SET status = 'expired' WHERE id = $1`, [b.id]);
      await c.query(`UPDATE booking_slots SET active = false WHERE booking_id = $1`, [b.id]);
    });
    throw err;
  }
  const { rows } = await query(
    `UPDATE bookings SET payment_provider = $2, payment_ref = $3, payment_qr = $4, payment_qr_url = $5 WHERE id = $1 RETURNING *`,
    [b.id, charge.provider, charge.reference, charge.qr_string, charge.qr_url || null],
  );
  res.status(201).json({ booking: rows[0], payment: paymentInfo(rows[0]) });
}));

r.get('/me', auth(), ah(async (req, res) => {
  await expireHolds();
  const { rows } = await query(
    `${BOOKING_SELECT} WHERE b.user_id = $1 AND b.status <> 'expired' ORDER BY b.play_date DESC, b.start_hour DESC LIMIT 100`,
    [req.user.id],
  );
  res.json({ bookings: rows });
}));

async function ownBooking(req) {
  const { rows } = await query(`${BOOKING_SELECT} WHERE b.id = $1`, [int(req.params.id, 'id')]);
  const b = rows[0];
  if (!b || (b.user_id !== req.user.id && req.user.role !== 'admin')) throw new HttpError(404, 'Booking tidak ditemukan');
  return b;
}

r.get('/:id', auth(), ah(async (req, res) => {
  await expireHolds();
  const b = await ownBooking(req);
  res.json({ booking: b, payment: b.status === 'hold' ? paymentInfo(b) : null });
}));

r.post('/:id/cancel', auth('pemain'), ah(async (req, res) => {
  const b = await ownBooking(req);
  if (b.status === 'hold') {
    if (b.payment_provider === (process.env.PAYMENT_PROVIDER || 'mock')) await provider().cancel(b);
    await tx(async (c) => {
      await c.query(`UPDATE bookings SET status = 'expired' WHERE id = $1`, [b.id]);
      await c.query(`UPDATE booking_slots SET active = false WHERE booking_id = $1`, [b.id]);
    });
    return res.json({ ok: true, refund: 0 });
  }
  if (b.status !== 'aktif') throw new HttpError(400, 'Booking ini tidak bisa dibatalkan');
  const refund = refundFor(b);
  await tx((c) => cancelBooking(c, b, refund.amount));
  res.json({ ok: true, refund: refund.amount, full: refund.full });
}));

/** Hanya untuk PAYMENT_PROVIDER=mock: tombol "simulasikan pembayaran berhasil". */
r.post('/:id/simulate-payment', auth('pemain'), ah(async (req, res) => {
  if ((process.env.PAYMENT_PROVIDER || 'mock') !== 'mock') throw new HttpError(404, 'Tidak tersedia');
  const b = await ownBooking(req);
  const out = await tx((c) => markPaid(c, { bookingId: b.id, provider: 'mock', providerRef: `MOCK-${b.code}`, amount: amountDue(b) }));
  if (out.status === 'late') throw new HttpError(409, 'Waktu bayar habis dan slot sudah diambil orang lain. Dana akan dikembalikan.');
  res.json({ ok: true, status: out.status });
}));

export default r;
