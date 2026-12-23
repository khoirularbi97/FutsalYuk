import { Router } from 'express';
import { events } from '../lib/notify.js';
import { listPromos, promoInput, savePromo } from '../lib/promos.js';
import { query } from '../db.js';
import { auth } from '../lib/auth.js';
import { HttpError, ah, int } from '../lib/util.js';
import { BOOKING_SELECT } from './bookings.js';

const r = Router();
r.use(auth('admin'));

r.get('/stats', ah(async (_req, res) => {
  const { rows } = await query(`
    SELECT
      (SELECT count(*)::int FROM venues WHERE status = 'aktif')   AS venues_active,
      (SELECT count(*)::int FROM venues WHERE status = 'pending') AS venues_pending,
      (SELECT count(*)::int FROM users  WHERE role = 'pemain')    AS players,
      count(*) FILTER (WHERE status = 'aktif')::int                                   AS bookings_active,
      count(*) FILTER (WHERE status = 'aktif' AND source = 'app')::int                AS bookings_app,
      COALESCE(sum(total + CASE WHEN promo_funded_by = 'platform' THEN discount ELSE 0 END) FILTER (WHERE status = 'aktif'), 0)::bigint AS gmv,
      -- GMV aplikasi: harga sewa booking lewat aplikasi (potongan promo platform dihitung, karena mitra tetap dibayar penuh)
      COALESCE(sum(total + CASE WHEN promo_funded_by = 'platform' THEN discount ELSE 0 END) FILTER (WHERE status = 'aktif' AND source = 'app'), 0)::bigint AS gmv_app,
      -- Walk-in: dicatat kasir mitra, uangnya tidak lewat platform
      COALESCE(sum(total) FILTER (WHERE status = 'aktif' AND source = 'walkin'), 0)::bigint AS gmv_walkin,
      count(*) FILTER (WHERE status = 'aktif' AND source = 'walkin')::int AS bookings_walkin,
      (COALESCE(sum(service_fee) FILTER (WHERE status = 'aktif' AND source = 'app'), 0)
        - COALESCE(sum(discount) FILTER (WHERE status = 'aktif' AND promo_funded_by = 'platform'), 0))::bigint AS platform_revenue,
      COALESCE(sum(discount) FILTER (WHERE status = 'aktif' AND promo_funded_by = 'platform'), 0)::bigint AS promo_subsidy,
      (SELECT count(*)::int FROM disputes WHERE status = 'open')  AS disputes_open
    FROM bookings`);
  const per = await query(`
    SELECT v.id, v.name, count(b.id) FILTER (WHERE b.status = 'aktif')::int AS bookings,
           count(b.id) FILTER (WHERE b.status = 'aktif' AND b.source = 'app')::int AS bookings_app,
           COALESCE(sum(b.total + CASE WHEN b.promo_funded_by = 'platform' THEN b.discount ELSE 0 END) FILTER (WHERE b.status = 'aktif' AND b.source = 'app'), 0)::int AS gmv_app
      FROM venues v LEFT JOIN bookings b ON b.venue_id = v.id
     WHERE v.status = 'aktif' GROUP BY v.id ORDER BY bookings DESC`);
  const s = rows[0];
  const gmvApp = Number(s.gmv_app);
  const revenue = Number(s.platform_revenue);
  res.json({
    ...s, gmv: Number(s.gmv), gmv_app: gmvApp, gmv_walkin: Number(s.gmv_walkin),
    platform_revenue: revenue, promo_subsidy: Number(s.promo_subsidy),
    // Take rate = pendapatan platform ÷ GMV aplikasi (walk-in tidak ikut karena tidak lewat platform)
    take_rate: gmvApp ? revenue / gmvApp : 0,
    per_venue: per.rows,
  });
}));

r.get('/venues', ah(async (req, res) => {
  const status = String(req.query.status || '');
  const { rows } = await query(
    `SELECT v.*, u.name AS owner_name, u.phone AS owner_phone
       FROM venues v LEFT JOIN users u ON u.id = v.owner_id
      WHERE ($1 = '' OR v.status = $1) ORDER BY v.created_at DESC`,
    [status],
  );
  res.json({ venues: rows });
}));

const ACTIONS = { approve: ['aktif', 'Disetujui'], reject: ['ditolak', 'Ditolak'], 'request-docs': ['diminta', 'Dokumen diminta'] };
r.post('/venues/:id/:action', ah(async (req, res) => {
  const a = ACTIONS[req.params.action];
  if (!a) throw new HttpError(404, 'Aksi tidak dikenal');
  const { rows } = await query(
    `UPDATE venues SET status = $2, docs_note = COALESCE($3, docs_note) WHERE id = $1 RETURNING *`,
    [int(req.params.id, 'id'), a[0], req.body?.note || null],
  );
  if (!rows[0]) throw new HttpError(404, 'Venue tidak ditemukan');
  events.venueStatus(rows[0], a[1]).catch((e) => console.error('[notify]', e.message));
  res.json({ venue: rows[0] });
}));

/* ===== Promo platform (ditanggung FutsalYuk dari biaya layanan) ===== */
r.get('/promos', ah(async (_req, res) => {
  res.json({ promos: await listPromos({ query }, `p.funded_by = 'platform'`, []) });
}));

r.post('/promos', ah(async (req, res) => {
  const venueId = req.body?.venue_id ? int(req.body.venue_id, 'Venue') : null;
  const p = await savePromo({ query }, { venueId, fundedBy: 'platform', userId: req.user.id, data: promoInput(req.body || {}) });
  res.status(201).json({ promo: p });
}));

r.patch('/promos/:id', ah(async (req, res) => {
  const { rows } = await query(`SELECT * FROM promos WHERE id = $1 AND funded_by = 'platform'`, [int(req.params.id, 'id')]);
  if (!rows[0]) throw new HttpError(404, 'Promo tidak ditemukan');
  res.json({ promo: await savePromo({ query }, { id: rows[0].id, data: promoInput(req.body || {}, rows[0]) }) });
}));

r.get('/transactions', ah(async (req, res) => {
  const { rows } = await query(
    `${BOOKING_SELECT} WHERE b.status IN ('aktif','batal') ORDER BY b.created_at DESC LIMIT $1`,
    [Math.min(Number(req.query.limit) || 50, 200)],
  );
  res.json({ bookings: rows });
}));

r.get('/settings', ah(async (_req, res) => {
  const { rows } = await query(`SELECT key, value FROM settings`);
  res.json(Object.fromEntries(rows.map((x) => [x.key, x.value])));
}));

r.put('/settings', ah(async (req, res) => {
  const fee = int(req.body?.service_fee, 'Biaya layanan', { min: 0, max: 100_000 });
  await query(`INSERT INTO settings (key, value) VALUES ('service_fee', $1::jsonb)
               ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [JSON.stringify(fee)]);
  res.json({ service_fee: fee });
}));

r.get('/reviews', ah(async (_req, res) => {
  const { rows } = await query(`
    SELECT rv.*, v.name AS venue_name FROM reviews rv JOIN venues v ON v.id = rv.venue_id
     ORDER BY rv.hidden DESC, rv.rating ASC, rv.created_at DESC LIMIT 100`);
  res.json({ reviews: rows });
}));

r.post('/reviews/:id/:action(hide|show)', ah(async (req, res) => {
  const { rows } = await query(`UPDATE reviews SET hidden = $2 WHERE id = $1 RETURNING *`, [int(req.params.id, 'id'), req.params.action === 'hide']);
  if (!rows[0]) throw new HttpError(404, 'Ulasan tidak ditemukan');
  res.json({ review: rows[0] });
}));

r.get('/disputes', ah(async (_req, res) => {
  const { rows } = await query(`
    SELECT d.*, b.code AS booking_code, v.name AS venue_name
      FROM disputes d LEFT JOIN bookings b ON b.id = d.booking_id LEFT JOIN venues v ON v.id = b.venue_id
     ORDER BY (d.status = 'open') DESC, d.created_at DESC`);
  res.json({ disputes: rows });
}));

r.post('/disputes/:id/resolve', ah(async (req, res) => {
  const resolution = String(req.body?.resolution || '').slice(0, 200);
  if (!resolution) throw new HttpError(400, 'Isi keputusan');
  const { rows } = await query(
    `UPDATE disputes SET status = 'closed', resolution = $2 WHERE id = $1 RETURNING *`,
    [int(req.params.id, 'id'), resolution],
  );
  if (!rows[0]) throw new HttpError(404, 'Sengketa tidak ditemukan');
  res.json({ dispute: rows[0] });
}));

export default r;
