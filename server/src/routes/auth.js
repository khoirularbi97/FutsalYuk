import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { query } from '../db.js';
import { auth, sign } from '../lib/auth.js';
import { HttpError, ah } from '../lib/util.js';

const r = Router();
const pub = (u) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role });

r.post('/register', ah(async (req, res) => {
  const { name, email, phone, password, role = 'pemain' } = req.body || {};
  if (!name || !password || (!email && !phone)) throw new HttpError(400, 'Nama, email/nomor WhatsApp, dan kata sandi wajib diisi');
  if (String(password).length < 8) throw new HttpError(400, 'Kata sandi minimal 8 karakter');
  if (!['pemain', 'mitra'].includes(role)) throw new HttpError(400, 'Peran tidak valid');
  const hash = await bcrypt.hash(String(password), 10);
  try {
    const { rows } = await query(
      `INSERT INTO users (name, email, phone, password_hash, role) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [String(name).trim(), email?.trim().toLowerCase() || null, phone?.trim() || null, hash, role],
    );
    res.status(201).json({ token: sign(rows[0]), user: pub(rows[0]) });
  } catch (err) {
    if (err.code === '23505') throw new HttpError(409, 'Email atau nomor sudah terdaftar');
    throw err;
  }
}));

r.post('/login', ah(async (req, res) => {
  const { login, password } = req.body || {};
  if (!login || !password) throw new HttpError(400, 'Isi email/nomor dan kata sandi');
  const id = String(login).trim().toLowerCase();
  const { rows } = await query(`SELECT * FROM users WHERE email = $1 OR phone = $1`, [id]);
  const u = rows[0];
  if (!u || !(await bcrypt.compare(String(password), u.password_hash))) throw new HttpError(401, 'Email/nomor atau kata sandi salah');
  res.json({ token: sign(u), user: pub(u) });
}));

const cleanPhone = (p) => {
  const d = String(p).replace(/[\s-]/g, '');
  if (!/^(\+62|62|0)8\d{7,12}$/.test(d)) throw new HttpError(400, 'Nomor WhatsApp tidak valid (contoh 0812xxxxxxx)');
  return d;
};

/** Ubah profil sendiri: nama, email, nomor WhatsApp. Mengembalikan token baru (nama ada di token). */
r.patch('/me', auth(), ah(async (req, res) => {
  const { rows: [u] } = await query(`SELECT * FROM users WHERE id = $1`, [req.user.id]);
  if (!u) throw new HttpError(404, 'Akun tidak ditemukan');
  const b = req.body || {};
  const name = b.name !== undefined ? String(b.name).trim().replace(/\s+/g, ' ') : u.name;
  if (name.length < 2 || name.length > 60) throw new HttpError(400, 'Nama 2–60 karakter');
  let email = u.email;
  if (b.email !== undefined) {
    email = String(b.email).trim().toLowerCase() || null;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new HttpError(400, 'Format email tidak valid');
  }
  const phone = b.phone !== undefined ? (String(b.phone).trim() ? cleanPhone(b.phone) : null) : u.phone;
  if (!email && !phone) throw new HttpError(400, 'Isi minimal email atau nomor WhatsApp untuk masuk');
  try {
    const { rows } = await query(`UPDATE users SET name = $2, email = $3, phone = $4 WHERE id = $1 RETURNING *`, [u.id, name, email, phone]);
    res.json({ token: sign(rows[0]), user: pub(rows[0]) });
  } catch (err) {
    if (err.code === '23505') throw new HttpError(409, 'Email atau nomor sudah dipakai akun lain');
    throw err;
  }
}));

/** Ganti kata sandi: wajib kata sandi lama. */
r.post('/password', auth(), ah(async (req, res) => {
  const { current, next } = req.body || {};
  if (!current || !next) throw new HttpError(400, 'Isi kata sandi lama dan baru');
  if (String(next).length < 8) throw new HttpError(400, 'Kata sandi baru minimal 8 karakter');
  if (String(next) === String(current)) throw new HttpError(400, 'Kata sandi baru harus berbeda');
  const { rows: [u] } = await query(`SELECT * FROM users WHERE id = $1`, [req.user.id]);
  if (!u || !(await bcrypt.compare(String(current), u.password_hash))) throw new HttpError(400, 'Kata sandi lama salah');
  await query(`UPDATE users SET password_hash = $2 WHERE id = $1`, [u.id, await bcrypt.hash(String(next), 10)]);
  res.json({ ok: true });
}));

r.get('/me', auth(), ah(async (req, res) => {
  const { rows } = await query(`SELECT * FROM users WHERE id = $1`, [req.user.id]);
  if (!rows[0]) throw new HttpError(404, 'Akun tidak ditemukan');
  res.json({ user: pub(rows[0]) });
}));

export default r;
