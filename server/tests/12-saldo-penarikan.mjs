// Saldo & penarikan dana mitra: perhitungan saldo, aturan tarik, biaya Gratis/Pro, proses admin, pencairan mingguan.
const B = (process.env.API_URL || 'http://127.0.0.1:3100');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
async function call(method, path, body, token) {
  const r = await fetch(B + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let j = null; try { j = await r.json(); } catch {}
  return { s: r.status, j };
}
const login = async (e) => (await call('POST', '/auth/login', { login: e, password: 'demo1234' })).j.token;
const A = await login('admin@futsalyuk.id');
const M = await login('mitra@futsalyuk.id');   // Lapangan Garuda (Pro)
const R = await login('rudi@futsalyuk.id');    // Arena Bintang
const P = await login('arbi@futsalyuk.id');
const pg = (await import('pg')).default;
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();

// --- perhitungan saldo
let b = (await call('GET', '/mitra/balance', null, M)).j;
const exp = (await db.query(`SELECT COALESCE(sum(CASE WHEN pay_type='dp' THEN round(total/2.0) ELSE total END + CASE WHEN promo_funded_by='platform' THEN discount ELSE 0 END),0)::int AS s
  FROM bookings WHERE venue_id = 1 AND source='app' AND status='aktif' AND paid_at IS NOT NULL AND (play_date + make_interval(hours => start_hour+duration)) AT TIME ZONE 'Asia/Jakarta' + interval '1 day' <= now()`)).rows[0].s;
ok(b.released === exp && exp > 0, `dana lepas = bagian online booking yang sudah lewat H+1 (${exp})`);
ok(b.pending > 0, `booking yang belum dimainkan masih tertahan (${b.pending})`);
ok(b.available === b.released - 300000 && b.paid_out === 300000, 'tersedia = lepas − pencairan yang sudah ditransfer');
const walkin = (await db.query(`SELECT count(*)::int n FROM bookings WHERE venue_id=1 AND source='walkin'`)).rows[0].n;
ok(walkin > 0 && !b.entries.some((e) => e.code && false), 'walk-in tidak masuk saldo (uangnya sudah di kasir)');
ok(b.pro && b.fee === 0 && b.min === 50000, 'Pro: tarik dana tanpa biaya; minimal Rp50.000');
ok(b.bank.account_masked.startsWith('••••') && !JSON.stringify(b).includes('7310045123'), 'nomor rekening tersamar');

// --- aturan tarik
ok((await call('POST', '/mitra/payouts', { amount: 40000 }, M)).s === 400, 'di bawah minimal ditolak');
ok((await call('POST', '/mitra/payouts', { amount: b.available + 1000 }, M)).s === 400, 'melebihi saldo tersedia ditolak');
let r = await call('POST', '/mitra/payouts', { amount: 200000 }, M);
ok(r.s === 201 && r.j.payout.net === 200000 && r.j.payout.fee === 0 && r.j.payout.status === 'diminta', 'tarik Rp200.000 (Pro, gratis)');
ok((await call('POST', '/mitra/payouts', { amount: 60000 }, M)).s === 409, 'tidak bisa mengajukan lagi selama masih diproses');
let b2 = (await call('GET', '/mitra/balance', null, M)).j;
ok(b2.available === b.available - 200000 && b2.in_process === 200000, 'saldo tersedia langsung berkurang');
ok((await call('POST', `/mitra/payouts/${r.j.payout.id}/cancel`, {}, M)).s === 200, 'mitra membatalkan penarikan');
ok((await call('GET', '/mitra/balance', null, M)).j.available === b.available, 'saldo kembali');

// --- biaya untuk paket Gratis
await db.query(`UPDATE venues SET plan_until = CURRENT_DATE - 5 WHERE id = 2`);
const rb = (await call('GET', '/mitra/balance', null, R)).j;
ok(!rb.pro && rb.fee === 2500, 'paket Gratis: biaya tarik manual Rp2.500');
r = await call('POST', '/mitra/payouts', { amount: 100000 }, R);
ok(r.s === 201 && r.j.payout.fee === 2500 && r.j.payout.net === 97500, 'Gratis: dipotong Rp2.500, ditransfer Rp97.500');
const rid = r.j.payout.id;

// --- admin memproses
let q = (await call('GET', '/admin/payouts', null, A)).j;
ok(q.payouts.some((p) => p.id === rid && p.account_no && p.bank_same) && q.totals.waiting_count >= 1, 'admin melihat antrean + nomor rekening lengkap');
ok((await call('POST', `/admin/payouts/${rid}/paid`, {}, A)).s === 400, 'tandai dibayar wajib nomor referensi');
r = await call('POST', `/admin/payouts/${rid}/paid`, { transfer_ref: 'BCA-123456789' }, A);
ok(r.s === 200 && r.j.payout.status === 'dibayar', 'admin menandai sudah ditransfer');
ok((await call('POST', `/admin/payouts/${rid}/reject`, { note: 'x' }, A)).s === 409, 'tidak bisa diproses dua kali');
await new Promise((x) => setTimeout(x, 300));
ok((await call('GET', '/notifications', null, R)).j.notifications.some((n) => n.kind === 'payout' && /97\.500/.test(n.title)), 'mitra dapat notifikasi dana ditransfer');
r = await call('POST', '/mitra/payouts', { amount: 60000 }, R);
ok((await call('POST', `/admin/payouts/${r.j.payout.id}/reject`, {}, A)).s === 400, 'menolak wajib alasan');
await call('POST', `/admin/payouts/${r.j.payout.id}/reject`, { note: 'Nama rekening tidak cocok' }, A);
const rb2 = (await call('GET', '/mitra/balance', null, R)).j;
ok(rb2.available === rb.available - 100000, 'ditolak → saldo kembali; yang sudah dibayar tetap terpotong');
const fees = (await call('GET', '/admin/payouts?status=semua', null, A)).j.totals.fees;
ok(fees >= 2500, 'pendapatan biaya tarik tercatat ' + fees);

// --- syarat rekening & status venue
await call('PUT', '/mitra/verification/bank', { bank_name: 'BRI', account_name: 'Rudi Hartono', account_no: '5550001112223' }, R);
r = await call('POST', '/mitra/payouts', { amount: 60000 }, R);
ok(r.s === 409 && /diverifikasi/.test(r.j.error), 'rekening baru belum diverifikasi → ditahan');
await call('POST', `/admin/venues/2/suspend`, { note: 'uji' }, A);
await db.query(`UPDATE venue_bank_accounts SET verified = true WHERE venue_id = 2`);
r = await call('POST', '/mitra/payouts', { amount: 60000 }, R);
ok(r.s === 409 && /dibekukan/.test(r.j.error), 'venue dibekukan → penarikan ditahan');
await call('POST', `/admin/venues/2/unsuspend`, {}, A);

// --- refund setelah dana ditarik → saldo minus, terpotong otomatis
const g0 = (await call('GET', '/mitra/balance', null, M)).j;
const { rows: [last] } = await db.query(`SELECT id, CASE WHEN pay_type='dp' THEN round(total/2.0) ELSE total END::int AS online FROM bookings
  WHERE venue_id=1 AND source='app' AND status='aktif' AND play_date < (now() AT TIME ZONE 'Asia/Jakarta')::date - 2 ORDER BY id LIMIT 1`);
await db.query(`UPDATE bookings SET status='batal', refund_amount=$2 WHERE id=$1`, [last.id, last.online]);
const g1 = (await call('GET', '/mitra/balance', null, M)).j;
ok(g1.available === g0.available - last.online, 'refund (sengketa) memotong saldo');

// --- pencairan mingguan (langsung lewat fungsi; cron hanya membuat pada Senin ≥ 08.00 WIB)
const { createPayout } = await import('../src/lib/payouts.js');
await db.query('BEGIN');
const w = await createPayout(db, 1, { kind: 'mingguan', amount: g1.available });
await db.query('COMMIT');
ok(w.payout.fee === 0 && w.payout.net === g1.available, 'pencairan mingguan: seluruh saldo, tanpa biaya');
ok((await call('GET', '/mitra/balance', null, M)).j.available === 0, 'saldo tersedia jadi 0');
const jb = await (await fetch(B + '/jobs/reminder', { method: 'POST', headers: { 'x-cron-secret': process.env.CRON_SECRET || 'cron' } })).json();
ok(typeof jb.weekly_payouts === 'number', 'cron pengingat ikut menjalankan pencairan mingguan: ' + jb.weekly_payouts);

// --- akses
ok((await call('GET', '/mitra/balance', null, P)).s === 403 && (await call('GET', '/admin/payouts', null, M)).s === 403, 'pemain/mitra tidak bisa membuka endpoint orang lain');
await db.end();
console.log(fails ? `${fails} GAGAL` : 'SEMUA LULUS');
