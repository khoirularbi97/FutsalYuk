import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import admin from './routes/admin.js';
import authRoutes from './routes/auth.js';
import bookings from './routes/bookings.js';
import jobs from './routes/jobs.js';
import mitra from './routes/mitra.js';
import venues from './routes/venues.js';
import webhooks from './routes/webhooks.js';
import notifications from './routes/notifications.js';
import publicRoutes from './routes/public.js';

if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
  console.error('JWT_SECRET wajib diisi di production.');
  process.exit(1);
}

const app = express();
app.set('trust proxy', 1); // Render berada di belakang proxy
app.use(helmet());

const origins = (process.env.CORS_ORIGIN || 'http://localhost:5173').split(',').map((s) => s.trim()).filter(Boolean);
// Asal (origin) aplikasi native: Capacitor Android/iOS dan Electron desktop.
const NATIVE_ORIGINS = ['https://localhost', 'capacitor://localhost', 'app://futsalyuk'];
const allowNative = process.env.ALLOW_NATIVE_APPS !== 'false';
app.use(cors({
  origin: (origin, cb) => {
    if (!origin || origins.includes('*') || origins.includes(origin)) return cb(null, true);
    if (allowNative && NATIVE_ORIGINS.includes(origin)) return cb(null, true);
    // Izinkan preview deployment Vercel milik project yang sama, mis. futsalyuk-git-xxx.vercel.app
    if (origins.some((o) => o.endsWith('.vercel.app')) && /^https:\/\/futsalyuk[\w-]*\.vercel\.app$/.test(origin)) return cb(null, true);
    cb(null, false);
  },
}));

// rawBody dibutuhkan untuk memverifikasi tanda tangan webhook.
app.use(express.json({ limit: '200kb', verify: (req, _res, buf) => { req.rawBody = buf.toString(); } }));

// Ping ringan untuk health check & cron "jaga tetap bangun": TIDAK menyentuh database,
// supaya compute Neon tetap bisa tidur dan kuota gratisnya tidak habis.
app.get('/health', (_req, res) => res.type('text').send('ok'));
app.get('/', (_req, res) => res.json({ name: 'FutsalYuk API', health: '/health' }));

app.use('/auth', rateLimit({ windowMs: 15 * 60_000, limit: 50, standardHeaders: 'draft-7', legacyHeaders: false }), authRoutes);
app.use('/venues', venues);
app.use('/bookings', bookings);
app.use('/mitra', mitra);
app.use('/admin', admin);
app.use('/webhooks', webhooks);
app.use('/notifications', notifications);
app.use('/public', publicRoutes);
app.use('/jobs', jobs);

app.use((_req, res) => res.status(404).json({ error: 'Tidak ditemukan' }));
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Terjadi kesalahan di server' : err.message, ...(status < 500 && typeof err.code === 'string' && /^[a-z_]+$/.test(err.code) ? { code: err.code } : {}) });
});

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => console.log(`FutsalYuk API jalan di :${port}`));
