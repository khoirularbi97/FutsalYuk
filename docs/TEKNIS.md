# Dokumen Teknis FutsalYuk

Versi 23 Desember 2026 · Khoirul Arbi

> Sumber utama dokumen ini adalah versi Docs (bisa diunduh PDF/Word). File ini salinannya untuk pengembang.

## 1. Gambaran sistem

FutsalYuk adalah marketplace B2B2C reservasi lapangan futsal: pemain mencari dan membayar booking lewat aplikasi, pemilik lapangan (mitra) menerima booking online dan mengelola kasirnya, dan platform memungut biaya layanan per booking serta langganan Pro dari mitra.

Dokumen ini menjelaskan rancangan teknis FutsalYuk untuk dosen penilai, pengembang yang melanjutkan, dan pihak yang menerima serah terima. Panduan pemakaian ada terpisah di menu **Panduan** dalam aplikasi.

### Peran pengguna

| Peran | Siapa | Hak utama |
| --- | --- | --- |
| Pemain | Pelanggan yang menyewa lapangan | Cari venue, booking 1–6 jam, bayar QRIS (DP 50% atau lunas), tiket QR, batal & refund, ulasan, notifikasi |
| Mitra | Pemilik atau pengelola venue (termasuk kasir yang memakai akun venue) | Profil venue & lapangan, tarif, jadwal, walk-in, scan tiket, rekap & tutup kas, promo, balas ulasan, langganan Pro |
| Admin | Pengelola platform FutsalYuk (SuperAdmin) | Verifikasi mitra, pantau transaksi & GMV, sengketa & refund, moderasi ulasan, promo platform, langganan mitra, pengaturan biaya |

### Ruang lingkup

Termasuk dalam sistem:

- Aplikasi web progresif (PWA) yang sama dipakai ketiga peran, plus build native Android, iOS, Windows, macOS, dan Linux dari kode yang sama.
- REST API, basis data PostgreSQL, penyimpanan foto S3-compatible, pembayaran QRIS Midtrans, notifikasi (lonceng di aplikasi dan Web Push), tugas terjadwal (cron).
- Landing page publik, panduan pengguna per peran (unduh PDF).

Di luar cakupan versi ini: pencairan dana otomatis ke rekening mitra (split payment), akun staf kasir terpisah, notifikasi WhatsApp, dan push native Android/iOS (lihat bagian 10).

### Model bisnis singkat

- **Biaya layanan per booking** dibayar pemain (default Rp5.000, diatur admin); harga sewa mitra tidak dipotong komisi.
- **Langganan Pro** untuk mitra (default Rp99.000/bulan; 3 bulan hemat 10%, 12 bulan bayar 10 bulan) membuka fitur kasir, scan tiket, rekap kas, promo venue, dan aturan tarif. Venue baru mendapat uji coba Pro 30 hari.
- **Promo platform** (ditanggung FutsalYuk) mengurangi pendapatan biaya layanan; **promo venue** ditanggung mitra.

## 2. Arsitektur sistem

FutsalYuk memakai arsitektur klien–server tiga lapis: satu kode React dipakai sebagai PWA dan dibungkus jadi aplikasi native, semuanya memanggil satu REST API Express, dan API menyimpan data di PostgreSQL.

![Arsitektur FutsalYuk](img/arsitektur.png)

Perangkat pengguna (pemain, mitra, kasir, admin)\
Aplikasi web (PWA) · Browser, bisa dipasang\
Android & iOS · Capacitor 8 + kamera scan\
Desktop (Electron) · Windows, macOS, Linux\
file aplikasi\
HTTPS · REST JSON · token JWT\
tagihan\
webhook\
kirim push\
SQL (transaksi)\
foto\
Vercel · Hosting file PWA (React)\
cron-job.org · health, cleanup, reminder\
API Express (Render) · Rute: auth, venues, bookings, mitra, · admin, webhooks, jobs, notifikasi · Harga, promo, jadwal, hak akses, · dan tiket diputuskan di sini\
Midtrans · QRIS + webhook\
Push browser · Web Push (VAPID)\
PostgreSQL (Neon) · 22 tabel, transaksi ACID · anti jadwal ganda\
Bucket foto · Neon Object Storage · URL bertanda tangan

Aplikasi di perangkat hanya menampilkan data dan mengirim permintaan; semua keputusan yang bernilai uang atau hak akses (harga per jam, promo, kuota, jadwal, check-in, fitur Pro) dihitung ulang di API. Midtrans memanggil balik API lewat webhook setelah pemain membayar, dan cron-job.org memanggil API secara terjadwal untuk melepas slot dan mengirim pengingat.

Prinsip rancangan:

- **Satu sumber kebenaran**: database dengan constraint (indeks unik, `CHECK`, foreign key) menjaga data tetap benar walaupun dua permintaan datang bersamaan.
- **Tanpa status di server API**: sesi disimpan di token JWT, sehingga API bisa dijalankan ulang atau diperbanyak tanpa kehilangan sesi.
- **Malas tapi aman**: hold yang kedaluwarsa dilepas setiap kali jadwal dibaca, bukan hanya oleh cron.
- **Layanan pihak ketiga diganti lewat adaptor**: pembayaran (`mock`/`midtrans`) dan penyimpanan (S3-compatible) bisa ditukar tanpa mengubah rute.

## 3. Teknologi dan alasan pemilihan

Seluruh tumpukan memakai JavaScript (Node.js di server, React di klien) supaya satu bahasa cukup untuk semua bagian, dan semua layanan punya paket gratis untuk tahap awal.

| Lapisan | Teknologi (versi) | Alasan |
| --- | --- | --- |
| Antarmuka | React 18, React Router 6, Vite 5 | Komponen dipakai ulang untuk tiga peran; build cepat |
| Aplikasi web progresif | vite-plugin-pwa (Workbox) | Bisa dipasang ke layar utama, aset tersimpan offline, Web Push |
| Aplikasi native | Capacitor 8 (Android/iOS), Electron 45 + electron-builder 26 (desktop) | Satu kode web dibungkus jadi APK, IPA, EXE, DMG, AppImage |
| API | Node.js 20+, Express 4 | Ringan, ekosistem besar, cocok untuk REST |
| Basis data | PostgreSQL di Neon (serverless) | Relasional + constraint kuat untuk mencegah jadwal ganda; ada paket gratis |
| Penyimpanan foto | Bucket S3-compatible (Neon Object Storage) via AWS SDK v3 | Foto tidak membebani database; URL bertanda tangan berbatas waktu |
| Pembayaran | Midtrans Core API (QRIS), mode `mock` untuk demo | QRIS diterima semua e-wallet dan mobile banking |
| Notifikasi | Tabel notifikasi + Web Push (VAPID, paket `web-push`) | Gratis, tanpa Firebase, jalan di PWA |
| Keamanan | JWT, bcryptjs, helmet, express-rate-limit, CORS | Standar industri untuk API berbasis token |
| QR | `qrcode` (membuat), jsQR + BarcodeDetector (memindai) | Pemindaian dari kamera di semua browser |
| Hosting | Vercel (frontend), Render (API), Neon (DB), cron-job.org | Semua punya paket gratis; deploy otomatis dari GitHub |
| CI/CD | GitHub Actions | Build APK, IPA, dan installer desktop otomatis |

Ukuran kode saat dokumen ini dibuat: sekitar 7.000 baris JavaScript/JSX, 22 tabel, dan 96 endpoint API.

## 4. Desain database

Database PostgreSQL berisi 22 tabel; skemanya ada di `server/db/schema.sql` dan dipasang dengan `npm run migrate` (aman dijalankan berulang karena memakai `IF NOT EXISTS`).

![Relasi tabel inti](img/erd.png)

1–n\
1–n\
1–n\
1–n\
1–n (pemain)\
1–n\
1–n\
1–n\
1–1\
users · pemain, mitra, admin\
venues · status, plan\_until\
price\_rules · tarif hari & jam\
courts · harga dasar opsional\
promos · otomatis / kode\
bookings · hold, aktif, batal\
booking\_slots · unik per lapangan+jam\
plan\_invoices · tagihan Pro\
payments · pembayaran online\
cash\_payments · uang di kasir\
reviews · 1 ulasan per booking\
Tabel pendukung · venue\_photos · court\_photos · cash\_closings · disputes · notifications · push\_subscriptions · settings · Foto, tutup kas, · sengketa, notifikasi, · pengaturan platform

Setiap booking menyimpan satu baris `booking_slots` untuk setiap jam main. Indeks unik `(court_id, play_date, hour) WHERE active` membuat database sendiri menolak jam yang sudah terisi, sehingga jadwal ganda tidak mungkin terjadi walaupun dua pemain menekan bayar pada detik yang sama. Saat booking batal atau kedaluwarsa, baris slot dinonaktifkan dan jamnya terbuka lagi.

| Tabel | Isi | Kolom dan aturan penting |
| --- | --- | --- |
| `users` | Akun semua peran | `role` pemain/mitra/admin; email dan nomor WhatsApp unik; `password_hash` bcrypt |
| `venues` | Profil venue mitra | `owner_id`, `status` draf/pending/diminta/aktif/ditolak/dibekukan, `submitted_at`, `reviewed_at`, `verified` (lencana), jam buka–tutup, fasilitas, koordinat, `price_per_hour`, `plan_until` (Pro aktif sampai) |
| `venue_documents` | Dokumen perizinan | Unik `(venue_id, kind)`: ktp, bank, nib, hak\_tempat, selfie\_ktp; berkas di bucket privat (`file_key`) atau `file_data`; `status` menunggu/diterima/ditolak + alasan; `purged_at` |
| `venue_bank_accounts` | Rekening pencairan | Tabel terpisah supaya tidak ikut `SELECT v.*` di API publik; `verified` |
| `venue_events` | Riwayat keputusan perizinan | Aksi, catatan, pelaku, waktu |
| `courts` | Lapangan per venue | Permukaan, indoor, ukuran, urutan, `price_per_hour` opsional (kosong = ikut venue) |
| `venue_photos`, `court_photos` | Foto di bucket | Kunci objek S3, urutan; maksimal 6 per lapangan |
| `bookings` | Pesanan (online dan walk-in) | `code` unik FY-DDMM-XXXXXX, `status` hold/aktif/batal/expired, `source` app/walkin, `base_total`, `discount`, `total`, `paid_amount`, `service_fee`, `promo_id`, `checked_in_at`, `hold_expires_at` |
| `booking_slots` | Satu baris per jam main | Indeks unik `(court_id, play_date, hour) WHERE active` |
| `payments` | Pembayaran online | `provider_ref` unik (kunci idempoten webhook), nominal, status |
| `reviews` | Rating dan ulasan | `booking_id` unik (satu ulasan per booking), `hidden`, `reply` dari mitra |
| `disputes` | Sengketa dan refund | Status terbuka/selesai, keputusan admin |
| `cash_payments` | Uang diterima/dikembalikan di kasir | `method` tunai/qris/transfer, `amount` negatif untuk refund, `tendered`, `cashier_name`, `biz_date` |
| `cash_closings` | Tutup kas harian | Unik `(venue_id, biz_date)`, modal awal, seharusnya, dihitung, selisih, catatan |
| `price_rules` | Tarif per hari/jam | `court_id` kosong = semua lapangan, `days[]`, jam mulai–selesai, harga |
| `promos` | Promo venue dan platform | `funded_by` mitra/platform, `code` unik (kosong = otomatis), persen/nominal, hari, jam, periode, kuota, batas per pemain |
| `plan_invoices` | Tagihan langganan Pro | `code` PRO-… unik, bulan, nominal, status, periode berlaku |
| `payouts` | Penarikan dana mitra | `kind` manual/mingguan, `amount` (dipotong dari saldo), `fee`, `net` (ditransfer), `status` diminta/dibayar/ditolak/dibatalkan, salinan rekening tujuan, `transfer_ref` |
| `notifications` | Isi lonceng | `dedupe_key` unik per pengguna untuk mencegah notifikasi ganda |
| `push_subscriptions` | Perangkat penerima Web Push | `endpoint` unik, kunci enkripsi |
| `settings` | Pengaturan platform | `service_fee`, `pro_price_month`, `payout_fee`, `payout_min` |

## 5. Alur proses utama

Booking online berpindah status `hold` → `aktif` hanya lewat webhook pembayaran yang lolos verifikasi; status lain yang mungkin adalah `expired` (tidak dibayar) dan `batal` (dibatalkan pemain atau venue).

### 5.1 Booking dan pembayaran QRIS

![Alur booking dan pembayaran QRIS](img/alur-booking.png)

Pemain (aplikasi)\
API\
Database\
Midtrans\
1\. POST /bookings + kode promo\
2\. simpan hold + slot unik\
3\. buat tagihan QRIS (berlaku 10 menit)\
4\. QR + batas waktu bayar\
5\. bayar QRIS dari e-wallet / m-banking\
6\. webhook bertanda tangan SHA-512\
7\. cek ulang status dan nominal\
8\. status aktif + catat payments\
9\. notifikasi + tiket QR\
Tidak dibayar dalam 10 menit · status expired, slot dilepas oleh cleanup atau saat jadwal dibaca berikutnya

Webhook diproses idempoten: kalau Midtrans mengirim notifikasi yang sama dua kali, `payments.provider_ref` yang unik mencegah pencatatan ganda. Kalau pembayaran masuk setelah hold kedaluwarsa dan jamnya sudah diambil orang lain, booking ditandai perlu refund dan admin mendapat notifikasi.

### 5.2 Perhitungan harga, promo, dan DP

1. Harga setiap jam diambil berurutan: aturan tarif khusus lapangan → aturan tarif semua lapangan → harga dasar lapangan → harga dasar venue. Aturan tarif hanya berlaku bila venue Pro.
2. `base_total` = jumlah harga semua jam yang dipilih.
3. Promo dipilih satu: kode voucher kalau diisi (harus valid), kalau tidak promo otomatis dengan potongan terbesar. Promo venue hanya berlaku bila venue Pro.
4. Potongan dihitung hanya dari jam yang masuk hari dan jam promo; persen dibatasi `max_discount`, dibulatkan ke ratusan rupiah.
5. Kuota, batas per pemain, dan syarat booking pertama dicek dengan baris promo dikunci (`FOR UPDATE`), sehingga kuota tidak terlampaui saat ramai.
6. `total` = `base_total` − potongan. Tagihan sekarang = 50% `total` (DP) atau `total` (lunas), ditambah biaya layanan.

### 5.3 Datang ke lapangan: scan tiket dan check-in

1. Kasir memindai QR (berisi kode booking + HMAC) atau mengetik kode booking.
2. API memeriksa: tanda tangan QR, venue yang sama, status aktif, tanggal hari ini, belum pernah check-in.
3. Kalau masih ada sisa DP, kasir memilih cara bayar (tunai/QRIS venue/transfer); uang dicatat di `cash_payments` dan booking menjadi lunas.
4. `checked_in_at` diisi. Check-in kedua ditolak (409); salah catat bisa dibatalkan di hari yang sama.

### 5.4 Walk-in dan kas harian

1. Kasir mengetuk jam kosong di jadwal; booking `source = walkin` dibuat dengan harga dari tarif yang sama.
2. Bayar langsung: transaksi kas dicatat (jumlah, uang diterima, kembalian, nama kasir). Bayar nanti: `paid_amount` = 0 sampai dilunasi.
3. Pembatalan oleh venue mencatat uang keluar (nilai negatif) per cara bayar.
4. Tutup kas: modal awal + tunai bersih sistem dibandingkan dengan uang dihitung; selisih wajib catatan. Setelah ditutup, transaksi kas tanggal itu ditolak sampai kas dibuka kembali.

### 5.5 Pembatalan dan refund

1. Pemain membatalkan ≥ 24 jam sebelum main: refund 100%; kurang dari 24 jam: 50%. Tidak bisa setelah check-in atau bila sebagian dibayar di kasir.
2. Venue membatalkan: pemain mendapat refund penuh atas yang dibayar lewat aplikasi, dan uang yang dulu diterima kasir dicatat keluar dari kas.
3. Slot dinonaktifkan sehingga jamnya langsung terbuka untuk pemain lain; kuota promo yang dipakai kembali.

### 5.6 Langganan Pro

1. Uji coba Pro 30 hari dihitung sejak venue **disetujui** (bukan sejak mendaftar), kecuali venue itu sudah pernah berlangganan.
2. Mitra memilih 1, 3, atau 12 bulan; API membuat `plan_invoices` dengan kode `PRO-…` dan tagihan QRIS berlaku 60 menit (tagihan lama yang belum dibayar dibatalkan).
3. Webhook dengan kode `PRO-` dan nominal yang cocok mengaktifkan tagihan sekali saja. Perpanjangan dihitung dari tanggal berakhir kalau Pro masih aktif, atau dari hari ini kalau sudah habis.
4. Fitur Pro diperiksa di setiap rute terkait (402 `pro_required`); admin bisa memperpanjang manual untuk pembayaran transfer.

### 5.7 Perizinan mitra

Status venue: `draf` → `pending` (diajukan, dokumen terkunci) → `diminta` (perlu perbaikan) → `pending` lagi → `aktif` atau `ditolak`. Venue aktif bisa `dibekukan` dan diaktifkan kembali. Hanya venue `aktif` yang tampil dan bisa dibooking.

1. Mitra mendaftar venue (draf), lalu mengunggah dokumen: wajib **KTP** dan **foto buku tabungan/mutasi**, disarankan **NIB**, **bukti hak tempat**, dan **swafoto dengan KTP**. Isi berkas diperiksa dari *magic bytes* (JPEG/PNG/WebP/PDF), maksimal 4 MB.
2. **Ajukan** hanya bisa bila syarat lengkap: dokumen wajib ada dan tidak ditolak, data rekening terisi, titik lokasi, dan minimal satu foto venue (bila object storage aktif).
3. Admin membuka berkas lewat tautan sementara 5 menit, lalu **menerima** atau **menolak per dokumen** dengan alasan. **Setujui** ditolak server sampai KTP dan foto rekening diterima. **Minta perbaikan** menggabungkan alasan dokumen yang ditolak menjadi catatan untuk mitra. **Tolak** dan **Bekukan** wajib beralasan.
4. Lencana **Terverifikasi** (`venues.verified`) dihitung ulang setiap ada keputusan: venue aktif dan NIB + bukti hak tempat diterima.
5. Saat venue aktif, mitra tetap bisa mengunggah dokumen tambahan atau mengganti rekening. Ganti rekening membuat `verified = false` dan dokumen rekening kembali `menunggu`; venue tetap aktif.
6. Setiap langkah ditulis ke `venue_events`, termasuk saat admin membuka berkas. `/jobs/cleanup` menghapus berkas KTP dan swafoto KTP 30 hari setelah keputusan akhir; status dokumen tetap tercatat.

### 5.8 Saldo dan penarikan dana mitra

Saldo tidak disimpan sebagai angka, tetapi dihitung dari booking setiap kali dibuka, sehingga selalu sama dengan data booking dan refund.

1. **Masuk saldo**: bagian sewa yang dibayar online (DP atau lunas, tanpa biaya layanan) + potongan promo yang ditanggung platform. Booking batal: bagian online dikurangi refund. Uang walk-in dan sisa DP di kasir tidak masuk karena sudah dipegang mitra.
2. **Tertahan** sampai H+1 setelah jam main selesai, lalu **tersedia**. Tersedia = dana lepas − penarikan berstatus diminta/dibayar; bisa minus bila refund datang setelah dana ditarik, dan kekurangannya terpotong dari pencairan berikutnya.
3. **Pencairan mingguan**: `/jobs/reminder` pada Senin mulai 08.00 WIB membuat satu pencairan gratis per venue berisi seluruh saldo tersedia (minimal `payout_min`).
4. **Tarik manual**: kapan saja, minimal Rp50.000, satu permintaan aktif per venue; gratis untuk Pro, `payout_fee` (Rp2.500) untuk paket Gratis. Venue dikunci `FOR UPDATE` saat membuat permintaan supaya saldo tidak ditarik dua kali.
5. Hanya ke rekening yang **terverifikasi** dan venue **aktif**. Admin mentransfer lewat bank, lalu mencatat nomor referensi (`dibayar`) atau menolak dengan alasan (saldo kembali).

Pembagian biaya mengikuti model freemium: pencairan rutin gratis untuk semua mitra (ditanggung dari biaya layanan), sedangkan kecepatan menarik kapan saja tanpa biaya menjadi nilai tambah paket Pro.

### 5.9 Notifikasi dan tugas terjadwal

- Peristiwa (bayar berhasil, booking baru, batal, ulasan, verifikasi, langganan) menulis baris `notifications`, lalu dikirim sebagai Web Push ke semua perangkat pengguna yang mengizinkan. Langganan push yang sudah tidak berlaku (404/410) dihapus otomatis.
- `/jobs/reminder` mengirim pengingat 1–2 jam sebelum main, ajakan ulasan setelah main, pengingat tutup kas mulai pukul 22.00, dan pengingat paket 3 hari dan 1 hari sebelum berakhir. `dedupe_key` menjamin setiap pengingat terkirim sekali.

## 6. Referensi API

API berbentuk REST JSON di satu alamat (contoh `https://futsalyuk-api.onrender.com`). Endpoint yang butuh login memakai header `Authorization: Bearer <token>` dari `/auth/login`; peran yang salah mendapat 403.

**Format error** seragam: `{ "error": "pesan untuk pengguna" }`, ditambah `code` untuk kasus yang ditangani khusus oleh aplikasi (misal `pro_required`). Kode status: 400 input salah, 401 belum login/token kedaluwarsa, 402 fitur Pro, 403 bukan haknya, 404 tidak ditemukan, 409 bentrok (jadwal terisi, kode promo dipakai, kas sudah ditutup), 429 terlalu banyak percobaan login, 500 kesalahan server (pesan disamarkan).

### Publik (tanpa login)

| Metode | Endpoint | Fungsi |
| --- | --- | --- |
| GET | `/health` | Cek hidup untuk cron bangun; tidak menyentuh database |
| GET | `/public/landing` | Angka ringkas landing page, harga Pro, biaya layanan (cache 5 menit) |
| GET | `/venues?q=&lat=&lng=&sort=` | Daftar venue aktif: rating, harga mulai, jam kosong hari ini, label promo |
| GET | `/venues/:id` | Detail venue, lapangan + foto, fasilitas, tautan peta, rating, ulasan terbaru, promo otomatis |
| GET | `/venues/:id/reviews?page=` | Ulasan bertingkat halaman |
| GET | `/venues/:id/availability?date=` | Jam terisi per lapangan, harga per jam, jam promo |
| GET | `/public/docs/:id?exp=&sig=` | Berkas dokumen yang disimpan di database, hanya lewat tautan bertanda tangan HMAC (5 menit) |
| POST | `/webhooks/payment` | Notifikasi pembayaran Midtrans (booking dan tagihan Pro); diverifikasi tanda tangan |
| POST | `/jobs/cleanup`, `/jobs/reminder` | Tugas terjadwal; wajib header `x-cron-secret` |

### Akun (semua peran)

| Metode | Endpoint | Fungsi |
| --- | --- | --- |
| POST | `/auth/register` | Daftar pemain atau mitra |
| POST | `/auth/login` | Masuk dengan email/nomor WhatsApp + kata sandi; mengembalikan JWT |
| GET / PATCH | `/auth/me` | Lihat / ubah nama, email, nomor WhatsApp (token baru dikembalikan) |
| POST | `/auth/password` | Ganti kata sandi (wajib kata sandi lama) |
| GET | `/notifications`, `/notifications/unread` | Daftar notifikasi dan jumlah belum dibaca |
| POST | `/notifications/read` | Tandai dibaca (`ids` atau `all`) |
| GET / POST | `/notifications/push`, `/push/subscribe`, `/push/unsubscribe`, `/notifications/test` | Status dan langganan Web Push per perangkat |

### Pemain

| Metode | Endpoint | Fungsi |
| --- | --- | --- |
| POST | `/bookings/quote` | Hitung harga per jam, potongan promo, tagihan DP/lunas tanpa menahan slot |
| POST | `/bookings` | Buat booking (tahan 10 menit) + tagihan QRIS; 409 kalau jam terisi |
| GET | `/bookings/me` | Booking milik sendiri + QR tiket bertanda tangan |
| GET | `/bookings/:id` | Detail dan status pembayaran |
| POST | `/bookings/:id/cancel` | Batal + hitung refund (penuh ≥ 24 jam, 50% < 24 jam) |
| POST | `/bookings/:id/review` | Rating 1–5 + ulasan setelah main |
| POST | `/bookings/:id/simulate-payment` | Hanya mode `mock` (demo) |

### Mitra

| Metode | Endpoint | Fungsi |
| --- | --- | --- |
| GET / POST / PATCH | `/mitra/venue` | Lihat, daftarkan, ubah profil venue (nama, daerah, jam, fasilitas, lokasi) |
| POST / PATCH | `/mitra/courts`, `/mitra/courts/:id` | Tambah dan ubah lapangan |
| POST / DELETE | `/mitra/venue/photos/*`, `/mitra/courts/:id/photos/*` | Unggah dan hapus foto venue/lapangan |
| GET | `/mitra/schedule?date=`, `/mitra/bookings?status=`, `/mitra/stats` | Jadwal + harga per jam, daftar booking, dasbor |
| POST | `/mitra/bookings` | Walk-in dengan `payment` atau `pay_later` *(Pro)* |
| POST | `/mitra/bookings/:id/settle` | Terima sisa bayar di kasir |
| POST | `/mitra/bookings/:id/cancel` | Batal oleh venue; refund aplikasi + uang kasir dicatat keluar |
| POST / DELETE | `/mitra/scan`, `/mitra/bookings/:id/checkin` | Periksa tiket, check-in, batal check-in *(Pro)* |
| GET / POST / DELETE | `/mitra/cash`, `/mitra/cash/close` | Rekap kas harian, tutup dan buka kembali kas *(Pro)* |
| GET / PUT | `/mitra/pricing`, `/mitra/pricing/base`, `/mitra/pricing/week` | Harga dasar venue/lapangan dan pratinjau seminggu |
| POST / PATCH / DELETE | `/mitra/pricing/rules` | Aturan harga per hari/jam *(Pro)* |
| GET / POST / PATCH / DELETE | `/mitra/promos` | Promo venue *(Pro untuk membuat/mengaktifkan)* |
| GET / POST | `/mitra/reviews`, `/mitra/reviews/:id/reply` | Ulasan dan balasan |
| GET / POST | `/mitra/plan`, `/mitra/plan/checkout`, `/mitra/plan/invoices/:id` | Status paket, beli Pro 1/3/12 bulan, cek tagihan |
| GET | `/mitra/verification` | Status perizinan, dokumen per jenis, kekurangan, rekening (tersamar), riwayat |
| POST / GET | `/mitra/verification/docs/:jenis`, `/mitra/verification/docs/:jenis/url` | Unggah berkas mentah (JPG/PNG/WebP/PDF, maks 4 MB); tautan lihat 5 menit |
| GET | `/mitra/balance` | Saldo tertahan/tersedia/diproses/ditransfer, rincian per booking, riwayat penarikan |
| POST | `/mitra/payouts`, `/mitra/payouts/:id/cancel` | Ajukan dan batalkan tarik dana |
| PUT | `/mitra/verification/bank` | Isi atau ganti rekening pencairan |
| POST | `/mitra/verification/submit` | Ajukan atau kirim perbaikan |

### Admin

| Metode | Endpoint | Fungsi |
| --- | --- | --- |
| GET | `/admin/stats` | GMV aplikasi & walk-in, take rate, pendapatan transaksi & langganan |
| GET | `/admin/venues`, `/admin/venues/:id/permit` | Antrean verifikasi; detail: dokumen, rekening lengkap, kekurangan, riwayat |
| GET / POST | `/admin/documents/:id/url`, `/admin/documents/:id/review` | Buka berkas (tercatat); terima/tolak per dokumen |
| POST | `/admin/venues/:id/:aksi` | Keputusan: `approve`, `request-fix`, `reject`, `suspend`, `unsuspend` |
| GET / POST | `/admin/payouts?status=`, `/admin/payouts/:id/paid`, `/admin/payouts/:id/reject` | Antrean pencairan; tandai ditransfer (wajib nomor referensi) atau tolak |
| GET | `/admin/venues/:id/balance` | Saldo satu venue |
| GET | `/admin/transactions` | Booking terbaru semua venue |
| GET / POST | `/admin/disputes`, `/admin/disputes/:id/resolve` | Sengketa dan refund |
| GET / POST | `/admin/reviews`, `/admin/reviews/:id/:aksi` | Moderasi ulasan (aksi: `hide`, `show`) |
| GET / POST / PATCH | `/admin/promos` | Promo platform |
| GET / POST | `/admin/subscriptions`, `/admin/subscriptions/:id/extend` | Langganan mitra, perpanjang manual |
| GET / PUT | `/admin/settings` | Biaya layanan dan harga Pro |

### Contoh: membuat booking

Permintaan `POST /bookings`:

```json
{ "court_id": 3, "date": "2026-12-27", "start_hour": 19, "duration": 2, "pay_type": "dp", "code": "GARUDA2JAM" }
```

Jawaban 201 (dipersingkat):

```json
{ "booking": { "code": "FY-2712-3BA6AB", "status": "hold", "base_total": 280000, "discount": 30000, "total": 250000, "service_fee": 5000, "hold_expires_at": "2026-12-23T12:10:00Z" },
  "payment": { "provider": "midtrans", "amount": 130000, "qr_string": "00020101021226..." } }
```

## 7. Keamanan

Semua keputusan yang menyangkut uang dan hak akses dibuat di server; aplikasi klien hanya menampilkan. Rahasia (kunci Midtrans, JWT, VAPID, cron) tidak pernah ada di kode frontend maupun repositori.

| Ancaman | Pengamanan di FutsalYuk |
| --- | --- |
| Pencurian kata sandi | Disimpan sebagai hash bcrypt; ganti kata sandi wajib kata sandi lama |
| Menebak kata sandi | `express-rate-limit` pada `/auth`: maksimal 50 permintaan per 15 menit per alamat IP, selebihnya dijawab 429 |
| Akses lintas peran / lintas venue | JWT berisi id dan peran; setiap rute memeriksa peran, dan semua kueri mitra dibatasi `venue_id` milik akun itu |
| Jadwal ganda karena dua orang menekan bersamaan | Indeks unik `(court_id, play_date, hour) WHERE active` di `booking_slots`; transaksi kedua ditolak 409 |
| Notifikasi pembayaran palsu | Webhook Midtrans diverifikasi `signature_key` = SHA-512(order\_id + status\_code + gross\_amount + server key), lalu status dicek ulang ke API Midtrans; nominal harus sama |
| Webhook diproses dua kali | `payments.provider_ref` unik dan tagihan Pro hanya diproses dari status `pending` (idempoten) |
| Tiket QR dipalsukan | Isi QR = kode booking + HMAC-SHA256 dengan `TICKET_SECRET`; tiket hanya bisa check-in sekali |
| Manipulasi harga dan promo dari klien | Harga per jam, potongan, kuota promo, dan DP dihitung ulang di server; baris promo dikunci `FOR UPDATE` saat booking |
| Fitur Pro dipakai tanpa berlangganan | Pemeriksaan `requirePro` di server (402 `pro_required`), bukan hanya disembunyikan di tampilan |
| Pemanggilan tugas terjadwal oleh orang luar | `/jobs/*` wajib header `x-cron-secret` |
| Asal permintaan yang tidak dikenal | CORS hanya untuk domain frontend (`CORS_ORIGIN`) dan skema aplikasi native |
| Serangan header umum | `helmet` (antara lain `X-Content-Type-Options`, `Referrer-Policy`) |
| Kebocoran detail error | Error 500 hanya menampilkan pesan umum; detail ditulis ke log server |
| Foto dibuka tanpa batas | Bucket boleh privat (foto dibaca lewat URL bertanda tangan berbatas waktu) atau publik lewat `S3_PUBLIC_URL`; unggahan hanya JPEG/PNG/WebP, maksimal 3 MB, maksimal 6 foto per lapangan |
| Dokumen identitas bocor | Dokumen di bucket privat dengan URL bertanda tangan 5 menit (tidak pernah lewat `S3_PUBLIC_URL`) atau di database dengan tautan HMAC; `Cache-Control: no-store`; setiap pembukaan oleh admin dicatat; KTP dihapus otomatis 30 hari setelah keputusan |
| Berkas berbahaya diunggah sebagai dokumen | Jenis berkas ditentukan dari isi (*magic bytes*), bukan dari `Content-Type` klien; `X-Content-Type-Options: nosniff` |
| Nomor rekening terlihat orang lain | Rekening di tabel terpisah; mitra hanya melihat `•••• 1234`; nomor lengkap hanya untuk admin |
| Venue disetujui tanpa pemeriksaan | Server menolak `approve` sebelum KTP dan foto rekening diterima; semua keputusan tercatat beserta admin pelakunya |
| Saldo ditarik dua kali / melebihi hak | Saldo dihitung ulang dari booking di dalam transaksi yang mengunci baris venue; hanya satu tarik manual aktif; dana tertahan H+1 untuk refund |
| Dana dikirim ke rekening yang salah | Hanya ke rekening terverifikasi; rekening disalin ke baris penarikan saat diajukan dan admin diberi peringatan bila rekening venue berubah sesudahnya |
| Kas diubah setelah dihitung | Kas yang sudah ditutup mengunci transaksi tanggal itu (409) sampai dibuka kembali |

Ketentuan operasional: berkas `.env` masuk `.gitignore`; kunci produksi hanya diisi di dasbor Render/Vercel; setiap rahasia dapat diganti tanpa mengubah kode (mengganti `TICKET_SECRET` membuat QR lama tidak sah, tetapi kode booking tetap bisa diketik kasir).

## 8. Deployment dan konfigurasi

Kode ada di satu repositori GitHub (`khoirularbi97/FutsalYuk`) dengan tiga folder: `server/` (API), `web/` (PWA dan sumber aplikasi native), dan `desktop/` (Electron). Setiap push ke `main` memicu deploy otomatis di Render dan Vercel.

### Urutan memasang dari nol

1. **Neon**: buat proyek PostgreSQL, salin `DATABASE_URL` (pakai `sslmode=verify-full`). Aktifkan Object Storage dan buat bucket foto.
2. **Render**: buat layanan dari `render.yaml` (Blueprint) dengan root `server`. Build menjalankan `npm ci && npm run migrate`; migrasi aman dijalankan berulang. Isi variabel di tabel bawah.
3. **Data awal (opsional, hanya demo)**: `npm run seed` membuat akun demo, venue contoh, promo, dan paket. Jangan dijalankan di database produksi.
4. **Vercel**: impor repositori dengan root `web`, isi `VITE_API_URL` dan `VITE_SITE_URL`. `vercel.json` sudah mengatur rewrite SPA.
5. **Midtrans**: isi Server Key, arahkan Payment Notification URL ke `https://<api>/webhooks/payment`.
6. **Web Push**: `cd server && npm run vapid`, salin tiga nilai VAPID ke Render.
7. **cron-job.org**: buat tiga job (tabel di bawah), zona waktu Asia/Jakarta.
8. **Aplikasi native**: isi Variables `VITE_API_URL` di GitHub, lalu jalankan workflow *Build apps* (atau push tag `v*` untuk rilis).

### Variabel lingkungan API (Render)

| Variabel | Wajib | Isi |
| --- | --- | --- |
| `DATABASE_URL` | Ya | Connection string Neon |
| `JWT_SECRET` | Ya | Rahasia token login (dibuat otomatis oleh Blueprint) |
| `CORS_ORIGIN` | Ya | Alamat frontend, dipisah koma bila lebih dari satu |
| `WEBHOOK_SECRET`, `CRON_SECRET` | Ya | Rahasia webhook mode mock dan header cron (dibuat otomatis) |
| `PAYMENT_PROVIDER` | Ya | `mock` (demo) atau `midtrans` |
| `MIDTRANS_SERVER_KEY`, `MIDTRANS_IS_PRODUCTION` | Bila Midtrans | Server key dan `true`/`false` untuk sandbox |
| `S3_BUCKET`, `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Untuk foto | Bisa juga nama `AWS_*` bawaan Neon (`AWS_ENDPOINT_URL_S3`, dst.) |
| `S3_PUBLIC_URL` | Opsional | Alamat publik bucket; kosong = URL bertanda tangan |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Untuk push | Hasil `npm run vapid`; subject = `mailto:` email |
| `TICKET_SECRET` | Opsional | Kunci tanda tangan QR tiket; kosong = memakai `JWT_SECRET` |
| `ALLOW_NATIVE_APPS` | Opsional | `false` untuk menolak aplikasi native (default diizinkan) |
| `PG_POOL_MAX` | Opsional | Batas koneksi database |

### Variabel frontend (Vercel / GitHub Variables)

| Variabel | Isi |
| --- | --- |
| `VITE_API_URL` | Alamat API, misal `https://futsalyuk-api.onrender.com` |
| `VITE_SITE_URL` | Alamat frontend, untuk gambar pratinjau link dan unduhan PDF dari aplikasi native |
| `VITE_DEMO` | `false` untuk menyembunyikan tombol akun demo di halaman login |

### Tugas terjadwal (cron-job.org, Asia/Jakarta)

| Tugas | Permintaan | Jadwal | Header |
| --- | --- | --- | --- |
| Menjaga API tetap bangun | `GET /health` | `*/10 6-23 * * *` | – |
| Melepas slot yang tidak dibayar dan menghapus KTP yang sudah 30 hari | `POST /jobs/cleanup` | `*/10 6-23 * * *` | `x-cron-secret` |
| Pengingat main, ajakan ulasan, pengingat tutup kas dan paket, pencairan mingguan (Senin) | `POST /jobs/reminder` | `*/15 6-22 * * *` | `x-cron-secret` |

Render versi gratis tidur setelah 15 menit tanpa trafik, jadi cron dibatasi pada jam operasional untuk menghemat kuota. Pelepasan slot juga terjadi otomatis setiap kali jadwal dibaca, sehingga cron yang terlambat tidak menyebabkan jadwal ganda.

### Build aplikasi native (GitHub Actions)

| Job | Hasil | Catatan |
| --- | --- | --- |
| `web` | Build web untuk native | Memakai `VITE_API_URL` dari Variables |
| `android` | APK debug; APK rilis bertanda tangan bila secret keystore diisi | Secret: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`; izin kamera ditambahkan otomatis |
| `ios` | IPA tanpa tanda tangan + build simulator | Perlu akun Apple Developer untuk dipasang di iPhone sungguhan |
| `desktop` | Installer Windows, macOS, Linux | Electron dengan protokol `app://futsalyuk` |
| `release` | Rilis GitHub berisi semua berkas | Hanya saat push tag `v*` |

## 9. Pengujian

Setiap fitur diuji dengan skrip uji API (black-box, memanggil endpoint sungguhan) di atas database baru berisi data demo, lalu dengan uji browser otomatis (Playwright, Chrome) di ukuran HP 390 × 844 dan laptop 1280 × 860. Skrip uji API disimpan di `server/tests/`.

### Uji API per fitur

| Kelompok uji | Kasus | Contoh skenario yang diperiksa | Hasil |
| --- | --- | --- | --- |
| Booking, pembayaran, refund (dasar) | 34 | Booking 1–6 jam, tolak jam bentrok (409), hold 10 menit kedaluwarsa, refund penuh/50%, peran salah ditolak | Lulus saat fitur dibuat |
| Midtrans QRIS dan penyimpanan foto | 18 | Tanda tangan webhook salah ditolak, nominal salah, webhook ganda, unggah foto + URL bertanda tangan | Lulus |
| Detail venue dan ulasan | 23 | Rating rata-rata, ulasan hanya setelah main, satu ulasan per booking, sembunyikan oleh admin | Lulus |
| Foto per lapangan | 9 | Batas 6 foto, hanya pemilik venue, hapus foto | Lulus |
| Scan tiket dan check-in | 26 | QR palsu ditolak, tiket venue lain 404, check-in dua kali 409, terima sisa DP, batal check-in | Lulus |
| Kas kasir dan tutup kas | 33 | Uang kurang ditolak, kembalian, bayar nanti, refund dari kasir, selisih wajib catatan, kas terkunci | Lulus |
| Notifikasi dan Web Push | 20 | Tidak ada notifikasi ganda, pengingat cron sekali saja, tidak bisa membaca notifikasi orang lain | Lulus |
| Promo, profil, edit venue | 48 | Kuota (hold ikut dihitung), batas per pemain, khusus booking pertama, kode venue lain ditolak, ganti kata sandi | 47 lulus, 1 gagal karena asumsi skrip (bukan cacat aplikasi) |
| Tarif per lapangan dan per jam | 23 | Aturan bentrok ditolak, booking melintasi tarif malam, walk-in pakai tarif, booking lama tidak berubah | Lulus |
| Perizinan mitra | 64 | Ajukan saat belum lengkap ditolak, berkas palsu ditolak, tautan kedaluwarsa/tanda tangan salah 403, dokumen terkunci saat ditinjau, setuju diblok sebelum dokumen diterima, perbaikan, lencana, ganti rekening, bekukan, hapus KTP otomatis, rekening tidak bocor di API publik | Lulus |
| Saldo dan penarikan dana | 31 | Saldo = bagian online yang lewat H+1, walk-in tidak masuk, minimal & maksimal tarik, satu permintaan aktif, biaya Gratis vs Pro, tolak mengembalikan saldo, wajib nomor referensi, rekening belum terverifikasi dan venue beku ditahan, refund memotong saldo, pencairan mingguan | Lulus |
| Paket Gratis/Pro | 38 | Fitur terkunci 402, webhook nominal salah, perpanjangan dihitung dari tanggal akhir, tarif kembali ke dasar saat Pro habis | Lulus |

### Uji browser (end-to-end)

- Alur pemain: cari venue → pilih jam promo → kode promo ditolak lalu diterima → bayar → tiket → profil.
- Alur kasir: scan QR dari kamera simulasi → terima sisa DP → check-in → batal check-in; walk-in tunai dengan kembalian; tutup kas dengan selisih.
- Alur perizinan: admin melihat KTP, menolak foto rekening dengan alasan siap pakai, minta perbaikan → mitra mengunggah ulang dan mengirim perbaikan → admin menyetujui → lencana tampil di aplikasi pemain.
- Alur mitra Gratis → beli Pro 12 bulan → fitur Scan terbuka; admin melihat pendapatan langganan.
- Tampilan: mode HP/desktop, navigasi bawah, tombol Back dua kali (PWA terpasang), landing page tanpa geser samping, panduan per peran.
- Semua alur di atas berjalan tanpa error JavaScript di halaman.

### Catatan regresi

Sebagian kasus di skrip lama mengasumsikan harga penuh dan 2 lapangan di venue contoh. Setelah promo jam sepi dan lapangan ketiga ditambahkan ke data demo, kasus itu gagal karena nilai yang diharapkan berubah, bukan karena cacat. Skrip tersebut perlu diperbarui sebelum dipakai sebagai uji regresi otomatis. Skrip notifikasi juga bergantung pada jam: kasus "booking dalam 2 jam" hanya bisa lulus saat venue buka.

### Belum diuji

- Build APK, IPA, dan installer desktop di perangkat sungguhan (baru di-build lewat GitHub Actions; aplikasi Linux sudah dicoba dan halaman login tampil).
- Pengiriman Web Push sungguhan ke Chrome, Android, dan iPhone (lingkungan uji tidak bisa menjangkau server push browser).
- Pembayaran QRIS Midtrans dengan uang sungguhan (diuji dengan server Midtrans tiruan dan mode sandbox).

## 10. Batasan dan rencana pengembangan

Versi ini sudah lengkap untuk satu kota dengan puluhan venue; batasan terbesarnya ada pada penyaluran dana ke mitra dan akun staf.

| Batasan saat ini | Dampak | Rencana |
| --- | --- | --- |
| Dana booking masuk ke akun Midtrans platform; pencairan ke mitra sudah tercatat di aplikasi tetapi transfernya dilakukan admin lewat bank | Admin perlu mentransfer manual setiap Senin dan untuk permintaan manual | Hubungkan ke layanan payout penyedia pembayaran (misal Midtrans Iris) supaya tombol "Sudah ditransfer" diganti transfer otomatis |
| Kasir memakai akun mitra yang sama; laporan per kasir dari nama “Kasir jaga” | Kasir bisa membuka menu tarif dan paket | Akun staf dengan peran kasir: hanya Scan, Jadwal, walk-in, dan Rekap kas |
| Push hanya lewat Web Push | APK dan iOS native hanya punya lonceng di dalam aplikasi | Firebase Cloud Messaging (Android) dan APNs (iOS) |
| Belum ada lupa kata sandi mandiri | Pengguna harus menghubungi admin | Atur ulang lewat kode OTP email atau WhatsApp |
| Render versi gratis tidur saat sepi | Permintaan pertama bisa lambat sekitar 1 menit | Paket berbayar Render atau VPS sendiri (sudah didukung) |
| Skrip uji dijalankan manual | Regresi bisa terlewat | Jalankan uji API di GitHub Actions setiap push, perbarui asumsi skrip lama |
| Satu harga per jam per lapangan | Belum ada paket member atau langganan pemain | Paket member bulanan (jadwal rutin mingguan) dan turnamen |

Pengembangan lain yang bernilai bisnis: notifikasi WhatsApp untuk pengingat main, iklan atau posisi unggulan di pencarian, dan laporan bulanan otomatis untuk mitra (PDF dikirim tiap awal bulan).
