import { HttpError } from './util.js';
import { isPro } from './plan.js';

/**
 * Harga per jam main:
 *   1. aturan tarif khusus lapangan itu (hari & jam cocok)
 *   2. aturan tarif untuk semua lapangan
 *   3. harga dasar lapangan (kalau diisi)
 *   4. harga dasar venue
 * Aturan dalam lingkup yang sama tidak boleh tumpang tindih (dicek saat disimpan), jadi hasilnya selalu pasti.
 */
const dow = (date) => new Date(`${date}T00:00:00Z`).getUTCDay();
export const DAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

export async function loadPricing(db, venueId) {
  const { rows: [v] } = await db.query(`SELECT id, price_per_hour, open_hour, close_hour, plan_until FROM venues WHERE id = $1`, [venueId]);
  if (!v) throw new HttpError(404, 'Venue tidak ditemukan');
  const { rows: courts } = await db.query(`SELECT id, price_per_hour FROM courts WHERE venue_id = $1`, [venueId]);
  // Aturan tarif (malam/akhir pekan) fitur Pro: kalau Pro habis, semua jam kembali ke harga dasar.
  const { rows: rules } = isPro(v) ? await db.query(`SELECT * FROM price_rules WHERE venue_id = $1 ORDER BY id`, [venueId]) : { rows: [] };
  return { venue: v, courtBase: Object.fromEntries(courts.map((c) => [c.id, c.price_per_hour])), rules };
}

const matches = (r, d, h) => (!r.days?.length || r.days.includes(d)) && h >= r.start_hour && h < r.end_hour;

/** Harga dasar (tanpa aturan) satu lapangan. */
export const basePrice = (p, courtId) => p.courtBase[courtId] ?? p.venue.price_per_hour;

export function hourPrice(p, courtId, date, hour) {
  const d = dow(date);
  const own = p.rules.find((r) => r.court_id === courtId && matches(r, d, hour));
  if (own) return own.price;
  const all = p.rules.find((r) => r.court_id == null && matches(r, d, hour));
  if (all) return all.price;
  return basePrice(p, courtId);
}

export const ratesFor = (p, courtId, date, startHour, duration) =>
  Array.from({ length: duration }, (_, i) => hourPrice(p, courtId, date, startHour + i));

/** { courtId: { jam: harga } } untuk satu tanggal (jadwal mitra & pilihan jam pemain). */
export function dayPrices(p, courtIds, date) {
  const out = {};
  for (const id of courtIds) {
    out[id] = {};
    for (let h = p.venue.open_hour; h < p.venue.close_hour; h++) out[id][h] = hourPrice(p, id, date, h);
  }
  return out;
}

/** Harga termurah & termahal yang mungkin di venue (untuk "mulai Rp…" di daftar venue). */
export function priceRange(p) {
  const all = [p.venue.price_per_hour, ...Object.values(p.courtBase).filter((x) => x != null), ...p.rules.map((r) => r.price)];
  return { min: Math.min(...all), max: Math.max(...all) };
}

export function ruleLabel(r) {
  const parts = [];
  if (r.days?.length && r.days.length < 7) {
    const d = [...r.days].sort();
    const run = d.length > 2 && d.every((x, i) => i === 0 || x === d[i - 1] + 1);
    parts.push(run ? `${DAYS[d[0]]}–${DAYS[d[d.length - 1]]}` : d.map((x) => DAYS[x]).join(', '));
  } else parts.push('Setiap hari');
  parts.push(`${String(r.start_hour).padStart(2, '0')}.00–${String(r.end_hour).padStart(2, '0')}.00`);
  return parts.join(' · ');
}

/** Validasi input aturan; tolak yang tumpang tindih dengan aturan lain di lingkup yang sama. */
export function ruleInput(b, cur = {}, { courts, others }) {
  const v = { ...cur };
  const int = (x, name, min, max) => {
    const n = Number(x);
    if (!Number.isInteger(n) || n < min || n > max) throw new HttpError(400, `${name} tidak valid`);
    return n;
  };
  if (b.name !== undefined) { v.name = String(b.name).trim().slice(0, 40); }
  if (!v.name || v.name.length < 2) throw new HttpError(400, 'Beri nama aturan, misal "Malam" atau "Akhir pekan"');
  if (b.court_id !== undefined) {
    v.court_id = b.court_id === null || b.court_id === '' ? null : int(b.court_id, 'Lapangan', 1, 2 ** 31);
    if (v.court_id != null && !courts.some((c) => c.id === v.court_id)) throw new HttpError(400, 'Lapangan tidak ditemukan');
  }
  v.court_id ??= null;
  if (b.days !== undefined) {
    v.days = !b.days || !b.days.length ? null : [...new Set(b.days.map((d) => int(d, 'Hari', 0, 6)))].sort();
    if (v.days?.length === 7) v.days = null;
  }
  if (b.start_hour !== undefined) v.start_hour = int(b.start_hour, 'Jam mulai', 0, 23);
  if (b.end_hour !== undefined) v.end_hour = int(b.end_hour, 'Jam selesai', 1, 24);
  if (b.price !== undefined) v.price = int(b.price, 'Harga', 10000, 5_000_000);
  if (v.start_hour == null || v.end_hour == null || !v.price) throw new HttpError(400, 'Isi jam dan harga');
  if (v.end_hour <= v.start_hour) throw new HttpError(400, 'Jam selesai harus setelah jam mulai');
  const daysOf = (r) => (r.days?.length ? r.days : [0, 1, 2, 3, 4, 5, 6]);
  for (const o of others) {
    if (o.id === v.id || (o.court_id ?? null) !== v.court_id) continue;
    const sameDay = daysOf(o).some((d) => daysOf(v).includes(d));
    const sameHour = v.start_hour < o.end_hour && o.start_hour < v.end_hour;
    if (sameDay && sameHour) throw new HttpError(409, `Bentrok dengan aturan "${o.name}" (${ruleLabel(o)}). Ubah jam atau harinya.`);
  }
  return v;
}
