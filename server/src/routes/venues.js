import { Router } from 'express';
import { eligibleHours, promoLabel, publicPromo } from '../lib/promos.js';
import { basePrice, dayPrices, loadPricing, priceRange } from '../lib/pricing.js';
import { query } from '../db.js';
import { expireHolds } from '../lib/bookings.js';
import { photoUrl } from '../lib/storage.js';
import { HttpError, ah, int, isDate, nowWib } from '../lib/util.js';

const r = Router();

/** Promo otomatis (tanpa kode) yang masih berlaku untuk venue-venue ini, termasuk promo platform. */
async function autoPromos(venueIds, today) {
  const { rows } = await query(
    `SELECT p.* FROM promos p LEFT JOIN venues v ON v.id = p.venue_id
      WHERE p.code IS NULL AND p.active AND (p.venue_id IS NULL OR p.venue_id = ANY($1::int[]))
        AND (p.funded_by = 'platform' OR v.plan_until >= $2)
        AND (p.valid_until IS NULL OR p.valid_until >= $2)
        AND (p.quota IS NULL OR (SELECT count(*) FROM bookings b WHERE b.promo_id = p.id AND b.status IN ('hold','aktif')) < p.quota)
        AND NOT p.new_users_only
      ORDER BY p.id`, [venueIds, today]);
  return rows;
}
const promosFor = (all, venueId) => all.filter((p) => p.venue_id === null || p.venue_id === venueId);


/** Jarak dua titik (km), rumus haversine. */
export function distanceKm(lat1, lng1, lat2, lng2) {
  const rad = (d) => (d * Math.PI) / 180;
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

const coord = (v, min, max) => {
  const n = Number(v);
  return v != null && v !== '' && Number.isFinite(n) && n >= min && n <= max ? n : null;
};

export const mapsLinks = (v) => (v.lat != null && v.lng != null
  ? {
      google: `https://www.google.com/maps/search/?api=1&query=${v.lat},${v.lng}`,
      directions: `https://www.google.com/maps/dir/?api=1&destination=${v.lat},${v.lng}`,
      embed: `https://www.openstreetmap.org/export/embed.html?bbox=${v.lng - 0.006},${v.lat - 0.004},${v.lng + 0.006},${v.lat + 0.004}&layer=mapnik&marker=${v.lat},${v.lng}`,
    }
  : v.address ? { google: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${v.name} ${v.address}`)}` } : null);

const RATING = `
  (SELECT round(avg(rating)::numeric, 1) FROM reviews rv WHERE rv.venue_id = v.id AND NOT rv.hidden) AS rating_avg,
  (SELECT count(*)::int FROM reviews rv WHERE rv.venue_id = v.id AND NOT rv.hidden) AS rating_count`;

/** Daftar venue aktif + jam kosong hari ini, rating, dan jarak (kalau lat/lng pemain dikirim). */
r.get('/', ah(async (req, res) => {
  await expireHolds();
  const q = String(req.query.q || '').trim();
  const myLat = coord(req.query.lat, -90, 90);
  const myLng = coord(req.query.lng, -180, 180);
  const { date, hour } = nowWib();
  const { rows: venues } = await query(
    `SELECT v.id, v.name, v.area, v.address, v.distance_km, v.lat, v.lng, v.price_per_hour, v.open_hour, v.close_hour, v.facilities, v.verified,
            (SELECT count(*)::int FROM courts c WHERE c.venue_id = v.id AND c.active) AS courts,
            (SELECT object_key FROM venue_photos p WHERE p.venue_id = v.id ORDER BY p.id LIMIT 1) AS photo_key,
            ${RATING}
       FROM venues v
      WHERE v.status = 'aktif' AND ($1 = '' OR v.name ILIKE '%' || $1 || '%' OR v.area ILIKE '%' || $1 || '%')`,
    [q],
  );
  const { rows: taken } = await query(
    `SELECT c.venue_id, count(*)::int AS n FROM booking_slots s JOIN courts c ON c.id = s.court_id
      WHERE s.active AND s.play_date = $1 AND s.hour > $2 GROUP BY c.venue_id`,
    [date, hour],
  );
  const takenBy = Object.fromEntries(taken.map((t) => [t.venue_id, t.n]));
  const promos = await autoPromos(venues.map((v) => v.id), date);
  let list = await Promise.all(venues.map(async (v) => {
    const range = priceRange(await loadPricing({ query }, v.id));
    const hoursLeft = Math.max(0, v.close_hour - Math.max(v.open_hour, hour + 1));
    const { photo_key, ...rest } = v;
    const dist = myLat != null && myLng != null && v.lat != null && v.lng != null
      ? Math.round(distanceKm(myLat, myLng, v.lat, v.lng) * 10) / 10
      : v.distance_km == null ? null : Number(v.distance_km);
    return {
      ...rest,
      distance_km: dist,
      rating_avg: v.rating_avg == null ? null : Number(v.rating_avg),
      free_today: Math.max(0, hoursLeft * v.courts - (takenBy[v.id] || 0)),
      photo_url: photo_key ? await photoUrl(photo_key) : null,
      price_from: range.min, price_to: range.max,
      promo: (() => {
        const best = promosFor(promos, v.id).sort((a, b) => (b.kind === 'percent' ? b.value * range.min / 100 : b.value) - (a.kind === 'percent' ? a.value * range.min / 100 : a.value))[0];
        return best ? promoLabel(best) : null;
      })(),
    };
  }));
  const sort = req.query.sort;
  const by = {
    murah: (a, b) => a.price_from - b.price_from,
    rating: (a, b) => (b.rating_avg ?? 0) - (a.rating_avg ?? 0) || b.rating_count - a.rating_count,
  }[sort] || ((a, b) => (a.distance_km ?? 1e9) - (b.distance_km ?? 1e9));
  list = list.sort(by);
  res.json({ venues: list, located: myLat != null });
}));

/** Detail venue: lapangan, fasilitas, lokasi, foto, ringkasan rating, ulasan terbaru. */
r.get('/:id', ah(async (req, res) => {
  const id = int(req.params.id, 'id');
  const { rows } = await query(`SELECT v.*, ${RATING} FROM venues v WHERE v.id = $1 AND v.status = 'aktif'`, [id]);
  if (!rows[0]) throw new HttpError(404, 'Venue tidak ditemukan');
  const courts = await query(
    `SELECT id, name, surface, indoor, size FROM courts WHERE venue_id = $1 AND active ORDER BY sort_order, name`, [id]);
  const pricing = await loadPricing({ query }, id);
  for (const c of courts.rows) c.price_per_hour = basePrice(pricing, c.id);
  const cphotos = await query(
    `SELECT cp.court_id, cp.object_key FROM court_photos cp JOIN courts c ON c.id = cp.court_id
      WHERE c.venue_id = $1 AND c.active ORDER BY cp.id`, [id]);
  for (const c of courts.rows) {
    c.photos = (await Promise.all(cphotos.rows.filter((p) => p.court_id === c.id).map((p) => photoUrl(p.object_key)))).filter(Boolean);
  }
  const photos = await query(`SELECT object_key FROM venue_photos WHERE venue_id = $1 ORDER BY id`, [id]);
  const breakdown = await query(
    `SELECT rating, count(*)::int AS n FROM reviews WHERE venue_id = $1 AND NOT hidden GROUP BY rating`, [id]);
  const reviews = await query(
    `SELECT id, author_name, rating, comment, reply, replied_at, created_at FROM reviews
      WHERE venue_id = $1 AND NOT hidden ORDER BY created_at DESC LIMIT 5`, [id]);
  const { owner_id, docs_note, ...v } = rows[0];
  res.json({
    venue: {
      ...v,
      distance_km: v.distance_km == null ? null : Number(v.distance_km),
      rating_avg: v.rating_avg == null ? null : Number(v.rating_avg),
      maps: mapsLinks(v),
      price_from: priceRange(pricing).min, price_to: priceRange(pricing).max,
    },
    courts: courts.rows,
    photos: (await Promise.all(photos.rows.map((p) => photoUrl(p.object_key)))).filter(Boolean),
    rating: {
      avg: v.rating_avg == null ? null : Number(v.rating_avg),
      count: v.rating_count,
      breakdown: Object.fromEntries([5, 4, 3, 2, 1].map((s) => [s, breakdown.rows.find((b) => b.rating === s)?.n || 0])),
    },
    reviews: reviews.rows,
    promos: (await autoPromos([id], nowWib().date)).map(publicPromo),
  });
}));

/** Semua ulasan (berhalaman). */
r.get('/:id/reviews', ah(async (req, res) => {
  const id = int(req.params.id, 'id');
  const page = Math.max(1, Number(req.query.page) || 1);
  const { rows } = await query(
    `SELECT id, author_name, rating, comment, reply, replied_at, created_at FROM reviews
      WHERE venue_id = $1 AND NOT hidden ORDER BY created_at DESC LIMIT 20 OFFSET $2`,
    [id, (page - 1) * 20],
  );
  res.json({ reviews: rows, page });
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
  // Jam yang kena promo otomatis pada tanggal ini (untuk tanda harga coret di jadwal).
  const promos = (await autoPromos([id], now.date)).filter((p) => (!p.valid_from || date >= p.valid_from) && (!p.valid_until || date <= p.valid_until));
  const promo_hours = [...new Set(promos.flatMap((p) => eligibleHours(p, date, Array.from({ length: 24 }, (_, h) => h))))].sort((a, b) => a - b);
  const pricing = await loadPricing({ query }, id);
  const { rows: cs } = await query(`SELECT id FROM courts WHERE venue_id = $1 AND active`, [id]);
  res.json({ date, taken, past_until: date === now.date ? now.hour : date < now.date ? 24 : -1, promo_hours, prices: dayPrices(pricing, cs.map((c) => c.id), date) });
}));

export default r;
