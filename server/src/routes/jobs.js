import { Router } from 'express';
import { query } from '../db.js';
import { expireHolds } from '../lib/bookings.js';
import { notify } from '../lib/notify.js';
import { HttpError, ah, nowWib } from '../lib/util.js';

/**
 * Dipanggil cron-job.org (atau GitHub Actions) dengan header x-cron-secret.
 *  - POST /jobs/cleanup  : lepas slot yang tidak dibayar (tiap 5–10 menit)
 *  - POST /jobs/reminder : kirim pengingat 2 jam sebelum main (tiap 15 menit)
 */
const r = Router();

r.use((req, _res, next) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.get('x-cron-secret') !== secret) return next(new HttpError(401, 'Unauthorized'));
  next();
});

r.post('/cleanup', ah(async (_req, res) => {
  await expireHolds();
  res.json({ ok: true });
}));

r.post('/reminder', ah(async (_req, res) => {
  const { date, hour } = nowWib();
  const { rows } = await query(
    `UPDATE bookings b SET reminded_at = now()
       FROM users u, venues v
      WHERE u.id = b.user_id AND v.id = b.venue_id
        AND b.status = 'aktif' AND b.reminded_at IS NULL
        AND b.play_date = $1 AND b.start_hour BETWEEN $2 AND $3
      RETURNING b.code, b.start_hour, b.duration, u.phone, u.name, v.name AS venue_name`,
    [date, hour + 1, hour + 2],
  );
  for (const b of rows) {
    await notify({ to: b.phone, message: `Halo ${b.name}, main di ${b.venue_name} jam ${b.start_hour}.00 hari ini. Kode ${b.code}.` });
  }
  res.json({ ok: true, reminded: rows.length });
}));

export default r;
