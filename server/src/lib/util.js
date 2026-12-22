import crypto from 'node:crypto';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Bungkus handler async supaya error diteruskan ke error handler Express. */
export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/** Tanggal & jam sekarang di WIB (Asia/Jakarta, UTC+7, tanpa DST). */
export function nowWib() {
  const d = new Date(Date.now() + 7 * 3600_000);
  return { date: d.toISOString().slice(0, 10), hour: d.getUTCHours() };
}

export const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

export const int = (v, name, { min = -Infinity, max = Infinity } = {}) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new HttpError(400, `${name} tidak valid`);
  return n;
};

export function bookingCode(date) {
  const [, m, d] = date.split('-');
  return `FY-${d}${m}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

/** Jam mulai main sebagai Date (WIB). */
export function startsAt(date, hour) {
  return new Date(`${date}T${String(hour).padStart(2, '0')}:00:00+07:00`);
}

/* ===== Tiket QR =====
 * Isi QR: FUTSALYUK:<kode>.<tanda tangan>. Tanda tangan = HMAC dari kode, jadi QR tidak bisa
 * dibuat sendiri hanya dengan menebak kode. Kasir tetap bisa mengetik kode secara manual.
 */
const ticketKey = () => process.env.TICKET_SECRET || process.env.JWT_SECRET || 'dev-ticket';
export const ticketSig = (code) => crypto.createHmac('sha256', ticketKey()).update(code).digest('hex').slice(0, 12).toUpperCase();
export const ticketPayload = (code) => `FUTSALYUK:${code}.${ticketSig(code)}`;

/** Baca hasil scan atau ketikan kasir → { code, signed }. Melempar 400 kalau QR dipalsukan. */
export function parseTicket(text) {
  const raw = String(text || '').trim().toUpperCase().replace(/^FUTSALYUK:/, '').replace(/\s+/g, '');
  const m = raw.match(/^(FY-\d{4}-[0-9A-F]{6})(?:\.([0-9A-F]{12}))?$/);
  if (!m) throw new HttpError(400, 'Kode tiket tidak dikenali. Contoh: FY-2212-A1B2C3');
  const [, code, sig] = m;
  if (sig) {
    const want = ticketSig(code);
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) throw new HttpError(400, 'QR tiket tidak sah (tanda tangan tidak cocok)');
  }
  return { code, signed: Boolean(sig) };
}
