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
  console.log('Database sudah berisi venue, seed dilewati.');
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
    ['Lapangan Garuda', 'Cikarang Utara', 1.2, 120000, ['A', 'B'], 'aktif', null],
    ['Arena Bintang Futsal', 'Cikarang Baru', 2.8, 150000, ['A', 'B'], 'aktif', null],
    ['Sinar Futsal Center', 'Lippo Cikarang', 4.1, 100000, ['A'], 'aktif', null],
    ['Champion Sport Hall', 'Cibitung', 6.5, 130000, ['A', 'B'], 'pending', 'Dokumen lengkap'],
    ['Gol Futsal Jababeka', 'Jababeka', 3.3, 110000, ['A'], 'pending', 'Izin usaha kurang'],
  ];
  const courtsOf = {};
  for (const [i, [name, area, dist, price, courts, status, note]] of venues.entries()) {
    const v = (await c.query(
      `INSERT INTO venues (owner_id, name, area, distance_km, price_per_hour, status, docs_note)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`, [owners[i], name, area, dist, price, status, note])).rows[0].id;
    courtsOf[v] = { price, status, ids: [] };
    for (const n of courts) {
      courtsOf[v].ids.push((await c.query(
        `INSERT INTO courts (venue_id, name, surface) VALUES ($1,$2,$3) RETURNING id`, [v, n, n === 'A' ? 'Vinyl' : 'Rumput sintetis'])).rows[0].id);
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
          const paid = payType === 'dp' ? total / 2 : total;
          const b = (await c.query(
            `INSERT INTO bookings (code, user_id, customer_name, venue_id, court_id, play_date, start_hour, duration, rate, total,
                                   pay_type, paid_amount, service_fee, source, status, paid_at)
             VALUES ($1,NULL,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'aktif',now()) RETURNING id`,
            [bookingCode(date), names[Math.floor(rnd() * names.length)], vid, court, date, h, dur, info.price, total,
             payType, paid, walk ? 0 : 5000, walk ? 'walkin' : 'app'])).rows[0].id;
          firstBooking ??= b;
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
await pool.end();
