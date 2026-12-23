# FutsalYuk

Platform pemesanan dan pembayaran lapangan futsal dengan tiga peran: **Pemain**, **Mitra** (pemilik lapangan), dan **SuperAdmin** (pemilik platform). Model bisnisnya marketplace B2B2C. Project ini dibuat untuk mata kuliah Bisnis Elektronik 2 (E-Business), Kelompok 4.

- **Frontend:** React + Vite, berupa **PWA**. Bisa dipasang di Android, iPhone/iPad, Windows, macOS, dan Linux langsung dari browser. Deploy ke **Vercel**.
- **Backend:** Node.js + Express (REST API, JWT). Deploy ke **Render**.
- **Database:** PostgreSQL di **Neon**.
- **Pembayaran:** Midtrans QRIS (Core API), dengan mode simulasi untuk demo.
- **Foto venue:** Neon Object Storage (S3-compatible; bisa diganti R2/S3).

```
Pemain/Mitra/Admin (PWA di Vercel)
        │  HTTPS + JWT
        ▼
Express API (Render) ──► PostgreSQL (Neon)
        │                 └─ booking_slots: indeks unik = anti double booking
        ├──► Penyedia pembayaran (mock / Midtrans / Xendit) ◄── webhook bertanda tangan
        └──► Object storage S3 (foto venue, upload langsung dari browser)
cron-job.org ──► /health (jaga Render tetap bangun), /jobs/cleanup, /jobs/reminder
```

> **Dokumen teknis**: [`docs/TEKNIS.md`](docs/TEKNIS.md) (arsitektur, ERD, alur proses, referensi API, keamanan, deployment, pengujian). **Uji API**: [`server/tests/`](server/tests/README.md).

## Fitur

**Pemain**
- Cari lapangan, urutkan dari yang **terdekat** (memakai lokasi HP), **rating tertinggi**, atau termurah.
- Halaman detail venue: foto, deskripsi, **fasilitas**, daftar **Lapangan 1, 2, 3…** dengan **galeri foto tiap lapangan** (permukaan, indoor/outdoor, ukuran; kalau belum ada foto tampil ilustrasi sesuai permukaan), **peta lokasi** + tombol rute Google Maps, dan **rating & ulasan**.
- Pilih lapangan, tanggal, dan **satu atau beberapa jam berurutan** (maksimal 6 jam).
- Bayar DP 50% atau lunas lewat QRIS. Slot ditahan 10 menit selama pembayaran.
- Lihat tiket (QR), batalkan booking. Refund penuh kalau batal ≥ 24 jam sebelum main, 50% kalau kurang.
- Beri bintang 1–5 dan ulasan setelah jam main selesai (satu ulasan per booking).

**Mitra**
- Daftarkan venue (status menunggu verifikasi).
- Dasbor berisi uang masuk, okupansi, dan saldo.
- Jadwal interaktif: klik slot kosong untuk mencatat walk-in (1–6 jam), klik booking untuk melunasi DP atau membatalkan.
- **Venue & lapangan:** ubah harga, deskripsi, alamat, telepon, jam buka-tutup, centang fasilitas, atur titik peta (tempel link/koordinat Google Maps atau pakai lokasi HP), tambah/ubah/nonaktifkan lapangan, unggah foto venue dan **foto per lapangan** (maks 6 foto per lapangan).
- **Ulasan:** lihat rating rata-rata dan balas ulasan pemain.

**SuperAdmin**
- Ringkasan GMV dan pendapatan platform.
- Verifikasi mitra: setujui, tolak, atau minta dokumen.
- Atur biaya layanan, lihat transaksi, selesaikan sengketa.
- **Moderasi ulasan:** sembunyikan ulasan kasar/spam (tidak ikut dihitung dalam rating).

**Jaminan teknis**
- Tidak mungkin terjadi double booking. Setiap jam disimpan di `booking_slots` dengan indeks unik parsial `(court_id, play_date, hour) WHERE active`, dan semua jam dalam satu booking dimasukkan dalam satu transaksi.
- Webhook pembayaran diverifikasi tanda tangannya (HMAC) dan idempoten lewat `payments.provider_ref`, jadi webhook yang terkirim dua kali tidak diproses dua kali.
- Pembayaran yang masuk setelah waktu tahan habis: kalau slotnya masih kosong, booking diaktifkan lagi. Kalau slot sudah diambil orang lain, booking ditandai untuk refund.


### Scan tiket di kasir (check-in)

Menu **Scan tiket** di dasbor mitra:

1. Pemain membuka **Booking saya → Lihat tiket**. QR berisi kode booking plus tanda tangan server (HMAC), jadi tidak bisa dipalsukan dengan menebak kode.
2. Kasir menekan **Buka kamera** lalu mengarahkan kamera HP/laptop ke QR. Kalau kamera tidak bisa dipakai, kode (mis. `FY-2212-A1B2C3`) bisa diketik.
3. Hasilnya langsung terlihat: **Tiket valid** (hijau), peringatan (kuning, mis. datang lebih awal), atau ditolak (merah: belum bayar, dibatalkan, bukan hari ini, tiket venue lain, atau sudah dipakai).
4. **Check-in sekarang**. Kalau masih DP, tombolnya **Terima sisa Rp… & check-in** supaya pelunasan dan kedatangan tercatat sekaligus.
5. Satu tiket hanya bisa dipakai sekali. Salah catat bisa dibatalkan di hari yang sama.

Daftar **Kedatangan hari ini** menampilkan siapa yang sudah datang dan siapa yang belum. Jadwal menandai booking yang sudah check-in dengan ✓.

Catatan: kamera hanya bisa dibuka lewat HTTPS (Vercel/domain ber-SSL) atau `localhost`. Aplikasi Android/iOS hasil workflow sudah meminta izin kamera. Opsional: isi env `TICKET_SECRET` di Render untuk kunci tanda tangan tiket tersendiri (kalau kosong memakai `JWT_SECRET`; mengganti kunci membuat QR lama tidak sah, tetapi kode masih bisa diketik).

### Pembayaran di kasir & rekap kas

Setiap uang yang diterima di lokasi dicatat sebagai transaksi: **cara bayar** (Tunai / QRIS venue / Transfer), jumlah, uang yang diserahkan dan kembaliannya, **nama kasir jaga**, dan jam.

- **Walk-in**: pilih cara bayar saat mencatat. Untuk tunai, sistem menghitung kembalian (tombol cepat: uang pas, Rp150.000, Rp200.000, dst.). Bisa juga **Bayar nanti**: booking tercatat belum lunas sampai uangnya diterima.
- **Sisa DP / walk-in bayar nanti**: diterima dari Jadwal (klik booking), dari Scan tiket ("Terima sisa & check-in"), atau dari daftar *Belum dibayar* di Rekap kas.
- **Pembatalan oleh venue**: uang yang dulu diterima kasir tercatat keluar per cara bayar ("Kembalikan Rp120.000 tunai dari kasir"); bagian yang dibayar lewat aplikasi direfund lewat platform. Pemain tidak bisa membatalkan sendiri booking yang sudah check-in atau sebagian dibayar di kasir.
- **Rekap kas** (menu mitra): total per cara bayar, per kasir, daftar transaksi, booking yang belum dibayar, dan uang **lewat aplikasi** yang dipisah karena masuk saldo platform, bukan laci.
- **Tutup kas**: isi modal awal laci dan uang tunai yang dihitung. Sistem menunjukkan selisih; kalau ada selisih wajib diberi catatan. Setelah ditutup, transaksi tanggal itu terkunci (bisa dibuka kembali bila ada pembayaran susulan).
- Nama **Kasir jaga** diisi sekali di perangkat kasir (Scan tiket / Rekap kas) dan ikut tersimpan di setiap transaksi.

### Notifikasi (lonceng di aplikasi + push)

Ikon lonceng ada di beranda & halaman Booking pemain, serta di sidebar dasbor mitra/admin. Angka merah = belum dibaca (juga tampil di judul tab dan ikon aplikasi PWA). Klik notifikasi langsung membuka halaman terkait.

| Penerima | Kapan |
|---|---|
| Pemain | Pembayaran berhasil (tiket siap), pengingat ±2 jam sebelum main (plus sisa bayar di kasir), booking dibatalkan venue (dengan refund), pembayaran terlambat & slot terisi, ajakan ulasan setelah main, balasan venue atas ulasannya |
| Mitra | Booking baru lewat aplikasi, pemain membatalkan, ulasan baru, status verifikasi venue, pengingat tutup kas (mulai jam 22 bila kas belum ditutup) |
| Admin | Mitra baru menunggu verifikasi, refund yang perlu diproses |

**Push di HP/laptop (walau aplikasi tertutup)** memakai Web Push, gratis:

1. Buat kunci sekali: `cd server && npm run vapid`.
2. Salin `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, dan `VAPID_SUBJECT` (mailto:email kamu) ke Environment Render. Kunci privat jangan di-commit.
3. Pengguna membuka lonceng → **Aktifkan** → izinkan notifikasi. Notifikasi uji langsung dikirim.

Catatan: push butuh HTTPS. Di iPhone/iPad push hanya jalan setelah FutsalYuk dipasang ke Layar Utama (iOS 16.4+). Build native Android/iOS/desktop memakai lonceng di dalam aplikasi (push native butuh Firebase/APNs, bisa ditambahkan nanti). Tanpa kunci VAPID, lonceng tetap berfungsi. Pengingat main, ajakan ulasan, dan pengingat tutup kas dikirim oleh cron `/jobs/reminder` dan tidak akan terkirim dua kali.

### Panduan pengguna (per peran, bisa diunduh PDF)

- **Pemain**: Profil → *Panduan pemain* (`/app/bantuan`).
- **Mitra**: menu *Panduan* (`/mitra/bantuan`) berisi **Panduan Mitra** dan **Panduan Kasir** (ringkas, untuk staf jaga).
- **Admin**: menu *Panduan* (`/admin/bantuan`) berisi keempat panduan.
- Setiap panduan punya tombol **Unduh PDF** (`/panduan/panduan-<peran>.pdf`) dan **Buka versi cetak** (`/panduan/<peran>`, bisa dibuka tanpa login dan dicetak/simpan PDF dari browser).
- Isi panduan ada di `web/src/guides/*.md` (satu sumber untuk tampilan aplikasi dan PDF), gambar di `web/public/panduan/img/`.
- Setelah mengubah isi panduan, buat ulang PDF: `npm run build && npx vite preview --port 4173 &` lalu `python scripts/build_guides.py` (butuh `pip install playwright`).

### Landing page

Alamat utama (`/`) menampilkan landing page untuk pengunjung yang belum masuk; yang sudah masuk langsung diarahkan ke aplikasinya, dan aplikasi terpasang (APK, desktop, PWA layar utama) langsung membuka halaman login.

- Isi: hero + tombol **Cari lapangan** / **Daftarkan lapanganmu**, statistik nyata (venue, lapangan, booking, rating), cara kerja 3 langkah, fitur pemain, venue pilihan (data asli), fitur mitra, tabel harga **Gratis vs Pro** (harga dari pengaturan admin), FAQ, tombol pasang PWA & unduh APK.
- Tombol daftar membuka `/login?daftar=pemain` atau `/login?daftar=mitra` dengan peran sudah terpilih.
- Data publik dari `GET /public/landing` (angka ringkas saja, di-cache 5 menit).
- SEO & pratinjau link: judul/deskripsi, Open Graph, `public/og.jpg` (1200×630), `robots.txt`. Isi env **`VITE_SITE_URL`** (misal `https://futsalyuk.vercel.app`) saat build di Vercel supaya gambar pratinjau muncul di WhatsApp/Facebook.

### Paket mitra: Gratis / Pro (model pendapatan hybrid)

Pendapatan platform = **biaya layanan per booking** (dibayar pemain) + **langganan Pro** (dibayar mitra, berulang).

| | Gratis | Pro (default Rp99.000/bulan) |
|---|---|---|
| Tampil di aplikasi, booking & pembayaran online, jadwal, foto, harga dasar, ulasan, notifikasi | ✓ | ✓ |
| Kasir walk-in & bayar nanti, scan tiket & check-in, rekap & tutup kas | – | ✓ |
| Promo venue, aturan tarif malam/akhir pekan | – | ✓ |

- Venue baru otomatis mendapat **uji coba Pro 30 hari** (termasuk venue lama saat pertama kali `npm run migrate`).
- Menu mitra **Paket Pro**: pilih 1 bulan, 3 bulan (hemat 10%), atau 12 bulan (bayar 10 bulan); bayar QRIS (Midtrans/mock), Pro aktif otomatis lewat webhook. Perpanjangan dihitung dari tanggal berakhir.
- Saat Pro habis: booking online tetap jalan; fitur Pro terkunci (tanda **PRO** di menu); promo venue dan aturan tarif dijeda (data tetap ada, aktif lagi saat diperpanjang).
- Pengingat otomatis lewat cron `/jobs/reminder`: 3 hari & 1 hari sebelum habis, dan sehari setelah habis.
- Admin: menu **Langganan mitra** (pendapatan langganan, status tiap venue, perpanjang manual untuk transfer/bonus, riwayat tagihan); harga Pro diatur di **Pengaturan**; kartu "Langganan Pro mitra" di Ringkasan.

### Tarif sewa

Menu mitra **Tarif sewa** (di HP: *Lainnya → Tarif*):

- **Harga dasar** per jam untuk semua lapangan, plus harga khusus per lapangan (misal Lapangan 3 vinyl lebih mahal). Kosong = ikut harga dasar.
- **Aturan harga** per hari dan jam, untuk semua lapangan atau satu lapangan saja. Template cepat: *Malam*, *Akhir pekan*, *Pagi hemat*. Urutan yang dipakai: aturan khusus lapangan → aturan semua lapangan → harga dasar lapangan → harga dasar venue. Aturan yang bentrok di lingkup yang sama ditolak supaya harga selalu jelas.
- **Pratinjau seminggu**: tabel jam × hari per lapangan, warna menunjukkan murah/mahal.
- Harga dihitung per jam main, jadi booking 17.00–19.00 dengan tarif malam mulai 18.00 = harga sore + harga malam. Berlaku untuk booking aplikasi, walk-in, perhitungan promo, dan DP. Booking yang sudah dibuat tidak berubah.
- Pemain melihat "mulai Rp…" di daftar venue, harga tiap lapangan, dan harga di setiap jam ketika tarifnya berbeda.

### Promo

Semua potongan dihitung di server; pemain melihat harga coret dan total hemat sebelum bayar.

- **Promo venue** (menu mitra *Promo*, ditanggung pemilik lapangan) dan **promo platform** (menu admin *Promo platform*, ditanggung FutsalYuk dari biaya layanan; mitra tetap menerima harga penuh).
- Jenis: **otomatis** (misal jam sepi 20% Sen–Jum 08.00–15.00, langsung terpasang) atau **kode voucher** (misal `GARUDA2JAM`).
- Syarat yang bisa diatur: diskon persen (maks. 90%, bisa diberi batas rupiah) atau nominal, hari, jam main, periode tanggal, minimal durasi, kuota total, batas per pemain, khusus booking pertama.
- Aturan: hanya booking lewat aplikasi (tidak untuk walk-in); satu booking satu promo, kode menggantikan promo otomatis; potongan jam tertentu hanya untuk jam yang masuk rentang promo; DP 50% dan refund dihitung dari harga setelah diskon; kuota kembali kalau booking batal/kedaluwarsa.
- Pemain: label 🏷️ di daftar venue, info promo di detail venue, tanda % di jam promo, kolom "Punya kode promo?", rincian harga normal/promo di halaman bayar.
- Laporan: jumlah pemakaian dan total potongan per promo; statistik mitra (potongan yang diberikan) dan admin (subsidi promo platform, pendapatan bersih).
- Data contoh dari `npm run seed`: jam sepi Lapangan Garuda (otomatis), `GARUDA2JAM` (min. 2 jam), `MAINPERTAMA` (platform, booking pertama).

### Profil akun & edit venue

- Menu **Profil** untuk semua peran (pemain: ketuk inisial di beranda; mitra/admin: menu *Profil akun*): ubah nama, email, nomor WhatsApp, dan kata sandi (wajib kata sandi lama).
- Mitra bisa mengubah **nama venue dan daerah** di *Venue & lapangan*; admin otomatis mendapat notifikasi.

### Tombol Back: tekan 2x untuk keluar

Di aplikasi Android (APK hasil workflow) dan PWA yang dipasang ke layar utama:

- pop-up atau panel notifikasi terbuka → Back menutupnya dulu
- halaman dalam (detail venue, pembayaran, dll.) → kembali ke halaman sebelumnya
- halaman utama (Beranda pemain, Dasbor mitra/admin, Login) → muncul pesan "Tekan sekali lagi untuk keluar"; Back kedua dalam 2 detik menutup aplikasi

Di tab browser biasa, tombol Back tetap seperti biasa.

### Mode tampilan HP / desktop

Tombol **HP / Desktop** ada di halaman login, beranda pemain, dan sidebar dasbor mitra/admin. Pilihan disimpan per perangkat (`localStorage` `fy_view`).

- **Mode desktop di HP**: halaman digambar selebar 1280px lalu diperkecil agar muat, seperti "Situs desktop" di Chrome. Bisa di-zoom.
- **Mode HP di laptop**: aplikasi dibuka di dalam bingkai ponsel 390 × 844, jadi tampilan HP bisa dicek tanpa DevTools. Tombol "Kembali ke mode desktop" ada di atas bingkai.
- Menekan mode yang sama dengan layar aslinya mengembalikan ke otomatis.

## Struktur folder

```
server/            Express API
  db/schema.sql    Skema PostgreSQL (idempoten)
  scripts/         migrate.js, seed.js (data & akun demo)
  src/routes/      auth, venues, bookings, mitra, admin, webhooks, jobs
  src/lib/         bookings (inti), auth, storage (S3), notify
  src/payments/    adapter penyedia pembayaran (mock)
web/               React PWA
  src/pages/       pemain/, mitra/, admin/, Login.jsx
  public/          ikon PWA, logo, gambar
render.yaml        Blueprint Render
web/vercel.json    Konfigurasi Vercel (SPA + service worker)
web/capacitor.config.json, web/assets/   Konfigurasi & ikon Android/iOS
desktop/           Pembungkus Electron (Windows, macOS, Linux)
.github/workflows/build-apps.yml         Build semua platform
```

## Menjalankan di komputer sendiri

Butuh Node.js 20+ dan satu database PostgreSQL (bisa langsung pakai Neon).

```bash
# 1. Backend
cd server
cp .env.example .env          # isi DATABASE_URL dan JWT_SECRET
npm install
npm run setup                 # buat tabel + data demo
npm run dev                   # http://localhost:3000

# 2. Frontend (terminal lain)
cd web
cp .env.example .env          # VITE_API_URL=http://localhost:3000
npm install
npm run dev                   # http://localhost:5173
```

Data contoh (fasilitas, titik peta, ulasan) ikut dibuat oleh `npm run seed`. Menjalankan `npm run seed` lagi di database yang sudah berisi hanya **melengkapi** detail venue contoh yang masih kosong, tidak menimpa isian mitra.

Akun demo setelah `npm run setup` (kata sandi `demo1234`, bisa diganti lewat `SEED_PASSWORD`):

| Peran | Email |
| --- | --- |
| Pemain | arbi@futsalyuk.id |
| Mitra (Lapangan Garuda) | mitra@futsalyuk.id |
| SuperAdmin | admin@futsalyuk.id |

## Deploy

Urutannya: Neon → Render → Vercel → cron.

### 1. Neon (database)

1. Buat project di [console.neon.tech](https://console.neon.tech). Pilih region **Asia Pacific (Singapore)** supaya dekat dengan pengguna Indonesia.
2. Di **Connection Details**, aktifkan **Pooled connection**, lalu salin connection string-nya (host berisi `-pooler`).
3. Dari komputermu, buat tabel dan data demo sekali saja:
   ```bash
   cd server
   DATABASE_URL="postgresql://...-pooler...neon.tech/neondb?sslmode=require" npm run setup
   ```
   Render juga menjalankan `npm run migrate` di setiap deploy, jadi perubahan skema ikut terpasang otomatis.

### 2. Render (backend)

1. Di [dashboard.render.com](https://dashboard.render.com), pilih **New → Blueprint**, lalu pilih repo ini. `render.yaml` otomatis terbaca.
2. Isi variabel yang diminta:
   - `DATABASE_URL`: connection string Neon dari langkah 1.
   - `CORS_ORIGIN`: isi dulu `*`, lalu ganti dengan URL Vercel setelah langkah 3.
   - `JWT_SECRET`, `WEBHOOK_SECRET`, dan `CRON_SECRET` dibuat otomatis oleh Render.
3. Setelah deploy selesai, buka `https://<nama-service>.onrender.com/health`. Hasilnya harus `ok`.

### 3. Vercel (frontend PWA)

1. Di [vercel.com/new](https://vercel.com/new), import repo ini.
2. Atur **Root Directory** = `web`. Framework terdeteksi sebagai Vite.
3. Tambahkan Environment Variable `VITE_API_URL` = `https://<nama-service>.onrender.com`.
4. Klik Deploy.
5. Kembali ke Render, lalu ganti `CORS_ORIGIN` dengan URL Vercel, misalnya `https://futsalyuk.vercel.app`. Preview deployment Vercel dengan nama `futsalyuk-*.vercel.app` ikut diizinkan.

> Paket Hobby (gratis) Vercel hanya untuk penggunaan non-komersial. Kalau FutsalYuk dipakai berjualan sungguhan, pindah ke paket Pro.

### 4. Cron (cron-job.org), hanya jam operasional

Layanan web gratis Render tidur setelah 15 menit tanpa trafik dan butuh sekitar 1 menit untuk bangun lagi. Supaya hemat, cron hanya berjalan di jam operasional **06.00–24.00 WIB**. Buat tiga job di [cron-job.org](https://cron-job.org), pilih jadwal **Custom (crontab)**, dan set zona waktu job ke **Asia/Jakarta**:

| Job | URL | Crontab | Artinya | Header |
| --- | --- | --- | --- | --- |
| Jaga tetap bangun | `GET /health` | `*/10 6-23 * * *` | tiap 10 menit, 06.00–23.50 | – |
| Lepas slot tak dibayar | `POST /jobs/cleanup` | `*/10 6-23 * * *` | tiap 10 menit, 06.00–23.50 | `x-cron-secret: <CRON_SECRET>` |
| Pengingat main, ajakan ulasan, pengingat tutup kas | `POST /jobs/reminder` | `*/15 6-22 * * *` | tiap 15 menit, 06.00–22.45 | `x-cron-secret: <CRON_SECRET>` |

Catatan:
- Server menyala sekitar 18 jam sehari (±565 jam/bulan dari kuota gratis 750 jam per workspace Render), jadi masih ada sisa untuk satu layanan lain.
- Sekitar 00.05–06.00 server tidur. Permintaan pertama di jam itu lambat ±1 menit, setelah itu normal. Ping pertama jam 06.00 membangunkan server untuk pemain pagi.
- Slot yang tidak dibayar juga dilepas otomatis setiap kali jadwal dibuka atau booking dibuat, jadi `/jobs/cleanup` hanya cadangan.
- Lapangan buka mulai 08.00, jadi pengingat 2 jam sebelumnya paling pagi jatuh jam 06.00. Kalau ada venue yang buka lebih pagi, mulai job reminder lebih awal, misalnya `*/15 4-22 * * *`.
- `/health` sengaja **tidak menyentuh database**. Dengan begitu compute Neon tetap bisa tidur, dan kuota gratis 100 CU-jam/bulan tidak habis.
- Untuk produksi sungguhan, pakai paket berbayar Render (tanpa tidur).

### 5. Bucket foto venue (Neon Object Storage)

Foto diunggah **lewat server** (`POST /mitra/venue/photos/upload`, maks 3 MB, maks 10 foto per venue). Karena itu bucket tidak perlu diatur CORS-nya dan tetap **privat**. Foto dibaca lewat presigned URL yang berlaku 1 jam.

1. Di Neon Console, buka project yang sama dengan database, lalu menu **Storage**. Pastikan Object Storage tersedia untuk branch-mu, karena fitur ini belum ada di semua region. Kalau tidak tersedia, lihat alternatif di bawah.
2. Buat **credential** dengan scope `storage:read` dan `storage:write`. Catat empat nilainya: endpoint, region, access key, dan secret key.
3. Isi di Render (**Environment**):
   ```
   S3_ENDPOINT=https://br-xxxx.storage.c-2.us-east-2.aws.neon.tech
   S3_REGION=us-east-2
   S3_BUCKET=futsalyuk-photos
   S3_ACCESS_KEY_ID=nak_...
   S3_SECRET_ACCESS_KEY=nsk_...
   ```
   Nama standar `AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` juga dikenali. `S3_BUCKET` tetap wajib diisi.
4. Dari laptop, buat bucket dan uji tulis-baca-hapus:
   ```bash
   cd server && npm run storage:check   # pakai .env yang berisi nilai di atas
   ```
   Skrip ini membuat bucket kalau belum ada. Kalau pembuatan bucket lewat S3 ditolak, buat bucket-nya di Neon Console, lalu jalankan skrip ini lagi.
5. Login sebagai Mitra, buka **Lapangan & harga → Tambah foto**.

**Alternatif (Cloudflare R2 / AWS S3):** cukup ganti nilainya, kodenya tetap sama. Contoh R2: `S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com`, `S3_REGION=auto`. Kalau bucket dibuat publik, isi `S3_PUBLIC_URL` dengan domain publiknya, supaya foto dibaca lewat CDN dan bukan lewat presigned URL.

## Build aplikasi Android, iOS, Windows, macOS, Linux (GitHub Actions)

Workflow `.github/workflows/build-apps.yml` membungkus aplikasi web yang sama menjadi aplikasi native:

| Platform | Teknologi | Hasil |
| --- | --- | --- |
| Android | Capacitor | `FutsalYuk-android-debug.apk` (langsung bisa dipasang); `.apk` + `.aab` rilis kalau keystore diisi |
| iOS | Capacitor | `FutsalYuk-ios-unsigned.ipa` dan build Simulator |
| Windows | Electron | installer `.exe` |
| Linux | Electron | `.AppImage` dan `.deb` |
| macOS | Electron | `.dmg` |

**Cara menjalankan**

1. Di GitHub, buka **Settings → Secrets and variables → Actions → Variables**, lalu tambahkan `VITE_API_URL` = URL API di Render. Opsional: `VITE_DEMO=false` untuk menyembunyikan tombol akun demo.
2. Buka tab **Actions → Build aplikasi → Run workflow**. Setelah selesai (±15–25 menit), unduh hasilnya di bagian **Artifacts** pada halaman run tersebut.
3. Untuk rilis resmi, buat tag: `git tag v1.0.0 && git push origin v1.0.0`. Semua file otomatis dilampirkan di **Releases**.

**Catatan per platform**

- **Android:** APK debug bisa langsung dipasang (izinkan "instal dari sumber tidak dikenal"). Untuk Play Store, buat keystore sekali:
  ```bash
  keytool -genkey -v -keystore futsalyuk.jks -alias futsalyuk -keyalg RSA -keysize 2048 -validity 10000
  base64 -w0 futsalyuk.jks   # salin hasilnya
  ```
  Lalu isi secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. Simpan keystore baik-baik, karena kalau hilang, update aplikasi di Play Store tidak bisa dikirim lagi.
- **iOS:** Apple mewajibkan tanda tangan. File `.ipa` tanpa tanda tangan tidak bisa langsung dipasang di iPhone, tetapi bisa dipakai untuk sideload (misalnya AltStore) atau diuji di Simulator. Untuk TestFlight atau App Store, dibutuhkan akun Apple Developer (berbayar per tahun) beserta sertifikat dan provisioning profile. Sambil menunggu itu, pengguna iPhone bisa memakai versi PWA (Safari → Bagikan → Tambah ke Layar Utama).
- **Windows / macOS:** installer belum ditandatangani. Windows SmartScreen akan menampilkan peringatan (klik *More info → Run anyway*), dan macOS perlu klik kanan → *Open* saat pertama kali dibuka. Build macOS mengikuti arsitektur runner (Apple Silicon).
- **CORS:** API otomatis mengizinkan asal aplikasi native (`https://localhost` untuk Android, `capacitor://localhost` untuk iOS, `app://futsalyuk` untuk desktop). Set `ALLOW_NATIVE_APPS=false` di Render untuk mematikannya.
- Ganti `author.email` di `desktop/package.json` dengan email tim sebelum rilis.

Build lokal (opsional): `cd web && npm run cap:android`, lalu buka folder `web/android` di Android Studio. Untuk desktop: `npm run build:native` di `web`, salin `web/dist` ke `desktop/web`, lalu `cd desktop && npm install && npm run dist`.

## Pembayaran (Midtrans QRIS)

| `PAYMENT_PROVIDER` | Kegunaan |
| --- | --- |
| `mock` (default) | Demo/tugas: QR palsu + tombol **Simulasikan pembayaran berhasil**, tanpa uang sungguhan |
| `midtrans` | QRIS sungguhan lewat Midtrans Core API (sandbox dulu, lalu produksi) |

**Menyiapkan Midtrans (sandbox):**

1. Daftar di [dashboard.midtrans.com](https://dashboard.midtrans.com), lalu pindah ke environment **Sandbox**.
2. Buka **Settings → Access Keys** dan salin **Server Key** (diawali `SB-Mid-server-`). Server key ini rahasia, jadi jangan pernah ditaruh di frontend atau di repo.
3. Buka **Settings → Payment → Notification URL** dan isi `https://<api-kamu>.onrender.com/webhooks/payment`.
4. Isi di Render: `PAYMENT_PROVIDER=midtrans`, `MIDTRANS_SERVER_KEY=SB-Mid-server-...`, `MIDTRANS_IS_PRODUCTION=false`, lalu redeploy.
5. Uji coba: booking sebagai Pemain. Di halaman bayar, klik **Salin URL QR**, lalu buka **simulator QRIS** (tombolnya ada di halaman itu), tempel URL-nya, dan bayar. Dalam beberapa detik halaman berubah menjadi "Booking terkonfirmasi".

**Cara kerjanya:**
- Tagihan QRIS dibuat **sekali** saat booking dan disimpan, jadi membuka ulang halaman bayar tidak membuat tagihan baru. Tagihan kedaluwarsa dalam 10 menit, sama dengan waktu tahan slot.
- Webhook diverifikasi dengan `signature_key` (SHA512 dari order_id + status_code + gross_amount + server key). Setelah itu statusnya **dicek ulang ke API Midtrans**, jadi isi body webhook tidak dipercaya begitu saja.
- Nominal yang dibayar dicocokkan dengan tagihan. Kalau berbeda, booking tidak diaktifkan dan pembayaran dicatat sebagai `amount_mismatch`.
- Status `expire`/`cancel` dari Midtrans langsung melepas slot. Kalau pemain membatalkan saat menunggu bayar, tagihannya juga dibatalkan di Midtrans.

**Ke produksi:** aktivasi akun Midtrans (dokumen usaha), aktifkan metode QRIS, lalu ganti ke Server Key produksi dan `MIDTRANS_IS_PRODUCTION=true`.

**Catatan bisnis:** dengan Midtrans, uang masuk dulu ke rekening FutsalYuk, lalu diteruskan ke mitra (manual, atau otomatis lewat Midtrans Iris). Refund dicatat di aplikasi dan dikembalikan lewat dashboard Midtrans. Kalau ingin dana langsung terbagi ke rekening mitra (split payment), adapter untuk penyedia yang mendukungnya bisa ditambahkan di `server/src/payments/index.js` dengan bentuk yang sama.

## Ringkasan API

| Method | Path | Akses |
| --- | --- | --- |
| POST | `/auth/register`, `/auth/login` · GET `/auth/me` | publik / login |
| GET | `/venues?q=&sort=(rating\|murah)&lat=&lng=`, `/venues/:id`, `/venues/:id/reviews`, `/venues/:id/availability?date=` | publik |
| POST | `/bookings/:id/review` (`rating` 1–5, `comment`) | pemain |
| POST/DELETE | `/mitra/courts/:id/photos/upload` (body = file gambar), `/mitra/courts/:id/photos/:pid` | mitra |
| POST/PATCH | `/mitra/courts`, `/mitra/courts/:id` · GET `/mitra/reviews` · POST `/mitra/reviews/:id/reply` | mitra |
| GET/POST | `/admin/reviews`, `/admin/reviews/:id/(hide\|show)` | admin |
| POST | `/bookings` (`court_id, date, start_hour, duration, pay_type`) | pemain |
| GET | `/bookings/me`, `/bookings/:id` | pemain |
| POST | `/bookings/:id/cancel`, `/bookings/:id/simulate-payment` (mode mock) | pemain |
| POST/DELETE | `/mitra/venue/photos/upload` (body = file gambar), `/mitra/venue/photos/:id` | mitra |
| GET/POST/PATCH | `/mitra/venue`, `/mitra/schedule`, `/mitra/bookings`, `/mitra/stats` | mitra |
| POST | `/mitra/bookings` (walk-in: `payment: { method, tendered, cashier_name }` atau `pay_later: true`), `/mitra/bookings/:id/settle` (`payment`), `/mitra/bookings/:id/cancel` | mitra |
| POST | `/mitra/scan` (cek tiket), `/mitra/bookings/:id/checkin` (`{ settle: true, payment }` untuk terima sisa bayar) | mitra |
| DELETE | `/mitra/bookings/:id/checkin` (batalkan check-in, hari yang sama) | mitra |
| GET | `/mitra/cash?date=` (rekap kas) | mitra |
| GET/POST | `/mitra/plan`, `/mitra/plan/checkout` (`{ months: 1|3|12 }`), `/mitra/plan/invoices/:id` | mitra |
| GET/POST | `/admin/subscriptions`, `/admin/subscriptions/:venueId/extend` | admin |
| GET | `/mitra/pricing`, `/mitra/pricing/week?court_id=` | mitra |
| PUT | `/mitra/pricing/base` (harga dasar venue & per lapangan) | mitra |
| POST/PATCH/DELETE | `/mitra/pricing/rules` (aturan hari/jam) | mitra |
| GET/POST/PATCH/DELETE | `/mitra/promos` | mitra |
| GET/POST/PATCH | `/admin/promos` | admin |
| POST | `/bookings/quote` (harga + promo sebelum booking; `code` opsional) | pemain |
| PATCH | `/auth/me` (profil), POST `/auth/password` | semua peran |
| POST/DELETE | `/mitra/cash/close` (tutup / buka kembali kas) | mitra |
| GET/POST/PUT | `/admin/stats`, `/admin/venues/:id/(approve\|reject\|request-docs)`, `/admin/settings`, `/admin/disputes` | admin |
| POST | `/webhooks/payment` | penyedia pembayaran (HMAC) |
| GET/POST | `/notifications`, `/notifications/unread`, `/notifications/read` (`{ ids }` / `{ all: true }`) | semua peran |
| GET/POST | `/notifications/push`, `/notifications/push/subscribe`, `/notifications/push/unsubscribe`, `/notifications/test` | semua peran |
| POST | `/jobs/cleanup`, `/jobs/reminder` | cron (`x-cron-secret`) |

## Keamanan

- Ganti kata sandi akun demo, atau jangan jalankan `npm run seed` di database yang dipakai orang sungguhan. Set `VITE_DEMO=false` di Vercel untuk menyembunyikan tombol akun demo di halaman login.
- `JWT_SECRET` wajib diisi di production. Server menolak jalan tanpa variabel ini.
- Endpoint login dibatasi 50 percobaan per 15 menit per IP.
- Jangan commit file `.env`. File ini sudah masuk `.gitignore`.

## Cross-platform

- **Android / Windows / macOS / Linux (Chrome atau Edge):** buka situsnya, lalu klik **Pasang aplikasi** (atau ikon pasang di address bar).
- **iPhone / iPad:** buka di Safari, ketuk **Bagikan → Tambah ke Layar Utama**.
- Aplikasi native (Android, iOS, Windows, macOS, Linux) dibuat otomatis lewat GitHub Actions. Lihat bagian **Build aplikasi** di atas.
