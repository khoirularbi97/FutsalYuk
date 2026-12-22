import express, { Router } from 'express';
import { query, tx } from '../db.js';
import { auth } from '../lib/auth.js';
import { cancelBooking, createBooking, expireHolds } from '../lib/bookings.js';
import { IMAGE_TYPES, deleteObject, photoUrl, presignUpload, putImage, storageEnabled } from '../lib/storage.js';
import { HttpError, ah, int, isDate, nowWib, parseTicket } from '../lib/util.js';
import { FACILITIES } from '../lib/facilities.js';
import { mapsLinks } from './venues.js';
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
  const courts = await query(`SELECT * FROM courts WHERE venue_id = $1 ORDER BY sort_order, name`, [v.id]);
  const cphotos = await query(
    `SELECT cp.id, cp.court_id, cp.object_key FROM court_photos cp JOIN courts c ON c.id = cp.court_id WHERE c.venue_id = $1 ORDER BY cp.id`, [v.id]);
  for (const c of courts.rows) {
    c.photos = await Promise.all(cphotos.rows.filter((p) => p.court_id === c.id).map(async (p) => ({ id: p.id, url: await photoUrl(p.object_key) })));
  }
  const photos = await query(`SELECT id, object_key FROM venue_photos WHERE venue_id = $1 ORDER BY id`, [v.id]);
  res.json({
    venue: { ...v, maps: mapsLinks(v) },
    courts: courts.rows,
    facility_options: FACILITIES,
    photos: await Promise.all(photos.rows.map(async (p) => ({ id: p.id, url: await photoUrl(p.object_key) }))),
    storage: storageEnabled,
  });
}));

/** Daftarkan venue baru (status pending, menunggu verifikasi admin). */
r.post('/venue', ah(async (req, res) => {
  if (await myVenue(req, { required: false })) throw new HttpError(409, 'Kamu sudah punya venue');
  const { name, area, address, price_per_hour, courts = ['Lapangan 1'] } = req.body || {};
  if (!name || !area) throw new HttpError(400, 'Nama dan daerah venue wajib diisi');
  const price = int(price_per_hour, 'Harga', { min: 10000, max: 5_000_000 });
  const v = await tx(async (c) => {
    const { rows } = await c.query(
      `INSERT INTO venues (owner_id, name, area, address, price_per_hour, status, docs_note)
       VALUES ($1,$2,$3,$4,$5,'pending','Menunggu pemeriksaan') RETURNING *`,
      [req.user.id, name, area, address || null, price],
    );
    for (const [i, n] of courts.slice(0, 10).entries()) await c.query(`INSERT INTO courts (venue_id, name, sort_order) VALUES ($1,$2,$3)`, [rows[0].id, String(n).slice(0, 30), i + 1]);
    return rows[0];
  });
  res.status(201).json({ venue: v });
}));

const text = (s, max) => (s == null ? undefined : String(s).trim().slice(0, max) || null);
const num = (s, min, max, name) => {
  if (s == null || s === '') return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n < min || n > max) throw new HttpError(400, `${name} tidak valid`);
  return n;
};

/** Ubah profil venue: harga, deskripsi, alamat, telepon, jam buka, fasilitas, titik lokasi. */
r.patch('/venue', ah(async (req, res) => {
  const v = await myVenue(req);
  const b = req.body || {};
  const next = {
    price_per_hour: b.price_per_hour != null ? int(b.price_per_hour, 'Harga', { min: 10000, max: 5_000_000 }) : v.price_per_hour,
    description: text(b.description, 1000) ?? (b.description === undefined ? v.description : null),
    address: text(b.address, 200) ?? (b.address === undefined ? v.address : null),
    phone: text(b.phone, 20) ?? (b.phone === undefined ? v.phone : null),
    open_hour: b.open_hour != null ? int(b.open_hour, 'Jam buka', { min: 0, max: 23 }) : v.open_hour,
    close_hour: b.close_hour != null ? int(b.close_hour, 'Jam tutup', { min: 1, max: 24 }) : v.close_hour,
    facilities: Array.isArray(b.facilities) ? [...new Set(b.facilities.filter((f) => FACILITIES.includes(f)))] : v.facilities,
    lat: 'lat' in b ? num(b.lat, -90, 90, 'Latitude') : v.lat,
    lng: 'lng' in b ? num(b.lng, -180, 180, 'Longitude') : v.lng,
  };
  if (next.close_hour <= next.open_hour) throw new HttpError(400, 'Jam tutup harus setelah jam buka');
  if ((next.lat == null) !== (next.lng == null)) throw new HttpError(400, 'Isi latitude dan longitude sekaligus');
  const { rows } = await query(
    `UPDATE venues SET price_per_hour=$2, description=$3, address=$4, phone=$5, open_hour=$6, close_hour=$7,
            facilities=$8, lat=$9, lng=$10 WHERE id = $1 RETURNING *`,
    [v.id, next.price_per_hour, next.description, next.address, next.phone, next.open_hour, next.close_hour, next.facilities, next.lat, next.lng],
  );
  res.json({ venue: { ...rows[0], maps: mapsLinks(rows[0]) } });
}));

/* ---------- Lapangan (Lapangan 1, 2, 3, ...) ---------- */
const courtFields = (b, cur = {}) => ({
  name: text(b.name, 30) ?? cur.name,
  surface: b.surface === undefined ? cur.surface ?? null : text(b.surface, 40),
  size: b.size === undefined ? cur.size ?? null : text(b.size, 30),
  indoor: typeof b.indoor === 'boolean' ? b.indoor : cur.indoor ?? true,
});

r.post('/courts', ah(async (req, res) => {
  const v = await myVenue(req);
  const f = courtFields(req.body || {});
  if (!f.name) throw new HttpError(400, 'Nama lapangan wajib diisi');
  const { rows: n } = await query(`SELECT count(*)::int AS n FROM courts WHERE venue_id = $1`, [v.id]);
  if (n[0].n >= 20) throw new HttpError(400, 'Maksimal 20 lapangan');
  const { rows } = await query(
    `INSERT INTO courts (venue_id, name, surface, size, indoor, sort_order) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [v.id, f.name, f.surface, f.size, f.indoor, n[0].n + 1],
  );
  res.status(201).json({ court: rows[0] });
}));

r.patch('/courts/:id', ah(async (req, res) => {
  const v = await myVenue(req);
  const { rows: cur } = await query(`SELECT * FROM courts WHERE id = $1 AND venue_id = $2`, [int(req.params.id, 'id'), v.id]);
  if (!cur[0]) throw new HttpError(404, 'Lapangan tidak ditemukan');
  const f = courtFields(req.body || {}, cur[0]);
  const active = typeof req.body?.active === 'boolean' ? req.body.active : cur[0].active;
  if (!active && cur[0].active) {
    const { rows } = await query(
      `SELECT count(*)::int AS n FROM bookings WHERE court_id = $1 AND status IN ('aktif','hold') AND play_date >= $2`,
      [cur[0].id, nowWib().date],
    );
    if (rows[0].n) throw new HttpError(409, `Masih ada ${rows[0].n} booking mendatang di lapangan ini. Selesaikan atau batalkan dulu.`);
  }
  const { rows } = await query(
    `UPDATE courts SET name=$2, surface=$3, size=$4, indoor=$5, active=$6 WHERE id=$1 RETURNING *`,
    [cur[0].id, f.name, f.surface, f.size, f.indoor, active],
  );
  res.json({ court: rows[0] });
}));

/* ---------- Ulasan ---------- */
r.get('/reviews', ah(async (req, res) => {
  const v = await myVenue(req);
  const { rows } = await query(
    `SELECT rv.*, b.code AS booking_code FROM reviews rv LEFT JOIN bookings b ON b.id = rv.booking_id
      WHERE rv.venue_id = $1 ORDER BY rv.created_at DESC LIMIT 100`, [v.id]);
  const { rows: s } = await query(
    `SELECT round(avg(rating)::numeric,1) AS avg, count(*)::int AS count FROM reviews WHERE venue_id = $1 AND NOT hidden`, [v.id]);
  res.json({ reviews: rows, avg: s[0].avg == null ? null : Number(s[0].avg), count: s[0].count });
}));

r.post('/reviews/:id/reply', ah(async (req, res) => {
  const v = await myVenue(req);
  const reply = String(req.body?.reply || '').trim().slice(0, 500);
  if (!reply) throw new HttpError(400, 'Balasan tidak boleh kosong');
  const { rows } = await query(
    `UPDATE reviews SET reply = $3, replied_at = now() WHERE id = $1 AND venue_id = $2 RETURNING *`,
    [int(req.params.id, 'id'), v.id, reply],
  );
  if (!rows[0]) throw new HttpError(404, 'Ulasan tidak ditemukan');
  res.json({ review: rows[0] });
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

/** Foto per lapangan: maks 6 foto per lapangan, diunggah lewat server seperti foto venue. */
r.post('/courts/:id/photos/upload',
  express.raw({ type: Object.keys(IMAGE_TYPES), limit: '3mb' }),
  ah(async (req, res) => {
    if (!storageEnabled) throw new HttpError(501, 'Object storage belum dikonfigurasi (S3_*)');
    const v = await myVenue(req);
    const { rows: c } = await query(`SELECT id FROM courts WHERE id = $1 AND venue_id = $2`, [int(req.params.id, 'id'), v.id]);
    if (!c[0]) throw new HttpError(404, 'Lapangan tidak ditemukan');
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw new HttpError(400, 'Hanya JPG, PNG, atau WebP (maks 3 MB)');
    const { rows } = await query(`SELECT count(*)::int AS n FROM court_photos WHERE court_id = $1`, [c[0].id]);
    if (rows[0].n >= 6) throw new HttpError(400, 'Maksimal 6 foto per lapangan');
    const key = await putImage(`venues/${v.id}/courts/${c[0].id}`, req.get('content-type'), req.body);
    const ins = await query(`INSERT INTO court_photos (court_id, object_key) VALUES ($1,$2) RETURNING id`, [c[0].id, key]);
    res.status(201).json({ id: ins.rows[0].id, url: await photoUrl(key) });
  }));

r.delete('/courts/:id/photos/:pid', ah(async (req, res) => {
  const v = await myVenue(req);
  const { rows } = await query(
    `DELETE FROM court_photos cp USING courts c
      WHERE cp.id = $1 AND cp.court_id = $2 AND c.id = cp.court_id AND c.venue_id = $3 RETURNING cp.object_key`,
    [int(req.params.pid, 'pid'), int(req.params.id, 'id'), v.id]);
  if (!rows[0]) throw new HttpError(404, 'Foto tidak ditemukan');
  await deleteObject(rows[0].object_key).catch((e) => console.error('Hapus objek gagal', e));
  res.json({ ok: true });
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
  const courts = await query(`SELECT id, name, surface, indoor FROM courts WHERE venue_id = $1 AND active ORDER BY sort_order, name`, [v.id]);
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
    hariini: `b.status = 'aktif' AND b.play_date = '${nowWib().date}'`,
  }[st] || `b.status IN ('aktif','batal','hold')`;
  const { rows } = await query(
    `${BOOKING_SELECT} WHERE b.venue_id = $1 AND ${where} ORDER BY b.play_date DESC, b.start_hour ${st === 'hariini' ? 'ASC' : 'DESC'} LIMIT 200`,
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

/* ===== Scan tiket & check-in di kasir ===== */

/** Periksa tiket: apa saja yang menghalangi check-in, dan apa yang perlu diperhatikan kasir. */
function verdict(b) {
  const today = nowWib();
  const problems = [];
  const warnings = [];
  if (b.status === 'batal') problems.push('Booking sudah dibatalkan');
  else if (b.status === 'hold') problems.push('Booking belum dibayar (masih menunggu pembayaran)');
  else if (b.status === 'expired') problems.push('Booking kedaluwarsa karena tidak dibayar');
  if (b.status === 'aktif') {
    if (b.play_date < today.date) problems.push(`Tiket untuk tanggal ${b.play_date}, sudah lewat`);
    else if (b.play_date > today.date) problems.push(`Tiket untuk tanggal ${b.play_date}, belum hari ini`);
    else if (b.start_hour + b.duration <= today.hour) warnings.push('Jam main hari ini sudah selesai');
    else if (b.start_hour - today.hour > 1) warnings.push(`Datang lebih awal: main mulai ${b.start_hour}.00`);
  }
  if (b.checked_in_at) problems.push('Tiket sudah dipakai (sudah check-in)');
  const due = Math.max(0, b.total - b.paid_amount);
  if (due > 0 && b.status === 'aktif') warnings.push(`Sisa bayar di lokasi ${due}`);
  return { ok: problems.length === 0, problems, warnings, due_onsite: due };
}

async function bookingByCode(venueId, code) {
  const { rows } = await query(
    `${BOOKING_SELECT.replace('SELECT b.*', 'SELECT b.*, u.phone AS customer_phone, ck.name AS checked_in_by_name')}
       LEFT JOIN users u ON u.id = b.user_id LEFT JOIN users ck ON ck.id = b.checked_in_by
      WHERE b.code = $1 AND b.venue_id = $2`, [code, venueId]);
  return rows[0];
}

/** Hasil scan/ketik kode → detail booking + penilaian. Belum mengubah apa pun. */
r.post('/scan', ah(async (req, res) => {
  const v = await myVenue(req);
  const { code, signed } = parseTicket(req.body?.text);
  await expireHolds();
  const b = await bookingByCode(v.id, code);
  if (!b) throw new HttpError(404, `Tiket ${code} tidak ditemukan di ${v.name}`);
  res.json({ booking: b, signed, ...verdict(b) });
}));

/** Catat kedatangan. settle=true sekaligus menerima sisa bayar di kasir. Satu tiket hanya sekali. */
r.post('/bookings/:id/checkin', ah(async (req, res) => {
  const v = await myVenue(req);
  const id = int(req.params.id, 'id');
  const settle = req.body?.settle === true;
  const b = await tx(async (c) => {
    const { rows } = await c.query(`SELECT * FROM bookings WHERE id = $1 AND venue_id = $2 FOR UPDATE`, [id, v.id]);
    const bk = rows[0];
    if (!bk) throw new HttpError(404, 'Booking tidak ditemukan');
    const vd = verdict(bk);
    if (!vd.ok) throw new HttpError(bk.checked_in_at ? 409 : 400, vd.problems[0]);
    if (vd.due_onsite > 0 && !settle) throw new HttpError(400, `Masih ada sisa bayar Rp${vd.due_onsite.toLocaleString('id-ID')}. Terima dulu pembayarannya.`);
    const up = await c.query(
      `UPDATE bookings SET checked_in_at = now(), checked_in_by = $2, paid_amount = CASE WHEN $3 THEN total ELSE paid_amount END
        WHERE id = $1 RETURNING *`, [bk.id, req.user.id, settle]);
    return up.rows[0];
  });
  res.json({ booking: b, settled: settle });
}));

/** Batalkan check-in yang salah catat (hanya di hari yang sama). Pembayaran tidak diubah. */
r.delete('/bookings/:id/checkin', ah(async (req, res) => {
  const b = await venueBooking(req);
  if (!b.checked_in_at) throw new HttpError(400, 'Booking ini belum check-in');
  if (b.play_date !== nowWib().date) throw new HttpError(400, 'Check-in hanya bisa dibatalkan di hari yang sama');
  await query(`UPDATE bookings SET checked_in_at = NULL, checked_in_by = NULL WHERE id = $1`, [b.id]);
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
       COALESCE(sum(paid_amount) FILTER (WHERE status = 'aktif' AND source = 'app'), 0)::int     AS app_balance,
       count(*) FILTER (WHERE play_date = $2 AND status = 'aktif' AND checked_in_at IS NOT NULL)::int AS today_checked_in
     FROM bookings WHERE venue_id = $1`,
    [v.id, date],
  );
  const courts = await query(`SELECT count(*)::int AS n FROM courts WHERE venue_id = $1 AND active`, [v.id]);
  res.json({ ...rows[0], capacity_hours: courts.rows[0].n * (v.close_hour - v.open_hour) });
}));

export default r;
