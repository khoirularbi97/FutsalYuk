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
