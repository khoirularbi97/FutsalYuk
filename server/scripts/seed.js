import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { pool, tx } from '../src/db.js';
import { bookingCode, nowWib } from '../src/lib/util.js';

/**
 * Data contoh untuk demo. Akun demo memakai kata sandi SEED_PASSWORD (default: demo1234).
 * Jangan jalankan di database produksi yang dipakai orang sungguhan.
 */
const PASSWORD = process.env.SEED_PASSWORD || 'demo1234';

const { rows: existing } = await pool.query(`SELECT count(*)::int AS n FROM venues`);
if (existing[0].n > 0) {
  console.log('Database sudah berisi venue: data utama dilewati, hanya melengkapi detail venue contoh.');
  await extras();
  await pool.end();
  process.exit(0);
}

const hash = await bcrypt.hash(PASSWORD, 10);
let seed = 7;
const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;

await tx(async (c) => {
  const user = async (name, email, phone, role) =>
    (await c.query(`INSERT INTO users (name, email, phone, password_hash, role) VALUES ($1,$2,$3,$4,$5)
                    ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name RETURNING id`, [name, email, phone, hash, role])).rows[0].id;

  await user('Admin FutsalYuk', 'admin@futsalyuk.id', null, 'admin');
  const mitra = await user('Hendra W.', 'mitra@futsalyuk.id', '081200000001', 'mitra');
  const arbi = await user('Khoirul Arbi', 'arbi@futsalyuk.id', '081200000002', 'pemain');
  const owners = [
    mitra,
    await user('Rudi H.', 'rudi@futsalyuk.id', null, 'mitra'),
    await user('Agus P.', 'agus@futsalyuk.id', null, 'mitra'),
    await user('Budi Santoso', 'budi@futsalyuk.id', null, 'mitra'),
    await user('Sri Lestari', 'sri@futsalyuk.id', null, 'mitra'),
  ];

  const venues = [
    ['Lapangan Garuda', 'Cikarang Utara', 1.2, 120000, ['Lapangan 1', 'Lapangan 2', 'Lapangan 3'], 'aktif', null],
    ['Arena Bintang Futsal', 'Cikarang Baru', 2.8, 150000, ['Lapangan 1', 'Lapangan 2'], 'aktif', null],
    ['Sinar Futsal Center', 'Lippo Cikarang', 4.1, 100000, ['Lapangan 1'], 'aktif', null],
    ['Champion Sport Hall', 'Cibitung', 6.5, 130000, ['Lapangan 1', 'Lapangan 2'], 'pending', 'Dokumen lengkap'],
    ['Gol Futsal Jababeka', 'Jababeka', 3.3, 110000, ['Lapangan 1'], 'pending', 'Izin usaha kurang'],
  ];
  const courtsOf = {};
  for (const [i, [name, area, dist, price, courts, status, note]] of venues.entries()) {
    const v = (await c.query(
      `INSERT INTO venues (owner_id, name, area, distance_km, price_per_hour, status, docs_note)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`, [owners[i], name, area, dist, price, status, note])).rows[0].id;
    courtsOf[v] = { price, status, ids: [] };
    for (const [ci, n] of courts.entries()) {
      courtsOf[v].ids.push((await c.query(
        `INSERT INTO courts (venue_id, name, surface, size, sort_order) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
        [v, n, ['Vinyl', 'Rumput sintetis', 'Interlock'][ci % 3], '25 x 15 m', ci + 1])).rows[0].id);
    }
  }

  const names = ['Tim Bajaj', 'Rizky F.', 'PT Maju FC', 'Dimas A.', 'Andi S.', 'Kel. Kampus', 'Yoga P.', 'Fajar N.', 'Bagas K.', 'Galih R.', 'FC Lembur', 'Tim Ronda'];
  const now = nowWib();
  let firstBooking = null;
  for (let d = 0; d < 7; d++) {
    const date = new Date(Date.parse(now.date) + d * 86400_000).toISOString().slice(0, 10);
    for (const [vid, info] of Object.entries(courtsOf)) {
      if (info.status !== 'aktif') continue;
      for (const court of info.ids) {
        for (let h = 16; h <= 23; h++) {
          if (d === 0 && h <= now.hour) continue;
          const p = (h >= 19 && h <= 21 ? 0.6 : 0.33) - d * 0.04;
          if (rnd() >= p) continue;
          const dur = h < 23 && rnd() < 0.3 ? 2 : 1;
          const walk = rnd() < 0.2;
          const payType = walk ? 'lunas' : rnd() < 0.45 ? 'dp' : 'lunas';
          const total = info.price * dur;
          // Walk-in hari ini sudah bayar di kasir; walk-in hari lain dipesan lewat telepon, bayar nanti.
          const paid = walk ? (d === 0 ? total : 0) : payType === 'dp' ? total / 2 : total;
          const b = (await c.query(
            `INSERT INTO bookings (code, user_id, customer_name, venue_id, court_id, play_date, start_hour, duration, rate, total,
                                   pay_type, paid_amount, service_fee, source, status, paid_at)
             VALUES ($1,NULL,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'aktif',now()) RETURNING id`,
            [bookingCode(date), names[Math.floor(rnd() * names.length)], vid, court, date, h, dur, info.price, total,
             payType, paid, walk ? 0 : 5000, walk ? 'walkin' : 'app'])).rows[0].id;
          firstBooking ??= b;
          if (walk && paid) {
            await c.query(
              `INSERT INTO cash_payments (venue_id, booking_id, method, amount, tendered, cashier_name, biz_date)
               VALUES ($1,$2,$3,$4,$5,$6,$7)`,
              [vid, b, rnd() < 0.6 ? 'tunai' : 'qris', paid, null, rnd() < 0.5 ? 'Rina' : 'Dodi', date]);
          }
          await c.query(
            `INSERT INTO booking_slots (booking_id, court_id, play_date, hour)
             SELECT $1, $2, $3, x FROM generate_series($4::int, $5::int) x`, [b, court, date, h, h + dur - 1]);
          h += dur - 1;
        }
      }
    }
  }

  await c.query(`INSERT INTO disputes (booking_id, title, description) VALUES
    ($1, 'Lampu lapangan mati', 'Pemain minta refund penuh'),
    ($1, 'Bayar ganda', 'Webhook terkirim 2 kali, cocokkan dengan laporan penyedia')`, [firstBooking]);

  console.log(`Seed selesai. Akun demo (kata sandi: ${PASSWORD}):`);
  console.log('  admin@futsalyuk.id  (SuperAdmin)');
  console.log('  mitra@futsalyuk.id  (Mitra, Lapangan Garuda)');
  console.log('  arbi@futsalyuk.id   (Pemain)');
  void arbi;
});
await extras();
await pool.end();

/**
 * Detail contoh untuk venue demo (deskripsi, fasilitas, titik peta, ulasan).
 * Hanya mengisi yang masih kosong, jadi aman dijalankan ulang dan tidak menimpa data mitra.
 * Titik peta dan ulasan adalah data contoh.
 */
async function extras() {
  const DEMO = {
    'Lapangan Garuda': { lat: -6.2566, lng: 107.1452, phone: '081200000001', fac: ['Parkir motor', 'Parkir mobil', 'Toilet', 'Mushola', 'Kantin', 'Ruang ganti', 'Wi-Fi', 'Bola disediakan'],
      desc: 'Tiga lapangan indoor dekat kawasan industri. Ramai karyawan selepas shift sore.' },
    'Arena Bintang Futsal': { lat: -6.2963, lng: 107.1598, phone: null, fac: ['Parkir motor', 'Parkir mobil', 'Toilet', 'Mushola', 'Shower', 'Loker', 'Tribun penonton', 'AC'],
      desc: 'Lapangan ber-AC dengan tribun kecil, cocok untuk sparing dan turnamen.' },
    'Sinar Futsal Center': { lat: -6.3331, lng: 107.1379, phone: null, fac: ['Parkir motor', 'Toilet', 'Kantin', 'Sewa sepatu', 'Sewa rompi', 'Air minum'],
      desc: 'Satu lapangan rumput sintetis, harga bersahabat untuk mahasiswa.' },
    'Champion Sport Hall': { lat: -6.2302, lng: 107.0803, phone: null, fac: ['Parkir mobil', 'Toilet', 'Ruang ganti', 'Shower'], desc: null },
    'Gol Futsal Jababeka': { lat: -6.3002, lng: 107.1681, phone: null, fac: ['Parkir motor', 'Toilet'], desc: null },
  };
  const REVIEWS = [
    [5, 'Rizky F.', 'Lantai bagus, lampu terang, booking lewat aplikasi gampang banget.'],
    [4, 'Dimas A.', 'Lapangannya enak, cuma parkir motor agak sempit kalau malam minggu.'],
    [5, 'Kel. Kampus', 'Harga masuk akal, penjaganya ramah. Bakal balik lagi.'],
    [3, 'Yoga P.', 'Ruang ganti perlu dibersihkan lebih sering.'],
    [4, 'Fajar N.', 'Jadwal sesuai, tidak ada bentrok seperti dulu pesan lewat WA.'],
  ];
  for (const [name, d] of Object.entries(DEMO)) {
    const { rows } = await pool.query(`SELECT id, facilities FROM venues WHERE name = $1`, [name]);
    const v = rows[0];
    if (!v) continue;
    await pool.query(
      `UPDATE venues SET lat = COALESCE(lat, $2), lng = COALESCE(lng, $3), phone = COALESCE(phone, $4),
              description = COALESCE(description, $5), facilities = CASE WHEN cardinality(facilities) = 0 THEN $6 ELSE facilities END
        WHERE id = $1`, [v.id, d.lat, d.lng, d.phone, d.desc, d.fac]);
    // Nama lama "A"/"B" diganti "Lapangan 1"/"Lapangan 2".
    await pool.query(`UPDATE courts SET name = 'Lapangan ' || (ascii(name) - 64), sort_order = ascii(name) - 64 WHERE venue_id = $1 AND name ~ '^[A-J]$'`, [v.id]);
    const { rows: rc } = await pool.query(`SELECT count(*)::int AS n FROM reviews WHERE venue_id = $1`, [v.id]);
    if (rc[0].n === 0) {
      const pick = REVIEWS.filter((_, i) => (i + v.id) % 5 !== 0);
      for (const [i, [rating, who, text]] of pick.entries()) {
        await pool.query(
          `INSERT INTO reviews (venue_id, author_name, rating, comment, created_at) VALUES ($1,$2,$3,$4, now() - ($5 || ' days')::interval)`,
          [v.id, who, rating, text, String(3 + i * 4)]);
      }
    }
  }
  console.log('Detail venue contoh (fasilitas, lokasi, ulasan) siap.');

  // Promo contoh (sekali saja): jam sepi Garuda, kode venue, dan promo platform untuk pengguna baru.
  const { rows: pc } = await pool.query(`SELECT count(*)::int AS n FROM promos`);
  if (pc[0].n === 0) {
    const { rows: g } = await pool.query(`SELECT id FROM venues WHERE name = 'Lapangan Garuda'`);
    if (g[0]) {
      await pool.query(
        `INSERT INTO promos (venue_id, funded_by, title, kind, value, max_discount, days, start_hour, end_hour)
         VALUES ($1, 'mitra', 'Jam sepi hemat', 'percent', 20, 50000, '{1,2,3,4,5}', 8, 15)`, [g[0].id]);
      await pool.query(
        `INSERT INTO promos (venue_id, funded_by, code, title, kind, value, min_hours, per_user, quota)
         VALUES ($1, 'mitra', 'GARUDA2JAM', 'Main 2 jam lebih hemat', 'amount', 30000, 2, 3, 200)`, [g[0].id]);
    }
    await pool.query(
      `INSERT INTO promos (venue_id, funded_by, code, title, kind, value, per_user, quota, new_users_only)
       VALUES (NULL, 'platform', 'MAINPERTAMA', 'Booking pertama di FutsalYuk', 'amount', 20000, 1, 500, true)`);
    console.log('Promo contoh: jam sepi Garuda (otomatis), GARUDA2JAM, MAINPERTAMA.');
  }

  // Perizinan contoh (sekali saja). Berkas demo bertanda "DATA FIKTIF"; disimpan di database.
  const { rows: dc } = await pool.query(`SELECT count(*)::int AS n FROM venue_documents`);
  if (dc[0].n === 0) {
    const { readFile } = await import('node:fs/promises');
    const img = async (k) => readFile(new URL(`./demo-docs/${k}.jpg`, import.meta.url));
    const { rows: admins } = await pool.query(`SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1`);
    const adm = admins[0]?.id || null;
    const PLAN = {
      'Lapangan Garuda':      { st: 'diterima', kinds: ['ktp', 'bank', 'nib', 'hak_tempat'], bank: ['BCA', 'Hendra Wijaya', '7310045123'], purge: ['ktp'] },
      'Arena Bintang Futsal': { st: 'diterima', kinds: ['ktp', 'bank'], bank: ['Mandiri', 'Rudi Hartono', '1560007781234'] },
      'Sinar Futsal Center':  { st: 'diterima', kinds: ['ktp', 'bank'], bank: ['BRI', 'Agus Prasetyo', '002101000123567'] },
      'Champion Sport Hall':  { st: 'menunggu', kinds: ['ktp', 'bank', 'nib', 'hak_tempat'], bank: ['BNI', 'Budi Santoso', '0412558890'] },
      'Gol Futsal Jababeka':  { st: 'menunggu', kinds: ['ktp', 'bank'], bank: ['BSI', 'Sri Lestari', '7123456780'], fix: { bank: 'Foto buram, nomor rekening tidak terbaca' } },
    };
    for (const [name, p] of Object.entries(PLAN)) {
      const { rows } = await pool.query(`SELECT id, owner_id, status FROM venues WHERE name = $1`, [name]);
      const v = rows[0];
      if (!v) continue;
      for (const k of p.kinds) {
        const bad = p.fix?.[k];
        const purged = p.purge?.includes(k);
        await pool.query(
          `INSERT INTO venue_documents (venue_id, kind, file_data, content_type, file_name, size, status, note, uploaded_at, reviewed_by, reviewed_at, purged_at)
           VALUES ($1,$2,$3,'image/jpeg',$4,$5,$6,$7, now() - interval '3 days', $8, $9, $10)`,
          [v.id, k, purged ? null : await img(k), `${k}.jpg`, (await img(k)).length, bad ? 'ditolak' : p.st, bad || null,
           p.st === 'diterima' || bad ? adm : null, p.st === 'diterima' || bad ? new Date(Date.now() - 2 * 86400_000) : null,
           purged ? new Date(Date.now() - 86400_000) : null]);
      }
      await pool.query(`INSERT INTO venue_bank_accounts (venue_id, bank_name, account_name, account_no, verified) VALUES ($1,$2,$3,$4,$5)`,
        [v.id, ...p.bank, p.st === 'diterima']);
      if (v.status === 'aktif') {
        await pool.query(`UPDATE venues SET submitted_at = now() - interval '40 days', reviewed_at = now() - interval '38 days',
          verified = $2 WHERE id = $1`, [v.id, p.kinds.includes('nib') && p.kinds.includes('hak_tempat')]);
        await pool.query(`INSERT INTO venue_events (venue_id, actor_id, action, note, created_at) VALUES ($1,$2,'diajukan',NULL, now() - interval '40 days'), ($1,$3,'approve',NULL, now() - interval '38 days')`, [v.id, v.owner_id, adm]);
      } else if (p.fix) {
        const note = `Foto buku tabungan / mutasi rekening: ${p.fix.bank}`;
        await pool.query(`UPDATE venues SET status = 'diminta', docs_note = $2, submitted_at = now() - interval '3 days', reviewed_at = now() - interval '2 days' WHERE id = $1`, [v.id, note]);
        await pool.query(`INSERT INTO venue_events (venue_id, actor_id, action, note, created_at) VALUES ($1,$2,'diajukan',NULL, now() - interval '3 days'), ($1,$3,'request-fix',$4, now() - interval '2 days')`, [v.id, v.owner_id, adm, note]);
      } else {
        await pool.query(`UPDATE venues SET docs_note = NULL, submitted_at = now() - interval '52 hours' WHERE id = $1`, [v.id]);
        await pool.query(`INSERT INTO venue_events (venue_id, actor_id, action, note, created_at) VALUES ($1,$2,'diajukan',NULL, now() - interval '52 hours')`, [v.id, v.owner_id]);
      }
    }
    console.log('Perizinan contoh: 3 venue aktif (Garuda terverifikasi), Champion menunggu tinjauan, Gol perlu perbaikan.');
  }

  // Saldo contoh (sekali saja): booking online 2 minggu terakhir yang sudah dimainkan, plus satu pencairan yang sudah ditransfer.
  const { rows: po } = await pool.query(`SELECT count(*)::int AS n FROM payouts`);
  if (po[0].n === 0) {
    const { rows: vs } = await pool.query(`SELECT v.id, v.name, v.price_per_hour FROM venues v WHERE v.status = 'aktif' ORDER BY v.id`);
    const who = ['Tim Bajaj', 'Rizky F.', 'PT Maju FC', 'Dimas A.', 'Kel. Kampus', 'FC Lembur'];
    for (const [vi, v] of vs.entries()) {
      const { rows: cs } = await pool.query(`SELECT id FROM courts WHERE venue_id = $1 ORDER BY sort_order LIMIT 1`, [v.id]);
      if (!cs[0]) continue;
      for (let k = 0; k < 9 - vi * 2; k++) {
        const day = 2 + k;  // 2..10 hari lalu
        const date = new Date(Date.now() + 7 * 3600_000 - day * 86400_000).toISOString().slice(0, 10);
        const h = 18 + (k % 4);
        const dp = k % 3 === 0;
        const total = v.price_per_hour;
        const { rows: [b] } = await pool.query(
          `INSERT INTO bookings (code, user_id, customer_name, venue_id, court_id, play_date, start_hour, duration, rate, total,
                                 pay_type, paid_amount, service_fee, source, status, paid_at, checked_in_at)
           VALUES ($1,NULL,$2,$3,$4,$5,$6,1,$7,$7,$8,$7,5000,'app','aktif', $5::date - 1, $5::date + make_interval(hours => $6)) RETURNING id`,
          [bookingCode(date), who[k % who.length], v.id, cs[0].id, date, h, total, dp ? 'dp' : 'lunas']);
        await pool.query(`INSERT INTO booking_slots (booking_id, court_id, play_date, hour, active) VALUES ($1,$2,$3,$4,true)`, [b.id, cs[0].id, date, h]);
      }
    }
    const { rows: g } = await pool.query(`SELECT v.id, a.bank_name, a.account_name, a.account_no FROM venues v JOIN venue_bank_accounts a ON a.venue_id = v.id WHERE v.name = 'Lapangan Garuda'`);
    if (g[0]) {
      await pool.query(
        `INSERT INTO payouts (venue_id, kind, amount, fee, net, status, bank_name, account_name, account_no, transfer_ref, created_at, processed_at)
         VALUES ($1,'mingguan',300000,0,300000,'dibayar',$2,$3,$4,'TRF-DEMO-0001', now() - interval '3 days', now() - interval '3 days')`,
        [g[0].id, g[0].bank_name, g[0].account_name, g[0].account_no]);
    }
    console.log('Saldo contoh: booking online yang sudah dimainkan + 1 pencairan Garuda.');
  }

  // Paket contoh: Garuda sudah berlangganan Pro; venue lain tetap memakai uji coba bawaan.
  const { rows: inv } = await pool.query(`SELECT count(*)::int AS n FROM plan_invoices`);
  if (inv[0].n === 0) {
    const { rows: g } = await pool.query(`SELECT id FROM venues WHERE name = 'Lapangan Garuda'`);
    if (g[0]) {
      await pool.query(
        `INSERT INTO plan_invoices (venue_id, code, months, amount, status, provider, period_from, period_to, paid_at, note)
         VALUES ($1, $2, 3, 267000, 'paid', 'manual', CURRENT_DATE - 10, CURRENT_DATE + 80, now() - interval '10 days', 'Data contoh')`,
        [g[0].id, `PRO-${g[0].id}-SEED01`]);
      await pool.query(`UPDATE venues SET plan_until = CURRENT_DATE + 80 WHERE id = $1`, [g[0].id]);
    }
    console.log('Paket contoh: Lapangan Garuda Pro 3 bulan.');
  }
}
