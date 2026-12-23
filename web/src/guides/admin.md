# Panduan Admin FutsalYuk

Panduan ini untuk **SuperAdmin** (pengelola platform FutsalYuk): memverifikasi mitra, memantau transaksi, menangani sengketa, mengelola promo platform dan langganan, serta pengaturan pendapatan.

## 1. Menu admin

Di HP, bar bawah berisi **Ringkasan**, **Verifikasi**, **Transaksi**, **Sengketa**, dan **Lainnya** (Moderasi ulasan, Langganan mitra, Promo platform, Pengaturan, Profil akun, Panduan, Keluar). Di laptop, semua menu ada di sidebar kiri.

## 2. Ringkasan platform

![Ringkasan platform](/panduan/img/a_ringkasan.jpg)

- **Mitra aktif** dan jumlah yang menunggu verifikasi.
- **Booking aktif**: dipisah lewat aplikasi dan walk-in.
- **GMV aplikasi**: total harga sewa dari booking lewat aplikasi (transaksi yang melewati platform).
- **Transaksi walk-in**: dicatat kasir mitra, uangnya langsung ke mitra.
- **Langganan Pro mitra**: pendapatan berulang dari paket Pro.
- **Pendapatan dari transaksi**: biaya layanan per booking dikurangi subsidi promo platform, beserta **take rate** (pendapatan ÷ GMV aplikasi).
- **Booking per venue** dan daftar hal yang **Perlu tindakan**.

## 3. Verifikasi mitra

Buka **Verifikasi**. Untuk setiap venue berstatus **Menunggu**:

- **Setujui**: venue tampil di aplikasi pemain.
- **Minta dokumen**: tulis dokumen yang dibutuhkan (KTP, izin usaha, rekening). Mitra melihat catatan ini.
- **Tolak**: venue tidak tampil.

![Verifikasi mitra](/panduan/img/a_verifikasi.jpg)

Mitra mendapat notifikasi setiap status berubah. Admin juga mendapat notifikasi saat ada mitra baru atau mitra mengubah nama/daerah venue.

## 4. Transaksi

Menu **Transaksi** menampilkan booking terbaru di semua venue beserta kode, pemain, jadwal, status, dan jumlah yang diterima. Gunakan untuk menelusuri keluhan pemain atau mitra.

## 5. Sengketa dan refund

Buka **Sengketa** untuk klaim pemain (misal lampu mati, pembayaran ganda, atau pembayaran terlambat setelah slot terisi):

- **Setujui refund penuh**: dana dikembalikan ke pemain.
- **Tolak klaim**: sertakan alasan yang jelas.

![Sengketa dan refund](/panduan/img/a_sengketa.jpg)

## 6. Moderasi ulasan

**Lainnya → Moderasi ulasan**: tekan **Sembunyikan** untuk ulasan yang melanggar (kata kasar, spam, data pribadi). Tekan **Tampilkan** untuk mengembalikannya. Ulasan tersembunyi tidak dihitung dalam rating.

## 7. Promo platform

**Lainnya → Promo platform**: promo yang potongannya **ditanggung FutsalYuk** dari biaya layanan, sehingga mitra tetap menerima harga penuh. Contoh: kode **MAINPERTAMA** khusus booking pertama. Pengaturannya sama dengan promo mitra (persen/nominal, hari, jam, periode, kuota, batas per pemain). Subsidi promo platform mengurangi pendapatan di Ringkasan.

## 8. Langganan mitra

**Lainnya → Langganan mitra**:

- Pendapatan langganan total dan bulan ini.
- Jumlah mitra **Pro**, **Uji coba**, dan **Gratis**.
- Status paket dan tanggal berakhir setiap venue.
- **Perpanjang manual**: untuk mitra yang membayar lewat transfer langsung atau mendapat bonus. Isi durasi, nominal (0 untuk bonus), dan catatan.
- Riwayat semua tagihan.

![Langganan mitra](/panduan/img/a_langganan.jpg)

## 9. Pengaturan

**Lainnya → Pengaturan**:

- **Biaya per booking** lewat aplikasi (dibayar pemain).
- **Harga paket Pro per bulan**. Paket 3 bulan otomatis hemat 10%, 12 bulan bayar 10 bulan.

![Pengaturan platform](/panduan/img/a_pengaturan.jpg)

Perubahan berlaku untuk booking/tagihan berikutnya.

## 10. Tugas rutin yang disarankan

- **Harian**: cek **Perlu tindakan** di Ringkasan (verifikasi dan sengketa terbuka).
- **Mingguan**: tinjau ulasan baru, promo yang berjalan, dan mitra yang uji cobanya hampir habis.
- **Bulanan**: catat GMV, take rate, dan pendapatan langganan untuk laporan.

> **Keamanan:** jangan membagikan akun admin. Kunci rahasia server (Midtrans, JWT, VAPID, CRON) hanya disimpan di pengaturan server, tidak pernah di aplikasi atau repositori.
