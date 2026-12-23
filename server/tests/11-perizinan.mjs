// Perizinan mitra: dokumen, rekening, pengajuan, tinjau per dokumen, keputusan, pembekuan, privasi.
import { readFile } from 'node:fs/promises';
const B = (process.env.API_URL || 'http://127.0.0.1:3100');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
async function call(method, path, body, token, h = {}) {
  const isBuf = Buffer.isBuffer(body);
  const r = await fetch(B + path, { method, headers: { 'content-type': isBuf ? h.type : 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}), ...h }, body: isBuf ? body : body ? JSON.stringify(body) : undefined });
  let j = null; try { j = await r.json(); } catch {}
  return { s: r.status, j };
}
const up = (kind, buf, token, type = 'image/jpeg') => call('POST', `/mitra/verification/docs/${kind}`, buf, token, { type, 'x-file-name': `${kind}.jpg` });
const jpg = await readFile(new URL('../scripts/demo-docs/ktp.jpg', import.meta.url));
const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
const login = async (e) => (await call('POST', '/auth/login', { login: e, password: 'demo1234' })).j.token;
const A = await login('admin@futsalyuk.id');
const M = await login('mitra@futsalyuk.id');
const P = await login('arbi@futsalyuk.id');

// --- data contoh
let list = (await call('GET', '/admin/venues', null, A)).j.venues;
const champ = list.find((v) => v.name === 'Champion Sport Hall');
ok(champ.status === 'pending' && champ.docs_waiting === 4 && list.find((v) => v.name === 'Gol Futsal Jababeka').status === 'diminta', 'seed: Champion menunggu (4 dokumen), Gol perlu perbaikan');
ok(list.find((v) => v.name === 'Lapangan Garuda').verified === true, 'Garuda berlencana Terverifikasi');
const pubList = (await call('GET', '/venues', null, P)).j.venues;
ok(pubList.some((v) => v.name === 'Lapangan Garuda' && v.verified) && !pubList.some((v) => v.name === 'Champion Sport Hall'), 'pemain: lencana tampil, venue belum disetujui tidak tampil');
ok(!JSON.stringify(pubList).includes('7310045123') && !JSON.stringify(pubList).includes('account_no'), 'nomor rekening tidak bocor di API publik');

// --- mitra baru: draf
const reg = await call('POST', '/auth/register', { name: 'Dewi Kartika', email: `dk${Date.now()}@x.id`, password: 'rahasia123', role: 'mitra' });
const N = reg.j.token;
const nv = (await call('POST', '/mitra/venue', { name: 'Arena Kartika', area: 'Tambun', price_per_hour: 100000 }, N)).j.venue;
ok(nv.status === 'draf', 'venue baru berstatus draf');
let ver = (await call('GET', '/mitra/verification', null, N)).j;
ok(ver.editable && ver.kinds.length === 5 && ver.kinds.filter((k) => k.required).length === 2, '5 jenis dokumen, 2 wajib');
ok(ver.missing.some((m) => /KTP/.test(m)) && ver.missing.some((m) => /rekening/.test(m)) && ver.missing.some((m) => /lokasi/.test(m)), 'daftar kekurangan: ' + ver.missing.join(' | '));
let r = await call('POST', '/mitra/verification/submit', {}, N);
ok(r.s === 400 && r.j.missing.length >= 3, 'ajukan saat belum lengkap → 400');
ok((await call('POST', `/admin/venues/${nv.id}/approve`, {}, A)).s === 409, 'admin tidak bisa menyetujui draf');

// --- unggah: validasi isi berkas
ok((await up('ktp', Buffer.from('<svg onload=alert(1)>'.padEnd(40)), N, 'image/jpeg')).s === 400, 'berkas palsu (bukan JPG/PNG/WebP/PDF) ditolak walau Content-Type image/jpeg');
ok((await up('paspor', jpg, N)).s === 404, 'jenis dokumen tak dikenal → 404');
r = await up('ktp', jpg, N);
ok(r.s === 201 && r.j.doc.status === 'menunggu' && r.j.doc.content_type === 'image/jpeg' && !('file_data' in r.j.doc) && !('file_key' in r.j.doc), 'unggah KTP (isi berkas tidak dikirim balik)');
ok((await up('nib', pdf, N, 'application/pdf')).j.doc.content_type === 'application/pdf', 'unggah NIB berupa PDF');
ok((await up('bank', jpg, N)).s === 201, 'unggah foto buku tabungan');
ok((await call('PUT', '/mitra/verification/bank', { bank_name: 'BCA', account_name: 'Dewi', account_no: '12ab' }, N)).s === 400, 'nomor rekening bukan angka ditolak');
r = await call('PUT', '/mitra/verification/bank', { bank_name: 'BCA', account_name: 'Dewi Kartika', account_no: '123 456 7890' }, N);
ok(r.s === 200 && r.j.bank.account_masked === '•••• 7890' && !JSON.stringify(r.j).includes('1234567890'), 'rekening disimpan, ditampilkan tersamar ke mitra');
await call('PATCH', '/mitra/venue', { lat: -6.25, lng: 107.05 }, N);
ver = (await call('GET', '/mitra/verification', null, N)).j;
if (ver.missing.some((m) => /foto venue/.test(m))) {  // object storage aktif: foto venue wajib
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await call('POST', '/mitra/venue/photos/upload', png, N, { type: 'image/png' });
  ver = (await call('GET', '/mitra/verification', null, N)).j;
}
ok(ver.missing.length === 0, 'kelengkapan terpenuhi');

// --- tautan berkas
let u = (await call('GET', '/mitra/verification/docs/ktp/url', null, N)).j.url;
let f = await fetch(u);
ok(f.status === 200 && f.headers.get('content-type') === 'image/jpeg' && /no-store/.test(f.headers.get('cache-control')) && (await f.arrayBuffer()).byteLength === jpg.length, 'mitra bisa membuka berkasnya lewat tautan sementara');
if (u.includes('/public/docs/')) {  // berkas di database: tautan HMAC buatan API
  ok((await fetch(u.replace(/sig=[^&]+/, 'sig=AAAA'))).status === 403, 'tanda tangan salah → 403');
  ok((await fetch(u.replace(/exp=\d+/, 'exp=1000'))).status === 403, 'tautan kedaluwarsa → 403');
} else ok(/X-Amz-Expires=300/.test(u), 'berkas di bucket: presigned URL 5 menit');
ok((await call('GET', '/admin/documents/1/url', null, N)).s === 403, 'mitra tidak bisa memakai endpoint admin');

// --- ajukan
r = await call('POST', '/mitra/verification/submit', {}, N);
ok(r.s === 200 && r.j.venue.status === 'pending', 'diajukan → pending');
ok((await up('ktp', jpg, N)).s === 409, 'saat ditinjau, dokumen terkunci');
ok((await call('POST', '/mitra/verification/submit', {}, N)).s === 409, 'tidak bisa mengajukan dua kali');
await new Promise((x) => setTimeout(x, 300));
ok((await call('GET', '/notifications', null, A)).j.notifications.some((n) => /menunggu verifikasi/.test(n.title) && /Arena Kartika/.test(n.body)), 'admin dapat notifikasi pengajuan');

// --- admin meninjau
let pm = (await call('GET', `/admin/venues/${nv.id}/permit`, null, A)).j;
ok(pm.bank.account_no === '1234567890' && pm.blockers.length === 2, 'admin melihat nomor lengkap; 2 dokumen wajib belum diperiksa');
r = await call('POST', `/admin/venues/${nv.id}/approve`, {}, A);
ok(r.s === 400 && /belum diperiksa/.test(r.j.error), 'tidak bisa setuju sebelum dokumen wajib diterima');
const doc = (k) => pm.kinds.find((x) => x.kind === k).doc;
u = (await call('GET', `/admin/documents/${doc('ktp').id}/url`, null, A)).j;
ok(u.url && (await fetch(u.url)).status === 200, 'admin membuka berkas KTP');
ok((await call('POST', `/admin/documents/${doc('bank').id}/review`, { status: 'ditolak' }, A)).s === 400, 'menolak dokumen wajib menyertakan alasan');
await call('POST', `/admin/documents/${doc('ktp').id}/review`, { status: 'diterima' }, A);
await call('POST', `/admin/documents/${doc('bank').id}/review`, { status: 'ditolak', note: 'Nama di buku tabungan tidak sama dengan data rekening' }, A);
r = await call('POST', `/admin/venues/${nv.id}/request-fix`, {}, A);
ok(r.s === 200 && r.j.venue.status === 'diminta' && /Nama di buku tabungan/.test(r.j.venue.docs_note), 'perlu perbaikan; catatan otomatis dari dokumen yang ditolak');

// --- mitra memperbaiki
ver = (await call('GET', '/mitra/verification', null, N)).j;
ok(ver.status === 'diminta' && ver.kinds.find((k) => k.kind === 'bank').doc.status === 'ditolak' && ver.missing.some((m) => /Perbaiki/.test(m)), 'mitra melihat dokumen mana yang ditolak');
ok((await call('POST', '/mitra/verification/submit', {}, N)).s === 400, 'belum bisa diajukan ulang sebelum diperbaiki');
await up('bank', jpg, N);
r = await call('POST', '/mitra/verification/submit', {}, N);
ok(r.s === 200 && r.j.venue.status === 'pending', 'diajukan ulang');
pm = (await call('GET', `/admin/venues/${nv.id}/permit`, null, A)).j;
ok(doc('ktp').status === 'diterima' && doc('bank').status === 'menunggu', 'KTP tetap diterima, rekening baru menunggu');
await call('POST', `/admin/documents/${doc('bank').id}/review`, { status: 'diterima' }, A);
r = await call('POST', `/admin/venues/${nv.id}/approve`, {}, A);
ok(r.s === 200 && r.j.venue.status === 'aktif' && r.j.venue.verified === false, 'disetujui (tanpa lencana: NIB belum diterima, bukti tempat belum ada)');
ok((await call('GET', '/venues', null, P)).j.venues.some((v) => v.id === nv.id), 'venue tampil di aplikasi pemain');

// --- dokumen tambahan setelah aktif → lencana
await up('hak_tempat', jpg, N);
pm = (await call('GET', `/admin/venues/${nv.id}/permit`, null, A)).j;
ok((await call('GET', '/admin/venues', null, A)).j.venues.find((v) => v.id === nv.id).docs_waiting === 2, 'dokumen tambahan masuk antrean admin');
await call('POST', `/admin/documents/${doc('nib').id}/review`, { status: 'diterima' }, A);
r = await call('POST', `/admin/documents/${doc('hak_tempat').id}/review`, { status: 'diterima' }, A);
ok(r.j.verified === true, 'NIB + bukti tempat diterima → lencana Terverifikasi');

// --- ganti rekening saat aktif → verifikasi ulang
r = await call('PUT', '/mitra/verification/bank', { bank_name: 'BRI', account_name: 'Dewi Kartika', account_no: '99887766554' }, N);
ok(r.j.changed && r.j.bank.verified === false, 'ganti rekening → belum terverifikasi');
ver = (await call('GET', '/mitra/verification', null, N)).j;
ok(ver.status === 'aktif' && ver.kinds.find((k) => k.kind === 'bank').doc.status === 'menunggu', 'venue tetap aktif; foto rekening diperiksa ulang');
r = await call('PUT', '/mitra/verification/bank', { bank_name: 'BRI', account_name: 'Dewi Kartika', account_no: '99887766554' }, N);
ok(r.j.changed === false, 'simpan data yang sama tidak memicu verifikasi ulang');

// --- bekukan
ok((await call('POST', `/admin/venues/${nv.id}/suspend`, {}, A)).s === 400, 'membekukan wajib dengan alasan');
r = await call('POST', `/admin/venues/${nv.id}/suspend`, { note: 'Banyak laporan lapangan tutup tanpa pemberitahuan' }, A);
ok(r.j.venue.status === 'dibekukan' && r.j.venue.verified === false, 'dibekukan; lencana ikut dicabut');
ok(!(await call('GET', '/venues', null, P)).j.venues.some((v) => v.id === nv.id), 'venue beku hilang dari aplikasi pemain');
const court = (await call('GET', '/mitra/venue', null, N)).j.courts[0];
const plus = (n) => new Date(Date.now() + 7 * 3600e3 + n * 86400e3).toISOString().slice(0, 10);
ok((await call('POST', '/bookings', { court_id: court.id, date: plus(2), start_hour: 10, duration: 1, pay_type: 'full' }, P)).s === 400, 'tidak bisa booking venue beku');
r = await call('POST', `/admin/venues/${nv.id}/unsuspend`, {}, A);
ok(r.j.venue.status === 'aktif' && r.j.venue.verified === true, 'diaktifkan kembali; lencana kembali');

// --- tolak
const reg2 = await call('POST', '/auth/register', { name: 'Coba Tolak', email: `ct${Date.now()}@x.id`, password: 'rahasia123', role: 'mitra' });
const v2 = (await call('POST', '/mitra/venue', { name: 'Futsal Abal', area: 'Bekasi', price_per_hour: 90000 }, reg2.j.token)).j.venue;
ok((await call('POST', `/admin/venues/${v2.id}/reject`, {}, A)).s === 400, 'menolak wajib dengan alasan');
r = await call('POST', `/admin/venues/${v2.id}/reject`, { note: 'Alamat tidak ditemukan' }, A);
ok(r.j.venue.status === 'ditolak', 'venue ditolak');
ok((await up('ktp', jpg, reg2.j.token)).s === 409, 'venue ditolak tidak bisa mengunggah lagi');

// --- riwayat
pm = (await call('GET', `/admin/venues/${nv.id}/permit`, null, A)).j;
const acts = pm.history.map((h) => h.action);
for (const a of ['dibuat', 'diajukan', 'dokumen_ditolak', 'request-fix', 'diajukan_ulang', 'approve', 'ganti_rekening', 'suspend', 'unsuspend', 'lihat_dokumen'])
  ok(acts.includes(a), `riwayat mencatat "${a}"`);
ok(pm.history.find((h) => h.action === 'approve').actor === 'Admin FutsalYuk', 'riwayat mencatat siapa yang memutuskan');

// --- hapus otomatis KTP (cron)
const pg = (await import('pg')).default;
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
await db.query(`UPDATE venues SET reviewed_at = now() - interval '31 days' WHERE id = $1`, [nv.id]);
await db.end();
const jb = await (await fetch(B + '/jobs/cleanup', { method: 'POST', headers: { 'x-cron-secret': process.env.CRON_SECRET || 'cron' } })).json();
ok(jb.ok && jb.purged >= 1, `cron menghapus ${jb.purged} berkas KTP`);
pm = (await call('GET', `/admin/venues/${nv.id}/permit`, null, A)).j;
ok(doc('ktp').purged_at && doc('ktp').status === 'diterima' && doc('nib').purged_at == null, 'KTP terhapus, status tetap diterima; NIB tetap');
ok((await call('GET', `/admin/documents/${doc('ktp').id}/url`, null, A)).s === 410, 'berkas terhapus → 410');

// --- pemain tidak bisa mengakses
ok((await call('GET', '/mitra/verification', null, P)).s === 403 && (await call('GET', `/admin/venues/${nv.id}/permit`, null, P)).s === 403, 'pemain tidak punya akses');

console.log(fails ? `${fails} GAGAL` : 'SEMUA LULUS');
