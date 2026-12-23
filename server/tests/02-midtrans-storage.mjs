import crypto from 'node:crypto';
const B = (process.env.API_URL || 'http://127.0.0.1:3100'), MT = 'http://127.0.0.1:4100';
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const call = async (method, path, body, token, extra = {}) => {
  const r = await fetch(B + path, { method, headers: { ...(body && !extra.raw ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}), ...(extra.headers || {}) }, body: extra.raw || (body ? JSON.stringify(body) : undefined) });
  let j = null; try { j = await r.json(); } catch {} return { s: r.status, j };
};
const d = (n) => new Date(Date.now() + 7 * 3600e3 + n * 86400e3).toISOString().slice(0, 10);
const notif = (order_id, status_code, gross_amount, transaction_status, key = 'SB-test') => ({
  order_id, status_code, gross_amount, transaction_status, transaction_id: 'tx-' + order_id,
  signature_key: crypto.createHash('sha512').update(order_id + status_code + gross_amount + key).digest('hex'),
});
const hook = (body) => call('POST', '/webhooks/payment', body);

const P = (await call('POST', '/auth/login', { login: 'arbi@futsalyuk.id', password: 'demo1234' })).j.token;
const M = (await call('POST', '/auth/login', { login: 'mitra@futsalyuk.id', password: 'demo1234' })).j.token;
const v = (await call('GET', '/venues')).j.venues.find((x) => x.name === 'Lapangan Garuda');
const court = (await call('GET', '/venues/' + v.id)).j.courts[0].id;

// 1. charge dibuat sekali & disimpan
const bk = await call('POST', '/bookings', { court_id: court, date: d(3), start_hour: 9, duration: 2, pay_type: 'dp' }, P);
ok(bk.s === 201 && bk.j.payment.provider === 'midtrans' && bk.j.payment.qr_string.startsWith('00020101'), 'charge Midtrans dibuat, qr_string ada');
ok(bk.j.payment.qr_url === 'http://fake/qr/' + bk.j.booking.code && bk.j.payment.sandbox === true, 'qr_url & flag sandbox');
ok(bk.j.payment.amount === 125000, 'nominal 125000');
const g = await call('GET', '/bookings/' + bk.j.booking.id, null, P);
ok(g.j.payment.qr_string === bk.j.payment.qr_string, 'buka ulang halaman bayar tidak membuat tagihan baru');
// 2. signature palsu
const bad = await hook({ ...notif(bk.j.booking.code, '200', '125000.00', 'settlement'), signature_key: 'x'.repeat(128) });
ok(bad.s === 401, 'signature salah ditolak');
// 3. body bilang settlement tapi API status masih pending -> tidak lunas (cek ulang ke API)
const fake = await hook(notif(bk.j.booking.code, '200', '125000.00', 'settlement'));
ok(fake.j.status === 'pending', 'webhook dicek ulang ke API status: masih pending');
// 4. bayar sungguhan di "simulator"
await fetch(`${MT}/_set/${bk.j.booking.code}/settlement`, { headers: { authorization: 'Basic ' + Buffer.from('SB-test:').toString('base64') } });
const paid = await hook(notif(bk.j.booking.code, '200', '125000.00', 'settlement'));
ok(paid.j.status === 'paid', 'settlement -> booking aktif');
const again = await hook(notif(bk.j.booking.code, '200', '125000.00', 'settlement'));
ok(again.j.status === 'duplicate', 'notifikasi ganda idempoten');
const me = (await call('GET', '/bookings/' + bk.j.booking.id, null, P)).j.booking;
ok(me.status === 'aktif' && me.paid_amount === 120000, 'status aktif, DP 120rb tercatat');
// 5. expire dari Midtrans -> slot dilepas
const bk2 = await call('POST', '/bookings', { court_id: court, date: d(3), start_hour: 12, duration: 1, pay_type: 'lunas' }, P);
await fetch(`${MT}/_set/${bk2.j.booking.code}/expire`, { headers: { authorization: 'Basic ' + Buffer.from('SB-test:').toString('base64') } });
const ex = await hook(notif(bk2.j.booking.code, '407', bk2.j.payment.amount.toFixed(2), 'expire'));
ok(ex.j.status === 'released', 'expire -> slot dilepas');
const re = await call('POST', '/bookings', { court_id: court, date: d(3), start_hour: 12, duration: 1, pay_type: 'lunas' }, P);
ok(re.s === 201, 'slot bisa dibooking lagi');
// 6. batal saat hold -> cancel ke Midtrans
const cn = await call('POST', `/bookings/${re.j.booking.id}/cancel`, null, P);
const st = await (await fetch(`${MT}/v2/${re.j.booking.code}/status`, { headers: { authorization: 'Basic ' + Buffer.from('SB-test:').toString('base64') } })).json();
ok(cn.s === 200 && st.transaction_status === 'cancel', 'batal saat menunggu bayar -> tagihan Midtrans dibatalkan');
// 7. simulate-payment tidak tersedia saat midtrans
ok((await call('POST', `/bookings/${bk.j.booking.id}/simulate-payment`, null, P)).s === 404, 'tombol simulasi mati di mode midtrans');
// 8. upload foto lewat server
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const up = await call('POST', '/mitra/venue/photos/upload', null, M, { raw: png, headers: { 'content-type': 'image/png' } });
ok(up.s === 201 && up.j.url.includes('futsalyuk-photos'), 'upload foto ke bucket');
const img = await fetch(up.j.url);
ok(img.status === 200 && Buffer.from(await img.arrayBuffer()).equals(png), 'foto bisa dibaca lewat presigned URL');
const bad2 = await call('POST', '/mitra/venue/photos/upload', null, M, { raw: Buffer.from('hello'), headers: { 'content-type': 'text/plain' } });
ok(bad2.s === 400, 'file bukan gambar ditolak');
const pub = (await call('GET', '/venues')).j.venues.find((x) => x.id === v.id);
ok(pub.photo_url && pub.photo_url.includes('X-Amz-Signature'), 'foto tampil di daftar venue pemain');
const del = await call('DELETE', '/mitra/venue/photos/' + up.j.id, null, M);
ok(del.s === 200 && (await fetch(up.j.url)).status === 404, 'hapus foto dari bucket');
// 6. webhook tidak sampai: halaman bayar (GET tiap 5 detik) menanyakan status langsung ke Midtrans
const bk3 = await call('POST', '/bookings', { court_id: court, date: d(4), start_hour: 15, duration: 1, pay_type: 'dp' }, P);
let g3 = await call('GET', '/bookings/' + bk3.j.booking.id, null, P);
ok(g3.j.booking.status === 'hold', 'tanpa pembayaran: tetap hold');
await fetch(`${MT}/_set/${bk3.j.booking.code}/settlement`, { headers: { authorization: 'Basic ' + Buffer.from('SB-test:').toString('base64') } });
await new Promise((x) => setTimeout(x, 10_500));  // cek langsung dibatasi 1x per 10 detik
g3 = await call('GET', '/bookings/' + bk3.j.booking.id, null, P);
ok(g3.j.booking.status === 'aktif' && g3.j.booking.paid_amount > 0, 'tanpa webhook: lunas terdeteksi lewat cek status');
const hk = await hook(notif(bk3.j.booking.code, '200', g3.j.booking.paid_amount + g3.j.booking.service_fee + '.00', 'settlement'));
ok(hk.s === 200, 'webhook yang datang belakangan tetap dibalas 200 (idempoten)');
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
