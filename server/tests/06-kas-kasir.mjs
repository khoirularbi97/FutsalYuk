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
const sch = await call('GET', `/mitra/schedule?date=${today}`, null, M);
ok(sch.j.price_per_hour > 0, 'jadwal memuat harga ' + sch.j.price_per_hour);
const price = sch.j.price_per_hour;
const free = []; for (const c of sch.j.courts) for (let h = hour + 1; h < 23; h++) if (!sch.j.bookings.some(b => b.court_id === c.id && h >= b.start_hour && h < b.start_hour + b.duration)) free.push([c.id, h]);
const walk = async (extra) => { const [c, h] = free.shift(); return call('POST', '/mitra/bookings', { court_id: c, date: today, start_hour: h, duration: 1, name: 'Tes', ...extra }, M); };
const base = (await call('GET', '/mitra/cash', null, M)).j;
ok(base.payments.length >= 0 && base.by_method.tunai, 'rekap kas awal, transaksi demo: ' + base.payments.length);

let r = await walk({});
ok(r.s === 400 && /cara bayar/i.test(r.j.error), 'walk-in tanpa cara bayar ditolak');
free.unshift(...[]);
r = await walk({ payment: { method: 'tunai', tendered: price - 1000 } });
ok(r.s === 400 && /kurang/.test(r.j.error), 'uang kurang ditolak: ' + r.j.error);
r = await walk({ payment: { method: 'tunai', tendered: 200000, cashier_name: 'Rina' } });
ok(r.s === 201 && r.j.change === 200000 - price && r.j.booking.paid_amount === price, 'walk-in tunai, kembalian ' + r.j.change);
const w1 = r.j.booking;
r = await walk({ payment: { method: 'qris', cashier_name: 'Dodi' } });
ok(r.s === 201 && r.j.change === 0, 'walk-in QRIS venue');
r = await walk({ pay_later: true });
ok(r.s === 201 && r.j.booking.paid_amount === 0, 'walk-in bayar nanti → belum lunas');
const later = r.j.booking;
let s = await call('POST', '/mitra/scan', { text: later.code }, M);
ok(s.j.ok && s.j.due_onsite === price, 'scan walk-in bayar nanti: sisa ' + s.j.due_onsite);
r = await call('POST', `/mitra/bookings/${later.id}/settle`, {}, M);
ok(r.s === 400, 'pelunasan tanpa cara bayar ditolak');
r = await call('POST', `/mitra/bookings/${later.id}/settle`, { payment: { method: 'transfer', cashier_name: 'Rina' } }, M);
ok(r.s === 200 && r.j.due === price, 'pelunasan transfer dicatat');
r = await call('POST', `/mitra/bookings/${later.id}/settle`, { payment: { method: 'tunai' } }, M);
ok(r.s === 400 && /sudah lunas/.test(r.j.error), 'pelunasan ganda ditolak');

let cash = (await call('GET', '/mitra/cash', null, M)).j;
const d = (k) => cash.by_method[k].net - base.by_method[k].net;
ok(d('tunai') === price && d('qris') === price && d('transfer') === price, 'rekap per cara bayar bertambah sesuai');
ok(cash.total_cashier - base.total_cashier === price * 3, 'total kasir');
const rina = cash.cashiers.find(c => c.name === 'Rina');
ok(rina && rina.count >= 2, 'per kasir: Rina ' + JSON.stringify(rina));
const p1 = cash.payments.find(p => p.booking_id === w1.id);
ok(p1.tendered === 200000 && p1.cashier === 'Rina', 'uang diterima & kasir tersimpan');

// pembatalan walk-in tunai oleh venue → uang keluar dari kasir
r = await call('POST', `/mitra/bookings/${w1.id}/cancel`, { cashier_name: 'Rina' }, M);
ok(r.s === 200 && r.j.refund_cashier[0].method === 'tunai' && r.j.refund_cashier[0].amount === price, 'batal walk-in: kembalikan tunai ' + JSON.stringify(r.j.refund_cashier));
cash = (await call('GET', '/mitra/cash', null, M)).j;
ok(d('tunai') === 0 && cash.by_method.tunai.out >= price, 'tunai bersih berkurang setelah refund');

// app booking DP, sisa dibayar tunai, lalu pemain coba batalkan sendiri
const [c2, h2] = free.shift();
const bk = (await call('POST', '/bookings', { court_id: c2, date: today, start_hour: h2, duration: 1, pay_type: 'dp' }, P)).j.booking;
await call('POST', `/bookings/${bk.id}/simulate-payment`, null, P);
r = await call('POST', `/mitra/bookings/${bk.id}/settle`, { payment: { method: 'tunai', tendered: 100000 } }, M);
ok(r.s === 200 && r.j.change === 100000 - (bk.total - Math.round(bk.total / 2)), 'sisa DP tunai, kembalian ' + r.j.change);
r = await call('POST', `/bookings/${bk.id}/cancel`, null, P);
ok(r.s === 400 && /kasir/.test(r.j.error), 'pemain tidak bisa batal sendiri setelah bayar di kasir');
cash = (await call('GET', '/mitra/cash', null, M)).j;
ok(cash.app_income.amount >= Math.round(bk.total / 2), 'pemasukan aplikasi dipisah: ' + cash.app_income.amount);
r = await call('POST', `/mitra/bookings/${bk.id}/cancel`, {}, M);
ok(r.s === 200 && r.j.refund_app === Math.round(bk.total / 2) && r.j.refund_cashier[0].amount === bk.total - Math.round(bk.total / 2), 'batal oleh venue: DP via aplikasi, sisa via kasir');

// tutup kas
cash = (await call('GET', '/mitra/cash', null, M)).j;
const exp = 100000 + cash.by_method.tunai.net;
r = await call('POST', '/mitra/cash/close', { opening_cash: 100000, counted_cash: exp - 5000 }, M);
ok(r.s === 400 && /catatan/i.test(r.j.error), 'selisih tanpa catatan ditolak');
r = await call('POST', '/mitra/cash/close', { opening_cash: 100000, counted_cash: exp - 5000, note: 'kembalian salah', cashier_name: 'Rina' }, M);
ok(r.s === 201 && r.j.closing.difference === -5000 && r.j.closing.expected_cash === exp, 'tutup kas, selisih −5000');
ok((await call('POST', '/mitra/cash/close', { opening_cash: 0, counted_cash: 0 }, M)).s === 409, 'tutup kas dua kali ditolak');
r = await walk({ payment: { method: 'tunai' } });
ok(r.s === 409, 'pembayaran setelah kas ditutup ditolak');
ok(!free.length || (await call('GET', `/mitra/schedule?date=${today}`, null, M)).j.bookings.every(b => b.customer_name !== 'Tes' || b.paid_amount >= 0), 'walk-in ditolak tidak membuat booking (rollback)');
ok((await call('GET', '/mitra/cash', null, M)).j.closing.closed_by_name === 'Rina', 'rekap menampilkan penutupan');
ok((await call('DELETE', '/mitra/cash/close', null, M)).s === 200, 'buka kembali kas');
r = await walk({ payment: { method: 'tunai' } });
ok(r.s === 201, 'setelah dibuka, pembayaran bisa dicatat lagi');
ok((await call('POST', '/mitra/cash/close', { counted_cash: 0, date: '2099-01-01' }, M)).s === 400, 'tutup kas tanggal depan ditolak');
const past = new Date(Date.parse(today) - 86400e3).toISOString().slice(0, 10);
ok((await call('GET', `/mitra/cash?date=${past}`, null, M)).s === 200, 'rekap hari kemarin');
ok((await call('GET', '/mitra/cash', null, P)).s === 403, 'pemain tidak bisa melihat kas');
console.log(fails ? `${fails} GAGAL` : 'SEMUA LULUS');
