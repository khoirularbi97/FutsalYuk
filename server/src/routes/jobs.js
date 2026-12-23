import { Router } from 'express';
import { weeklyPayouts } from '../lib/payouts.js';
import { DOC_KINDS, PURGE_DAYS, PURGE_KINDS, dropFile, logEvent } from '../lib/permits.js';
import { query, tx } from '../db.js';
import { expireHolds } from '../lib/bookings.js';
import { events, notify } from '../lib/notify.js';
import { HttpError, ah, nowWib } from '../lib/util.js';

/**
 * Dipanggil cron-job.org (atau GitHub Actions) dengan header x-cron-secret.
 *  - POST /jobs/cleanup  : lepas slot yang tidak dibayar (tiap 5–10 menit)
 *  - POST /jobs/reminder : pengingat main ±2 jam sebelumnya, ajakan ulasan setelah main,
 *                          dan pengingat tutup kas untuk mitra (tiap 10–15 menit)
 * Semua notifikasi memakai kunci dedupe, jadi aman dipanggil berulang.
 */
/** Hapus berkas KTP & swafoto KTP 30 hari setelah keputusan akhir (disetujui/ditolak). Status dokumen tetap tercatat. */
async function purgeIdentityDocs() {
  const { rows } = await query(
    `SELECT d.id, d.file_key, d.venue_id, d.kind FROM venue_documents d JOIN venues v ON v.id = d.venue_id
      WHERE d.kind = ANY($1) AND d.purged_at IS NULL AND (d.file_key IS NOT NULL OR d.file_data IS NOT NULL)
        AND v.status IN ('aktif','ditolak','dibekukan') AND v.reviewed_at < now() - make_interval(days => $2)
        AND (d.status <> 'menunggu' OR v.status = 'ditolak')
      LIMIT 200`, [PURGE_KINDS, PURGE_DAYS]);
  for (const d of rows) {
    await dropFile(d);
    await query(`UPDATE venue_documents SET file_key = NULL, file_data = NULL, purged_at = now() WHERE id = $1`, [d.id]);
    await logEvent({ query }, d.venue_id, null, 'berkas_dihapus', `${DOC_KINDS[d.kind].label} dihapus otomatis (${PURGE_DAYS} hari setelah keputusan)`);
  }
  return rows.length;
}

const r = Router();

r.use((req, _res, next) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.get('x-cron-secret') !== secret) return next(new HttpError(401, 'Unauthorized'));
  next();
});

r.post('/cleanup', ah(async (_req, res) => {
  await expireHolds();
  const purged = await purgeIdentityDocs();
  res.json({ ok: true, purged });
}));

r.post('/reminder', ah(async (_req, res) => {
  const { date, hour } = nowWib();
  const yesterday = new Date(Date.parse(date) - 86400_000).toISOString().slice(0, 10);

  // 1) Pengingat main: booking aktif yang mulai dalam 1–2 jam ke depan.
  const due = await query(
    `UPDATE bookings b SET reminded_at = now()
       FROM venues v, courts c
      WHERE v.id = b.venue_id AND c.id = b.court_id AND b.user_id IS NOT NULL
        AND b.status = 'aktif' AND b.reminded_at IS NULL
        AND b.play_date = $1 AND b.start_hour BETWEEN $2 AND $3
      RETURNING b.id, b.user_id, b.code, b.start_hour, b.duration, b.total, b.paid_amount, v.name AS venue_name, c.name AS court_name`,
    [date, hour + 1, hour + 2]);
  for (const b of due.rows) {
    const sisa = b.total - b.paid_amount;
    await notify(b.user_id, {
      kind: 'reminder', key: `remind:${b.id}`, url: '/app/booking',
      title: `Main jam ${b.start_hour}.00 hari ini`,
      body: `${b.venue_name} · ${b.court_name}. Datang 10 menit lebih awal dan tunjukkan QR tiket.${sisa > 0 ? ` Sisa bayar di kasir Rp${sisa.toLocaleString('id-ID')}.` : ''}`,
    });
  }

  // 2) Ajakan ulasan: sudah selesai main (hari ini/kemarin), belum diulas.
  const ended = await query(
    `SELECT b.id, b.user_id, b.venue_id, v.name AS venue_name FROM bookings b JOIN venues v ON v.id = b.venue_id
      WHERE b.status = 'aktif' AND b.user_id IS NOT NULL
        AND ((b.play_date = $1 AND b.start_hour + b.duration <= $3) OR b.play_date = $2)
        AND NOT EXISTS (SELECT 1 FROM reviews rv WHERE rv.booking_id = b.id)
      LIMIT 200`, [date, yesterday, hour]);
  let asked = 0;
  for (const b of ended.rows) {
    asked += (await notify(b.user_id, { kind: 'review_ask', key: `review:${b.id}`, url: '/app/booking', title: `Gimana mainnya di ${b.venue_name}?`, body: 'Beri rating dan ulasan singkat, bantu pemain lain memilih lapangan.' })).length;
  }

  // 3) Pengingat tutup kas: mulai jam 22, venue yang punya transaksi kasir hari ini tapi belum tutup kas.
  let cash = 0;
  if (hour >= 22) {
    const open = await query(
      `SELECT v.id, v.owner_id, v.name, sum(p.amount)::int AS total FROM cash_payments p JOIN venues v ON v.id = p.venue_id
        WHERE p.biz_date = $1 AND NOT EXISTS (SELECT 1 FROM cash_closings k WHERE k.venue_id = v.id AND k.biz_date = $1)
        GROUP BY v.id`, [date]);
    for (const v of open.rows) {
      cash += (await notify(v.owner_id, { kind: 'cash_close', key: `cash:${v.id}:${date}`, url: '/mitra/kas', title: 'Jangan lupa tutup kas hari ini', body: `${v.name}: Rp${v.total.toLocaleString('id-ID')} diterima di kasir. Hitung uang di laci lalu tutup kas.` })).length;
    }
  }

  // 4) Paket Pro/uji coba hampir habis (3 hari & 1 hari sebelum) dan baru saja habis.
  let plan = 0;
  const soon = await query(
    `SELECT v.id, v.owner_id, v.name, v.plan_until, (v.plan_until - $1::date) AS left_days FROM venues v
      WHERE v.plan_until IS NOT NULL AND (v.plan_until - $1::date) IN (3, 1, -1)`, [date]);
  for (const v of soon.rows) {
    const left = Number(v.left_days);
    plan += (await notify(v.owner_id, {
      kind: 'plan', key: `planexp:${v.id}:${v.plan_until}:${left}`, url: '/mitra/paket',
      title: left > 0 ? `Paket Pro berakhir ${left === 1 ? 'besok' : `dalam ${left} hari`}` : 'Paket Pro sudah berakhir',
      body: left > 0 ? `${v.name}: perpanjang supaya kasir, scan tiket, rekap kas, promo, dan tarif malam tetap jalan.` : `${v.name} kembali ke paket Gratis. Promo venue & aturan tarif dijeda sampai Pro diperpanjang.`,
    })).length;
  }

  const weekly = await weeklyPayouts({ query }, tx);
  for (const w of weekly) await events.payoutRequested(w.venue, w.payout).catch(() => {});

  res.json({ ok: true, reminded: due.rows.length, review_asked: asked, cash_close: cash, plan_notice: plan, weekly_payouts: weekly.length });
}));

export default r;
