import express, { Router } from 'express';
import { query, tx } from '../db.js';
import { auth } from '../lib/auth.js';
import { cancelBooking, createBooking, expireHolds } from '../lib/bookings.js';
import { IMAGE_TYPES, deleteObject, photoUrl, presignUpload, putImage, storageEnabled } from '../lib/storage.js';
import { HttpError, ah, int, isDate, nowWib } from '../lib/util.js';
import { BOOKING_SELECT } from './bookings.js';

const r = Router();
r.use(auth('mitra'));

async function myVenue(req, { required = true } = {}) {
  const { rows } = await query(`SELECT * FROM venues WHERE owner_id = $1 ORDER BY id LIMIT 1`, [req.user.id]);
  if (!rows[0] && required) throw new HttpError(404, 'Kamu belum mendaftarkan venue');
  return rows[0] || null;
}

r.get('/venue', ah(async (req, res) => {
  const v = await myVenue(req, { required: false });
  if (!v) return res.json({ venue: null, courts: [], photos: [] });
  const courts = await query(`SELECT * FROM courts WHERE venue_id = $1 ORDER BY name`, [v.id]);
  const photos = await query(`SELECT id, object_key FROM venue_photos WHERE venue_id = $1 ORDER BY id`, [v.id]);
  res.json({
    venue: v,
    courts: courts.rows,
    photos: await Promise.all(photos.rows.map(async (p) => ({ id: p.id, url: await photoUrl(p.object_key) }))),
    storage: storageEnabled,
  });
}));

/** Daftarkan venue baru (status pending, menunggu verifikasi admin). */
r.post('/venue', ah(async (req, res) => {
  if (await myVenue(req, { required: false })) throw new HttpError(409, 'Kamu sudah punya venue');
  const { name, area, address, price_per_hour, courts = ['A'] } = req.body || {};
  if (!name || !area) throw new HttpError(400, 'Nama dan daerah venue wajib diisi');
  const price = int(price_per_hour, 'Harga', { min: 10000, max: 5_000_000 });
  const v = await tx(async (c) => {
    const { rows } = await c.query(
      `INSERT INTO venues (owner_id, name, area, address, price_per_hour, status, docs_note)
       VALUES ($1,$2,$3,$4,$5,'pending','Menunggu pemeriksaan') RETURNING *`,
      [req.user.id, name, area, address || null, price],
    );
    for (const n of courts.slice(0, 10)) await c.query(`INSERT INTO courts (venue_id, name) VALUES ($1,$2)`, [rows[0].id, String(n)]);
    return rows[0];
  });
  res.status(201).json({ venue: v });
}));

r.patch('/venue', ah(async (req, res) => {
  const v = await myVenue(req);
  const price = req.body?.price_per_hour != null ? int(req.body.price_per_hour, 'Harga', { min: 10000, max: 5_000_000 }) : v.price_per_hour;
  const { rows } = await query(
    `UPDATE venues SET price_per_hour = $2, address = COALESCE($3, address) WHERE id = $1 RETURNING *`,
    [v.id, price, req.body?.address ?? null],
  );
  res.json({ venue: rows[0] });
}));

r.post('/venue/photos/presign', ah(async (req, res) => {
  if (!storageEnabled) throw new HttpError(501, 'Object storage belum dikonfigurasi (S3_*)');
  const v = await myVenue(req);
  const up = await presignUpload(`venues/${v.id}`, req.body?.content_type);
  if (!up) throw new HttpError(400, 'Hanya JPG, PNG, atau WebP');
  res.json(up);
}));

/** Unggah foto lewat server: body = isi file mentah, Content-Type = image/jpeg|png|webp, maks 3 MB. */
r.post('/venue/photos/upload',
  express.raw({ type: Object.keys(IMAGE_TYPES), limit: '3mb' }),
  ah(async (req, res) => {
    if (!storageEnabled) throw new HttpError(501, 'Object storage belum dikonfigurasi (S3_*)');
    const v = await myVenue(req);
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw new HttpError(400, 'Hanya JPG, PNG, atau WebP (maks 3 MB)');
    const { rows } = await query(`SELECT count(*)::int AS n FROM venue_photos WHERE venue_id = $1`, [v.id]);
    if (rows[0].n >= 10) throw new HttpError(400, 'Maksimal 10 foto per venue');
    const key = await putImage(`venues/${v.id}`, req.get('content-type'), req.body);
    const ins = await query(`INSERT INTO venue_photos (venue_id, object_key) VALUES ($1,$2) RETURNING id`, [v.id, key]);
    res.status(201).json({ id: ins.rows[0].id, url: await photoUrl(key) });
  }));

r.delete('/venue/photos/:id', ah(async (req, res) => {
  const v = await myVenue(req);
  const { rows } = await query(`DELETE FROM venue_photos WHERE id = $1 AND venue_id = $2 RETURNING object_key`, [int(req.params.id, 'id'), v.id]);
  if (!rows[0]) throw new HttpError(404, 'Foto tidak ditemukan');
  await deleteObject(rows[0].object_key).catch((e) => console.error('Hapus objek gagal', e));
  res.json({ ok: true });
}));

r.post('/venue/photos', ah(async (req, res) => {
  const v = await myVenue(req);
  const key = String(req.body?.key || '');
  if (!key.startsWith(`venues/${v.id}/`)) throw new HttpError(400, 'Key foto tidak valid');
  await query(`INSERT INTO venue_photos (venue_id, object_key) VALUES ($1,$2)`, [v.id, key]);
  res.status(201).json({ ok: true });
}));

/** Jadwal satu tanggal: semua booking hidup per lapangan. */
r.get('/schedule', ah(async (req, res) => {
  const v = await myVenue(req);
  const date = isDate(req.query.date) ? req.query.date : nowWib().date;
  await expireHolds();
  const courts = await query(`SELECT id, name, surface FROM courts WHERE venue_id = $1 AND active ORDER BY name`, [v.id]);
  const { rows } = await query(
    `${BOOKING_SELECT} WHERE b.venue_id = $1 AND b.play_date = $2 AND b.status IN ('hold','aktif') ORDER BY b.start_hour`,
    [v.id, date],
  );
  res.json({ date, open_hour: v.open_hour, close_hour: v.close_hour, courts: courts.rows, bookings: rows, now: nowWib() });
}));

r.get('/bookings', ah(async (req, res) => {
  const v = await myVenue(req);
  const st = String(req.query.status || '');
  const where = {
    lunas: `b.status = 'aktif' AND b.pay_type = 'lunas' AND b.source = 'app'`,
    dp: `b.status = 'aktif' AND b.pay_type = 'dp' AND b.paid_amount < b.total`,
    walkin: `b.source = 'walkin' AND b.status = 'aktif'`,
    batal: `b.status = 'batal'`,
  }[st] || `b.status IN ('aktif','batal','hold')`;
  const { rows } = await query(
    `${BOOKING_SELECT} WHERE b.venue_id = $1 AND ${where} ORDER BY b.play_date DESC, b.start_hour DESC LIMIT 200`,
    [v.id],
  );
  res.json({ bookings: rows });
}));

/** Pelanggan datang langsung (walk-in), dicatat lunas oleh kasir. */
r.post('/bookings', ah(async (req, res) => {
  const v = await myVenue(req);
  const { court_id, date, start_hour, duration = 1, name } = req.body || {};
  if (!isDate(date)) throw new HttpError(400, 'Tanggal tidak valid');
  const { rows } = await query(`SELECT id FROM courts WHERE id = $1 AND venue_id = $2`, [int(court_id, 'court_id'), v.id]);
  if (!rows[0]) throw new HttpError(404, 'Lapangan tidak ditemukan');
  await expireHolds();
  const b = await tx((c) => createBooking(c, {
    courtId: rows[0].id, date,
    startHour: int(start_hour, 'start_hour', { min: 0, max: 23 }),
    duration: int(duration, 'duration', { min: 1, max: 6 }),
    payType: 'lunas', name: String(name || 'Walk-in').slice(0, 60), source: 'walkin',
  }));
  res.status(201).json({ booking: b });
}));

async function venueBooking(req) {
  const v = await myVenue(req);
  const { rows } = await query(`SELECT * FROM bookings WHERE id = $1 AND venue_id = $2`, [int(req.params.id, 'id'), v.id]);
  if (!rows[0]) throw new HttpError(404, 'Booking tidak ditemukan');
  return rows[0];
}

/** Sisa DP dibayar di lokasi. */
r.post('/bookings/:id/settle', ah(async (req, res) => {
  const b = await venueBooking(req);
  if (b.status !== 'aktif') throw new HttpError(400, 'Booking tidak aktif');
  await query(`UPDATE bookings SET paid_amount = total WHERE id = $1`, [b.id]);
  res.json({ ok: true });
}));

/** Dibatalkan oleh venue: refund penuh ke pemain. */
r.post('/bookings/:id/cancel', ah(async (req, res) => {
  const b = await venueBooking(req);
  if (b.status !== 'aktif') throw new HttpError(400, 'Booking tidak aktif');
  await tx((c) => cancelBooking(c, b, b.source === 'app' ? b.paid_amount : 0));
  res.json({ ok: true });
}));

r.get('/stats', ah(async (req, res) => {
  const v = await myVenue(req);
  const { date } = nowWib();
  const { rows } = await query(
    `SELECT
       count(*) FILTER (WHERE play_date = $2 AND status = 'aktif')::int                         AS today_bookings,
       count(*) FILTER (WHERE play_date = $2 AND status = 'aktif' AND source = 'walkin')::int     AS today_walkin,
       COALESCE(sum(duration) FILTER (WHERE play_date = $2 AND status = 'aktif'), 0)::int        AS today_hours,
       COALESCE(sum(paid_amount) FILTER (WHERE play_date = $2 AND status = 'aktif'), 0)::int     AS today_paid,
       COALESCE(sum(total - paid_amount) FILTER (WHERE play_date = $2 AND status = 'aktif'), 0)::int AS today_due_onsite,
       COALESCE(sum(paid_amount) FILTER (WHERE status = 'aktif' AND source = 'app'), 0)::int     AS app_balance
     FROM bookings WHERE venue_id = $1`,
    [v.id, date],
  );
  const courts = await query(`SELECT count(*)::int AS n FROM courts WHERE venue_id = $1 AND active`, [v.id]);
  res.json({ ...rows[0], capacity_hours: courts.rows[0].n * (v.close_hour - v.open_hour) });
}));

export default r;
