import webpush from 'web-push';
import { query } from '../db.js';

/**
 * Notifikasi: selalu disimpan di database (lonceng di aplikasi), lalu dikirim sebagai
 * Web Push ke semua perangkat pengguna yang sudah mengizinkan. Push butuh VAPID_PUBLIC_KEY
 * dan VAPID_PRIVATE_KEY (buat dengan `npm run vapid`); tanpa itu, lonceng tetap jalan.
 */
const PUB = process.env.VAPID_PUBLIC_KEY;
const PRIV = process.env.VAPID_PRIVATE_KEY;
export const pushEnabled = Boolean(PUB && PRIV);
export const vapidPublicKey = PUB || null;
if (pushEnabled) {
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@futsalyuk.id', PUB, PRIV);
}

/**
 * Kirim notifikasi ke satu atau beberapa pengguna. Aman dipanggil tanpa await:
 * kegagalan push hanya dicatat ke log, tidak menggagalkan proses utama.
 * key: kunci dedupe, notifikasi dengan kunci yang sama untuk orang yang sama tidak dibuat dua kali.
 */
export async function notify(userIds, { kind, title, body = null, url = null, key = null }) {
  const ids = [...new Set([].concat(userIds).filter(Boolean))];
  const created = [];
  for (const uid of ids) {
    const { rows } = await query(
      `INSERT INTO notifications (user_id, kind, title, body, url, dedupe_key) VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING RETURNING *`,
      [uid, kind, title, body, url, key]);
    if (rows[0]) created.push(rows[0]);
  }
  if (pushEnabled && created.length) {
    await Promise.allSettled(created.map(sendPush));
  }
  return created;
}

/** Versi "tembak lalu lupakan" untuk dipakai setelah respons/transaksi selesai. */
export function notifyLater(userIds, msg) {
  notify(userIds, msg).catch((e) => console.error('[notify]', e.message));
}

async function sendPush(n) {
  const { rows: subs } = await query(`SELECT * FROM push_subscriptions WHERE user_id = $1`, [n.user_id]);
  const { rows: [{ unread }] } = await query(`SELECT count(*)::int AS unread FROM notifications WHERE user_id = $1 AND read_at IS NULL`, [n.user_id]);
  const payload = JSON.stringify({ id: n.id, title: n.title, body: n.body, url: n.url || '/', tag: n.kind, badge: unread });
  await Promise.allSettled(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 60 * 60 * 6, urgency: 'high' });
      await query(`UPDATE push_subscriptions SET last_used_at = now() WHERE id = $1`, [s.id]);
    } catch (e) {
      // 404/410 = langganan sudah tidak berlaku (izin dicabut, aplikasi dihapus): hapus.
      if (e.statusCode === 404 || e.statusCode === 410) await query(`DELETE FROM push_subscriptions WHERE id = $1`, [s.id]);
      else console.error('[push]', e.statusCode || '', e.message);
    }
  }));
}

/* ---------- Penerima umum ---------- */
export async function venueOwner(venueId) {
  const { rows } = await query(`SELECT owner_id FROM venues WHERE id = $1`, [venueId]);
  return rows[0]?.owner_id || null;
}
export async function adminIds() {
  const { rows } = await query(`SELECT id FROM users WHERE role = 'admin'`);
  return rows.map((r) => r.id);
}

const rp = (n) => 'Rp' + Math.round(n || 0).toLocaleString('id-ID');
const jam = (b) => `${b.start_hour}.00–${b.start_hour + b.duration}.00`;
const tgl = (d) => new Intl.DateTimeFormat('id-ID', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(d + 'T00:00:00Z'));

async function bookingInfo(id) {
  const { rows } = await query(
    `SELECT b.*, v.name AS venue_name, v.owner_id, c.name AS court_name
       FROM bookings b JOIN venues v ON v.id = b.venue_id JOIN courts c ON c.id = b.court_id WHERE b.id = $1`, [id]);
  return rows[0];
}

/* ---------- Peristiwa ---------- */
export const events = {
  /** Pembayaran lewat aplikasi berhasil (webhook / simulasi). */
  async paid(bookingId) {
    const b = await bookingInfo(bookingId);
    if (!b) return;
    await notify(b.user_id, { kind: 'booking_paid', key: `paid:${b.id}`, title: 'Pembayaran berhasil, tiket siap', body: `${b.venue_name} · ${b.court_name} · ${tgl(b.play_date)} ${jam(b)}. Tunjukkan QR tiket ke kasir.`, url: '/app/booking' });
    await notify(b.owner_id, { kind: 'booking_new', key: `new:${b.id}`, title: `Booking baru: ${b.customer_name}`, body: `${b.court_name} · ${tgl(b.play_date)} ${jam(b)} · ${b.paid_amount < b.total ? `DP ${rp(b.paid_amount)}, sisa ${rp(b.total - b.paid_amount)} di kasir` : `lunas ${rp(b.total)}`}`, url: '/mitra/jadwal' });
  },
  /** Bayar setelah waktu tahan habis dan slot sudah diambil: perlu refund manual. */
  async latePayment(bookingId) {
    const b = await bookingInfo(bookingId);
    if (!b) return;
    await notify(b.user_id, { kind: 'payment_late', key: `late:${b.id}`, title: 'Slot sudah diambil, dana dikembalikan', body: `Pembayaran ${b.code} masuk setelah batas waktu. Tim FutsalYuk memproses pengembalian dana.`, url: '/app/booking' });
    await notify(await adminIds(), { kind: 'refund_needed', key: `late:${b.id}`, title: `Refund perlu diproses: ${b.code}`, body: `Pembayaran terlambat di ${b.venue_name}, slot sudah terisi.`, url: '/admin/sengketa' });
  },
  /** Pemain membatalkan sendiri. */
  async cancelledByPlayer(bookingId) {
    const b = await bookingInfo(bookingId);
    if (!b) return;
    await notify(b.owner_id, { kind: 'booking_cancelled', title: `Booking dibatalkan pemain: ${b.customer_name}`, body: `${b.court_name} · ${tgl(b.play_date)} ${jam(b)} kini kosong lagi.`, url: '/mitra/jadwal' });
  },
  /** Venue membatalkan: beri tahu pemain beserta refund. */
  async cancelledByVenue(bookingId, refundApp) {
    const b = await bookingInfo(bookingId);
    if (!b?.user_id) return;
    await notify(b.user_id, { kind: 'booking_cancelled', title: `Booking di ${b.venue_name} dibatalkan venue`, body: `${tgl(b.play_date)} ${jam(b)}.${refundApp ? ` Refund ${rp(refundApp)} diproses ke metode pembayaranmu.` : ''}`, url: '/app/booking' });
  },
  async reviewNew(review) {
    const owner = await venueOwner(review.venue_id);
    await notify(owner, { kind: 'review_new', title: `Ulasan baru ${'★'.repeat(review.rating)}${'☆'.repeat(5 - review.rating)}`, body: `${review.author_name}: ${review.comment ? review.comment.slice(0, 120) : '(tanpa komentar)'}`, url: '/mitra/ulasan' });
  },
  async reviewReplied(review) {
    if (!review.user_id) return;
    const { rows } = await query(`SELECT name FROM venues WHERE id = $1`, [review.venue_id]);
    await notify(review.user_id, { kind: 'review_reply', title: `${rows[0]?.name || 'Venue'} membalas ulasanmu`, body: review.reply.slice(0, 140), url: `/app/venue/${review.venue_id}` });
  },
  async venueRegistered(venue, again = false) {
    await notify(await adminIds(), { kind: 'venue_pending', title: again ? 'Mitra mengirim perbaikan dokumen' : 'Mitra baru menunggu verifikasi', body: `${venue.name} · ${venue.area}`, url: `/admin/verifikasi/${venue.id}` });
  },
  async permitDocAdded(venue, what) {
    await notify(await adminIds(), { kind: 'venue_pending', title: `Dokumen baru perlu diperiksa`, body: `${venue.name}: ${what}`, url: `/admin/verifikasi/${venue.id}` });
  },
  async docReviewed(venue, label, ok, note) {
    // Hanya diberitahukan saat venue sudah aktif; saat pengajuan, hasilnya dikirim bersama keputusan akhir.
    await notify(venue.owner_id, { kind: 'venue_status', title: ok ? `${label} diterima` : `${label} perlu diperbaiki`, body: ok ? venue.name : note || 'Unggah ulang dokumennya.', url: '/mitra/verifikasi' });
  },
  async venueRenamed(before, after) {
    const what = [before.name !== after.name && `nama "${before.name}" → "${after.name}"`, before.area !== after.area && `daerah ${before.area} → ${after.area}`].filter(Boolean).join(', ');
    await notify(await adminIds(), { kind: 'venue_renamed', title: `Mitra mengubah data venue`, body: `${what}.`, url: '/admin/verifikasi' });
  },
  async planActivated(inv) {
    const owner = await venueOwner(inv.venue_id);
    await notify(owner, { kind: 'plan', key: `planpaid:${inv.id}`, title: 'Paket Pro aktif', body: `Terima kasih! Pro ${inv.months} bulan aktif sampai ${tgl(inv.period_to)}.`, url: '/mitra/paket' });
    await notify(await adminIds(), { kind: 'plan', key: `planpaid:${inv.id}`, title: `Langganan Pro masuk ${rp(inv.amount)}`, body: `${inv.code} · ${inv.months} bulan`, url: '/admin/langganan' });
  },
  async payoutRequested(venue, p) {
    const rpx = (n) => `Rp${Number(n).toLocaleString('id-ID')}`;
    await notify(await adminIds(), { kind: 'payout', title: p.kind === 'mingguan' ? `Pencairan mingguan: ${venue.name}` : `Permintaan tarik dana: ${venue.name}`, body: `Transfer ${rpx(p.net)} ke ${p.bank_name}`, url: '/admin/pencairan' });
    if (p.kind === 'mingguan') await notify(venue.owner_id, { kind: 'payout', title: 'Pencairan mingguan diproses', body: `${rpx(p.net)} akan ditransfer ke ${p.bank_name} dalam 1×24 jam kerja.`, url: '/mitra/saldo' });
  },
  async payoutProcessed(p) {
    const owner = await venueOwner(p.venue_id);
    const rpx = (n) => `Rp${Number(n).toLocaleString('id-ID')}`;
    await notify(owner, p.status === 'dibayar'
      ? { kind: 'payout', title: `Dana ${rpx(p.net)} sudah ditransfer`, body: `${p.bank_name} · ref ${p.transfer_ref}`, url: '/mitra/saldo' }
      : { kind: 'payout', title: 'Penarikan dana ditolak', body: `${p.note || ''} Saldo dikembalikan.`, url: '/mitra/saldo' });
  },
  async venueStatus(venue, label) {
    const body = venue.status === 'aktif' ? `${venue.name} sudah tampil di aplikasi pemain.` : venue.docs_note || venue.name;
    await notify(venue.owner_id, { kind: 'venue_status', title: `Status venue: ${label}`, body, url: venue.status === 'aktif' ? '/mitra' : '/mitra/verifikasi' });
  },
};
