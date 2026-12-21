import { Router } from 'express';
import { query, tx } from '../db.js';
import { markPaid } from '../lib/bookings.js';
import { ah } from '../lib/util.js';
import { provider } from '../payments/index.js';

const r = Router();

/**
 * Webhook dari penyedia pembayaran. Tanda tangan diverifikasi oleh adapter,
 * duplikasi ditangani lewat payments.provider_ref (idempoten).
 */
r.post('/payment', ah(async (req, res) => {
  const p = provider();
  const evt = p.parseWebhook(req);
  if (evt.status !== 'paid') return res.json({ ok: true, ignored: true });
  const { rows } = await query(`SELECT id FROM bookings WHERE code = $1`, [evt.bookingCode]);
  if (!rows[0]) return res.status(404).json({ error: 'Booking tidak ditemukan' });
  const out = await tx((c) => markPaid(c, {
    bookingId: rows[0].id, provider: p.name, providerRef: evt.providerRef, amount: evt.amount, raw: evt.raw,
  }));
  res.json({ ok: true, status: out.status });
}));

export default r;
