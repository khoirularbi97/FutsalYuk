import jwt from 'jsonwebtoken';
import { HttpError } from './util.js';

const SECRET = process.env.JWT_SECRET || 'dev-only-secret';
if (!process.env.JWT_SECRET) console.warn('JWT_SECRET belum diisi: memakai rahasia pengembangan.');

export const sign = (user) =>
  jwt.sign({ id: user.id, role: user.role, name: user.name }, SECRET, { expiresIn: '7d' });

/** Wajib login; opsional batasi peran. */
export const auth = (...roles) => (req, _res, next) => {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return next(new HttpError(401, 'Silakan masuk dulu'));
  try {
    req.user = jwt.verify(token, SECRET);
  } catch {
    return next(new HttpError(401, 'Sesi habis, silakan masuk lagi'));
  }
  if (roles.length && !roles.includes(req.user.role)) return next(new HttpError(403, 'Akses ditolak'));
  next();
};
