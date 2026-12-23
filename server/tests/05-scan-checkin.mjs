const B = (process.env.API_URL || 'http://127.0.0.1:3100');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
async function call(method, path, body, token) {
  const r = await fetch(B + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let j = null; try { j = await r.json(); } catch {}
  return { s: r.status, j };
}
const now = new Date(Date.now() + 7 * 3600e3); const today = now.toISOString().slice(0, 10); const hour = now.getUTCHours();
const P = (await call('POST', '/auth/login', { login: 'arbi@futsalyuk.id', password: 'demo1234' })).j.token;
const M = (await call('POST', '/auth/login', { login: 'mitra@futsalyuk.id', password: 'demo1234' })).j.token;
const garuda = (await call('GET', '/venues')).j.venues.find(v => v.name === 'Lapangan Garuda');
const det = await call('GET', '/venues/' + garuda.id);
const av = await call('GET', `/venues/${garuda.id}/availability?date=${today}`);
let pick = [];
for (const c of det.j.courts) for (let h = hour + 1; h < 23; h++) { if (!(av.j.taken[c.id] || []).includes(h)) pick.push([c.id, h]); }
const book = async (pay_type) => { for (const [c, h] of pick.splice(0)) { const r = await call('POST', '/bookings', { court_id: c, date: today, start_hour: h, duration: 1, pay_type }, P); if (r.s === 201) { pick = pick.filter(([cc, hh]) => !(cc === c && hh === h)); return r.j.booking; } } };
// refill pick for next booking
const avail = []; for (const c of det.j.courts) for (let h = hour + 1; h < 23; h++) if (!(av.j.taken[c.id] || []).includes(h)) avail.push([c.id, h]);
async function mk(pay_type) { while (avail.length) { const [c, h] = avail.shift(); const r = await call('POST', '/bookings', { court_id: c, date: today, start_hour: h, duration: 1, pay_type }, P); if (r.s === 201) return r.j.booking; } }
const lunas = await mk('lunas'); const dp = await mk('dp'); const unpaid = await mk('lunas');
ok(lunas && dp && unpaid, `3 booking hari ini dibuat (jam ${lunas?.start_hour}, ${dp?.start_hour}, ${unpaid?.start_hour})`);
for (const b of [lunas, dp]) ok((await call('POST', `/bookings/${b.id}/simulate-payment`, null, P)).s === 200, 'bayar ' + b.code);
const me = await call('GET', '/bookings/me', null, P);
const t = me.j.bookings.find(b => b.id === lunas.id).ticket;
ok(/^FUTSALYUK:FY-\d{4}-[0-9A-F]{6}\.[0-9A-F]{12}$/.test(t), 'tiket bertanda tangan: ' + t);
ok(me.j.bookings.find(b => b.id === unpaid.id).ticket === null, 'booking belum bayar tanpa tiket');

let s = await call('POST', '/mitra/scan', { text: t }, M);
ok(s.s === 200 && s.j.ok && s.j.signed && s.j.due_onsite === 0 && s.j.booking.customer_name, 'scan tiket lunas valid');
const forged = t.slice(0, -1) + (t.endsWith('A') ? 'B' : 'A');
ok((await call('POST', '/mitra/scan', { text: forged }, M)).s === 400, 'QR palsu ditolak');
ok((await call('POST', '/mitra/scan', { text: 'halo' }, M)).s === 400, 'teks acak ditolak');
ok((await call('POST', '/mitra/scan', { text: 'FY-0101-ABCDEF' }, M)).s === 404, 'kode tidak ada → 404');
ok((await call('POST', '/mitra/scan', { text: t }, P)).s === 403, 'pemain tidak bisa scan');
s = await call('POST', '/mitra/scan', { text: lunas.code.toLowerCase() }, M);
ok(s.s === 200 && s.j.ok && !s.j.signed, 'ketik manual (huruf kecil) diterima, ditandai manual');
let c = await call('POST', `/mitra/bookings/${lunas.id}/checkin`, {}, M);
ok(c.s === 200 && c.j.booking.checked_in_at, 'check-in berhasil');
c = await call('POST', `/mitra/bookings/${lunas.id}/checkin`, {}, M);
ok(c.s === 409, 'tiket dipakai dua kali ditolak: ' + c.j?.error);
s = await call('POST', '/mitra/scan', { text: t }, M);
ok(s.j.ok === false && s.j.booking.checked_in_by_name, 'scan ulang: sudah check-in oleh ' + s.j.booking.checked_in_by_name);
// DP
s = await call('POST', '/mitra/scan', { text: dp.code }, M);
ok(s.j.ok && s.j.due_onsite === dp.total - Math.round(dp.total / 2), 'DP: sisa bayar ' + s.j.due_onsite);
c = await call('POST', `/mitra/bookings/${dp.id}/checkin`, {}, M);
ok(c.s === 400 && /sisa bayar/i.test(c.j.error), 'DP tanpa pelunasan ditolak');
c = await call('POST', `/mitra/bookings/${dp.id}/checkin`, { settle: true, payment: { method: 'tunai', tendered: 100000 } }, M);
ok(c.s === 200 && c.j.booking.paid_amount === dp.total, 'terima sisa & check-in → lunas');
// unpaid hold
s = await call('POST', '/mitra/scan', { text: unpaid.code }, M);
ok(s.j.ok === false && /belum dibayar/.test(s.j.problems[0]), 'hold: ' + s.j.problems[0]);
ok((await call('POST', `/mitra/bookings/${unpaid.id}/checkin`, { settle: true, payment: { method: 'tunai' } }, M)).s === 400, 'hold tidak bisa check-in');
// undo
ok((await call('DELETE', `/mitra/bookings/${lunas.id}/checkin`, null, M)).s === 200, 'batalkan check-in');
s = await call('POST', '/mitra/scan', { text: t }, M);
ok(s.j.ok && !s.j.booking.checked_in_at, 'setelah dibatalkan, tiket bisa dipakai lagi');
await call('POST', `/mitra/bookings/${lunas.id}/checkin`, {}, M);
// other venue's booking
const other = (await call('GET', '/venues')).j.venues.find(v => v.name !== 'Lapangan Garuda');
const od = await call('GET', '/venues/' + other.id);
let ob; for (let h = hour + 1; h < 23 && !ob; h++) { const r = await call('POST', '/bookings', { court_id: od.j.courts[0].id, date: today, start_hour: h, duration: 1, pay_type: 'lunas' }, P); if (r.s === 201) ob = r.j.booking; }
await call('POST', `/bookings/${ob.id}/simulate-payment`, null, P);
const ot = (await call('GET', '/bookings/me', null, P)).j.bookings.find(b => b.id === ob.id).ticket;
ok((await call('POST', '/mitra/scan', { text: ot }, M)).s === 404, 'tiket venue lain tidak ditemukan');
ok((await call('POST', `/mitra/bookings/${ob.id}/checkin`, {}, M)).s === 404, 'check-in booking venue lain ditolak');
// future date
const fut = new Date(Date.parse(today) + 2 * 86400e3).toISOString().slice(0, 10);
let fb; for (const cc of det.j.courts) for (let h = 9; h < 22 && !fb; h++) { const r = await call('POST', '/bookings', { court_id: cc.id, date: fut, start_hour: h, duration: 1, pay_type: 'lunas' }, P); if (r.s === 201) fb = r.j.booking; }
await call('POST', `/bookings/${fb.id}/simulate-payment`, null, P);
s = await call('POST', '/mitra/scan', { text: fb.code }, M);
ok(!s.j.ok && /belum hari ini/.test(s.j.problems[0]), 'tanggal lain: ' + s.j.problems[0]);
const st = await call('GET', '/mitra/stats', null, M);
ok(st.j.today_checked_in >= 2, 'statistik sudah datang: ' + st.j.today_checked_in);
const tl = await call('GET', '/mitra/bookings?status=hariini', null, M);
ok(tl.j.bookings.every(b => b.play_date === today && b.status === 'aktif'), 'daftar hari ini: ' + tl.j.bookings.length);
console.log(fails ? `${fails} GAGAL` : 'SEMUA LULUS');
