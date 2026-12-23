import { events } from './notify.js';
import { query, tx } from '../db.js';
import { dueNow, markPaid } from './bookings.js';
import { activateInvoice } from './plan.js';
import { provider } from '../payments/index.js';

/**
 * Terapkan satu kabar pembayaran (dari webhook ATAU dari cek status aktif) ke booking / tagihan Pro.
 * Idempoten: aman dipanggil berkali-kali untuk transaksi yang sama.
 */
export async function applyPaymentEvent(evt) {
  const p = provider();
  // Tagihan langganan Pro mitra (order_id diawali PRO-)
  if (String(evt.bookingCode || '').startsWith('PRO-')) {
    const { rows: [inv] } = await query(`SELECT * FROM plan_invoices WHERE code = $1`, [evt.bookingCode]);
    if (!inv) return ({ ok: true, ignored: 'tagihan tidak ditemukan' });
    if (evt.status === 'failed') {
      await query(`UPDATE plan_invoices SET status = 'expired' WHERE id = $1 AND status = 'pending'`, [inv.id]);
      return ({ ok: true, status: 'expired' });
    }
    if (evt.status !== 'paid') return ({ ok: true, status: evt.status });
    if (evt.amount !== inv.amount) {
      console.error(`Nominal langganan tidak cocok untuk ${inv.code}: ${evt.amount} vs ${inv.amount}`);
      return ({ ok: true, status: 'amount_mismatch' });
    }
    // Tagihan yang sudah dibatalkan/kedaluwarsa tetapi tetap dibayar: aktifkan juga (uang sudah masuk).
    if (inv.status !== 'pending' && inv.status !== 'paid') await query(`UPDATE plan_invoices SET status = 'pending' WHERE id = $1`, [inv.id]);
    const out = await tx((c) => activateInvoice(c, inv.id, { providerRef: evt.providerRef }));
    if (out.status === 'paid') events.planActivated(out.invoice).catch((e) => console.error('[notify]', e.message));
    return ({ ok: true, status: out.status });
  }

  const { rows } = await query(`SELECT * FROM bookings WHERE code = $1`, [evt.bookingCode]);
  const b = rows[0];
  if (!b) return ({ ok: true, ignored: 'booking tidak ditemukan' });

  if (evt.status === 'failed') {
    // Tagihan kedaluwarsa/dibatalkan di sisi penyedia: lepas slot yang masih ditahan.
    await tx(async (c) => {
      const u = await c.query(`UPDATE bookings SET status = 'expired' WHERE id = $1 AND status = 'hold' RETURNING id`, [b.id]);
      if (u.rows.length) await c.query(`UPDATE booking_slots SET active = false WHERE booking_id = $1`, [b.id]);
    });
    return ({ ok: true, status: 'released' });
  }
  if (evt.status !== 'paid') return ({ ok: true, status: evt.status });

  const expected = dueNow(b) + b.service_fee;
  if (evt.amount !== expected) {
    console.error(`Nominal tidak cocok untuk ${b.code}: ${evt.amount} vs ${expected}`);
    await query(
      `INSERT INTO payments (booking_id, provider, provider_ref, amount, status, raw)
       VALUES ($1,$2,$3,$4,'amount_mismatch',$5) ON CONFLICT (provider_ref) DO NOTHING`,
      [b.id, p.name, evt.providerRef, evt.amount, evt.raw],
    );
    return ({ ok: true, status: 'amount_mismatch' });
  }

  const out = await tx((c) => markPaid(c, { bookingId: b.id, provider: p.name, providerRef: evt.providerRef, amount: evt.amount, raw: evt.raw }));
  const fire = out.status === 'paid' ? events.paid(b.id) : out.status === 'late' ? events.latePayment(b.id) : null;
  fire?.catch((e) => console.error('[notify]', e.message));
  return { ok: true, status: out.status };
}

/** Cek status langsung ke penyedia untuk kode ini (cadangan bila webhook tidak sampai). Dibatasi 1x per 10 detik per kode. */
const lastCheck = new Map();
export async function syncPayment(code, { force = false } = {}) {
  const p = provider();
  if (!p.checkStatus) return null;
  const now = Date.now();
  if (!force && now - (lastCheck.get(code) || 0) < 10_000) return null;
  lastCheck.set(code, now);
  if (lastCheck.size > 5000) lastCheck.clear();
  try {
    const evt = await p.checkStatus(code);
    if (!evt || evt.status === 'pending') return null;
    return await applyPaymentEvent(evt);
  } catch (e) {
    console.error('[sync pembayaran]', code, e.message);
    return null;
  }
}
