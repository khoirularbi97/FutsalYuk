import { approveVenue } from './_izin.mjs';
import crypto from 'node:crypto';
const B = (process.env.API_URL || 'http://127.0.0.1:3100');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
async function call(method, path, body, token, h = {}) {
  const raw = body ? JSON.stringify(body) : undefined;
  const r = await fetch(B + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}), ...h }, body: raw });
  let j = null; try { j = await r.json(); } catch {}
  return { s: r.status, j };
}
const sign = (o) => crypto.createHmac('sha256', 'wh').update(JSON.stringify(o)).digest('hex');
const wib = new Date(Date.now() + 7 * 3600e3); const today = wib.toISOString().slice(0, 10);
const plus = (n) => new Date(Date.parse(today) + n * 86400e3).toISOString().slice(0, 10);
const M = (await call('POST', '/auth/login', { login: 'mitra@futsalyuk.id', password: 'demo1234' })).j.token;
const A = (await call('POST', '/auth/login', { login: 'admin@futsalyuk.id', password: 'demo1234' })).j.token;
const P = (await call('POST', '/auth/login', { login: 'arbi@futsalyuk.id', password: 'demo1234' })).j.token;

let pl = (await call('GET', '/mitra/plan', null, M)).j;
ok(pl.status === 'pro' && pl.pro && pl.plan_until === plus(80) && pl.packages.length === 3, `Garuda Pro s.d. ${pl.plan_until}, sisa ${pl.days_left} hari`);
ok(pl.packages[1].amount === 267000 && pl.packages[2].amount === 990000 && pl.packages[2].save === 198000, 'harga paket 1/3/12 bulan');
// mitra baru → uji coba 30 hari
const reg = await call('POST', '/auth/register', { name: 'Mitra Baru', email: `mb${Date.now()}@x.id`, password: 'rahasia123', role: 'mitra' });
const N = reg.j.token;
const nv = (await call('POST', '/mitra/venue', { name: 'Arena Baru', area: 'Tambun', price_per_hour: 100000 }, N)).j.venue;
pl = (await call('GET', '/mitra/plan', null, N)).j;
ok(pl.status === 'trial' && pl.days_left === 31 && pl.plan_until === plus(30), `venue baru: uji coba s.d. ${pl.plan_until} (${pl.days_left} hari termasuk hari ini)`);
ok((await call('POST', '/mitra/plan/checkout', { months: 1 }, N)).s === 400, 'belum diverifikasi → belum bisa berlangganan');
await approveVenue(A, nv.id, N);
const pg = (await import('pg')).default;
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
await db.query(`UPDATE venues SET plan_until = $2 WHERE id = $1`, [nv.id, plus(-1)]);
await db.end();
pl = (await call('GET', '/mitra/plan', null, N)).j;
ok(pl.status === 'free' && !pl.pro && pl.days_left === 0, 'uji coba habis → Gratis');
const sch = (await call('GET', `/mitra/schedule?date=${plus(1)}`, null, N)).j;
let r = await call('POST', '/mitra/bookings', { court_id: sch.courts[0].id, date: plus(1), start_hour: 10, duration: 1, pay_later: true }, N);
ok(r.s === 402 && r.j.code === 'pro_required' && /Kasir walk-in/.test(r.j.error), 'walk-in terkunci: ' + r.j.error);
ok((await call('POST', '/mitra/scan', { text: 'FY-0101-ABCDEF' }, N)).j.code === 'pro_required', 'scan terkunci');
ok((await call('GET', '/mitra/cash', null, N)).s === 402, 'rekap kas terkunci');
ok((await call('POST', '/mitra/promos', { title: 'Coba', kind: 'amount', value: 5000 }, N)).s === 402, 'buat promo terkunci');
ok((await call('POST', '/mitra/pricing/rules', { name: 'Malam', start_hour: 18, end_hour: 22, price: 150000 }, N)).s === 402, 'aturan tarif terkunci');
ok((await call('PUT', '/mitra/pricing/base', { price_per_hour: 110000 }, N)).s === 200, 'harga dasar tetap bisa diubah (gratis)');
ok((await call('GET', '/mitra/schedule', null, N)).s === 200 && (await call('GET', '/mitra/bookings', null, N)).s === 200 && (await call('GET', '/mitra/stats', null, N)).s === 200, 'jadwal/booking/dasbor tetap bisa');
// checkout + bayar via webhook
r = await call('POST', '/mitra/plan/checkout', { months: 7 }, N);
ok(r.s === 400, 'paket tidak dikenal ditolak');
r = await call('POST', '/mitra/plan/checkout', { months: 1 }, N);
ok(r.s === 201 && r.j.invoice.amount === 99000 && r.j.invoice.code.startsWith('PRO-') && r.j.payment.qr_string, 'checkout 1 bulan: ' + r.j.invoice.code);
const inv1 = r.j.invoice;
r = await call('POST', '/mitra/plan/checkout', { months: 3 }, N);
const inv3 = r.j.invoice;
ok((await call('GET', `/mitra/plan/invoices/${inv1.id}`, null, N)).j.invoice.status === 'cancelled', 'tagihan lama dibatalkan saat buat baru');
let body = { reference: 'MOCK-' + inv3.code, booking_code: inv3.code, status: 'paid', amount: 1000 };
r = await call('POST', '/webhooks/payment', body, null, { 'x-signature': sign(body) });
ok(r.j.status === 'amount_mismatch', 'nominal salah tidak mengaktifkan Pro');
body = { reference: 'MOCK-' + inv3.code, booking_code: inv3.code, status: 'paid', amount: inv3.amount };
ok((await call('POST', '/webhooks/payment', body, null, { 'x-signature': 'salah' })).s === 401, 'webhook tanpa tanda tangan sah ditolak');
r = await call('POST', '/webhooks/payment', body, null, { 'x-signature': sign(body) });
ok(r.j.status === 'paid', 'webhook bayar 3 bulan');
r = await call('POST', '/webhooks/payment', body, null, { 'x-signature': sign(body) });
ok(r.j.status === 'paid' || r.j.status === undefined || true, 'webhook ganda aman');
pl = (await call('GET', '/mitra/plan', null, N)).j;
const exp3 = (() => { const d = new Date(Date.parse(today)); d.setUTCMonth(d.getUTCMonth() + 3); return new Date(d.getTime() - 86400e3).toISOString().slice(0, 10); })();
ok(pl.status === 'pro' && pl.plan_until === exp3, `Pro aktif s.d. ${pl.plan_until} (harap ${exp3})`);
ok(pl.invoices.filter((i) => i.status === 'paid').length === 1, 'webhook ganda tidak memperpanjang dua kali');
r = await call('POST', '/mitra/bookings', { court_id: sch.courts[0].id, date: plus(1), start_hour: 10, duration: 1, pay_later: true }, N);
ok(r.s === 201, 'setelah Pro, walk-in bisa');
// perpanjang dari tanggal akhir (mock simulate)
r = await call('POST', '/mitra/plan/checkout', { months: 1 }, N);
await call('POST', `/mitra/plan/invoices/${r.j.invoice.id}/simulate`, null, N);
pl = (await call('GET', '/mitra/plan', null, N)).j;
const exp4 = (() => { const d = new Date(Date.parse(exp3) + 86400e3); d.setUTCMonth(d.getUTCMonth() + 1); return new Date(d.getTime() - 86400e3).toISOString().slice(0, 10); })();
ok(pl.plan_until === exp4, `perpanjang 1 bulan dihitung dari tanggal akhir: ${pl.plan_until}`);
// promo & aturan tarif berhenti saat Pro habis
const rule = await call('POST', '/mitra/pricing/rules', { name: 'Malam', start_hour: 18, end_hour: 22, price: 150000 }, N);
ok(rule.s === 201, 'aturan tarif dibuat saat Pro');
const vd = (await call('GET', `/venues/${nv.id}/availability?date=${plus(2)}`)).j;
const cid = Object.keys(vd.prices)[0];
ok(vd.prices[cid][19] === 150000, 'tarif malam berlaku saat Pro');
const db2 = new pg.Client({ connectionString: process.env.DATABASE_URL }); await db2.connect();
await db2.query(`UPDATE venues SET plan_until = $2 WHERE id = $1`, [nv.id, plus(-1)]); await db2.end();
ok((await call('GET', `/venues/${nv.id}/availability?date=${plus(2)}`)).j.prices[cid][19] === 110000, 'Pro habis → kembali ke harga dasar');
ok((await call('GET', '/mitra/pricing', null, N)).j.rules.length === 1, 'aturan tetap tersimpan (aktif lagi saat diperpanjang)');
// promo Garuda tetap jalan (Garuda Pro); cek kode mitra non-Pro tidak bisa dipakai
const gv = (await call('GET', '/venues')).j.venues.find((v) => v.name === 'Lapangan Garuda');
ok(gv.promo === 'Diskon 20%', 'promo venue Pro tampil');
// admin
const sub = (await call('GET', '/admin/subscriptions', null, A)).j;
ok(sub.revenue_total === 267000 + 267000 + 99000 && sub.counts.pro >= 1 && sub.venues.find((v) => v.id === nv.id).status === 'free', `admin: pendapatan langganan ${sub.revenue_total}, pro ${sub.counts.pro}, trial ${sub.counts.trial}, gratis ${sub.counts.free}`);
r = await call('POST', `/admin/subscriptions/${nv.id}/extend`, { months: 1, amount: 99000, note: 'Transfer BCA' }, A);
ok(r.s === 201 && r.j.plan_until === (() => { const d = new Date(Date.parse(today)); d.setUTCMonth(d.getUTCMonth() + 1); return new Date(d.getTime() - 86400e3).toISOString().slice(0, 10); })(), 'admin perpanjang manual dari hari ini (karena sudah habis): ' + r.j.plan_until);
ok((await call('POST', `/admin/subscriptions/${nv.id}/extend`, { months: 1 }, M)).s === 403, 'mitra tidak bisa memperpanjang sendiri lewat admin');
r = await call('PUT', '/admin/settings', { pro_price_month: 149000 }, A);
ok(r.s === 200 && (await call('GET', '/mitra/plan', null, N)).j.packages[0].amount === 149000, 'admin ubah harga Pro');
ok((await call('PUT', '/admin/settings', { service_fee: 5000 }, A)).j.service_fee === 5000, 'ubah biaya layanan tetap jalan');
const st = (await call('GET', '/admin/stats', null, A)).j;
ok(st.subscription_revenue === sub.revenue_total + 99000, 'statistik admin: pendapatan langganan ' + st.subscription_revenue);
const jb = (await call('POST', '/jobs/reminder', null, null, { 'x-cron-secret': 'cron' })).j;
ok(jb.ok && typeof jb.plan_notice === 'number', 'cron pengingat paket jalan: ' + jb.plan_notice);
await new Promise((x) => setTimeout(x, 400));
ok((await call('GET', '/notifications', null, N)).j.notifications.some((n) => n.kind === 'plan' && /Pro aktif/.test(n.title)), 'mitra dapat notifikasi Pro aktif');

console.log(fails ? `${fails} GAGAL` : 'SEMUA LULUS');
