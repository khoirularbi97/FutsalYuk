import { Router } from 'express';
import { query } from '../db.js';
import { auth } from '../lib/auth.js';
import { notify, pushEnabled, vapidPublicKey } from '../lib/notify.js';
import { HttpError, ah } from '../lib/util.js';

const r = Router();
r.use(auth());

const unread = async (uid) => (await query(`SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL`, [uid])).rows[0].n;

/** Daftar notifikasi terbaru + jumlah belum dibaca. */
r.get('/', ah(async (req, res) => {
  const { rows } = await query(
    `SELECT id, kind, title, body, url, read_at, created_at FROM notifications WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT 40`, [req.user.id]);
  res.json({ notifications: rows, unread: await unread(req.user.id) });
}));

/** Ringan, untuk dicek berkala oleh aplikasi. */
r.get('/unread', ah(async (req, res) => {
  res.json({ unread: await unread(req.user.id) });
}));

/** Tandai dibaca: { ids: [..] } atau { all: true }. */
r.post('/read', ah(async (req, res) => {
  const { ids, all } = req.body || {};
  if (all === true) {
    await query(`UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL`, [req.user.id]);
  } else if (Array.isArray(ids) && ids.length) {
    const list = ids.map(Number).filter(Number.isInteger).slice(0, 100);
    await query(`UPDATE notifications SET read_at = now() WHERE user_id = $1 AND id = ANY($2::int[]) AND read_at IS NULL`, [req.user.id, list]);
  } else throw new HttpError(400, 'Pilih notifikasi yang ditandai');
  res.json({ unread: await unread(req.user.id) });
}));

/* ===== Web Push ===== */
r.get('/push', ah(async (req, res) => {
  const { rows } = await query(`SELECT count(*)::int AS n FROM push_subscriptions WHERE user_id = $1`, [req.user.id]);
  res.json({ enabled: pushEnabled, public_key: vapidPublicKey, devices: rows[0].n });
}));

r.post('/push/subscribe', ah(async (req, res) => {
  if (!pushEnabled) throw new HttpError(503, 'Push notification belum diaktifkan di server');
  const s = req.body?.subscription;
  const endpoint = s?.endpoint;
  if (typeof endpoint !== 'string' || !/^https:\/\//.test(endpoint) || endpoint.length > 1000 || !s.keys?.p256dh || !s.keys?.auth) {
    throw new HttpError(400, 'Data langganan push tidak valid');
  }
  // Satu endpoint = satu perangkat. Kalau perangkat dipakai akun lain, pindahkan ke akun yang sedang masuk.
  await query(
    `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, user_agent) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, user_agent = EXCLUDED.user_agent`,
    [req.user.id, endpoint, String(s.keys.p256dh).slice(0, 200), String(s.keys.auth).slice(0, 100), String(req.get('user-agent') || '').slice(0, 200)]);
  res.status(201).json({ ok: true });
}));

r.post('/push/unsubscribe', ah(async (req, res) => {
  const endpoint = req.body?.endpoint;
  if (typeof endpoint !== 'string') throw new HttpError(400, 'Endpoint wajib diisi');
  await query(`DELETE FROM push_subscriptions WHERE endpoint = $1 AND user_id = $2`, [endpoint, req.user.id]);
  res.json({ ok: true });
}));

/** Kirim notifikasi uji ke akun sendiri. */
r.post('/test', ah(async (req, res) => {
  await notify(req.user.id, { kind: 'test', title: 'Notifikasi FutsalYuk aktif', body: 'Kamu akan menerima kabar booking, pembayaran, dan pengingat main di perangkat ini.', url: '/' });
  res.json({ ok: true });
}));

export default r;
