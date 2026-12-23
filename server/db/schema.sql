-- FutsalYuk database schema (PostgreSQL / Neon)
-- Aman dijalankan berulang kali (idempotent).

CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  name          TEXT NOT NULL,
  phone         TEXT UNIQUE,
  email         TEXT UNIQUE,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'pemain' CHECK (role IN ('pemain', 'mitra', 'admin')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS venues (
  id             SERIAL PRIMARY KEY,
  owner_id       INT REFERENCES users(id) ON DELETE SET NULL,
  name           TEXT NOT NULL,
  area           TEXT NOT NULL,
  address        TEXT,
  distance_km    NUMERIC(5,1),            -- contoh statis; ganti dengan lat/lng + hitung jarak bila perlu
  lat            DOUBLE PRECISION,
  lng            DOUBLE PRECISION,
  price_per_hour INT NOT NULL CHECK (price_per_hour > 0),
  open_hour      INT NOT NULL DEFAULT 8  CHECK (open_hour BETWEEN 0 AND 23),
  close_hour     INT NOT NULL DEFAULT 24 CHECK (close_hour BETWEEN 1 AND 24),
  status         TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'diminta', 'aktif', 'ditolak')),
  docs_note      TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS courts (
  id       SERIAL PRIMARY KEY,
  venue_id INT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  name     TEXT NOT NULL,
  surface  TEXT,
  active   BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS venue_photos (
  id         SERIAL PRIMARY KEY,
  venue_id   INT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  object_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS bookings (
  id              SERIAL PRIMARY KEY,
  code            TEXT NOT NULL UNIQUE,
  user_id         INT REFERENCES users(id) ON DELETE SET NULL,   -- NULL untuk walk-in
  customer_name   TEXT NOT NULL,
  venue_id        INT NOT NULL REFERENCES venues(id),
  court_id        INT NOT NULL REFERENCES courts(id),
  play_date       DATE NOT NULL,
  start_hour      INT NOT NULL CHECK (start_hour BETWEEN 0 AND 23),
  duration        INT NOT NULL CHECK (duration BETWEEN 1 AND 6),
  rate            INT NOT NULL,             -- harga per jam saat booking dibuat
  total           INT NOT NULL,             -- rate x duration
  pay_type        TEXT NOT NULL CHECK (pay_type IN ('dp', 'lunas')),
  paid_amount     INT NOT NULL DEFAULT 0,   -- uang sewa yang sudah diterima
  service_fee     INT NOT NULL DEFAULT 0,
  source          TEXT NOT NULL CHECK (source IN ('app', 'walkin')),
  status          TEXT NOT NULL CHECK (status IN ('hold', 'aktif', 'batal', 'expired')),
  hold_expires_at TIMESTAMPTZ,
  paid_at         TIMESTAMPTZ,
  refund_amount   INT,
  reminded_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Tagihan pembayaran disimpan supaya halaman bayar yang dibuka ulang tidak membuat tagihan baru.
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS payment_provider TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS payment_ref      TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS payment_qr       TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS payment_qr_url   TEXT;
CREATE INDEX IF NOT EXISTS bookings_venue_date ON bookings (venue_id, play_date);
CREATE INDEX IF NOT EXISTS bookings_user ON bookings (user_id);

-- Satu baris per jam. Indeks unik parsial = tidak mungkin ada double booking (N1),
-- termasuk untuk booking lebih dari 1 jam.
CREATE TABLE IF NOT EXISTS booking_slots (
  booking_id INT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  court_id   INT NOT NULL REFERENCES courts(id),
  play_date  DATE NOT NULL,
  hour       INT NOT NULL CHECK (hour BETWEEN 0 AND 23),
  active     BOOLEAN NOT NULL DEFAULT true,
  PRIMARY KEY (booking_id, hour)
);
CREATE UNIQUE INDEX IF NOT EXISTS booking_slots_no_double
  ON booking_slots (court_id, play_date, hour) WHERE active;

CREATE TABLE IF NOT EXISTS payments (
  id           SERIAL PRIMARY KEY,
  booking_id   INT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  provider     TEXT NOT NULL,
  provider_ref TEXT NOT NULL UNIQUE,         -- kunci idempoten webhook
  amount       INT NOT NULL,
  status       TEXT NOT NULL,
  raw          JSONB,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value JSONB NOT NULL
);
INSERT INTO settings (key, value) VALUES ('service_fee', '5000') ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS disputes (
  id          SERIAL PRIMARY KEY,
  booking_id  INT REFERENCES bookings(id) ON DELETE SET NULL,
  title       TEXT NOT NULL,
  description TEXT,
  status      TEXT NOT NULL DEFAULT 'open',
  resolution  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ===== Detail venue: deskripsi, fasilitas, lokasi peta =====
ALTER TABLE venues ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE venues ADD COLUMN IF NOT EXISTS facilities  TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE venues ADD COLUMN IF NOT EXISTS phone       TEXT;

-- Detail tiap lapangan (Lapangan 1, 2, 3, ...)
ALTER TABLE courts ADD COLUMN IF NOT EXISTS indoor     BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE courts ADD COLUMN IF NOT EXISTS size       TEXT;
ALTER TABLE courts ADD COLUMN IF NOT EXISTS sort_order INT NOT NULL DEFAULT 0;

-- ===== Rating & ulasan =====
-- Satu ulasan per booking, hanya setelah jam main selesai. booking_id NULL = data contoh.
CREATE TABLE IF NOT EXISTS reviews (
  id          SERIAL PRIMARY KEY,
  venue_id    INT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  booking_id  INT UNIQUE REFERENCES bookings(id) ON DELETE SET NULL,
  user_id     INT REFERENCES users(id) ON DELETE SET NULL,
  author_name TEXT NOT NULL,
  rating      INT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment     TEXT,
  reply       TEXT,
  replied_at  TIMESTAMPTZ,
  hidden      BOOLEAN NOT NULL DEFAULT false,   -- disembunyikan admin (moderasi)
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS reviews_venue ON reviews (venue_id, created_at DESC);

-- ===== Foto per lapangan (gambaran untuk pemain sebelum booking) =====
CREATE TABLE IF NOT EXISTS court_photos (
  id         SERIAL PRIMARY KEY,
  court_id   INT NOT NULL REFERENCES courts(id) ON DELETE CASCADE,
  object_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS court_photos_court ON court_photos (court_id, id);

-- ===== Check-in di kasir (scan tiket) =====
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS checked_in_at TIMESTAMPTZ;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS checked_in_by INT REFERENCES users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS bookings_code ON bookings (code);

-- ===== Kas di kasir: setiap uang yang diterima/dikembalikan di lokasi =====
-- amount negatif = uang dikembalikan (refund tunai/QRIS/transfer dari kasir).
CREATE TABLE IF NOT EXISTS cash_payments (
  id           SERIAL PRIMARY KEY,
  venue_id     INT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  booking_id   INT REFERENCES bookings(id) ON DELETE SET NULL,
  method       TEXT NOT NULL CHECK (method IN ('tunai', 'qris', 'transfer')),
  kind         TEXT NOT NULL DEFAULT 'bayar' CHECK (kind IN ('bayar', 'refund')),
  amount       INT NOT NULL CHECK (amount <> 0),
  tendered     INT,                      -- uang yang diserahkan pelanggan (tunai)
  cashier_id   INT REFERENCES users(id) ON DELETE SET NULL,
  cashier_name TEXT,                     -- nama kasir jaga (perangkat kasir bisa dipakai bergantian)
  note         TEXT,
  biz_date     DATE NOT NULL,            -- tanggal kas (WIB)
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cash_payments_day ON cash_payments (venue_id, biz_date);
CREATE INDEX IF NOT EXISTS cash_payments_booking ON cash_payments (booking_id);

-- Tutup kas harian: uang fisik di laci dicocokkan dengan catatan sistem.
CREATE TABLE IF NOT EXISTS cash_closings (
  id            SERIAL PRIMARY KEY,
  venue_id      INT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  biz_date      DATE NOT NULL,
  opening_cash  INT NOT NULL DEFAULT 0,  -- modal awal / uang kembalian di laci
  expected_cash INT NOT NULL,            -- modal awal + tunai bersih menurut sistem
  counted_cash  INT NOT NULL,            -- uang yang benar-benar dihitung
  difference    INT NOT NULL,            -- counted - expected
  totals        JSONB NOT NULL,
  note          TEXT,
  closed_by     INT REFERENCES users(id) ON DELETE SET NULL,
  closed_by_name TEXT,
  closed_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (venue_id, biz_date)
);

-- ===== Notifikasi (lonceng di aplikasi + Web Push) =====
CREATE TABLE IF NOT EXISTS notifications (
  id         SERIAL PRIMARY KEY,
  user_id    INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL,
  title      TEXT NOT NULL,
  body       TEXT,
  url        TEXT,                          -- halaman yang dibuka saat diklik
  dedupe_key TEXT,                          -- mencegah notifikasi ganda (pengingat dari cron)
  read_at    TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notifications_user ON notifications (user_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS notifications_dedupe ON notifications (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id           SERIAL PRIMARY KEY,
  user_id      INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint     TEXT NOT NULL UNIQUE,
  p256dh       TEXT NOT NULL,
  auth         TEXT NOT NULL,
  user_agent   TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS push_subscriptions_user ON push_subscriptions (user_id);

-- ===== Promo =====
-- venue_id NULL = promo platform untuk semua venue. code NULL = promo otomatis (tanpa kode).
CREATE TABLE IF NOT EXISTS promos (
  id             SERIAL PRIMARY KEY,
  venue_id       INT REFERENCES venues(id) ON DELETE CASCADE,
  funded_by      TEXT NOT NULL CHECK (funded_by IN ('mitra', 'platform')),
  code           TEXT,
  title          TEXT NOT NULL,
  kind           TEXT NOT NULL CHECK (kind IN ('percent', 'amount')),
  value          INT NOT NULL CHECK (value > 0),
  max_discount   INT,
  min_hours      INT NOT NULL DEFAULT 1,
  days           INT[],                 -- 0 = Minggu … 6 = Sabtu; NULL = setiap hari
  start_hour     INT,                   -- jam main yang dapat potongan [start_hour, end_hour)
  end_hour       INT,
  valid_from     DATE,
  valid_until    DATE,
  quota          INT,                   -- total pemakaian; NULL = tanpa batas
  per_user       INT,                   -- pemakaian per pemain; NULL = tanpa batas
  new_users_only BOOLEAN NOT NULL DEFAULT false,
  active         BOOLEAN NOT NULL DEFAULT true,
  created_by     INT REFERENCES users(id) ON DELETE SET NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS promos_code ON promos (upper(code)) WHERE code IS NOT NULL;
CREATE INDEX IF NOT EXISTS promos_venue ON promos (venue_id);

ALTER TABLE bookings ADD COLUMN IF NOT EXISTS base_total INT;          -- harga sebelum diskon
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS discount INT NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS promo_id INT REFERENCES promos(id) ON DELETE SET NULL;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS promo_funded_by TEXT;    -- 'mitra' | 'platform'
CREATE INDEX IF NOT EXISTS bookings_promo ON bookings (promo_id);

-- ===== Tarif: harga dasar per lapangan + aturan harga per hari/jam =====
ALTER TABLE courts ADD COLUMN IF NOT EXISTS price_per_hour INT;   -- NULL = ikut harga venue
CREATE TABLE IF NOT EXISTS price_rules (
  id         SERIAL PRIMARY KEY,
  venue_id   INT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  court_id   INT REFERENCES courts(id) ON DELETE CASCADE,       -- NULL = semua lapangan
  name       TEXT NOT NULL,
  days       INT[],                                              -- 0 = Minggu … 6 = Sabtu; NULL = setiap hari
  start_hour INT NOT NULL,
  end_hour   INT NOT NULL,
  price      INT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS price_rules_venue ON price_rules (venue_id);

-- ===== Paket mitra: Gratis / Pro (langganan bulanan) =====
-- plan_until: Pro aktif selama tanggal ini >= hari ini. Venue baru otomatis dapat uji coba Pro 30 hari.
ALTER TABLE venues ADD COLUMN IF NOT EXISTS plan_until DATE DEFAULT (CURRENT_DATE + 30);
CREATE TABLE IF NOT EXISTS plan_invoices (
  id           SERIAL PRIMARY KEY,
  venue_id     INT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  code         TEXT NOT NULL UNIQUE,            -- dipakai sebagai order_id di penyedia pembayaran
  months       INT NOT NULL CHECK (months BETWEEN 1 AND 24),
  amount       INT NOT NULL CHECK (amount >= 0),
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'cancelled', 'expired')),
  provider     TEXT,                            -- mock | midtrans | manual
  provider_ref TEXT,
  qr_string    TEXT,
  qr_url       TEXT,
  expires_at   TIMESTAMPTZ,
  period_from  DATE,
  period_to    DATE,
  note         TEXT,
  created_by   INT REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  paid_at      TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS plan_invoices_venue ON plan_invoices (venue_id, created_at DESC);
INSERT INTO settings (key, value) VALUES ('pro_price_month', '99000') ON CONFLICT (key) DO NOTHING;

-- ===== Perizinan mitra =====
-- Status venue: draf → pending (diajukan/ditinjau) → diminta (perlu perbaikan) → aktif | ditolak; aktif ↔ dibekukan.
ALTER TABLE venues DROP CONSTRAINT IF EXISTS venues_status_check;
ALTER TABLE venues ADD CONSTRAINT venues_status_check CHECK (status IN ('draf', 'pending', 'diminta', 'aktif', 'ditolak', 'dibekukan'));
ALTER TABLE venues ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ;
ALTER TABLE venues ADD COLUMN IF NOT EXISTS reviewed_at  TIMESTAMPTZ;
ALTER TABLE venues ADD COLUMN IF NOT EXISTS verified     BOOLEAN NOT NULL DEFAULT false;  -- badge "Terverifikasi"

-- Satu berkas terkini per jenis dokumen. Berkas disimpan di bucket privat (file_key) atau, bila object
-- storage belum diatur, di kolom file_data. Tidak pernah dilayani lewat URL publik.
CREATE TABLE IF NOT EXISTS venue_documents (
  id           SERIAL PRIMARY KEY,
  venue_id     INT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  kind         TEXT NOT NULL CHECK (kind IN ('ktp', 'bank', 'nib', 'hak_tempat', 'selfie_ktp')),
  file_key     TEXT,
  file_data    BYTEA,
  content_type TEXT,
  file_name    TEXT,
  size         INT,
  status       TEXT NOT NULL DEFAULT 'menunggu' CHECK (status IN ('menunggu', 'diterima', 'ditolak')),
  note         TEXT,
  uploaded_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_by  INT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at  TIMESTAMPTZ,
  purged_at    TIMESTAMPTZ,                     -- berkas dihapus otomatis (KTP) demi privasi
  UNIQUE (venue_id, kind)
);

-- Rekening pencairan dipisah dari tabel venues supaya tidak ikut terkirim di API publik (SELECT v.*).
CREATE TABLE IF NOT EXISTS venue_bank_accounts (
  venue_id     INT PRIMARY KEY REFERENCES venues(id) ON DELETE CASCADE,
  bank_name    TEXT NOT NULL,
  account_name TEXT NOT NULL,
  account_no   TEXT NOT NULL,
  verified     BOOLEAN NOT NULL DEFAULT false,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Riwayat keputusan (audit log) perizinan.
CREATE TABLE IF NOT EXISTS venue_events (
  id         SERIAL PRIMARY KEY,
  venue_id   INT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  actor_id   INT REFERENCES users(id) ON DELETE SET NULL,
  action     TEXT NOT NULL,
  note       TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS venue_events_venue ON venue_events (venue_id, created_at DESC);

-- ===== Saldo & penarikan dana mitra =====
-- Saldo tidak disimpan: dihitung dari booking online yang sudah dibayar (lihat src/lib/payouts.js),
-- dikurangi penarikan yang diminta/dibayar. Tabel ini mencatat setiap penarikan.
CREATE TABLE IF NOT EXISTS payouts (
  id            SERIAL PRIMARY KEY,
  venue_id      INT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL CHECK (kind IN ('manual', 'mingguan')),
  amount        INT NOT NULL CHECK (amount > 0),      -- dipotong dari saldo
  fee           INT NOT NULL DEFAULT 0 CHECK (fee >= 0),
  net           INT NOT NULL CHECK (net > 0),         -- yang ditransfer ke mitra
  status        TEXT NOT NULL DEFAULT 'diminta' CHECK (status IN ('diminta', 'dibayar', 'ditolak', 'dibatalkan')),
  bank_name     TEXT NOT NULL,
  account_name  TEXT NOT NULL,
  account_no    TEXT NOT NULL,
  transfer_ref  TEXT,
  note          TEXT,
  requested_by  INT REFERENCES users(id) ON DELETE SET NULL,
  processed_by  INT REFERENCES users(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at  TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS payouts_venue ON payouts (venue_id, created_at DESC);
CREATE INDEX IF NOT EXISTS payouts_status ON payouts (status, created_at);
INSERT INTO settings (key, value) VALUES ('payout_fee', '2500'), ('payout_min', '50000') ON CONFLICT (key) DO NOTHING;
