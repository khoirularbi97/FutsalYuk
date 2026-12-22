import { query } from '../db.js';
import { HttpError, bookingCode, nowWib, startsAt } from './util.js';
import { pickPromo } from './promos.js';
import { loadPricing, ratesFor } from './pricing.js';

export const HOLD_MINUTES = 10;
export const MAX_DAYS_AHEAD = 30;

/** Lepas slot dari booking "hold" yang lewat 10 menit. Dipanggil sebelum membaca jadwal. */
export async function expireHolds(db = { query }) {
  await db.query(`
    WITH ex AS (
      UPDATE bookings SET status = 'expired'
      WHERE status = 'hold' AND hold_expires_at < now()
      RETURNING id
    )
    UPDATE booking_slots SET active = false WHERE booking_id IN (SELECT id FROM ex)`);
}

export async function getServiceFee(db = { query }) {
  const { rows } = await db.query(`SELECT value FROM settings WHERE key = 'service_fee'`);
  return rows.length ? Number(rows[0].value) : 5000;
}

/** Uang sewa yang harus dibayar di muka (DP 50% atau lunas). */
export const dueNow = (b) => (b.pay_type === 'dp' ? Math.round(b.total / 2) : b.total);

/**
 * Buat booking (satu atau beberapa jam berurutan) di dalam transaksi `client`.
 * Indeks unik pada booking_slots menolak jam yang sudah terisi.
 */
export async function createBooking(client, { courtId, date, startHour, duration, payType, userId, name, source, code }) {
  const { rows: cr } = await client.query(
    `SELECT c.id, c.venue_id, v.price_per_hour, v.open_hour, v.close_hour, v.status
       FROM courts c JOIN venues v ON v.id = c.venue_id
      WHERE c.id = $1 AND c.active`,
    [courtId],
  );
  const court = cr[0];
  if (!court) throw new HttpError(404, 'Lapangan tidak ditemukan');
  if (court.status !== 'aktif') throw new HttpError(400, 'Venue belum aktif');
  if (startHour < court.open_hour || startHour + duration > court.close_hour) {
    throw new HttpError(400, `Jam main harus di antara ${court.open_hour}.00 dan ${court.close_hour}.00`);
  }

  const now = nowWib();
  const maxDate = new Date(Date.parse(now.date) + MAX_DAYS_AHEAD * 86400_000).toISOString().slice(0, 10);
  if (date < now.date || date > maxDate) throw new HttpError(400, 'Tanggal di luar rentang booking');
  if (date === now.date && startHour <= now.hour) throw new HttpError(400, 'Jam mulai sudah lewat');

  const rates = ratesFor(await loadPricing(client, court.venue_id), courtId, date, startHour, duration);
  const baseTotal = rates.reduce((a, x) => a + x, 0);
  const rate = Math.round(baseTotal / duration); // rata-rata per jam (untuk tampilan)
  const isApp = source === 'app';
  const fee = isApp ? await getServiceFee(client) : 0;
  // Promo hanya untuk booking lewat aplikasi. Baris promo dikunci supaya kuota tidak terlampaui.
  const promo = isApp ? await pickPromo(client, { date, startHour, duration, rate, rates, venueId: court.venue_id }, { code, userId, lock: true }) : null;
  const discount = promo?.discount || 0;
  const total = baseTotal - discount;

  const { rows } = await client.query(
    `INSERT INTO bookings (code, user_id, customer_name, venue_id, court_id, play_date, start_hour, duration,
                           rate, total, pay_type, paid_amount, service_fee, source, status, hold_expires_at, paid_at,
                           base_total, discount, promo_id, promo_funded_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)
     RETURNING *`,
    [
      bookingCode(date), userId ?? null, name, court.venue_id, courtId, date, startHour, duration,
      rate, total, payType, isApp ? 0 : total, fee, source,
      isApp ? 'hold' : 'aktif',
      isApp ? new Date(Date.now() + HOLD_MINUTES * 60_000) : null,
      isApp ? null : new Date(),
      baseTotal, discount, promo?.promo.id ?? null, promo?.promo.funded_by ?? null,
    ],
  );
  const b = rows[0];

  try {
    await client.query(
      `INSERT INTO booking_slots (booking_id, court_id, play_date, hour)
       SELECT $1, $2, $3, h FROM generate_series($4::int, $5::int) AS h`,
      [b.id, courtId, date, startHour, startHour + duration - 1],
    );
  } catch (err) {
    if (err.code === '23505') {
      const m = /hour\)=\(\d+, [\d-]+, (\d+)\)/.exec(err.detail || '');
      throw new HttpError(409, m ? `Jam ${m[1]}.00 sudah terisi` : 'Sebagian jam sudah terisi');
    }
    throw err;
  }
  return b;
}

/** Perkiraan harga sebelum booking (untuk layar pemain): harga normal, potongan promo, yang dibayar. */
export async function quote(db, { courtId, date, startHour, duration, userId, code }) {
  const { rows } = await db.query(
    `SELECT c.venue_id, v.price_per_hour, v.status FROM courts c JOIN venues v ON v.id = c.venue_id WHERE c.id = $1 AND c.active`, [courtId]);
  const c = rows[0];
  if (!c || c.status !== 'aktif') throw new HttpError(404, 'Lapangan tidak ditemukan');
  const rates = ratesFor(await loadPricing(db, c.venue_id), courtId, date, startHour, duration);
  const base = rates.reduce((a, x) => a + x, 0);
  const rate = Math.round(base / duration);
  const promo = await pickPromo(db, { date, startHour, duration, rate, rates, venueId: c.venue_id }, { code, userId });
  const fee = await getServiceFee(db);
  const discount = promo?.discount || 0;
  const total = base - discount;
  return { rate, rates, base_total: base, discount, total, service_fee: fee, promo: promo?.promo || null, due: { dp: Math.round(total / 2) + fee, lunas: total + fee } };
}

/** Kebijakan refund: >= 24 jam sebelum main = penuh, selain itu 50%. */
export function refundFor(b) {
  const hours = (startsAt(b.play_date, b.start_hour) - Date.now()) / 3600_000;
  const paid = b.paid_amount;
  return { amount: hours >= 24 ? paid : Math.round(paid / 2), full: hours >= 24 };
}

export async function cancelBooking(client, b, refundAmount) {
  await client.query(`UPDATE bookings SET status = 'batal', refund_amount = $2 WHERE id = $1`, [b.id, refundAmount]);
  await client.query(`UPDATE booking_slots SET active = false WHERE booking_id = $1`, [b.id]);
}

/**
 * Tandai booking terbayar. Idempoten lewat payments.provider_ref (webhook bisa terkirim dua kali).
 * Returns { status: 'paid' | 'duplicate' | 'late' }.
 */
export async function markPaid(client, { bookingId, provider, providerRef, amount, raw }) {
  const ins = await client.query(
    `INSERT INTO payments (booking_id, provider, provider_ref, amount, status, raw)
     VALUES ($1,$2,$3,$4,'paid',$5) ON CONFLICT (provider_ref) DO NOTHING RETURNING id`,
    [bookingId, provider, providerRef, amount, raw ?? null],
  );
  if (!ins.rows.length) return { status: 'duplicate' };

  const { rows } = await client.query(`SELECT * FROM bookings WHERE id = $1 FOR UPDATE`, [bookingId]);
  const b = rows[0];
  if (!b) throw new HttpError(404, 'Booking tidak ditemukan');
  if (b.status === 'aktif') return { status: 'duplicate' };

  if (b.status === 'expired') {
    // Bayar setelah waktu tahan habis: coba ambil lagi slotnya, kalau sudah diambil orang -> refund.
    await client.query('SAVEPOINT relock');
    try {
      await client.query(`UPDATE booking_slots SET active = true WHERE booking_id = $1`, [b.id]);
    } catch (err) {
      if (err.code !== '23505') throw err;
      await client.query('ROLLBACK TO SAVEPOINT relock');
      await client.query(`UPDATE bookings SET refund_amount = $2 WHERE id = $1`, [b.id, dueNow(b)]);
      await client.query(`UPDATE payments SET status = 'refund_needed' WHERE provider_ref = $1`, [providerRef]);
      return { status: 'late' };
    }
  } else if (b.status !== 'hold') {
    return { status: 'duplicate' };
  }

  await client.query(
    `UPDATE bookings SET status = 'aktif', paid_amount = $2, paid_at = now(), hold_expires_at = NULL WHERE id = $1`,
    [b.id, dueNow(b)],
  );
  return { status: 'paid' };
}
