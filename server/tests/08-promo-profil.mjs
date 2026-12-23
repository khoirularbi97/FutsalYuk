const B = (process.env.API_URL || 'http://127.0.0.1:3100');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
async function call(method, path, body, token) {
  const r = await fetch(B + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let j = null; try { j = await r.json(); } catch {}
  return { s: r.status, j };
}
const wib = new Date(Date.now() + 7 * 3600e3); const today = wib.toISOString().slice(0, 10);
// tanggal Senin depan (untuk promo jam sepi Sen–Jum 08–15) dan Sabtu depan
const nextDow = (dow) => { for (let i = 1; i <= 8; i++) { const d = new Date(Date.parse(today) + i * 86400e3); if (d.getUTCDay() === dow) return d.toISOString().slice(0, 10); } };
const mon = nextDow(1), sat = nextDow(6);
const P = (await call('POST', '/auth/login', { login: 'arbi@futsalyuk.id', password: 'demo1234' })).j.token;
const M = (await call('POST', '/auth/login', { login: 'mitra@futsalyuk.id', password: 'demo1234' })).j.token;
const A = (await call('POST', '/auth/login', { login: 'admin@futsalyuk.id', password: 'demo1234' })).j.token;

/* ---- Profil & edit venue ---- */
let r = await call('PATCH', '/auth/me', { name: 'Khoirul Arbi S', phone: '0812-3456-7890' }, P);
ok(r.s === 200 && r.j.user.name === 'Khoirul Arbi S' && r.j.user.phone === '081234567890' && r.j.token, 'ubah profil + token baru');
const P2 = r.j.token;
ok((await call('GET', '/auth/me', null, P2)).j.user.name === 'Khoirul Arbi S', 'profil tersimpan');
ok((await call('PATCH', '/auth/me', { phone: '12345' }, P2)).s === 400, 'nomor WA tidak valid ditolak');
ok((await call('PATCH', '/auth/me', { email: 'mitra@futsalyuk.id' }, P2)).s === 409, 'email akun lain ditolak');
ok((await call('PATCH', '/auth/me', { email: '', phone: '' }, P2)).s === 400, 'tidak boleh kosongkan email & nomor sekaligus');
ok((await call('POST', '/auth/password', { current: 'salah123', next: 'baru12345' }, P2)).s === 400, 'kata sandi lama salah ditolak');
ok((await call('POST', '/auth/password', { current: 'demo1234', next: 'pendek' }, P2)).s === 400, 'kata sandi baru pendek ditolak');
ok((await call('POST', '/auth/password', { current: 'demo1234', next: 'baru12345' }, P2)).s === 200, 'ganti kata sandi');
ok((await call('POST', '/auth/login', { login: 'arbi@futsalyuk.id', password: 'baru12345' })).s === 200 && (await call('POST', '/auth/login', { login: 'arbi@futsalyuk.id', password: 'demo1234' })).s === 401, 'login pakai kata sandi baru');
await call('POST', '/auth/password', { current: 'baru12345', next: 'demo1234' }, P2);
r = await call('PATCH', '/mitra/venue', { name: 'Garuda Futsal Arena', area: 'Cikarang Barat' }, M);
ok(r.s === 200 && r.j.venue.name === 'Garuda Futsal Arena' && r.j.venue.area === 'Cikarang Barat', 'mitra ganti nama & daerah venue');
await new Promise((x) => setTimeout(x, 300));
ok((await call('GET', '/notifications', null, A)).j.notifications[0].kind === 'venue_renamed', 'admin diberi tahu ganti nama');
ok((await call('PATCH', '/mitra/venue', { name: 'ab' }, M)).s === 400, 'nama terlalu pendek ditolak');
await call('PATCH', '/mitra/venue', { name: 'Lapangan Garuda', area: 'Cikarang Utara' }, M);

/* ---- Promo ---- */
const vs = (await call('GET', '/venues')).j.venues;
const g = vs.find((v) => v.name === 'Lapangan Garuda');
ok(g.promo === 'Diskon 20%', 'label promo di daftar venue: ' + g.promo);
const det = (await call('GET', '/venues/' + g.id)).j;
ok(det.promos.length === 1 && det.promos[0].rules.includes('Sen–Jum') && !det.promos.some((p) => p.code), 'detail: promo otomatis tanpa membocorkan kode: ' + det.promos[0]?.rules);
const avMon = (await call('GET', `/venues/${g.id}/availability?date=${mon}`)).j;
ok(JSON.stringify(avMon.promo_hours) === JSON.stringify([8, 9, 10, 11, 12, 13, 14]), 'jam promo Senin: ' + avMon.promo_hours);
ok((await call('GET', `/venues/${g.id}/availability?date=${sat}`)).j.promo_hours.length === 0, 'Sabtu tanpa jam promo');
const court = det.courts[0].id; const rate = det.venue.price_per_hour;
let q = (await call('POST', '/bookings/quote', { court_id: court, date: mon, start_hour: 14, duration: 2 }, P)).j;
ok(q.base_total === rate * 2 && q.discount === Math.floor(rate * 0.2 / 100) * 100 && q.promo.title === 'Jam sepi hemat', `jam 14–16: hanya 1 jam kena diskon (${q.discount})`);
q = (await call('POST', '/bookings/quote', { court_id: court, date: sat, start_hour: 14, duration: 2 }, P)).j;
ok(q.discount === 0 && q.promo === null, 'Sabtu tanpa diskon otomatis');
r = await call('POST', '/bookings/quote', { court_id: court, date: sat, start_hour: 14, duration: 1, code: 'garuda2jam' }, P);
ok(r.s === 400 && /Minimal main 2 jam/.test(r.j.error), 'kode min 2 jam: ' + r.j.error);
q = (await call('POST', '/bookings/quote', { court_id: court, date: sat, start_hour: 14, duration: 2, code: 'garuda2jam' }, P)).j;
ok(q.discount === 30000 && q.total === rate * 2 - 30000 && q.due.dp === Math.round((rate * 2 - 30000) / 2) + q.service_fee, 'kode GARUDA2JAM: potongan 30rb, DP dari harga diskon');
ok((await call('POST', '/bookings/quote', { court_id: court, date: sat, start_hour: 14, duration: 2, code: 'NGAWUR' }, P)).s === 400, 'kode tidak ada ditolak');
const other = vs.find((v) => v.name !== 'Lapangan Garuda');
const oc = (await call('GET', '/venues/' + other.id)).j.courts[0].id;
r = await call('POST', '/bookings/quote', { court_id: oc, date: sat, start_hour: 14, duration: 2, code: 'GARUDA2JAM' }, P);
ok(r.s === 400 && /venue ini/.test(r.j.error), 'kode venue lain ditolak');
// pemain demo sudah punya booking aktif → MAINPERTAMA ditolak
r = await call('POST', '/bookings/quote', { court_id: oc, date: sat, start_hour: 10, duration: 1, code: 'MAINPERTAMA' }, P);
ok(r.s === 400 && /booking pertama/.test(r.j.error), 'MAINPERTAMA untuk pemain lama ditolak');
// pemain baru
const reg = await call('POST', '/auth/register', { name: 'Pemain Baru', email: `pb${Date.now()}@x.id`, password: 'rahasia123' });
const N = reg.j.token;
let b = await call('POST', '/bookings', { court_id: oc, date: sat, start_hour: 10, duration: 1, pay_type: 'lunas', code: 'MAINPERTAMA' }, N);
ok(b.s === 201 && b.j.booking.discount === 20000 && b.j.booking.promo_funded_by === 'platform' && b.j.booking.base_total - b.j.booking.total === 20000, 'pemain baru: MAINPERTAMA dipakai (ditanggung platform)');
ok(b.j.payment.amount === b.j.booking.total + b.j.booking.service_fee, 'tagihan = harga diskon + biaya layanan');
await call('POST', `/bookings/${b.j.booking.id}/simulate-payment`, null, N);
r = await call('POST', '/bookings/quote', { court_id: oc, date: sat, start_hour: 12, duration: 1, code: 'MAINPERTAMA' }, N);
ok(r.s === 400, 'MAINPERTAMA tidak bisa dipakai dua kali');
// booking dengan promo otomatis
b = await call('POST', '/bookings', { court_id: court, date: mon, start_hour: 9, duration: 1, pay_type: 'dp' }, P);
ok(b.s === 201 && b.j.booking.discount === Math.floor(rate * 0.2 / 100) * 100 && b.j.booking.promo_funded_by === 'mitra', 'booking Senin jam 9 otomatis diskon');
ok(b.j.payment.amount === Math.round(b.j.booking.total / 2) + b.j.booking.service_fee, 'DP 50% dari harga diskon');
await call('POST', `/bookings/${b.j.booking.id}/simulate-payment`, null, P);
const s1 = await call('POST', '/mitra/scan', { text: b.j.booking.code }, M);
ok(s1.j.due_onsite === b.j.booking.total - Math.round(b.j.booking.total / 2), 'sisa bayar di kasir dari harga diskon: ' + s1.j.due_onsite);

/* ---- Kelola promo mitra ---- */
r = await call('POST', '/mitra/promos', { title: 'Weekend', kind: 'percent', value: 95 }, M);
ok(r.s === 400, 'diskon >90% ditolak');
r = await call('POST', '/mitra/promos', { title: 'Promo malam', kind: 'percent', value: 10, start_hour: 22, end_hour: 20 }, M);
ok(r.s === 400, 'jam selesai sebelum jam mulai ditolak');
r = await call('POST', '/mitra/promos', { title: 'Kode sama', kind: 'amount', value: 10000, code: 'mainpertama' }, M);
ok(r.s === 409, 'kode bentrok dengan promo lain ditolak');
r = await call('POST', '/mitra/promos', { title: 'Sabtu ceria', kind: 'amount', value: 15000, days: [6], quota: 1, code: 'SABTU15' }, M);
ok(r.s === 201 && r.j.promo.funded_by === 'mitra', 'buat promo kode SABTU15 kuota 1');
const sab = r.j.promo;
b = await call('POST', '/bookings', { court_id: court, date: sat, start_hour: 16, duration: 1, pay_type: 'lunas', code: 'SABTU15' }, P);
ok(b.s === 201 && b.j.booking.discount === 15000, 'SABTU15 dipakai');
r = await call('POST', '/bookings/quote', { court_id: court, date: sat, start_hour: 17, duration: 1, code: 'SABTU15' }, N);
ok(r.s === 400 && /Kuota/.test(r.j.error), 'kuota habis (masih hold dihitung)');
await call('POST', `/bookings/${b.j.booking.id}/cancel`, null, P);
r = await call('POST', '/bookings/quote', { court_id: court, date: sat, start_hour: 17, duration: 1, code: 'SABTU15' }, N);
ok(r.s === 200 && r.j.discount === 15000, 'booking batal mengembalikan kuota');
let list = (await call('GET', '/mitra/promos', null, M)).j.promos;
const jamSepi = list.find((p) => p.title === 'Jam sepi hemat');
ok(jamSepi.used >= 1 && jamSepi.total_discount >= 1 && jamSepi.rules.includes('08.00–15.00'), `laporan promo: dipakai ${jamSepi.used}x, potongan ${jamSepi.total_discount}`);
r = await call('PATCH', `/mitra/promos/${jamSepi.id}`, { active: false }, M);
ok(r.s === 200 && r.j.promo.active === false, 'nonaktifkan promo');
ok((await call('GET', '/venues')).j.venues.find((v) => v.id === g.id).promo === null, 'label promo hilang setelah nonaktif');
ok((await call('DELETE', `/mitra/promos/${sab.id}`, null, M)).j.deactivated === true, 'promo yang pernah dipakai dinonaktifkan, bukan dihapus');
const tmp = (await call('POST', '/mitra/promos', { title: 'Coba hapus', kind: 'amount', value: 5000 }, M)).j.promo;
ok((await call('DELETE', `/mitra/promos/${tmp.id}`, null, M)).j.deactivated === undefined, 'promo belum dipakai bisa dihapus');
ok((await call('PATCH', `/mitra/promos/${list.find((p) => p.funded_by === 'mitra').id}`, { value: 10 }, N)).s === 403, 'pemain tidak bisa ubah promo');
/* ---- Admin & statistik ---- */
const ap = await call('GET', '/admin/promos', null, A);
ok(ap.s === 200 && ap.j.promos.every((p) => p.funded_by === 'platform') && ap.j.promos[0].used === 1, 'admin melihat promo platform + pemakaian');
r = await call('POST', '/admin/promos', { title: 'Promo kemerdekaan', kind: 'percent', value: 10, max_discount: 15000, code: 'MERDEKA' }, A);
ok(r.s === 201 && r.j.promo.funded_by === 'platform' && r.j.promo.venue_id === null, 'admin buat promo platform');
ok((await call('POST', '/admin/promos', { title: 'x', kind: 'amount', value: 1 }, M)).s === 403, 'mitra tidak bisa buat promo platform');
const st = (await call('GET', '/admin/stats', null, A)).j;
ok(st.promo_subsidy === 20000, 'subsidi promo platform di statistik admin: ' + st.promo_subsidy);
const ms = (await call('GET', '/mitra/stats', null, M)).j;
ok(ms.promo_given >= 1, 'statistik mitra: potongan yang diberikan ' + ms.promo_given);
console.log(fails ? `${fails} GAGAL` : 'SEMUA LULUS');
