import { Router } from 'express';
import { events } from '../lib/notify.js';
import { listPromos, promoInput, savePromo } from '../lib/promos.js';
import { activateInvoice, invoiceCode, planInfo, proPrice } from '../lib/plan.js';
import { tx } from '../db.js';
import { query } from '../db.js';
import { auth } from '../lib/auth.js';
import { HttpError, ah, int } from '../lib/util.js';
import { BOOKING_SELECT } from './bookings.js';
import { photoUrl } from '../lib/storage.js';
import { balance } from '../lib/payouts.js';
import { DOC_COLS, DOC_KINDS, apiBase, checklist, docUrl, logEvent, publicDoc, refreshBadge } from '../lib/permits.js';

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
      (SELECT count(*)::int FROM disputes WHERE status = 'open')  AS disputes_open,
      (SELECT COALESCE(sum(amount), 0)::bigint FROM plan_invoices WHERE status = 'paid') AS subscription_revenue,
      (SELECT count(*)::int FROM venues WHERE plan_until >= (now() AT TIME ZONE 'Asia/Jakarta')::date AND EXISTS (SELECT 1 FROM plan_invoices i WHERE i.venue_id = venues.id AND i.status = 'paid')) AS venues_pro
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
    platform_revenue: revenue, promo_subsidy: Number(s.promo_subsidy), subscription_revenue: Number(s.subscription_revenue),
    // Take rate = pendapatan platform ÷ GMV aplikasi (walk-in tidak ikut karena tidak lewat platform)
    take_rate: gmvApp ? revenue / gmvApp : 0,
    per_venue: per.rows,
  });
}));

r.get('/venues', ah(async (req, res) => {
  const status = String(req.query.status || '');
  const { rows } = await query(
    `SELECT v.*, u.name AS owner_name, u.phone AS owner_phone,
            (SELECT count(*)::int FROM venue_documents d WHERE d.venue_id = v.id AND d.status = 'menunggu') AS docs_waiting,
            (SELECT count(*)::int FROM venue_documents d WHERE d.venue_id = v.id AND d.status = 'diterima') AS docs_ok,
            (SELECT verified FROM venue_bank_accounts b WHERE b.venue_id = v.id) AS bank_verified
       FROM venues v LEFT JOIN users u ON u.id = v.owner_id
      WHERE ($1 = '' OR v.status = $1) ORDER BY v.submitted_at ASC NULLS LAST, v.created_at DESC`,
    [status],
  );
  res.json({ venues: rows });
}));

/* ===== Penarikan dana mitra ===== */
r.get('/payouts', ah(async (req, res) => {
  const status = String(req.query.status || 'diminta');
  const { rows } = await query(
    `SELECT p.*, v.name AS venue_name, v.status AS venue_status, b.verified AS bank_verified,
            (b.account_no = p.account_no) AS bank_same
       FROM payouts p JOIN venues v ON v.id = p.venue_id LEFT JOIN venue_bank_accounts b ON b.venue_id = p.venue_id
      WHERE ($1 = 'semua' OR p.status = $1) ORDER BY p.created_at ${status === 'diminta' ? 'ASC' : 'DESC'} LIMIT 200`, [status]);
  const { rows: [t] } = await query(
    `SELECT COALESCE(sum(net) FILTER (WHERE status = 'diminta'), 0)::bigint AS waiting,
            count(*) FILTER (WHERE status = 'diminta')::int AS waiting_count,
            COALESCE(sum(net) FILTER (WHERE status = 'dibayar'), 0)::bigint AS paid,
            COALESCE(sum(fee) FILTER (WHERE status = 'dibayar'), 0)::bigint AS fees
       FROM payouts`);
  res.json({ payouts: rows, totals: { waiting: Number(t.waiting), waiting_count: t.waiting_count, paid: Number(t.paid), fees: Number(t.fees) } });
}));

r.get('/venues/:id/balance', ah(async (req, res) => {
  res.json(await balance({ query }, int(req.params.id, 'id')));
}));

r.post('/payouts/:id/:action', ah(async (req, res) => {
  const action = req.params.action;
  if (!['paid', 'reject'].includes(action)) throw new HttpError(404, 'Aksi tidak dikenal');
  const ref = String(req.body?.transfer_ref || '').trim().slice(0, 80);
  const note = String(req.body?.note || '').trim().slice(0, 300) || null;
  if (action === 'paid' && ref.length < 4) throw new HttpError(400, 'Isi nomor referensi transfer dari bank');
  if (action === 'reject' && !note) throw new HttpError(400, 'Tulis alasan penolakan untuk mitra');
  const { rows } = await query(
    `UPDATE payouts SET status = $2, transfer_ref = $3, note = COALESCE($4, note), processed_by = $5, processed_at = now()
      WHERE id = $1 AND status = 'diminta' RETURNING *`,
    [int(req.params.id, 'id'), action === 'paid' ? 'dibayar' : 'ditolak', action === 'paid' ? ref : null, note, req.user.id]);
  if (!rows[0]) throw new HttpError(409, 'Penarikan ini sudah diproses');
  events.payoutProcessed(rows[0]).catch((e) => console.error('[notify]', e.message));
  res.json({ payout: rows[0] });
}));

/* ===== Perizinan mitra ===== */
const STATUS_LABEL = { aktif: 'Disetujui', ditolak: 'Ditolak', diminta: 'Perlu perbaikan', dibekukan: 'Dibekukan' };
/** Aksi venue: [status asal yang boleh, status tujuan, catatan wajib?] */
const ACTIONS = {
  approve:      [['pending'], 'aktif', false],
  'request-fix': [['pending'], 'diminta', false],
  reject:       [['draf', 'pending', 'diminta'], 'ditolak', true],
  suspend:      [['aktif'], 'dibekukan', true],
  unsuspend:    [['dibekukan'], 'aktif', false],
};
ACTIONS['request-docs'] = ACTIONS['request-fix'];  // nama lama

r.get('/venues/:id/permit', ah(async (req, res) => {
  const id = int(req.params.id, 'id');
  const { rows: vr } = await query(
    `SELECT v.*, u.name AS owner_name, u.phone AS owner_phone, u.email AS owner_email
       FROM venues v LEFT JOIN users u ON u.id = v.owner_id WHERE v.id = $1`, [id]);
  const v = vr[0];
  if (!v) throw new HttpError(404, 'Venue tidak ditemukan');
  const { rows: docs } = await query(`SELECT ${DOC_COLS} FROM venue_documents WHERE venue_id = $1`, [id]);
  const { rows: bank } = await query(`SELECT * FROM venue_bank_accounts WHERE venue_id = $1`, [id]);
  const { rows: photos } = await query(`SELECT object_key FROM venue_photos WHERE venue_id = $1 ORDER BY id LIMIT 6`, [id]);
  const { rows: history } = await query(
    `SELECT e.action, e.note, e.created_at, u.name AS actor, u.role AS actor_role
       FROM venue_events e LEFT JOIN users u ON u.id = e.actor_id WHERE e.venue_id = $1 ORDER BY e.id DESC LIMIT 100`, [id]);
  const by = Object.fromEntries(docs.map((d) => [d.kind, d]));
  res.json({
    venue: v,
    kinds: Object.entries(DOC_KINDS).map(([kind, k]) => ({ kind, ...k, doc: by[kind] ? publicDoc(by[kind]) : null })),
    // Admin melihat nomor lengkap untuk dicocokkan dengan foto buku tabungan dan untuk pencairan.
    bank: bank[0] || null,
    photos: await Promise.all(photos.map((p) => photoUrl(p.object_key))),
    blockers: await checklist({ query }, v, { forApproval: true }),
    history,
  });
}));

r.get('/documents/:id/url', ah(async (req, res) => {
  const { rows } = await query(`SELECT ${DOC_COLS} FROM venue_documents WHERE id = $1`, [int(req.params.id, 'id')]);
  if (!rows[0]) throw new HttpError(404, 'Dokumen tidak ditemukan');
  const url = await docUrl(rows[0], apiBase(req));
  if (!url) throw new HttpError(410, 'Berkas sudah dihapus otomatis demi privasi');
  await logEvent({ query }, rows[0].venue_id, req.user.id, 'lihat_dokumen', DOC_KINDS[rows[0].kind].label);
  res.json({ url, content_type: rows[0].content_type });
}));

r.post('/documents/:id/review', ah(async (req, res) => {
  const status = req.body?.status;
  if (!['diterima', 'ditolak'].includes(status)) throw new HttpError(400, 'Status harus diterima atau ditolak');
  const note = String(req.body?.note || '').trim().slice(0, 300) || null;
  if (status === 'ditolak' && !note) throw new HttpError(400, 'Tulis alasan penolakan supaya mitra tahu apa yang diperbaiki');
  const out = await tx(async (c) => {
    const { rows } = await c.query(
      `SELECT d.id, d.kind, d.venue_id, d.purged_at, (d.file_key IS NOT NULL OR d.file_data IS NOT NULL) AS has, v.status AS vstatus
         FROM venue_documents d JOIN venues v ON v.id = d.venue_id WHERE d.id = $1 FOR UPDATE OF d`, [int(req.params.id, 'id')]);
    const d = rows[0];
    if (!d) throw new HttpError(404, 'Dokumen tidak ditemukan');
    if (!d.has) throw new HttpError(409, 'Berkas sudah dihapus, minta mitra mengunggah ulang');
    if (['draf', 'ditolak'].includes(d.vstatus)) throw new HttpError(409, 'Venue ini tidak sedang diajukan');
    await c.query(`UPDATE venue_documents SET status = $2, note = $3, reviewed_by = $4, reviewed_at = now() WHERE id = $1`, [d.id, status, status === 'ditolak' ? note : null, req.user.id]);
    if (d.kind === 'bank') await c.query(`UPDATE venue_bank_accounts SET verified = $2 WHERE venue_id = $1`, [d.venue_id, status === 'diterima']);
    await logEvent(c, d.venue_id, req.user.id, status === 'diterima' ? 'dokumen_diterima' : 'dokumen_ditolak', `${DOC_KINDS[d.kind].label}${note && status === 'ditolak' ? `: ${note}` : ''}`);
    await refreshBadge(c, d.venue_id);
    return d;
  });
  const { rows: v } = await query(`SELECT * FROM venues WHERE id = $1`, [out.venue_id]);
  if (['aktif', 'dibekukan'].includes(v[0].status)) events.docReviewed(v[0], DOC_KINDS[out.kind].label, status === 'diterima', note).catch((e) => console.error('[notify]', e.message));
  res.json({ ok: true, verified: v[0].verified });
}));

r.post('/venues/:id/:action', ah(async (req, res) => {
  const a = ACTIONS[req.params.action];
  if (!a) throw new HttpError(404, 'Aksi tidak dikenal');
  const [from, to, noteRequired] = a;
  const id = int(req.params.id, 'id');
  let note = String(req.body?.note || '').trim().slice(0, 500) || null;
  if (noteRequired && !note) throw new HttpError(400, 'Tulis alasannya; mitra akan menerima catatan ini');
  const venue = await tx(async (c) => {
    const { rows } = await c.query(`SELECT * FROM venues WHERE id = $1 FOR UPDATE`, [id]);
    const v = rows[0];
    if (!v) throw new HttpError(404, 'Venue tidak ditemukan');
    if (!from.includes(v.status)) throw new HttpError(409, `Aksi ini tidak berlaku untuk venue berstatus "${v.status}"`);
    if (to === 'aktif' && v.status === 'pending') {
      const blockers = await checklist(c, v, { forApproval: true });
      if (blockers.length) throw new HttpError(400, `Belum bisa disetujui: ${blockers.join('; ')}`);
    }
    if (to === 'diminta') {
      const { rows: bad } = await c.query(`SELECT kind, note FROM venue_documents WHERE venue_id = $1 AND status = 'ditolak'`, [id]);
      const list = bad.map((d) => `${DOC_KINDS[d.kind].label}: ${d.note}`);
      if (!note && !list.length) throw new HttpError(400, 'Tandai dokumen yang perlu diperbaiki atau tulis catatan');
      note = [note, ...list].filter(Boolean).join(' · ');
    }
    const { rows: up } = await c.query(
      `UPDATE venues SET status = $2, docs_note = $3, reviewed_at = CASE WHEN $2 IN ('aktif','ditolak','diminta') THEN now() ELSE reviewed_at END,
              -- uji coba Pro 30 hari dihitung sejak disetujui (bukan sejak mendaftar), kecuali sudah pernah berlangganan
              plan_until = CASE WHEN $4 AND NOT EXISTS (SELECT 1 FROM plan_invoices i WHERE i.venue_id = venues.id AND i.status = 'paid')
                                THEN GREATEST(plan_until, (now() AT TIME ZONE 'Asia/Jakarta')::date + 30) ELSE plan_until END
        WHERE id = $1 RETURNING *`, [id, to, to === 'aktif' ? null : note, to === 'aktif' && v.status === 'pending']);
    await logEvent(c, id, req.user.id, req.params.action === 'request-docs' ? 'request-fix' : req.params.action, note);
    await refreshBadge(c, id);
    return (await c.query(`SELECT * FROM venues WHERE id = $1`, [id])).rows[0] || up[0];
  });
  events.venueStatus(venue, STATUS_LABEL[to]).catch((e) => console.error('[notify]', e.message));
  res.json({ venue });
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
  const out = {};
  const put = async (key, v) => {
    await query(`INSERT INTO settings (key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [key, JSON.stringify(v)]);
    out[key] = v;
  };
  if (req.body?.service_fee !== undefined) await put('service_fee', int(req.body.service_fee, 'Biaya layanan', { min: 0, max: 100_000 }));
  if (req.body?.pro_price_month !== undefined) await put('pro_price_month', int(req.body.pro_price_month, 'Harga Pro', { min: 10_000, max: 5_000_000 }));
  if (req.body?.payout_fee !== undefined) await put('payout_fee', int(req.body.payout_fee, 'Biaya tarik dana', { min: 0, max: 50_000 }));
  if (req.body?.payout_min !== undefined) await put('payout_min', int(req.body.payout_min, 'Minimal tarik dana', { min: 10_000, max: 10_000_000 }));
  if (!Object.keys(out).length) throw new HttpError(400, 'Tidak ada pengaturan yang diubah');
  res.json(out);
}));

/* ===== Langganan Pro mitra ===== */
r.get('/subscriptions', ah(async (_req, res) => {
  const { rows: venues } = await query(
    `SELECT v.id, v.name, v.area, v.status, v.plan_until, u.name AS owner_name,
            EXISTS (SELECT 1 FROM plan_invoices i WHERE i.venue_id = v.id AND i.status = 'paid') AS paid_before
       FROM venues v JOIN users u ON u.id = v.owner_id ORDER BY v.plan_until DESC NULLS LAST, v.name`);
  const { rows: invoices } = await query(
    `SELECT i.id, i.code, i.months, i.amount, i.status, i.provider, i.period_from, i.period_to, i.note, i.created_at, i.paid_at, v.name AS venue_name
       FROM plan_invoices i JOIN venues v ON v.id = i.venue_id ORDER BY i.created_at DESC LIMIT 50`);
  const { rows: [sum] } = await query(
    `SELECT COALESCE(sum(amount), 0)::bigint AS total,
            COALESCE(sum(amount) FILTER (WHERE (paid_at AT TIME ZONE 'Asia/Jakarta')::date >= date_trunc('month', (now() AT TIME ZONE 'Asia/Jakarta'))::date), 0)::bigint AS this_month
       FROM plan_invoices WHERE status = 'paid'`);
  const list = venues.map((v) => ({ ...v, ...planInfo(v, { paidBefore: v.paid_before }) }));
  res.json({
    venues: list, invoices, price_month: await proPrice({ query }),
    revenue_total: Number(sum.total), revenue_month: Number(sum.this_month),
    counts: { pro: list.filter((v) => v.status === 'pro').length, trial: list.filter((v) => v.status === 'trial').length, free: list.filter((v) => v.status === 'free').length },
  });
}));

/** Perpanjang Pro manual (misal mitra bayar lewat transfer langsung, atau bonus). Tercatat sebagai tagihan 'manual'. */
r.post('/subscriptions/:id/extend', ah(async (req, res) => {
  const id = int(req.params.id, 'Venue');
  const months = int(req.body?.months, 'Durasi', { min: 1, max: 24 });
  const amount = int(req.body?.amount ?? 0, 'Nominal', { min: 0, max: 100_000_000 });
  const note = req.body?.note ? String(req.body.note).slice(0, 200) : null;
  const { rows: [v] } = await query(`SELECT id FROM venues WHERE id = $1`, [id]);
  if (!v) throw new HttpError(404, 'Venue tidak ditemukan');
  const out = await tx(async (c) => {
    const { rows: [inv] } = await c.query(
      `INSERT INTO plan_invoices (venue_id, code, months, amount, provider, note, created_by) VALUES ($1,$2,$3,$4,'manual',$5,$6) RETURNING id`,
      [id, invoiceCode(id), months, amount, note, req.user.id]);
    return activateInvoice(c, inv.id);
  });
  events.planActivated(out.invoice).catch(() => {});
  res.status(201).json({ invoice: out.invoice, plan_until: out.venue.plan_until });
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
