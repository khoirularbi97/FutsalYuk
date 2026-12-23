import { approveVenue } from './_izin.mjs';
import crypto from 'node:crypto';
const B = (process.env.API_URL || 'http://127.0.0.1:3100');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
async function call(method, path, body, token, headers = {}) {
  const r = await fetch(B + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  let j = null; try { j = await r.json(); } catch {}
  return { s: r.status, j };
}
const wib = () => { const d = new Date(Date.now() + 7 * 3600e3); return d.toISOString().slice(0, 10); };
const addDays = (n) => new Date(Date.parse(wib()) + n * 86400e3).toISOString().slice(0, 10);

ok((await fetch(B + '/health')).status === 200, 'health');
const pl = await call('POST', '/auth/login', { login: 'arbi@futsalyuk.id', password: 'demo1234' });
ok(pl.s === 200 && pl.j.user.role === 'pemain', 'login pemain');
const bad = await call('POST', '/auth/login', { login: 'arbi@futsalyuk.id', password: 'x' });
ok(bad.s === 401, 'login salah ditolak');
const P = pl.j.token;
const vs = await call('GET', '/venues');
ok(vs.s === 200 && vs.j.venues.length === 3, 'venues aktif = 3: ' + vs.j.venues.map(v => v.name + ':' + v.free_today).join(', '));
const garuda = vs.j.venues.find(v => v.name === 'Lapangan Garuda');
const det = await call('GET', '/venues/' + garuda.id);
ok(det.j.courts.length === 2, 'detail courts');
const date = addDays(3);
const av = await call('GET', `/venues/${garuda.id}/availability?date=${date}`);
const court = det.j.courts[0].id;
const taken = new Set(av.j.taken[court] || []);
let start = null; for (let h = 8; h < 23; h++) if (!taken.has(h) && !taken.has(h + 1)) { start = h; break; }
const bk = await call('POST', '/bookings', { court_id: court, date, start_hour: start, duration: 2, pay_type: 'dp' }, P);
ok(bk.s === 201 && bk.j.booking.status === 'hold' && bk.j.booking.total === 240000, `booking 2 jam hold ${start}.00, bayar ${bk.j?.payment?.amount}`);
ok(bk.j.payment.amount === 125000, 'jumlah bayar = DP 120rb + fee 5rb');
// double booking on overlapping hour
const dbl = await call('POST', '/bookings', { court_id: court, date, start_hour: start + 1, duration: 1, pay_type: 'lunas' }, P);
ok(dbl.s === 409, 'double booking ditolak: ' + dbl.j?.error);
// mitra walk-in overlap rejected
const ml = await call('POST', '/auth/login', { login: 'mitra@futsalyuk.id', password: 'demo1234' });
const M = ml.j.token;
const wi = await call('POST', '/mitra/bookings', { court_id: court, date, start_hour: start, duration: 1, name: 'X' }, M);
ok(wi.s === 409, 'walk-in bentrok dengan hold ditolak');
// webhook bad signature
const body = JSON.stringify({ reference: 'REF-1', booking_code: bk.j.booking.code, status: 'paid', amount: 125000 });
const w1 = await fetch(B + '/webhooks/payment', { method: 'POST', headers: { 'content-type': 'application/json', 'x-signature': 'bad' + '0'.repeat(61) }, body });
ok(w1.status === 401, 'webhook tanda tangan salah ditolak');
const sig = crypto.createHmac('sha256', 'wh').update(body).digest('hex');
const w2 = await (await fetch(B + '/webhooks/payment', { method: 'POST', headers: { 'content-type': 'application/json', 'x-signature': sig }, body })).json();
ok(w2.status === 'paid', 'webhook valid -> paid');
const w3 = await (await fetch(B + '/webhooks/payment', { method: 'POST', headers: { 'content-type': 'application/json', 'x-signature': sig }, body })).json();
ok(w3.status === 'duplicate', 'webhook ganda idempoten');
const me = await call('GET', '/bookings/me', null, P);
const mine = me.j.bookings.find(b => b.id === bk.j.booking.id);
ok(mine.status === 'aktif' && mine.paid_amount === 120000, 'booking aktif, paid 120rb');
// simulate on another booking
const bk2 = await call('POST', '/bookings', { court_id: court, date: addDays(5), start_hour: 10, duration: 1, pay_type: 'lunas' }, P);
const sim = await call('POST', `/bookings/${bk2.j.booking.id}/simulate-payment`, null, P);
ok(sim.s === 200 && sim.j.status === 'paid', 'simulate payment');
// cancel -> refund full (>24h)
const cn = await call('POST', `/bookings/${bk2.j.booking.id}/cancel`, null, P);
ok(cn.s === 200 && cn.j.refund === 120000 && cn.j.full, 'batal >24 jam refund penuh');
// slot free again
const re = await call('POST', '/bookings', { court_id: court, date: addDays(5), start_hour: 10, duration: 1, pay_type: 'lunas' }, P);
ok(re.s === 201, 'slot terbuka lagi setelah batal');
await call('POST', `/bookings/${re.j.booking.id}/cancel`, null, P);
// mitra
const sch = await call('GET', `/mitra/schedule?date=${date}`, null, M);
ok(sch.s === 200 && sch.j.bookings.some(b => b.id === bk.j.booking.id), 'jadwal mitra memuat booking pemain');
const wk = await call('POST', '/mitra/bookings', { court_id: court, date: addDays(6), start_hour: 9, duration: 3, name: 'Tim Uji', payment: { method: 'tunai' } }, M);
ok(wk.s === 201 && wk.j.booking.status === 'aktif' && wk.j.booking.duration === 3, 'walk-in 3 jam');
const st = await call('POST', `/mitra/bookings/${bk.j.booking.id}/settle`, { payment: { method: 'qris' } }, M);
ok(st.s === 200, 'mitra lunasi DP');
const ms = await call('GET', '/mitra/stats', null, M);
ok(ms.s === 200 && typeof ms.j.app_balance === 'number', 'mitra stats ' + JSON.stringify(ms.j));
const pr = await call('PATCH', '/mitra/venue', { price_per_hour: 130000 }, M);
ok(pr.j.venue.price_per_hour === 130000, 'ubah harga');
const forb = await call('GET', '/admin/stats', null, M);
ok(forb.s === 403, 'mitra tidak bisa akses admin');
// admin
const al = await call('POST', '/auth/login', { login: 'admin@futsalyuk.id', password: 'demo1234' });
const A = al.j.token;
const as = await call('GET', '/admin/stats', null, A);
ok(as.s === 200 && as.j.venues_pending === 1, 'admin stats ' + JSON.stringify({ ...as.j, per_venue: undefined }));
const pend = await call('GET', '/admin/venues?status=pending', null, A);
const champ = pend.j.venues.find(v => v.name === 'Champion Sport Hall');
const ap = await approveVenue(A, champ.id);
ok(ap.venue.status === 'aktif', 'approve venue (dokumen diperiksa dulu)');
ok((await call('GET', '/venues')).j.venues.length === 4, 'venue baru tampil ke pemain');
const fee = await call('PUT', '/admin/settings', { service_fee: 3000 }, A);
ok(fee.j.service_fee === 3000, 'ubah biaya layanan');
const bk3 = await call('POST', '/bookings', { court_id: court, date: addDays(4), start_hour: 8, duration: 1, pay_type: 'lunas' }, P);
ok(bk3.j.payment.amount === 130000 + 3000, 'harga & fee baru terpakai: ' + bk3.j.payment.amount);
const ds = await call('GET', '/admin/disputes', null, A);
const rs = await call('POST', `/admin/disputes/${ds.j.disputes[0].id}/resolve`, { resolution: 'Refund penuh' }, A);
ok(rs.j.dispute.status === 'closed', 'tutup sengketa');
const tr = await call('GET', '/admin/transactions', null, A);
ok(tr.s === 200 && tr.j.bookings.length > 0, 'transaksi admin');
// jobs
ok((await call('POST', '/jobs/cleanup', null, null)).s === 401, 'jobs tanpa secret ditolak');
ok((await call('POST', '/jobs/cleanup', null, null, { 'x-cron-secret': 'cron' })).s === 200, 'jobs cleanup');
const rem = await call('POST', '/jobs/reminder', null, null, { 'x-cron-secret': 'cron' });
ok(rem.s === 200, 'jobs reminder ' + JSON.stringify(rem.j));
// register
const rg = await call('POST', '/auth/register', { name: 'Baru', email: 'baru@x.id', password: 'rahasia123', role: 'mitra' });
ok(rg.s === 201, 'register mitra');
const nv = await call('POST', '/mitra/venue', { name: 'Venue Baru', area: 'Bekasi', price_per_hour: 90000, courts: ['A'] }, rg.j.token);
ok(nv.s === 201 && nv.j.venue.status === 'draf', 'mitra daftar venue -> draf (belum diajukan)');
// expiry: force hold expire
const bk4 = await call('POST', '/bookings', { court_id: court, date: addDays(4), start_hour: 12, duration: 1, pay_type: 'lunas' }, P);
console.log('HOLD_ID', bk4.j.booking.id);
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
