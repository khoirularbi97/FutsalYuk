import { Router } from 'express';
import { syncPayment } from '../lib/payevents.js';
import { query, tx } from '../db.js';
import { auth } from '../lib/auth.js';
import { cancelBooking, createBooking, dueNow, expireHolds, markPaid, refundFor, quote } from '../lib/bookings.js';
import { publicPromo } from '../lib/promos.js';
import { HttpError, ah, int, isDate, nowWib, ticketPayload } from '../lib/util.js';
import { provider } from '../payments/index.js';
import { events } from '../lib/notify.js';

const later = (pr) => pr.catch((e) => console.error('[notify]', e.message));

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
/** Hitung harga + promo sebelum booking (tidak menahan slot). */
r.post('/quote', auth('pemain'), ah(async (req, res) => {
  const { court_id, date, start_hour, duration = 1, code } = req.body || {};
  if (!isDate(date)) throw new HttpError(400, 'Tanggal tidak valid');
  const q = await quote({ query }, {
    courtId: int(court_id, 'court_id'), date,
    startHour: int(start_hour, 'start_hour', { min: 0, max: 23 }),
    duration: int(duration, 'duration', { min: 1, max: 6 }),
    userId: req.user.id, code: code ? String(code).slice(0, 30) : undefined,
  });
  res.json({ ...q, promo: publicPromo(q.promo) });
}));

r.post('/', auth('pemain'), ah(async (req, res) => {
  const { court_id, date, start_hour, duration = 1, pay_type = 'dp', code } = req.body || {};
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
    code: code ? String(code).slice(0, 30) : undefined,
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

/** Jam main sudah selesai (WIB)? */
export const hasEnded = (b) => {
  const now = nowWib();
  return b.play_date < now.date || (b.play_date === now.date && b.start_hour + b.duration <= now.hour);
};

r.get('/me', auth(), ah(async (req, res) => {
  // Booking yang masih menunggu bayar: cek status ke penyedia dulu (kalau webhook belum sampai) sebelum hold kedaluwarsa.
  const { rows: holds } = await query(
    `SELECT code FROM bookings WHERE user_id = $1 AND status = 'hold' AND payment_provider = $2 LIMIT 5`,
    [req.user.id, process.env.PAYMENT_PROVIDER || 'mock']);
  for (const h of holds) await syncPayment(h.code);
  await expireHolds();
  const { rows } = await query(
    `${BOOKING_SELECT.replace('SELECT b.*', 'SELECT b.*, (SELECT rating FROM reviews rv WHERE rv.booking_id = b.id) AS my_rating')}
      WHERE b.user_id = $1 AND b.status <> 'expired' ORDER BY b.play_date DESC, b.start_hour DESC LIMIT 100`,
    [req.user.id],
  );
  res.json({ bookings: rows.map((b) => ({
    ...b,
    ended: hasEnded(b),
    can_review: b.status === 'aktif' && hasEnded(b) && b.my_rating == null,
    ticket: b.status === 'aktif' ? ticketPayload(b.code) : null,
  })) });
}));

async function ownBooking(req) {
  const { rows } = await query(`${BOOKING_SELECT} WHERE b.id = $1`, [int(req.params.id, 'id')]);
  const b = rows[0];
  if (!b || (b.user_id !== req.user.id && req.user.role !== 'admin')) throw new HttpError(404, 'Booking tidak ditemukan');
  return b;
}

r.get('/:id', auth(), ah(async (req, res) => {
  let b = await ownBooking(req);
  // Halaman bayar memanggil ini tiap 5 detik: kalau webhook belum sampai, tanyakan status langsung ke penyedia.
  if (b.status === 'hold' && b.payment_provider && b.payment_provider === (process.env.PAYMENT_PROVIDER || 'mock')) {
    if (await syncPayment(b.code)) b = await ownBooking(req);
  }
  await expireHolds();
  b = await ownBooking(req);
  res.json({ booking: b, payment: b.status === 'hold' ? paymentInfo(b) : null });
}));

r.post('/:id/cancel', auth('pemain'), ah(async (req, res) => {
  let b = await ownBooking(req);
  if (b.status === 'hold' && b.payment_provider === (process.env.PAYMENT_PROVIDER || 'mock')) {
    // Jangan batalkan tagihan yang ternyata sudah dibayar tapi kabarnya belum sampai.
    if (await syncPayment(b.code, { force: true })) b = await ownBooking(req);
  }
  // Dari halaman bayar: hanya boleh membatalkan yang BELUM dibayar (tidak pernah memicu refund).
  if (req.body?.only_unpaid && b.status !== 'hold') {
    throw new HttpError(409, b.status === 'aktif' ? 'Pembayaranmu sudah masuk, booking tidak dibatalkan.' : 'Booking ini sudah tidak menunggu pembayaran.');
  }
  if (b.status === 'hold') {
    if (b.payment_provider === (process.env.PAYMENT_PROVIDER || 'mock')) await provider().cancel(b);
    await tx(async (c) => {
      await c.query(`UPDATE bookings SET status = 'expired' WHERE id = $1`, [b.id]);
      await c.query(`UPDATE booking_slots SET active = false WHERE booking_id = $1`, [b.id]);
    });
    return res.json({ ok: true, refund: 0 });
  }
  if (b.status !== 'aktif') throw new HttpError(400, 'Booking ini tidak bisa dibatalkan');
  if (b.checked_in_at) throw new HttpError(400, 'Kamu sudah check-in di venue. Hubungi kasir untuk pembatalan.');
  const onsite = await query(`SELECT COALESCE(sum(amount), 0)::int AS n FROM cash_payments WHERE booking_id = $1`, [b.id]);
  if (onsite.rows[0].n > 0) throw new HttpError(400, 'Sebagian pembayaran dilakukan di kasir. Pembatalan dan pengembalian uang dilakukan oleh venue.');
  const refund = refundFor(b);
  await tx((c) => cancelBooking(c, b, refund.amount));
  later(events.cancelledByPlayer(b.id));
  res.json({ ok: true, refund: refund.amount, full: refund.full });
}));

/** Ulasan pemain: hanya untuk booking miliknya yang sudah selesai dimainkan, sekali per booking. */
r.post('/:id/review', auth('pemain'), ah(async (req, res) => {
  const b = await ownBooking(req);
  if (b.status !== 'aktif' || !hasEnded(b)) throw new HttpError(400, 'Ulasan bisa diberikan setelah jam main selesai');
  const rating = int(req.body?.rating, 'Rating', { min: 1, max: 5 });
  const comment = String(req.body?.comment || '').trim().slice(0, 500) || null;
  try {
    const { rows } = await query(
      `INSERT INTO reviews (venue_id, booking_id, user_id, author_name, rating, comment)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [b.venue_id, b.id, req.user.id, req.user.name, rating, comment],
    );
    later(events.reviewNew(rows[0]));
    res.status(201).json({ review: rows[0] });
  } catch (err) {
    if (err.code === '23505') throw new HttpError(409, 'Booking ini sudah kamu ulas');
    throw err;
  }
}));

/** Hanya untuk PAYMENT_PROVIDER=mock: tombol "simulasikan pembayaran berhasil". */
r.post('/:id/simulate-payment', auth('pemain'), ah(async (req, res) => {
  if ((process.env.PAYMENT_PROVIDER || 'mock') !== 'mock') throw new HttpError(404, 'Tidak tersedia');
  const b = await ownBooking(req);
  const out = await tx((c) => markPaid(c, { bookingId: b.id, provider: 'mock', providerRef: `MOCK-${b.code}`, amount: amountDue(b) }));
  if (out.status === 'paid') later(events.paid(b.id));
  if (out.status === 'late') later(events.latePayment(b.id));
  if (out.status === 'late') throw new HttpError(409, 'Waktu bayar habis dan slot sudah diambil orang lain. Dana akan dikembalikan.');
  res.json({ ok: true, status: out.status });
}));

export default r;
