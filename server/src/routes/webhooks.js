import { Router } from 'express';
import { events } from '../lib/notify.js';
import { query, tx } from '../db.js';
import { dueNow, markPaid } from '../lib/bookings.js';
import { ah } from '../lib/util.js';
import { provider } from '../payments/index.js';

const r = Router();

/**
 * Webhook dari penyedia pembayaran (Midtrans: "Payment Notification URL").
 * - tanda tangan diverifikasi oleh adapter
 * - nominal dicocokkan dengan tagihan
 * - duplikasi ditangani lewat payments.provider_ref (idempoten)
 * Selalu balas 200 untuk notifikasi yang sah supaya penyedia tidak mengirim ulang terus.
 */
r.post('/payment', ah(async (req, res) => {
  const p = provider();
  const evt = await p.parseWebhook(req);
  const { rows } = await query(`SELECT * FROM bookings WHERE code = $1`, [evt.bookingCode]);
  const b = rows[0];
  if (!b) return res.json({ ok: true, ignored: 'booking tidak ditemukan' });

  if (evt.status === 'failed') {
    // Tagihan kedaluwarsa/dibatalkan di sisi penyedia: lepas slot yang masih ditahan.
    await tx(async (c) => {
      const u = await c.query(`UPDATE bookings SET status = 'expired' WHERE id = $1 AND status = 'hold' RETURNING id`, [b.id]);
      if (u.rows.length) await c.query(`UPDATE booking_slots SET active = false WHERE booking_id = $1`, [b.id]);
    });
    return res.json({ ok: true, status: 'released' });
  }
  if (evt.status !== 'paid') return res.json({ ok: true, status: evt.status });

  const expected = dueNow(b) + b.service_fee;
  if (evt.amount !== expected) {
    console.error(`Nominal tidak cocok untuk ${b.code}: ${evt.amount} vs ${expected}`);
    await query(
      `INSERT INTO payments (booking_id, provider, provider_ref, amount, status, raw)
       VALUES ($1,$2,$3,$4,'amount_mismatch',$5) ON CONFLICT (provider_ref) DO NOTHING`,
      [b.id, p.name, evt.providerRef, evt.amount, evt.raw],
    );
    return res.json({ ok: true, status: 'amount_mismatch' });
  }

  const out = await tx((c) => markPaid(c, { bookingId: b.id, provider: p.name, providerRef: evt.providerRef, amount: evt.amount, raw: evt.raw }));
  const fire = out.status === 'paid' ? events.paid(b.id) : out.status === 'late' ? events.latePayment(b.id) : null;
  fire?.catch((e) => console.error('[notify]', e.message));
  res.json({ ok: true, status: out.status });
}));

export default r;
