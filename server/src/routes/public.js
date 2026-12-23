import { Router } from 'express';
import { query } from '../db.js';
import { FREE_FEATURES, PRO_FEATURES, packages, proPrice } from '../lib/plan.js';
import { getServiceFee } from '../lib/bookings.js';
import { HttpError, ah } from '../lib/util.js';
import { DOC_TYPES } from '../lib/storage.js';
import { verifyDocLink } from '../lib/permits.js';

/** Data publik untuk landing page (tanpa login). Hanya angka ringkas, tidak ada data pribadi. */
const r = Router();

let cached = null;
let cachedAt = 0;

r.get('/landing', ah(async (_req, res) => {
  if (!cached || Date.now() - cachedAt > 5 * 60_000) {
    const { rows: [s] } = await query(`
      SELECT (SELECT count(*)::int FROM venues WHERE status = 'aktif') AS venues,
             (SELECT count(*)::int FROM courts c JOIN venues v ON v.id = c.venue_id WHERE v.status = 'aktif' AND c.active) AS courts,
             (SELECT count(*)::int FROM bookings WHERE status = 'aktif') AS bookings,
             (SELECT round(avg(rating)::numeric, 1)::float FROM reviews WHERE NOT hidden) AS rating,
             (SELECT count(*)::int FROM reviews WHERE NOT hidden) AS reviews,
             (SELECT array_agg(DISTINCT area ORDER BY area) FROM venues WHERE status = 'aktif') AS areas`);
    const price = await proPrice({ query });
    cached = {
      stats: s, service_fee: await getServiceFee({ query }),
      pro: { price_month: price, packages: packages(price), features: PRO_FEATURES, free_features: FREE_FEATURES, trial_days: 30 },
    };
    cachedAt = Date.now();
  }
  res.set('Cache-Control', 'public, max-age=300');
  res.json(cached);
}));

export default r;

/** Berkas dokumen perizinan yang disimpan di database: hanya lewat tautan bertanda tangan (5 menit). */
r.get('/docs/:id', ah(async (req, res) => {
  const id = String(req.params.id);
  if (!/^\d+$/.test(id) || !verifyDocLink(id, req.query.exp, req.query.sig)) throw new HttpError(403, 'Tautan tidak valid atau sudah kedaluwarsa');
  const { rows } = await query(`SELECT file_data, content_type FROM venue_documents WHERE id = $1 AND file_data IS NOT NULL`, [id]);
  if (!rows[0] || !DOC_TYPES[rows[0].content_type]) throw new HttpError(404, 'Berkas tidak ditemukan');
  res.set({
    'Content-Type': rows[0].content_type,
    'Content-Disposition': 'inline',
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'Referrer-Policy': 'no-referrer',
  });
  res.send(rows[0].file_data);
}));
