import { approveVenue } from './_izin.mjs';
const B = (process.env.API_URL || 'http://127.0.0.1:3100');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
async function call(method, path, body, token, h = {}) {
  const r = await fetch(B + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}), ...h }, body: body ? JSON.stringify(body) : undefined });
  let j = null; try { j = await r.json(); } catch {}
  return { s: r.status, j };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = new Date(Date.now() + 7 * 3600e3); const today = now.toISOString().slice(0, 10); const hour = now.getUTCHours();
const P = (await call('POST', '/auth/login', { login: 'arbi@futsalyuk.id', password: 'demo1234' })).j.token;
const M = (await call('POST', '/auth/login', { login: 'mitra@futsalyuk.id', password: 'demo1234' })).j.token;
const A = (await call('POST', '/auth/login', { login: 'admin@futsalyuk.id', password: 'demo1234' })).j.token;
ok((await call('GET', '/notifications')).s === 401, 'tanpa login ditolak');
const p0 = (await call('GET', '/notifications', null, P)).j; const m0 = (await call('GET', '/notifications', null, M)).j;
ok(p0.unread === 0 && Array.isArray(p0.notifications), 'awal kosong');
// booking & bayar
const g = (await call('GET', '/venues')).j.venues.find(v => v.name === 'Lapangan Garuda');
const d = (await call('GET', '/venues/' + g.id)).j;
const av = (await call('GET', `/venues/${g.id}/availability?date=${today}`)).j;
let b; for (const c of d.courts) for (let h = hour + 1; h <= hour + 2 && h < 23 && !b; h++) if (!(av.taken[c.id] || []).includes(h)) { const r = await call('POST', '/bookings', { court_id: c.id, date: today, start_hour: h, duration: 1, pay_type: 'dp' }, P); if (r.s === 201) b = r.j.booking; }
ok(b, 'booking hari ini dalam 2 jam: ' + b?.start_hour);
await call('POST', `/bookings/${b.id}/simulate-payment`, null, P); await sleep(400);
let pn = (await call('GET', '/notifications', null, P)).j; let mn = (await call('GET', '/notifications', null, M)).j;
ok(pn.unread === 1 && pn.notifications[0].kind === 'booking_paid' && pn.notifications[0].url === '/app/booking', 'pemain: ' + pn.notifications[0]?.title);
ok(mn.unread === m0.unread + 1 && mn.notifications[0].kind === 'booking_new' && /DP/.test(mn.notifications[0].body), 'mitra: ' + mn.notifications[0]?.title + ' — ' + mn.notifications[0]?.body);
// ulang bayar → tidak dobel
await call('POST', `/bookings/${b.id}/simulate-payment`, null, P); await sleep(300);
ok((await call('GET', '/notifications/unread', null, P)).j.unread === 1, 'bayar ulang tidak membuat notifikasi ganda');
// reminder job
ok((await call('POST', '/jobs/reminder', null, null, { 'x-cron-secret': 'salah' })).s === 401, 'cron tanpa rahasia ditolak');
let j1 = (await call('POST', '/jobs/reminder', null, null, { 'x-cron-secret': 'cron' })).j;
ok(j1.reminded >= 1, 'pengingat main terkirim: ' + JSON.stringify(j1));
let j2 = (await call('POST', '/jobs/reminder', null, null, { 'x-cron-secret': 'cron' })).j;
ok(j2.reminded === 0 && j2.review_asked === 0, 'cron kedua tidak mengirim ulang: ' + JSON.stringify(j2));
pn = (await call('GET', '/notifications', null, P)).j;
const rem = pn.notifications.find(n => n.kind === 'reminder');
ok(rem && /Sisa bayar di kasir/.test(rem.body), 'isi pengingat: ' + rem?.body);
// baca
const r1 = await call('POST', '/notifications/read', { ids: [rem.id] }, P);
ok(r1.s === 200 && r1.j.unread === pn.unread - 1, 'tandai satu dibaca');
ok((await call('POST', '/notifications/read', { ids: [mn.notifications[0].id] }, P)).j.unread === r1.j.unread, 'tidak bisa menandai notifikasi orang lain');
ok((await call('POST', '/notifications/read', {}, P)).s === 400, 'body kosong ditolak');
ok((await call('POST', '/notifications/read', { all: true }, P)).j.unread === 0, 'tandai semua dibaca');
// venue cancel → pemain
const c = await call('POST', `/mitra/bookings/${b.id}/cancel`, {}, M); await sleep(400);
pn = (await call('GET', '/notifications', null, P)).j;
ok(c.s === 200 && pn.notifications[0].kind === 'booking_cancelled' && /Refund Rp60.000/.test(pn.notifications[0].body), 'batal venue → pemain: ' + pn.notifications[0]?.body);
// pemain batal → mitra
let b2; for (const cc of d.courts) for (let h = 9; h < 22 && !b2; h++) { const r = await call('POST', '/bookings', { court_id: cc.id, date: new Date(Date.parse(today) + 3 * 86400e3).toISOString().slice(0, 10), start_hour: h, duration: 1, pay_type: 'lunas' }, P); if (r.s === 201) b2 = r.j.booking; }
await call('POST', `/bookings/${b2.id}/simulate-payment`, null, P);
await call('POST', `/bookings/${b2.id}/cancel`, null, P); await sleep(400);
mn = (await call('GET', '/notifications', null, M)).j;
ok(mn.notifications[0].kind === 'booking_cancelled', 'pemain batal → mitra: ' + mn.notifications[0].title);
// mitra baru → admin; approve → mitra
const reg = await call('POST', '/auth/register', { name: 'Mitra Uji', email: `mu${Date.now()}@x.id`, password: 'rahasia123', role: 'mitra' });
if (reg.s === 201) {
  const MT = reg.j.token;
  const v = await call('POST', '/mitra/venue', { name: 'Venue Uji', area: 'Cikarang', price_per_hour: 100000 }, MT); await sleep(300);
  await approveVenue(A, v.j.venue.id, MT); await sleep(300);
  const an = (await call('GET', '/notifications', null, A)).j;
  ok(an.notifications.some((n) => n.kind === 'venue_pending' && n.url === `/admin/verifikasi/${v.j.venue.id}`), 'mitra mengajukan → admin dapat notifikasi');
  ok((await call('GET', '/notifications', null, MT)).j.notifications[0].title === 'Status venue: Disetujui', 'disetujui → mitra');
} else console.log('SKIP register', reg.s, reg.j);
// push
const pk = (await call('GET', '/notifications/push', null, P)).j;
ok(pk.enabled === Boolean(process.env.EXPECT_PUSH) && (!pk.enabled || pk.public_key.length > 60), 'status push: ' + pk.enabled);
const sub = { endpoint: 'https://127.0.0.1:9/push/abc', keys: { p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', auth: 'tBHItJI5svbpez7KI4CCXg' } };
const s1 = await call('POST', '/notifications/push/subscribe', { subscription: sub }, P);
if (pk.enabled) {
  ok(s1.s === 201, 'langganan push disimpan');
  ok((await call('POST', '/notifications/push/subscribe', { subscription: { endpoint: 'http://x', keys: {} } }, P)).s === 400, 'langganan tidak valid ditolak');
  const t = await call('POST', '/notifications/test', null, P);
  ok(t.s === 200, 'kirim uji tetap sukses walau push gagal terkirim');
  ok((await call('GET', '/notifications/push', null, P)).j.devices === 1, 'perangkat terdaftar 1');
  ok((await call('POST', '/notifications/push/unsubscribe', { endpoint: sub.endpoint }, P)).s === 200 && (await call('GET', '/notifications/push', null, P)).j.devices === 0, 'berhenti langganan');
} else ok(s1.s === 503, 'push nonaktif → 503');
console.log(fails ? `${fails} GAGAL` : 'SEMUA LULUS');
