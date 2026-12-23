const B = (process.env.API_URL || 'http://127.0.0.1:3100');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
async function call(method, path, body, token) {
  const r = await fetch(B + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let j = null; try { j = await r.json(); } catch {}
  return { s: r.status, j };
}
const wib = new Date(Date.now() + 7 * 3600e3); const today = wib.toISOString().slice(0, 10);
const nextDow = (dow) => { for (let i = 1; i <= 8; i++) { const d = new Date(Date.parse(today) + i * 86400e3); if (d.getUTCDay() === dow) return d.toISOString().slice(0, 10); } };
const sat = nextDow(6), wed = nextDow(3);
const P = (await call('POST', '/auth/login', { login: 'arbi@futsalyuk.id', password: 'demo1234' })).j.token;
const M = (await call('POST', '/auth/login', { login: 'mitra@futsalyuk.id', password: 'demo1234' })).j.token;
// matikan promo contoh supaya harga murni
for (const p of (await call('GET', '/mitra/promos', null, M)).j.promos) await call('PATCH', `/mitra/promos/${p.id}`, { active: false }, M);
let pr = (await call('GET', '/mitra/pricing', null, M)).j;
ok(pr.price_per_hour === 120000 && pr.courts.length === 3 && pr.rules.length === 0, 'tarif awal: dasar 120rb, 3 lapangan');
const [c1, c2, c3] = pr.courts;
let r = await call('PUT', '/mitra/pricing/base', { price_per_hour: 100000, courts: [{ id: c3.id, price_per_hour: 150000 }, { id: c2.id, price_per_hour: null }] }, M);
ok(r.s === 200 && r.j.price_per_hour === 100000 && r.j.courts.find((c) => c.id === c3.id).effective === 150000 && r.j.courts.find((c) => c.id === c1.id).effective === 100000, 'harga dasar 100rb, Lapangan 3 = 150rb');
ok((await call('PUT', '/mitra/pricing/base', { price_per_hour: 5000 }, M)).s === 400, 'harga di bawah 10rb ditolak');
r = await call('POST', '/mitra/pricing/rules', { name: 'Malam', start_hour: 18, end_hour: 24, price: 140000 }, M);
ok(r.s === 201 && r.j.rules[0].label === 'Setiap hari · 18.00–24.00', 'aturan Malam semua lapangan');
r = await call('POST', '/mitra/pricing/rules', { name: 'Akhir pekan malam', days: [6, 0], start_hour: 20, end_hour: 23, price: 160000 }, M);
ok(r.s === 409 && /Bentrok dengan aturan "Malam"/.test(r.j.error), 'aturan tumpang tindih ditolak: ' + r.j.error);
r = await call('POST', '/mitra/pricing/rules', { name: 'Akhir pekan pagi', days: [0, 6], start_hour: 6, end_hour: 12, price: 110000 }, M);
ok(r.s === 201, 'aturan Akhir pekan pagi');
r = await call('POST', '/mitra/pricing/rules', { name: 'Vinyl malam', court_id: c3.id, start_hour: 18, end_hour: 24, price: 180000 }, M);
ok(r.s === 201 && r.j.rules.find((x) => x.name === 'Vinyl malam').court_name === c3.name, 'aturan khusus Lapangan 3 (boleh menimpa aturan semua lapangan)');
ok((await call('POST', '/mitra/pricing/rules', { name: 'x', start_hour: 10, end_hour: 9, price: 100000 }, M)).s === 400, 'jam terbalik ditolak');
ok((await call('POST', '/mitra/pricing/rules', { name: 'Pagi', start_hour: 6, end_hour: 9, price: 90000 }, P)).s === 403, 'pemain tidak bisa ubah tarif');
// harga per jam
const det = (await call('GET', '/venues/' + (await call('GET', '/venues')).j.venues.find((v) => v.name === 'Lapangan Garuda').id)).j;
ok(det.venue.price_from === 100000 && det.venue.price_to === 180000 && det.courts.find((c) => c.id === c3.id).price_per_hour === 150000, `detail: mulai ${det.venue.price_from}, sampai ${det.venue.price_to}`);
const av = (await call('GET', `/venues/${det.venue.id}/availability?date=${sat}`)).j;
ok(av.prices[c1.id][8] === 110000 && av.prices[c1.id][14] === 100000 && av.prices[c1.id][19] === 140000 && av.prices[c3.id][19] === 180000 && av.prices[c3.id][14] === 150000, 'harga per jam Sabtu sesuai aturan');
const avw = (await call('GET', `/venues/${det.venue.id}/availability?date=${wed}`)).j;
ok(avw.prices[c1.id][8] === 100000, 'Rabu pagi pakai harga dasar');
let q = (await call('POST', '/bookings/quote', { court_id: c1.id, date: wed, start_hour: 17, duration: 2 }, P)).j;
ok(q.base_total === 240000 && JSON.stringify(q.rates) === '[100000,140000]', 'booking 17–19 melintasi tarif malam: ' + q.rates);
// cari tanggal (Sen–Jum) yang jam 17–19 Lapangan 1 masih kosong
let b, bd;
for (let i = 1; i <= 25 && !b; i++) {
  const d = new Date(Date.parse(today) + i * 86400e3); if ([0, 6].includes(d.getUTCDay())) continue;
  bd = d.toISOString().slice(0, 10);
  const x = await call('POST', '/bookings', { court_id: c1.id, date: bd, start_hour: 17, duration: 2, pay_type: 'dp' }, P);
  if (x.s === 201) b = x;
}
ok(b && b.j.booking.total === 240000 && b.j.booking.base_total === 240000 && b.j.payment.amount === 120000 + b.j.booking.service_fee, 'booking memakai harga per jam, DP 50%');
// promo + tarif: promo jam sepi hanya kena jam pagi
const jamSepi = (await call('GET', '/mitra/promos', null, M)).j.promos.find((p) => p.title === 'Jam sepi hemat');
await call('PATCH', `/mitra/promos/${jamSepi.id}`, { active: true }, M);
q = (await call('POST', '/bookings/quote', { court_id: c3.id, date: wed, start_hour: 14, duration: 2 }, P)).j;
ok(q.base_total === 300000 && q.discount === 30000, 'promo 20% hanya untuk jam 14 Lapangan 3 (150rb): potongan ' + q.discount);
await call('PATCH', `/mitra/promos/${jamSepi.id}`, { active: false }, M);
// walk-in juga pakai tarif
const sch = (await call('GET', `/mitra/schedule?date=${sat}`, null, M)).j;
ok(sch.prices[c3.id][20] === 180000, 'jadwal mitra memuat harga per jam');
const sat2 = new Date(Date.parse(sat) + 7 * 86400e3).toISOString().slice(0, 10);
r = await call('POST', '/mitra/bookings', { court_id: c3.id, date: sat2, start_hour: 21, duration: 2, name: 'Walk Uji', pay_later: true }, M);
ok(r.s === 201 && r.j.booking.total === 360000, 'walk-in pakai tarif malam Lapangan 3: ' + r.j.booking.total);
// ubah & hapus aturan
const malam = (await call('GET', '/mitra/pricing', null, M)).j.rules.find((x) => x.name === 'Malam');
r = await call('PATCH', `/mitra/pricing/rules/${malam.id}`, { price: 145000 }, M);
ok(r.s === 200 && r.j.rules.find((x) => x.id === malam.id).price === 145000, 'ubah harga aturan');
r = await call('DELETE', `/mitra/pricing/rules/${malam.id}`, null, M);
ok(r.s === 200 && !r.j.rules.some((x) => x.id === malam.id), 'hapus aturan');
ok(b.j.booking.total === 240000 && (await call('GET', `/bookings/${b.j.booking.id}`, null, P)).j.booking.total === 240000, 'booking lama tidak berubah setelah tarif diubah');
const wk = await call('GET', `/mitra/pricing/week?court_id=${c3.id}`, null, M);
ok(wk.s === 200 && wk.j.days.length === 7 && wk.j.days[6][20] === 180000 && wk.j.days[3][10] === 150000, 'pratinjau mingguan Lapangan 3');
const list = (await call('GET', '/venues?sort=murah')).j.venues;
ok(list.every((v) => v.price_from > 0) && list.find((v) => v.id === det.venue.id).price_from === 100000, 'daftar venue: harga mulai');
console.log(fails ? `${fails} GAGAL` : 'SEMUA LULUS');
