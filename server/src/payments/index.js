import crypto from 'node:crypto';
import { HttpError } from '../lib/util.js';

/**
 * Adapter pembayaran. Semua penyedia punya bentuk yang sama, jadi berganti
 * penyedia cukup lewat PAYMENT_PROVIDER (mengurangi lock-in).
 *
 *  createCharge(booking, amount) -> { provider, reference, qr_string, qr_url?, expires_at, sandbox? }
 *  parseWebhook(req)             -> { providerRef, bookingCode, status: 'paid'|'failed'|'pending', amount, raw }
 *  cancel(booking)               -> batalkan tagihan yang belum dibayar (boleh gagal diam-diam)
 */

const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET || 'dev-webhook-secret';
export const signBody = (rawBody) => crypto.createHmac('sha256', WEBHOOK_SECRET).update(rawBody).digest('hex');

const safeEqual = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

/* ---------------- mock: simulasi untuk demo/tugas ---------------- */
const mock = {
  name: 'mock',
  async createCharge(b, amount) {
    return {
      provider: 'mock',
      reference: `MOCK-${b.code}`,
      qr_string: `00020101021226FUTSALYUK-MOCK|${b.code}|${amount}`,
      expires_at: b.hold_expires_at,
    };
  },
  async parseWebhook(req) {
    if (!safeEqual(req.get('x-signature') || '', signBody(req.rawBody || ''))) throw new HttpError(401, 'Tanda tangan webhook tidak valid');
    const { reference, booking_code, status, amount } = req.body || {};
    return { providerRef: reference, bookingCode: booking_code, status, amount: Number(amount), raw: req.body };
  },
  async cancel() {},
};

/* ---------------- Midtrans Core API: QRIS ---------------- */
// Sandbox: https://dashboard.sandbox.midtrans.com  |  Produksi: https://dashboard.midtrans.com
const MT_KEY = process.env.MIDTRANS_SERVER_KEY || '';
const MT_PROD = process.env.MIDTRANS_IS_PRODUCTION === 'true';
const MT_BASE = (process.env.MIDTRANS_BASE_URL || (MT_PROD ? 'https://api.midtrans.com' : 'https://api.sandbox.midtrans.com')).replace(/\/$/, '');

async function mt(path, { method = 'GET', body, headers = {} } = {}) {
  if (!MT_KEY) throw new Error('MIDTRANS_SERVER_KEY belum diisi');
  const res = await fetch(MT_BASE + path, {
    method,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: 'Basic ' + Buffer.from(MT_KEY + ':').toString('base64'),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  const data = await res.json().catch(() => ({}));
  return { http: res.status, data };
}

const MT_STATUS = { settlement: 'paid', capture: 'paid', pending: 'pending', expire: 'failed', cancel: 'failed', deny: 'failed', failure: 'failed' };
const mtStatus = (d) => (d.transaction_status === 'capture' && d.fraud_status && d.fraud_status !== 'accept' ? 'pending' : MT_STATUS[d.transaction_status] || 'pending');

const midtrans = {
  name: 'midtrans',
  async createCharge(b, amount) {
    const headers = process.env.MIDTRANS_NOTIFICATION_URL ? { 'X-Override-Notification': process.env.MIDTRANS_NOTIFICATION_URL } : {};
    const { http, data } = await mt('/v2/charge', {
      method: 'POST',
      headers,
      body: {
        payment_type: 'qris',
        transaction_details: { order_id: b.code, gross_amount: amount },
        qris: { acquirer: 'gopay' },
        custom_expiry: { expiry_duration: b.expiry_minutes || 10, unit: 'minute' },
        item_details: [{ id: b.item_id || `court-${b.court_id}`, name: (b.item_name || `Sewa lapangan ${b.duration} jam`).slice(0, 50), price: amount, quantity: 1 }],
        customer_details: { first_name: String(b.customer_name || 'Pemain').slice(0, 50) },
      },
    });
    if (http >= 400 || !['200', '201'].includes(String(data.status_code))) {
      console.error('Midtrans charge gagal', http, data);
      throw new HttpError(502, `Gagal membuat tagihan QRIS: ${data.status_message || 'penyedia pembayaran tidak merespons'}`);
    }
    return {
      provider: 'midtrans',
      reference: data.transaction_id,
      qr_string: data.qr_string,
      qr_url: data.actions?.find((a) => a.name === 'generate-qr-code')?.url || null,
      expires_at: b.hold_expires_at,
      sandbox: !MT_PROD,
    };
  },
  /** Notifikasi HTTP Midtrans: cek signature SHA512, lalu cocokkan ulang ke API status (tidak percaya isi body begitu saja). */
  async parseWebhook(req) {
    const n = req.body || {};
    const expected = crypto.createHash('sha512').update(`${n.order_id}${n.status_code}${n.gross_amount}${MT_KEY}`).digest('hex');
    if (!n.signature_key || !safeEqual(String(n.signature_key), expected)) {
      // Penyebab tersering: MIDTRANS_SERVER_KEY di server berbeda dengan akun/lingkungan yang membuat transaksi.
      console.warn(`[webhook] tanda tangan Midtrans tidak cocok untuk order ${n.order_id} — cek MIDTRANS_SERVER_KEY`);
      throw new HttpError(401, 'Tanda tangan Midtrans tidak valid');
    }
    const { data } = await mt(`/v2/${encodeURIComponent(n.order_id)}/status`);
    const d = data.transaction_status ? data : n;
    return { providerRef: d.transaction_id || n.transaction_id, bookingCode: n.order_id, status: mtStatus(d), amount: Math.round(Number(d.gross_amount)), raw: n };
  },
  /** Cek status langsung (cadangan bila webhook tidak sampai). null = transaksi belum ada di Midtrans. */
  async checkStatus(orderId) {
    const { http, data } = await mt(`/v2/${encodeURIComponent(orderId)}/status`);
    if (http >= 400 || !data.transaction_status) return null;
    return { providerRef: data.transaction_id, bookingCode: orderId, status: mtStatus(data), amount: Math.round(Number(data.gross_amount)), raw: data };
  },
  async cancel(b) {
    await mt(`/v2/${encodeURIComponent(b.code)}/cancel`, { method: 'POST' }).catch(() => {});
  },
};

const providers = { mock, midtrans };

export function provider() {
  const name = process.env.PAYMENT_PROVIDER || 'mock';
  const p = providers[name];
  if (!p) throw new Error(`PAYMENT_PROVIDER "${name}" belum diimplementasikan di src/payments`);
  return p;
}
