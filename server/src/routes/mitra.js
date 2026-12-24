import express, { Router } from 'express';
import { query, tx } from '../db.js';
import { auth } from '../lib/auth.js';
import { cancelBooking, createBooking, expireHolds } from '../lib/bookings.js';
import { IMAGE_TYPES, deleteObject, photoUrl, presignUpload, putImage, storageEnabled } from '../lib/storage.js';
import { HttpError, ah, int, isDate, nowWib, parseTicket } from '../lib/util.js';
import { FACILITIES } from '../lib/facilities.js';
import { mapsLinks } from './venues.js';
import { METHODS, assertOpen, onsiteByMethod, readPayment, recordPayment } from '../lib/cash.js';
import { BOOKING_SELECT } from './bookings.js';
import { events } from '../lib/notify.js';
import { listPromos, promoInput, savePromo } from '../lib/promos.js';
import { basePrice, dayPrices, loadPricing, ruleInput, ruleLabel } from '../lib/pricing.js';
import { FREE_FEATURES, PRO_FEATURES, activateInvoice, invoiceCode, isPro, packages, planInfo, proPrice, requirePro } from '../lib/plan.js';
import { provider } from '../payments/index.js';
import { syncPayment } from '../lib/payevents.js';
import { balance, createPayout, entries, feeFor, publicPayout, settings as payoutSettings, HOLD_DAYS } from '../lib/payouts.js';
import { DOC_COLS, DOC_KINDS, apiBase, checklist, docUrl, dropFile, logEvent, maskAccount, publicDoc, storeDoc } from '../lib/permits.js';

const later = (pr) => pr.catch((e) => console.error('[notify]', e.message));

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
    venue: { ...v, maps: mapsLinks(v), pro: isPro(v) },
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
       VALUES ($1,$2,$3,$4,$5,'draf',NULL) RETURNING *`,
      [req.user.id, name, area, address || null, price],
    );
    for (const [i, n] of courts.slice(0, 10).entries()) await c.query(`INSERT INTO courts (venue_id, name, sort_order) VALUES ($1,$2,$3)`, [rows[0].id, String(n).slice(0, 30), i + 1]);
    await logEvent(c, rows[0].id, req.user.id, 'dibuat', 'Venue didaftarkan (draf)');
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

/** Ubah profil venue: nama, daerah, harga, deskripsi, alamat, telepon, jam buka, fasilitas, titik lokasi. */
r.patch('/venue', ah(async (req, res) => {
  const v = await myVenue(req);
  const b = req.body || {};
  const name = b.name !== undefined ? String(b.name).trim().replace(/\s+/g, ' ') : v.name;
  const area = b.area !== undefined ? String(b.area).trim().replace(/\s+/g, ' ') : v.area;
  if (name.length < 3 || name.length > 80) throw new HttpError(400, 'Nama venue 3–80 karakter');
  if (area.length < 2 || area.length > 60) throw new HttpError(400, 'Daerah 2–60 karakter');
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
            facilities=$8, lat=$9, lng=$10, name=$11, area=$12 WHERE id = $1 RETURNING *`,
    [v.id, next.price_per_hour, next.description, next.address, next.phone, next.open_hour, next.close_hour, next.facilities, next.lat, next.lng, name, area],
  );
  if (name !== v.name || area !== v.area) {
    await logEvent({ query }, v.id, req.user.id, 'ubah_data', `${v.name} (${v.area}) → ${name} (${area})`);
    if (v.status === 'aktif') later(events.venueRenamed(v, rows[0]));
  }
  res.json({ venue: { ...rows[0], maps: mapsLinks(rows[0]) } });
}));

/* ---------- Perizinan: dokumen, rekening, pengajuan ---------- */
/** Dokumen boleh diubah saat draf/perlu perbaikan; saat aktif hanya untuk dokumen tambahan & ganti rekening. */
const EDITABLE = ['draf', 'diminta', 'aktif', 'dibekukan'];

r.get('/verification', ah(async (req, res) => {
  const v = await myVenue(req);
  const { rows: docs } = await query(`SELECT ${DOC_COLS} FROM venue_documents WHERE venue_id = $1`, [v.id]);
  const { rows: bank } = await query(`SELECT * FROM venue_bank_accounts WHERE venue_id = $1`, [v.id]);
  const { rows: log } = await query(`SELECT action, note, created_at FROM venue_events WHERE venue_id = $1 ORDER BY id DESC LIMIT 30`, [v.id]);
  const by = Object.fromEntries(docs.map((d) => [d.kind, d]));
  res.json({
    status: v.status, note: v.docs_note, submitted_at: v.submitted_at, reviewed_at: v.reviewed_at, verified: v.verified,
    editable: EDITABLE.includes(v.status),
    kinds: Object.entries(DOC_KINDS).map(([kind, k]) => ({ kind, ...k, doc: by[kind] ? publicDoc(by[kind]) : null })),
    bank: bank[0] ? { bank_name: bank[0].bank_name, account_name: bank[0].account_name, account_masked: maskAccount(bank[0].account_no), verified: bank[0].verified } : null,
    missing: await checklist({ query }, v),
    history: log,
  });
}));

r.post('/verification/docs/:kind',
  express.raw({ type: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'], limit: '4mb' }),
  ah(async (req, res) => {
    const v = await myVenue(req);
    const kind = req.params.kind;
    if (!DOC_KINDS[kind]) throw new HttpError(404, 'Jenis dokumen tidak dikenal');
    if (!EDITABLE.includes(v.status)) throw new HttpError(409, v.status === 'pending' ? 'Dokumen sedang ditinjau admin, tunggu hasilnya dulu' : 'Pengajuan ini sudah ditutup');
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw new HttpError(400, 'Berkas harus JPG, PNG, WebP, atau PDF (maks 4 MB)');
    const file = await storeDoc(v.id, kind, req.body);
    const name = String(req.get('x-file-name') || `${kind}`).replace(/[^\w .()-]/g, '').slice(0, 80) || kind;
    const old = await tx(async (c) => {
      const { rows: prev } = await c.query(`SELECT id, file_key FROM venue_documents WHERE venue_id = $1 AND kind = $2 FOR UPDATE`, [v.id, kind]);
      await c.query(
        `INSERT INTO venue_documents (venue_id, kind, file_key, file_data, content_type, file_name, size, status, note, uploaded_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'menunggu',NULL,now())
         ON CONFLICT (venue_id, kind) DO UPDATE SET file_key = EXCLUDED.file_key, file_data = EXCLUDED.file_data,
           content_type = EXCLUDED.content_type, file_name = EXCLUDED.file_name, size = EXCLUDED.size, status = 'menunggu',
           note = NULL, uploaded_at = now(), reviewed_by = NULL, reviewed_at = NULL, purged_at = NULL`,
        [v.id, kind, file.key, file.data, file.type, name, req.body.length]);
      if (kind === 'bank') await c.query(`UPDATE venue_bank_accounts SET verified = false WHERE venue_id = $1`, [v.id]);
      await logEvent(c, v.id, req.user.id, prev[0] ? 'unggah_ulang' : 'unggah', DOC_KINDS[kind].label);
      return prev[0];
    });
    if (old) await dropFile(old);
    // Saat venue sudah aktif, dokumen tambahan / rekening baru langsung masuk antrean admin.
    if (v.status === 'aktif' || v.status === 'dibekukan') later(events.permitDocAdded(v, DOC_KINDS[kind].label));
    const { rows } = await query(`SELECT ${DOC_COLS} FROM venue_documents WHERE venue_id = $1 AND kind = $2`, [v.id, kind]);
    res.status(201).json({ doc: publicDoc(rows[0]) });
  }));

/** Lihat berkas sendiri: tautan sementara 5 menit. */
r.get('/verification/docs/:kind/url', ah(async (req, res) => {
  const v = await myVenue(req);
  const { rows } = await query(`SELECT ${DOC_COLS} FROM venue_documents WHERE venue_id = $1 AND kind = $2`, [v.id, req.params.kind]);
  if (!rows[0]) throw new HttpError(404, 'Dokumen belum diunggah');
  const url = await docUrl(rows[0], apiBase(req));
  if (!url) throw new HttpError(410, 'Berkas sudah dihapus otomatis demi privasi');
  res.json({ url });
}));

r.put('/verification/bank', ah(async (req, res) => {
  const v = await myVenue(req);
  if (!EDITABLE.includes(v.status)) throw new HttpError(409, 'Data rekening tidak bisa diubah saat sedang ditinjau');
  const b = req.body || {};
  const bank = String(b.bank_name || '').trim().slice(0, 40);
  const holder = String(b.account_name || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  const no = String(b.account_no || '').replace(/[\s-]/g, '');
  if (bank.length < 2 || holder.length < 3) throw new HttpError(400, 'Isi nama bank dan nama pemilik rekening');
  if (!/^\d{6,20}$/.test(no)) throw new HttpError(400, 'Nomor rekening harus 6–20 angka');
  const { rows: prev } = await query(`SELECT * FROM venue_bank_accounts WHERE venue_id = $1`, [v.id]);
  const changed = !prev[0] || prev[0].bank_name !== bank || prev[0].account_name !== holder || prev[0].account_no !== no;
  if (changed) {
    await tx(async (c) => {
      await c.query(
        `INSERT INTO venue_bank_accounts (venue_id, bank_name, account_name, account_no, verified, updated_at) VALUES ($1,$2,$3,$4,false,now())
         ON CONFLICT (venue_id) DO UPDATE SET bank_name = $2, account_name = $3, account_no = $4, verified = false, updated_at = now()`,
        [v.id, bank, holder, no]);
      // Rekening berubah: foto buku tabungan harus diperiksa ulang untuk rekening baru.
      await c.query(`UPDATE venue_documents SET status = 'menunggu', note = NULL, reviewed_at = NULL, reviewed_by = NULL WHERE venue_id = $1 AND kind = 'bank'`, [v.id]);
      await logEvent(c, v.id, req.user.id, prev[0] ? 'ganti_rekening' : 'isi_rekening', `${bank} ${maskAccount(no)} a.n. ${holder}`);
    });
    if (prev[0] && (v.status === 'aktif' || v.status === 'dibekukan')) later(events.permitDocAdded(v, 'Rekening pencairan diganti'));
  }
  res.json({ bank: { bank_name: bank, account_name: holder, account_masked: maskAccount(no), verified: changed ? false : prev[0].verified }, changed });
}));

r.post('/verification/submit', ah(async (req, res) => {
  const v = await myVenue(req);
  if (!['draf', 'diminta'].includes(v.status)) throw new HttpError(409, v.status === 'pending' ? 'Pengajuan sudah dikirim dan sedang ditinjau' : 'Venue ini tidak sedang menunggu pengajuan');
  const missing = await checklist({ query }, v);
  if (missing.length) return res.status(400).json({ error: `Belum lengkap: ${missing.join('; ')}`, missing });
  const { rows } = await query(
    `UPDATE venues SET status = 'pending', submitted_at = now(), docs_note = NULL WHERE id = $1 AND status IN ('draf','diminta') RETURNING *`, [v.id]);
  if (!rows[0]) throw new HttpError(409, 'Status venue berubah, muat ulang halaman');
  await logEvent({ query }, v.id, req.user.id, v.status === 'diminta' ? 'diajukan_ulang' : 'diajukan', null);
  later(events.venueRegistered(rows[0], v.status === 'diminta'));
  res.json({ venue: rows[0] });
}));

/* ---------- Saldo & penarikan dana ---------- */
r.get('/balance', ah(async (req, res) => {
  const v = await myVenue(req);
  const conf = await payoutSettings({ query });
  const { rows: bank } = await query(`SELECT bank_name, account_name, account_no, verified FROM venue_bank_accounts WHERE venue_id = $1`, [v.id]);
  const { rows: payouts } = await query(`SELECT * FROM payouts WHERE venue_id = $1 ORDER BY id DESC LIMIT 30`, [v.id]);
  res.json({
    ...(await balance({ query }, v.id)),
    min: conf.min, fee: feeFor(v, 'manual', conf), fee_free: conf.fee, pro: isPro(v), hold_days: HOLD_DAYS,
    venue_status: v.status,
    bank: bank[0] ? { bank_name: bank[0].bank_name, account_name: bank[0].account_name, account_masked: maskAccount(bank[0].account_no), verified: bank[0].verified } : null,
    entries: await entries({ query }, v.id),
    payouts: payouts.map(publicPayout),
  });
}));

r.post('/payouts', ah(async (req, res) => {
  const v = await myVenue(req);
  const amount = int(req.body?.amount, 'Nominal', { min: 1, max: 1_000_000_000 });
  const out = await tx((c) => createPayout(c, v.id, { kind: 'manual', amount, userId: req.user.id }));
  later(events.payoutRequested(out.venue, out.payout));
  res.status(201).json({ payout: publicPayout(out.payout) });
}));

r.post('/payouts/:id/cancel', ah(async (req, res) => {
  const v = await myVenue(req);
  const { rows } = await query(
    `UPDATE payouts SET status = 'dibatalkan', processed_at = now(), note = 'Dibatalkan mitra'
      WHERE id = $1 AND venue_id = $2 AND status = 'diminta' AND kind = 'manual' RETURNING *`, [int(req.params.id, 'id'), v.id]);
  if (!rows[0]) throw new HttpError(409, 'Penarikan ini sudah diproses atau tidak bisa dibatalkan');
  res.json({ payout: publicPayout(rows[0]) });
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
  later(events.reviewReplied(rows[0]));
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
  const pricing = await loadPricing({ query }, v.id);
  res.json({
    date, price_per_hour: v.price_per_hour, open_hour: v.open_hour, close_hour: v.close_hour, courts: courts.rows, bookings: rows, now: nowWib(),
    prices: dayPrices(pricing, courts.rows.map((c) => c.id), date),
  });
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
  requirePro(v, 'Kasir walk-in');
  const { court_id, date, start_hour, duration = 1, name, payment, pay_later } = req.body || {};
  if (!isDate(date)) throw new HttpError(400, 'Tanggal tidak valid');
  const { rows } = await query(`SELECT id FROM courts WHERE id = $1 AND venue_id = $2`, [int(court_id, 'court_id'), v.id]);
  if (!rows[0]) throw new HttpError(404, 'Lapangan tidak ditemukan');
  await expireHolds();
  const out = await tx(async (c) => {
    const b = await createBooking(c, {
      courtId: rows[0].id, date,
      startHour: int(start_hour, 'start_hour', { min: 0, max: 23 }),
      duration: int(duration, 'duration', { min: 1, max: 6 }),
      payType: 'lunas', name: String(name || 'Walk-in').slice(0, 60), source: 'walkin',
    });
    if (pay_later === true) {
      // Bayar nanti: tercatat belum lunas sampai kasir menerima uangnya.
      const up = await c.query(`UPDATE bookings SET paid_amount = 0, paid_at = NULL WHERE id = $1 RETURNING *`, [b.id]);
      return { booking: up.rows[0], change: 0 };
    }
    const pay = readPayment(payment, b.total);
    await assertOpen(c, v.id);
    await recordPayment(c, { venueId: v.id, bookingId: b.id, method: pay.method, amount: b.total, tendered: pay.tendered, cashierId: req.user.id, cashierName: pay.cashierName });
    return { booking: b, change: pay.change };
  });
  res.status(201).json(out);
}));

async function venueBooking(req) {
  const v = await myVenue(req);
  const { rows } = await query(`SELECT * FROM bookings WHERE id = $1 AND venue_id = $2`, [int(req.params.id, 'id'), v.id]);
  if (!rows[0]) throw new HttpError(404, 'Booking tidak ditemukan');
  return rows[0];
}

/** Terima sisa bayar (DP atau walk-in bayar nanti) di kasir, dicatat sebagai transaksi kas. */
async function settleOnsite(c, req, venueId, bk) {
  const due = bk.total - bk.paid_amount;
  if (due <= 0) throw new HttpError(400, 'Booking ini sudah lunas');
  const pay = readPayment(req.body?.payment, due);
  await assertOpen(c, venueId);
  await recordPayment(c, { venueId, bookingId: bk.id, method: pay.method, amount: due, tendered: pay.tendered, cashierId: req.user.id, cashierName: pay.cashierName });
  await c.query(`UPDATE bookings SET paid_amount = total, paid_at = COALESCE(paid_at, now()) WHERE id = $1`, [bk.id]);
  return { due, change: pay.change, method: pay.method };
}

r.post('/bookings/:id/settle', ah(async (req, res) => {
  const v = await myVenue(req);
  const out = await tx(async (c) => {
    const { rows } = await c.query(`SELECT * FROM bookings WHERE id = $1 AND venue_id = $2 FOR UPDATE`, [int(req.params.id, 'id'), v.id]);
    if (!rows[0]) throw new HttpError(404, 'Booking tidak ditemukan');
    if (rows[0].status !== 'aktif') throw new HttpError(400, 'Booking tidak aktif');
    return settleOnsite(c, req, v.id, rows[0]);
  });
  res.json({ ok: true, ...out });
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
  requirePro(v, 'Scan tiket');
  const { code, signed } = parseTicket(req.body?.text);
  await expireHolds();
  const b = await bookingByCode(v.id, code);
  if (!b) throw new HttpError(404, `Tiket ${code} tidak ditemukan di ${v.name}`);
  res.json({ booking: b, signed, ...verdict(b) });
}));

/** Catat kedatangan. settle=true sekaligus menerima sisa bayar di kasir. Satu tiket hanya sekali. */
r.post('/bookings/:id/checkin', ah(async (req, res) => {
  const v = await myVenue(req);
  requirePro(v, 'Check-in');
  const id = int(req.params.id, 'id');
  const settle = req.body?.settle === true;
  const b = await tx(async (c) => {
    const { rows } = await c.query(`SELECT * FROM bookings WHERE id = $1 AND venue_id = $2 FOR UPDATE`, [id, v.id]);
    const bk = rows[0];
    if (!bk) throw new HttpError(404, 'Booking tidak ditemukan');
    const vd = verdict(bk);
    if (!vd.ok) throw new HttpError(bk.checked_in_at ? 409 : 400, vd.problems[0]);
    if (vd.due_onsite > 0 && !settle) throw new HttpError(400, `Masih ada sisa bayar Rp${vd.due_onsite.toLocaleString('id-ID')}. Terima dulu pembayarannya.`);
    const paid = vd.due_onsite > 0 ? await settleOnsite(c, req, v.id, bk) : null;
    const up = await c.query(`UPDATE bookings SET checked_in_at = now(), checked_in_by = $2 WHERE id = $1 RETURNING *`, [bk.id, req.user.id]);
    return { booking: up.rows[0], paid };
  });
  res.json({ booking: b.booking, settled: Boolean(b.paid), change: b.paid?.change || 0 });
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
  const v = await myVenue(req);
  const out = await tx(async (c) => {
    const { rows } = await c.query(`SELECT * FROM bookings WHERE id = $1 AND venue_id = $2 FOR UPDATE`, [int(req.params.id, 'id'), v.id]);
    const b = rows[0];
    if (!b) throw new HttpError(404, 'Booking tidak ditemukan');
    if (b.status !== 'aktif') throw new HttpError(400, 'Booking tidak aktif');
    // Uang yang dulu diterima di kasir dikembalikan dari kasir (dicatat keluar), sisanya lewat platform.
    const onsite = await onsiteByMethod(c, b.id);
    const cashBack = onsite.reduce((a, x) => a + x.net, 0);
    if (cashBack > 0) await assertOpen(c, v.id);
    for (const x of onsite) {
      await recordPayment(c, { venueId: v.id, bookingId: b.id, method: x.method, kind: 'refund', amount: -x.net, cashierId: req.user.id, cashierName: req.body?.cashier_name ? String(req.body.cashier_name).slice(0, 40) : null, note: 'Booking dibatalkan venue' });
    }
    const viaApp = b.source === 'app' ? Math.max(0, b.paid_amount - cashBack) : 0;
    await cancelBooking(c, b, viaApp + cashBack);
    return { id: b.id, refund_app: viaApp, refund_cashier: onsite.map((x) => ({ method: x.method, amount: x.net })) };
  });
  later(events.cancelledByVenue(out.id, out.refund_app));
  res.json({ ok: true, ...out });
}));

/* ===== Tarif: harga dasar venue & per lapangan, aturan per hari/jam ===== */
async function pricingView(v) {
  const p = await loadPricing({ query }, v.id);
  const { rows: courts } = await query(`SELECT id, name, price_per_hour FROM courts WHERE venue_id = $1 AND active ORDER BY sort_order, name`, [v.id]);
  return {
    price_per_hour: v.price_per_hour, open_hour: v.open_hour, close_hour: v.close_hour,
    courts: courts.map((c) => ({ ...c, effective: basePrice(p, c.id) })),
    pro: isPro(v),
    rules: (await query(`SELECT * FROM price_rules WHERE venue_id = $1 ORDER BY id`, [v.id])).rows
      .map((r) => ({ ...r, label: ruleLabel(r), court_name: courts.find((c) => c.id === r.court_id)?.name || null })),
  };
}

r.get('/pricing', ah(async (req, res) => {
  res.json(await pricingView(await myVenue(req)));
}));

/** Harga dasar venue + harga dasar tiap lapangan (null = ikut harga venue). */
r.put('/pricing/base', ah(async (req, res) => {
  const v = await myVenue(req);
  const b = req.body || {};
  const price = int(b.price_per_hour, 'Harga dasar', { min: 10000, max: 5_000_000 });
  const list = Array.isArray(b.courts) ? b.courts : [];
  await tx(async (c) => {
    await c.query(`UPDATE venues SET price_per_hour = $2 WHERE id = $1`, [v.id, price]);
    for (const x of list) {
      const own = x.price_per_hour === null || x.price_per_hour === '' ? null : int(x.price_per_hour, 'Harga lapangan', { min: 10000, max: 5_000_000 });
      await c.query(`UPDATE courts SET price_per_hour = $3 WHERE id = $1 AND venue_id = $2`, [int(x.id, 'Lapangan'), v.id, own === price ? null : own]);
    }
  });
  res.json(await pricingView({ ...v, price_per_hour: price }));
}));

async function ruleContext(v) {
  const { rows: courts } = await query(`SELECT id FROM courts WHERE venue_id = $1`, [v.id]);
  const { rows: others } = await query(`SELECT * FROM price_rules WHERE venue_id = $1`, [v.id]);
  return { courts, others };
}

r.post('/pricing/rules', ah(async (req, res) => {
  const v = await myVenue(req);
  requirePro(v, 'Aturan tarif');
  const { rows: n } = await query(`SELECT count(*)::int AS n FROM price_rules WHERE venue_id = $1`, [v.id]);
  if (n[0].n >= 40) throw new HttpError(400, 'Maksimal 40 aturan tarif');
  const r0 = ruleInput(req.body || {}, {}, await ruleContext(v));
  await query(`INSERT INTO price_rules (venue_id, court_id, name, days, start_hour, end_hour, price) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [v.id, r0.court_id, r0.name, r0.days ?? null, r0.start_hour, r0.end_hour, r0.price]);
  res.status(201).json(await pricingView(await myVenue(req)));
}));

r.patch('/pricing/rules/:id', ah(async (req, res) => {
  const v = await myVenue(req);
  requirePro(v, 'Aturan tarif');
  const { rows } = await query(`SELECT * FROM price_rules WHERE id = $1 AND venue_id = $2`, [int(req.params.id, 'id'), v.id]);
  if (!rows[0]) throw new HttpError(404, 'Aturan tidak ditemukan');
  const r0 = ruleInput(req.body || {}, rows[0], await ruleContext(v));
  await query(`UPDATE price_rules SET court_id = $2, name = $3, days = $4, start_hour = $5, end_hour = $6, price = $7 WHERE id = $1`,
    [r0.id, r0.court_id, r0.name, r0.days ?? null, r0.start_hour, r0.end_hour, r0.price]);
  res.json(await pricingView(await myVenue(req)));
}));

r.delete('/pricing/rules/:id', ah(async (req, res) => {
  const v = await myVenue(req);
  const { rowCount } = await query(`DELETE FROM price_rules WHERE id = $1 AND venue_id = $2`, [int(req.params.id, 'id'), v.id]);
  if (!rowCount) throw new HttpError(404, 'Aturan tidak ditemukan');
  res.json(await pricingView(v));
}));

/** Pratinjau harga satu lapangan selama seminggu (Min–Sab) dari tanggal tertentu. */
r.get('/pricing/week', ah(async (req, res) => {
  const v = await myVenue(req);
  const p = await loadPricing({ query }, v.id);
  const courtId = int(req.query.court_id, 'Lapangan');
  if (!(courtId in p.courtBase)) throw new HttpError(404, 'Lapangan tidak ditemukan');
  // tanggal acuan: Minggu terdekat ke belakang dari hari ini, supaya kolom Min..Sab
  const today = nowWib().date;
  const sun = new Date(Date.parse(today) - new Date(`${today}T00:00:00Z`).getUTCDay() * 86400_000);
  const days = Array.from({ length: 7 }, (_, i) => new Date(sun.getTime() + i * 86400_000).toISOString().slice(0, 10));
  res.json({ open_hour: v.open_hour, close_hour: v.close_hour, days: days.map((d) => dayPrices(p, [courtId], d)[courtId]) });
}));

/* ===== Promo venue (ditanggung mitra) ===== */
r.get('/promos', ah(async (req, res) => {
  const v = await myVenue(req);
  res.json({ promos: await listPromos({ query }, 'p.venue_id = $1', [v.id]) });
}));

r.post('/promos', ah(async (req, res) => {
  const v = await myVenue(req);
  requirePro(v, 'Promo venue');
  const p = await savePromo({ query }, { venueId: v.id, fundedBy: 'mitra', userId: req.user.id, data: promoInput(req.body || {}) });
  res.status(201).json({ promo: p });
}));

async function myPromo(req, v) {
  const { rows } = await query(`SELECT * FROM promos WHERE id = $1 AND venue_id = $2`, [int(req.params.id, 'id'), v.id]);
  if (!rows[0]) throw new HttpError(404, 'Promo tidak ditemukan');
  return rows[0];
}

r.patch('/promos/:id', ah(async (req, res) => {
  const v = await myVenue(req);
  const cur = await myPromo(req, v);
  if (!(Object.keys(req.body || {}).length === 1 && req.body.active === false)) requirePro(v, 'Promo venue');
  const p = await savePromo({ query }, { id: cur.id, data: promoInput(req.body || {}, cur) });
  res.json({ promo: p });
}));

/** Hapus promo yang belum pernah dipakai; yang sudah dipakai cukup dinonaktifkan (riwayat tetap ada). */
r.delete('/promos/:id', ah(async (req, res) => {
  const v = await myVenue(req);
  const cur = await myPromo(req, v);
  const { rows } = await query(`SELECT count(*)::int AS n FROM bookings WHERE promo_id = $1`, [cur.id]);
  if (rows[0].n) {
    await query(`UPDATE promos SET active = false WHERE id = $1`, [cur.id]);
    return res.json({ ok: true, deactivated: true });
  }
  await query(`DELETE FROM promos WHERE id = $1`, [cur.id]);
  res.json({ ok: true });
}));

/* ===== Rekap kas harian ===== */

async function cashReport(c, v, date) {
  const pays = await c.query(
    `SELECT p.*, b.code, b.customer_name, COALESCE(p.cashier_name, u.name) AS cashier
       FROM cash_payments p LEFT JOIN bookings b ON b.id = p.booking_id LEFT JOIN users u ON u.id = p.cashier_id
      WHERE p.venue_id = $1 AND p.biz_date = $2 ORDER BY p.created_at DESC, p.id DESC`, [v.id, date]);
  const by = Object.fromEntries(Object.keys(METHODS).map((m) => [m, { in: 0, out: 0, net: 0, count: 0 }]));
  const cashiers = {};
  for (const p of pays.rows) {
    const t = by[p.method];
    if (p.amount > 0) { t.in += p.amount; t.count++; } else t.out += -p.amount;
    t.net += p.amount;
    const k = p.cashier || '—';
    cashiers[k] ||= { name: k, tunai: 0, qris: 0, transfer: 0, total: 0, count: 0 };
    cashiers[k][p.method] += p.amount; cashiers[k].total += p.amount; cashiers[k].count++;
  }
  // Uang yang masuk lewat aplikasi (saldo platform), bukan uang di laci.
  const app = await c.query(
    `SELECT COALESCE(sum(b.paid_amount - COALESCE(cp.onsite, 0)), 0)::int AS amount, count(*)::int AS n
       FROM bookings b LEFT JOIN (SELECT booking_id, sum(amount) AS onsite FROM cash_payments GROUP BY booking_id) cp ON cp.booking_id = b.id
      WHERE b.venue_id = $1 AND b.source = 'app' AND b.status = 'aktif' AND b.paid_at IS NOT NULL
        AND (b.paid_at AT TIME ZONE 'Asia/Jakarta')::date = $2`, [v.id, date]);
  const unpaid = await c.query(
    `${BOOKING_SELECT} WHERE b.venue_id = $1 AND b.status = 'aktif' AND b.paid_amount < b.total AND b.play_date <= $2
      ORDER BY b.play_date DESC, b.start_hour LIMIT 50`, [v.id, date]);
  const closing = await c.query(`SELECT * FROM cash_closings WHERE venue_id = $1 AND biz_date = $2`, [v.id, date]);
  const total = Object.values(by).reduce((a, t) => a + t.net, 0);
  return {
    date, today: nowWib().date, methods: METHODS, by_method: by, total_cashier: total,
    cashiers: Object.values(cashiers), payments: pays.rows,
    app_income: app.rows[0], unpaid: unpaid.rows, closing: closing.rows[0] || null,
  };
}

r.get('/cash', ah(async (req, res) => {
  const v = await myVenue(req);
  requirePro(v, 'Rekap kas');
  const date = req.query.date ? String(req.query.date) : nowWib().date;
  if (!isDate(date)) throw new HttpError(400, 'Tanggal tidak valid');
  res.json(await cashReport({ query }, v, date));
}));

/** Tutup kas: hitung uang fisik, simpan selisih. Setelah ditutup, transaksi hari itu terkunci. */
r.post('/cash/close', ah(async (req, res) => {
  const v = await myVenue(req);
  requirePro(v, 'Tutup kas');
  const date = req.body?.date ? String(req.body.date) : nowWib().date;
  if (!isDate(date) || date > nowWib().date) throw new HttpError(400, 'Tanggal kas tidak valid');
  const opening = int(req.body?.opening_cash ?? 0, 'Modal awal', { min: 0, max: 100_000_000 });
  const counted = int(req.body?.counted_cash, 'Uang dihitung', { min: 0, max: 1_000_000_000 });
  const note = req.body?.note ? String(req.body.note).slice(0, 300) : null;
  const closedBy = req.body?.cashier_name ? String(req.body.cashier_name).slice(0, 40) : req.user.name;
  const row = await tx(async (c) => {
    await c.query(`SELECT id FROM venues WHERE id = $1 FOR UPDATE`, [v.id]); // cegah tutup kas ganda bersamaan
    await assertOpen(c, v.id, date);
    const rep = await cashReport(c, v, date);
    const expected = opening + rep.by_method.tunai.net;
    const diff = counted - expected;
    if (diff !== 0 && !note) throw new HttpError(400, `Ada selisih Rp${diff.toLocaleString('id-ID')}. Tulis catatan penyebabnya sebelum menutup kas.`);
    const totals = { by_method: rep.by_method, total_cashier: rep.total_cashier, app_income: rep.app_income.amount, transactions: rep.payments.length };
    const { rows } = await c.query(
      `INSERT INTO cash_closings (venue_id, biz_date, opening_cash, expected_cash, counted_cash, difference, totals, note, closed_by, closed_by_name)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [v.id, date, opening, expected, counted, diff, totals, note, req.user.id, closedBy]);
    return rows[0];
  });
  res.status(201).json({ closing: row });
}));

/** Buka kembali kas yang sudah ditutup (misal ada pembayaran susulan). */
r.delete('/cash/close', ah(async (req, res) => {
  const v = await myVenue(req);
  const date = req.query.date ? String(req.query.date) : nowWib().date;
  if (!isDate(date)) throw new HttpError(400, 'Tanggal tidak valid');
  const { rowCount } = await query(`DELETE FROM cash_closings WHERE venue_id = $1 AND biz_date = $2`, [v.id, date]);
  if (!rowCount) throw new HttpError(404, 'Kas tanggal ini belum ditutup');
  res.json({ ok: true });
}));

/* ===== Paket Gratis / Pro ===== */
async function planView(v) {
  const price = await proPrice({ query });
  const { rows: invoices } = await query(`SELECT * FROM plan_invoices WHERE venue_id = $1 ORDER BY created_at DESC LIMIT 20`, [v.id]);
  return {
    ...planInfo(v, { paidBefore: invoices.some((i) => i.status === 'paid') }),
    price_month: price, packages: packages(price), pro_features: PRO_FEATURES, free_features: FREE_FEATURES,
    invoices: invoices.map(({ qr_string, ...i }) => ({ ...i, payable: i.status === 'pending' && new Date(i.expires_at) > new Date() })),
  };
}

r.get('/plan', ah(async (req, res) => {
  res.json(await planView(await myVenue(req)));
}));

/** Buat tagihan langganan Pro (QRIS, berlaku 60 menit). Tagihan lama yang belum dibayar dibatalkan. */
r.post('/plan/checkout', ah(async (req, res) => {
  const v = await myVenue(req);
  if (v.status !== 'aktif') throw new HttpError(400, 'Venue harus sudah diverifikasi admin sebelum berlangganan Pro');
  const months = int(req.body?.months, 'Durasi');
  const pkg = packages(await proPrice({ query })).find((x) => x.months === months);
  if (!pkg) throw new HttpError(400, 'Pilih paket 1, 3, atau 12 bulan');
  const p = provider();
  // Tagihan yang masih menunggu: paket sama → buka lagi QRIS-nya; paket lain → batalkan dulu (juga di Midtrans).
  const { rows: open } = await query(`SELECT * FROM plan_invoices WHERE venue_id = $1 AND status = 'pending' ORDER BY id DESC`, [v.id]);
  for (const o of open) {
    if (o.provider === p.name && await syncPayment(o.code, { force: true })) {
      throw new HttpError(409, 'Pembayaran tagihan sebelumnya sudah masuk. Muat ulang halaman.');
    }
    const live = new Date(o.expires_at) > new Date(Date.now() + 5 * 60_000);
    if (live && o.months === months && o.amount === pkg.amount && o.provider === p.name && o.qr_string) {
      return res.json({ invoice: o, payment: invoicePayment(o), reused: true });
    }
    if (o.provider === p.name) await p.cancel({ code: o.code });
    await query(`UPDATE plan_invoices SET status = 'cancelled' WHERE id = $1 AND status = 'pending'`, [o.id]);
  }
  const code = invoiceCode(v.id);
  const expires = new Date(Date.now() + 60 * 60_000);
  const charge = await p.createCharge({
    code, hold_expires_at: expires, customer_name: v.name, expiry_minutes: 60,
    item_id: `pro-${months}m`, item_name: `FutsalYuk Pro ${pkg.label}`,
  }, pkg.amount);
  const { rows: [inv] } = await query(
    `INSERT INTO plan_invoices (venue_id, code, months, amount, provider, provider_ref, qr_string, qr_url, expires_at, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [v.id, code, months, pkg.amount, charge.provider, charge.reference, charge.qr_string, charge.qr_url || null, expires, req.user.id]);
  res.status(201).json({ invoice: inv, payment: invoicePayment(inv) });
}));

/** Data QRIS untuk membuka lagi tagihan yang masih menunggu bayar. */
function invoicePayment(inv) {
  if (inv.status !== 'pending' || !inv.qr_string) return null;
  return {
    qr_string: inv.qr_string, qr_url: inv.qr_url || null,
    sandbox: inv.provider === 'midtrans' && process.env.MIDTRANS_IS_PRODUCTION !== 'true',
    mock: inv.provider === 'mock',
  };
}

/** Batalkan tagihan yang belum dibayar (cek dulu ke penyedia supaya yang sudah dibayar tidak ikut batal). */
r.post('/plan/invoices/:id/cancel', ah(async (req, res) => {
  const v = await myVenue(req);
  const { rows: [inv] } = await query(`SELECT * FROM plan_invoices WHERE id = $1 AND venue_id = $2`, [int(req.params.id, 'id'), v.id]);
  if (!inv) throw new HttpError(404, 'Tagihan tidak ditemukan');
  const p = provider();
  if (inv.status === 'pending' && inv.provider === p.name && await syncPayment(inv.code, { force: true })) {
    throw new HttpError(409, 'Pembayaran tagihan ini sudah masuk, tagihan tidak dibatalkan.');
  }
  if (inv.status !== 'pending') throw new HttpError(409, 'Tagihan ini sudah tidak menunggu pembayaran');
  if (inv.provider === p.name) await p.cancel({ code: inv.code });
  await query(`UPDATE plan_invoices SET status = 'cancelled' WHERE id = $1 AND status = 'pending'`, [inv.id]);
  res.json({ ok: true });
}));

r.get('/plan/invoices/:id', ah(async (req, res) => {
  const v = await myVenue(req);
  const { rows: [inv] } = await query(`SELECT * FROM plan_invoices WHERE id = $1 AND venue_id = $2`, [int(req.params.id, 'id'), v.id]);
  if (!inv) throw new HttpError(404, 'Tagihan tidak ditemukan');
  if (inv.status === 'pending' && inv.provider === (process.env.PAYMENT_PROVIDER || 'mock') && await syncPayment(inv.code)) {
    Object.assign(inv, (await query(`SELECT * FROM plan_invoices WHERE id = $1`, [inv.id])).rows[0]);
  }
  if (inv.status === 'pending' && new Date(inv.expires_at) < new Date()) {
    await query(`UPDATE plan_invoices SET status = 'expired' WHERE id = $1 AND status = 'pending'`, [inv.id]);
    inv.status = 'expired';
  }
  res.json({ invoice: inv, payment: invoicePayment(inv), plan: planInfo((await myVenue(req)), { paidBefore: true }) });
}));

/** Mode demo (PAYMENT_PROVIDER=mock): anggap tagihan sudah dibayar. */
r.post('/plan/invoices/:id/simulate', ah(async (req, res) => {
  if ((process.env.PAYMENT_PROVIDER || 'mock') !== 'mock') throw new HttpError(404, 'Tidak tersedia');
  const v = await myVenue(req);
  const { rows: [inv] } = await query(`SELECT id FROM plan_invoices WHERE id = $1 AND venue_id = $2`, [int(req.params.id, 'id'), v.id]);
  if (!inv) throw new HttpError(404, 'Tagihan tidak ditemukan');
  const out = await tx((c) => activateInvoice(c, inv.id));
  if (out.status === 'paid') later(events.planActivated(out.invoice));
  res.json({ ok: true, status: out.status, plan_until: out.venue?.plan_until });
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
       COALESCE(sum(paid_amount + CASE WHEN promo_funded_by = 'platform' THEN discount ELSE 0 END) FILTER (WHERE status = 'aktif' AND source = 'app'), 0)::int AS app_balance,
       COALESCE(sum(discount) FILTER (WHERE status = 'aktif' AND promo_funded_by = 'platform'), 0)::int AS promo_subsidy,
       COALESCE(sum(discount) FILTER (WHERE status = 'aktif' AND promo_funded_by = 'mitra'), 0)::int    AS promo_given,
       count(*) FILTER (WHERE play_date = $2 AND status = 'aktif' AND checked_in_at IS NOT NULL)::int AS today_checked_in
     FROM bookings WHERE venue_id = $1`,
    [v.id, date],
  );
  const courts = await query(`SELECT count(*)::int AS n FROM courts WHERE venue_id = $1 AND active`, [v.id]);
  res.json({ ...rows[0], capacity_hours: courts.rows[0].n * (v.close_hour - v.open_hour) });
}));

export default r;
