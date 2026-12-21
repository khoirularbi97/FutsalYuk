import crypto from 'node:crypto';
import { HttpError } from '../lib/util.js';

/**
 * Adapter pembayaran. Semua penyedia punya bentuk yang sama, jadi mengganti
 * "mock" dengan Midtrans/Xendit cukup menambah satu objek di sini (mengurangi lock-in).
 *
 *  createCharge(booking, amount) -> { provider, reference, qr_string, expires_at }
 *  parseWebhook(req)             -> { providerRef, bookingCode, status: 'paid'|'failed', amount, raw }
 */

const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET || 'dev-webhook-secret';

export const signBody = (rawBody) => crypto.createHmac('sha256', WEBHOOK_SECRET).update(rawBody).digest('hex');

const mock = {
  name: 'mock',
  async createCharge(b, amount) {
    return {
      provider: 'mock',
      reference: `MOCK-${b.code}`,
      // Isi QR palsu. Penyedia asli mengembalikan string QRIS sungguhan.
      qr_string: `00020101021226FUTSALYUK-MOCK|${b.code}|${amount}`,
      expires_at: b.hold_expires_at,
    };
  },
  parseWebhook(req) {
    const sig = req.get('x-signature') || '';
    const expected = signBody(req.rawBody || '');
    const ok = sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
    if (!ok) throw new HttpError(401, 'Tanda tangan webhook tidak valid');
    const { reference, booking_code, status, amount } = req.body || {};
    return { providerRef: reference, bookingCode: booking_code, status, amount: Number(amount), raw: req.body };
  },
};

// Contoh kerangka penyedia asli (belum aktif):
// const midtrans = { name: 'midtrans', async createCharge(b, amount) { /* panggil Core API QRIS */ }, parseWebhook(req) { /* cek signature_key */ } };

const providers = { mock };

export function provider() {
  const name = process.env.PAYMENT_PROVIDER || 'mock';
  const p = providers[name];
  if (!p) throw new Error(`PAYMENT_PROVIDER "${name}" belum diimplementasikan di src/payments`);
  return p;
}
