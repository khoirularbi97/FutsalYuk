import { Router } from 'express';
import { query } from '../db.js';
import { expireHolds } from '../lib/bookings.js';
import { photoUrl } from '../lib/storage.js';
import { HttpError, ah, int, isDate, nowWib } from '../lib/util.js';

const r = Router();

/** Daftar venue aktif + jumlah jam kosong hari ini. */
r.get('/', ah(async (req, res) => {
  await expireHolds();
  const q = String(req.query.q || '').trim();
  const { date, hour } = nowWib();
  const { rows: venues } = await query(
    `SELECT v.id, v.name, v.area, v.address, v.distance_km, v.price_per_hour, v.open_hour, v.close_hour,
            (SELECT count(*)::int FROM courts c WHERE c.venue_id = v.id AND c.active) AS courts,
            (SELECT object_key FROM venue_photos p WHERE p.venue_id = v.id ORDER BY p.id LIMIT 1) AS photo_key
       FROM venues v
      WHERE v.status = 'aktif' AND ($1 = '' OR v.name ILIKE '%' || $1 || '%' OR v.area ILIKE '%' || $1 || '%')
      ORDER BY ${req.query.sort === 'murah' ? 'v.price_per_hour' : 'v.distance_km NULLS LAST'}`,
    [q],
  );
  const { rows: taken } = await query(
    `SELECT c.venue_id, count(*)::int AS n FROM booking_slots s JOIN courts c ON c.id = s.court_id
      WHERE s.active AND s.play_date = $1 AND s.hour > $2 GROUP BY c.venue_id`,
    [date, hour],
  );
  const takenBy = Object.fromEntries(taken.map((t) => [t.venue_id, t.n]));
  res.json({
    venues: await Promise.all(venues.map(async (v) => {
      const hoursLeft = Math.max(0, v.close_hour - Math.max(v.open_hour, hour + 1));
      const { photo_key, ...rest } = v;
      return {
        ...rest,
        distance_km: v.distance_km == null ? null : Number(v.distance_km),
        free_today: Math.max(0, hoursLeft * v.courts - (takenBy[v.id] || 0)),
        photo_url: photo_key ? await photoUrl(photo_key) : null,
      };
    })),
  });
}));

r.get('/:id', ah(async (req, res) => {
  const id = int(req.params.id, 'id');
  const { rows } = await query(`SELECT * FROM venues WHERE id = $1 AND status = 'aktif'`, [id]);
  if (!rows[0]) throw new HttpError(404, 'Venue tidak ditemukan');
  const courts = await query(`SELECT id, name, surface FROM courts WHERE venue_id = $1 AND active ORDER BY name`, [id]);
  const photos = await query(`SELECT object_key FROM venue_photos WHERE venue_id = $1 ORDER BY id`, [id]);
  const { owner_id, docs_note, ...v } = rows[0];
  res.json({
    venue: { ...v, distance_km: v.distance_km == null ? null : Number(v.distance_km) },
    courts: courts.rows,
    photos: (await Promise.all(photos.rows.map((p) => photoUrl(p.object_key)))).filter(Boolean),
  });
}));

/** Jam yang sudah terisi per lapangan pada satu tanggal. */
r.get('/:id/availability', ah(async (req, res) => {
  const id = int(req.params.id, 'id');
  const date = String(req.query.date || '');
  if (!isDate(date)) throw new HttpError(400, 'Parameter date wajib YYYY-MM-DD');
  await expireHolds();
  const { rows } = await query(
    `SELECT s.court_id, s.hour FROM booking_slots s JOIN courts c ON c.id = s.court_id
      WHERE c.venue_id = $1 AND s.play_date = $2 AND s.active`,
    [id, date],
  );
  const taken = {};
  for (const x of rows) (taken[x.court_id] ||= []).push(x.hour);
  const now = nowWib();
  res.json({ date, taken, past_until: date === now.date ? now.hour : date < now.date ? 24 : -1 });
}));

export default r;
