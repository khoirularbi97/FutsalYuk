import { HttpError } from './util.js';

/**
 * Aturan promo (semua dihitung di server):
 *  - Hanya booking lewat aplikasi.
 *  - Potongan berlaku untuk jam main yang masuk hari & jam promo; minimal durasi = min_hours.
 *  - Persen dibatasi max_discount; nominal tidak melebihi harga jam yang memenuhi syarat.
 *  - Satu booking satu promo: kode voucher (kalau diisi) menggantikan promo otomatis.
 *  - Kuota dihitung dari booking yang masih hold/aktif (booking batal/kedaluwarsa mengembalikan kuota).
 */
export const DAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const dow = (date) => new Date(`${date}T00:00:00Z`).getUTCDay();
const rp = (n) => 'Rp' + Math.round(n).toLocaleString('id-ID');

/** Ringkasan syarat promo untuk ditampilkan ("Sen–Jum · 08.00–15.00 · min. 2 jam"). */
export function promoRules(p) {
  const parts = [];
  if (p.days?.length && p.days.length < 7) {
    const d = [...p.days].sort();
    const run = d.length > 2 && d.every((x, i) => i === 0 || x === d[i - 1] + 1);
    parts.push(run ? `${DAYS[d[0]]}–${DAYS[d[d.length - 1]]}` : d.map((x) => DAYS[x]).join(', '));
  }
  if (p.start_hour != null) parts.push(`${String(p.start_hour).padStart(2, '0')}.00–${String(p.end_hour).padStart(2, '0')}.00`);
  if (p.min_hours > 1) parts.push(`min. ${p.min_hours} jam`);
  if (p.new_users_only) parts.push('booking pertama');
  if (p.valid_until) parts.push(`s.d. ${p.valid_until}`);
  return parts.join(' · ');
}
export const promoLabel = (p) => (p.kind === 'percent' ? `Diskon ${p.value}%` : `Potongan ${rp(p.value)}`);

/** Jam (dari daftar) yang memenuhi hari & jam promo. */
export function eligibleHours(p, date, hours) {
  if (p.days?.length && !p.days.includes(dow(date))) return [];
  return hours.filter((h) => p.start_hour == null || (h >= p.start_hour && h < p.end_hour));
}

/** Hitung potongan tanpa cek kuota. Mengembalikan { discount } atau { reason }. */
export function evaluate(p, { date, startHour, duration, rate, rates, venueId }) {
  if (!p.active) return { reason: 'Promo sudah tidak aktif' };
  if (p.venue_id && p.venue_id !== venueId) return { reason: 'Kode tidak berlaku di venue ini' };
  if (p.valid_from && date < p.valid_from) return { reason: `Promo berlaku mulai ${p.valid_from}` };
  if (p.valid_until && date > p.valid_until) return { reason: `Promo berlaku sampai ${p.valid_until}` };
  if (duration < p.min_hours) return { reason: `Minimal main ${p.min_hours} jam untuk promo ini` };
  const hrs = eligibleHours(p, date, Array.from({ length: duration }, (_, i) => startHour + i));
  if (!hrs.length) return { reason: `Promo hanya untuk ${promoRules(p) || 'jam tertentu'}` };
  // Harga bisa beda tiap jam (tarif malam, dll.): jumlahkan harga jam yang kena promo.
  const base = hrs.reduce((a, h) => a + (rates ? rates[h - startHour] : rate), 0);
  let d = p.kind === 'percent' ? Math.floor((base * p.value) / 100) : p.value;
  if (p.max_discount) d = Math.min(d, p.max_discount);
  d = Math.min(d, base);
  d = Math.floor(d / 100) * 100; // bulatkan ke ratusan
  return d > 0 ? { discount: d, hours: hrs.length } : { reason: 'Potongan tidak berlaku untuk booking ini' };
}

/** Cek kuota, batas per pemain, dan syarat pengguna baru. Lempar 400 kalau gagal. */
async function checkLimits(db, p, userId) {
  if (p.quota != null) {
    const { rows } = await db.query(`SELECT count(*)::int AS n FROM bookings WHERE promo_id = $1 AND status IN ('hold','aktif')`, [p.id]);
    if (rows[0].n >= p.quota) throw new HttpError(400, 'Kuota promo sudah habis');
  }
  if (p.per_user != null && userId) {
    const { rows } = await db.query(`SELECT count(*)::int AS n FROM bookings WHERE promo_id = $1 AND user_id = $2 AND status IN ('hold','aktif')`, [p.id, userId]);
    if (rows[0].n >= p.per_user) throw new HttpError(400, p.per_user === 1 ? 'Kamu sudah memakai promo ini' : `Batas pemakaian promo ini ${p.per_user}x per pemain`);
  }
  if (p.new_users_only && userId) {
    const { rows } = await db.query(`SELECT count(*)::int AS n FROM bookings WHERE user_id = $1 AND status = 'aktif'`, [userId]);
    if (rows[0].n > 0) throw new HttpError(400, 'Promo ini khusus booking pertama');
  }
}

/**
 * Pilih promo untuk booking. Dengan kode: kode itu wajib valid (kalau tidak, 400).
 * Tanpa kode: promo otomatis dengan potongan terbesar (yang kuotanya masih ada).
 * lock=true mengunci baris promo (dipakai saat benar-benar membuat booking).
 */
export async function pickPromo(db, ctx, { code, userId, lock = false } = {}) {
  const forUpdate = lock ? 'FOR UPDATE' : '';
  if (code) {
    const { rows } = await db.query(
      `SELECT p.* FROM promos p LEFT JOIN venues v ON v.id = p.venue_id
        WHERE upper(p.code) = upper($1) AND (p.funded_by = 'platform' OR v.plan_until >= (now() AT TIME ZONE 'Asia/Jakarta')::date) ${forUpdate ? 'FOR UPDATE OF p' : ''}`, [String(code).trim()]);
    const p = rows[0];
    if (!p) throw new HttpError(400, 'Kode promo tidak ditemukan');
    const ev = evaluate(p, ctx);
    if (ev.reason) throw new HttpError(400, ev.reason);
    await checkLimits(db, p, userId);
    return { promo: p, discount: ev.discount };
  }
  const { rows } = await db.query(
    `SELECT p.* FROM promos p LEFT JOIN venues v ON v.id = p.venue_id
      WHERE p.code IS NULL AND p.active AND (p.venue_id IS NULL OR p.venue_id = $1)
        AND (p.funded_by = 'platform' OR v.plan_until >= (now() AT TIME ZONE 'Asia/Jakarta')::date)
      ORDER BY p.id ${forUpdate ? 'FOR UPDATE OF p' : ''}`, [ctx.venueId]);
  const cands = rows.map((p) => ({ promo: p, ...evaluate(p, ctx) })).filter((x) => x.discount).sort((a, b) => b.discount - a.discount);
  for (const c of cands) {
    try { await checkLimits(db, c.promo, userId); return { promo: c.promo, discount: c.discount }; } catch { /* coba promo berikutnya */ }
  }
  return null;
}

/** Bentuk ringkas promo untuk klien. */
export const publicPromo = (p) => p && ({
  id: p.id, title: p.title, label: promoLabel(p), rules: promoRules(p), code: p.code || null, funded_by: p.funded_by,
  start_hour: p.start_hour, end_hour: p.end_hour, days: p.days,
});

/** Validasi & normalisasi input promo dari mitra/admin. */
export function promoInput(b, cur = {}) {
  const v = { ...cur };
  const int = (x, name, min, max) => {
    const n = Number(x);
    if (!Number.isInteger(n) || n < min || n > max) throw new HttpError(400, `${name} tidak valid`);
    return n;
  };
  const opt = (x, name, min, max) => (x === null || x === '' ? null : int(x, name, min, max));
  if (b.title !== undefined) { v.title = String(b.title).trim().slice(0, 60); if (v.title.length < 3) throw new HttpError(400, 'Judul promo minimal 3 karakter'); }
  if (b.kind !== undefined) { if (!['percent', 'amount'].includes(b.kind)) throw new HttpError(400, 'Jenis potongan tidak valid'); v.kind = b.kind; }
  if (b.value !== undefined) v.value = int(b.value, 'Nilai potongan', 1, 5_000_000);
  if (b.max_discount !== undefined) v.max_discount = opt(b.max_discount, 'Maksimal potongan', 500, 5_000_000);
  if (b.min_hours !== undefined) v.min_hours = int(b.min_hours, 'Minimal durasi', 1, 6);
  if (b.days !== undefined) {
    v.days = b.days === null || (Array.isArray(b.days) && b.days.length === 0) ? null : [...new Set(b.days.map((d) => int(d, 'Hari', 0, 6)))].sort();
    if (v.days?.length === 7) v.days = null;
  }
  if (b.start_hour !== undefined) v.start_hour = opt(b.start_hour, 'Jam mulai promo', 0, 23);
  if (b.end_hour !== undefined) v.end_hour = opt(b.end_hour, 'Jam selesai promo', 1, 24);
  for (const k of ['valid_from', 'valid_until']) {
    if (b[k] !== undefined) {
      v[k] = b[k] || null;
      if (v[k] && !/^\d{4}-\d{2}-\d{2}$/.test(v[k])) throw new HttpError(400, 'Tanggal promo tidak valid');
    }
  }
  if (b.quota !== undefined) v.quota = opt(b.quota, 'Kuota', 1, 1_000_000);
  if (b.per_user !== undefined) v.per_user = opt(b.per_user, 'Batas per pemain', 1, 100);
  if (b.new_users_only !== undefined) v.new_users_only = b.new_users_only === true;
  if (b.active !== undefined) v.active = b.active === true;
  if (b.code !== undefined) {
    const c = String(b.code || '').trim().toUpperCase();
    if (c && !/^[A-Z0-9]{4,20}$/.test(c)) throw new HttpError(400, 'Kode promo 4–20 huruf/angka tanpa spasi');
    v.code = c || null;
  }
  if (!v.title || !v.kind || !v.value) throw new HttpError(400, 'Judul, jenis, dan nilai potongan wajib diisi');
  if (v.kind === 'percent' && v.value > 90) throw new HttpError(400, 'Diskon persen maksimal 90%');
  if ((v.start_hour == null) !== (v.end_hour == null)) throw new HttpError(400, 'Isi jam mulai dan jam selesai promo sekaligus');
  if (v.start_hour != null && v.end_hour <= v.start_hour) throw new HttpError(400, 'Jam selesai promo harus setelah jam mulai');
  if (v.valid_from && v.valid_until && v.valid_until < v.valid_from) throw new HttpError(400, 'Tanggal akhir promo sebelum tanggal mulai');
  v.min_hours ??= 1;
  v.new_users_only ??= false;
  v.active ??= true;
  return v;
}

const COLS = ['title', 'kind', 'value', 'max_discount', 'min_hours', 'days', 'start_hour', 'end_hour', 'valid_from', 'valid_until', 'quota', 'per_user', 'new_users_only', 'active', 'code'];

export async function savePromo(db, { id, venueId, fundedBy, userId, data }) {
  try {
    if (id) {
      const sets = COLS.map((c, i) => `${c} = $${i + 2}`).join(', ');
      const { rows } = await db.query(`UPDATE promos SET ${sets} WHERE id = $1 RETURNING *`, [id, ...COLS.map((c) => data[c] ?? null)]);
      return rows[0];
    }
    const { rows } = await db.query(
      `INSERT INTO promos (venue_id, funded_by, created_by, ${COLS.join(', ')}) VALUES ($1, $2, $3, ${COLS.map((_, i) => `$${i + 4}`).join(', ')}) RETURNING *`,
      [venueId, fundedBy, userId, ...COLS.map((c) => data[c] ?? null)]);
    return rows[0];
  } catch (err) {
    if (err.code === '23505') throw new HttpError(409, 'Kode promo sudah dipakai, pilih kode lain');
    throw err;
  }
}

/** Daftar promo + statistik pemakaian. */
export async function listPromos(db, where, params) {
  const { rows } = await db.query(
    `SELECT p.*, v.name AS venue_name,
            (SELECT count(*)::int FROM bookings b WHERE b.promo_id = p.id AND b.status = 'aktif') AS used,
            (SELECT count(*)::int FROM bookings b WHERE b.promo_id = p.id AND b.status IN ('hold','aktif')) AS reserved,
            (SELECT COALESCE(sum(b.discount), 0)::int FROM bookings b WHERE b.promo_id = p.id AND b.status = 'aktif') AS total_discount
       FROM promos p LEFT JOIN venues v ON v.id = p.venue_id WHERE ${where} ORDER BY p.active DESC, p.created_at DESC`, params);
  return rows.map((p) => ({ ...p, label: promoLabel(p), rules: promoRules(p) }));
}
