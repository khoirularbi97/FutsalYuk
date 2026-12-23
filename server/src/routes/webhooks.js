import { Router } from 'express';
import { ah } from '../lib/util.js';
import { provider } from '../payments/index.js';
import { applyPaymentEvent } from '../lib/payevents.js';

const r = Router();

/**
 * Webhook dari penyedia pembayaran (Midtrans: "Payment Notification URL").
 * - tanda tangan diverifikasi oleh adapter
 * - nominal dicocokkan dengan tagihan
 * - duplikasi ditangani lewat payments.provider_ref (idempoten)
 * Selalu balas 200 untuk notifikasi yang sah supaya penyedia tidak mengirim ulang terus.
 */
r.post('/payment', ah(async (req, res) => {
  const evt = await provider().parseWebhook(req);
  res.json(await applyPaymentEvent(evt));
}));

export default r;
