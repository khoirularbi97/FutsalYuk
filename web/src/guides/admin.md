# Panduan Admin FutsalYuk

Panduan ini untuk **SuperAdmin** (pengelola platform FutsalYuk): memverifikasi mitra, memantau transaksi, menangani sengketa, mengelola promo platform dan langganan, serta pengaturan pendapatan.

## 1. Menu admin

Di HP, bar bawah berisi **Ringkasan**, **Verifikasi**, **Transaksi**, **Sengketa**, dan **Lainnya** (Moderasi ulasan, Pencairan dana, Langganan mitra, Promo platform, Pengaturan, Profil akun, Panduan, Keluar). Di laptop, semua menu ada di sidebar kiri.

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

Buka **Verifikasi**. Antrean dibagi menjadi tab **Perlu ditinjau** (pengajuan baru dan dokumen tambahan dari venue aktif), **Menunggu mitra** (draf dan perlu perbaikan), **Aktif**, serta **Beku & ditolak**. Pengajuan yang menunggu lebih dari **2×24 jam** ditandai merah.

Tekan **Tinjau** untuk membuka detail venue:

1. Tekan **Lihat** pada setiap dokumen. Tautan berkas hanya berlaku 5 menit, dan setiap pembukaan tercatat di riwayat.
2. Cocokkan foto buku tabungan dengan **data rekening** yang tertera (nomor lengkap hanya terlihat oleh admin).
3. Tekan **Terima**, atau **Tolak** dengan alasan; pilih alasan siap pakai (misal "Foto buram atau tidak terbaca") atau tulis sendiri.
4. Ambil keputusan:
   - **Setujui**: hanya aktif bila KTP dan foto rekening sudah diterima. Venue langsung tampil di aplikasi pemain.
   - **Minta perbaikan**: alasan dokumen yang ditolak otomatis dikirim ke mitra.
   - **Tolak**: wajib dengan alasan dan bersifat final.

![Verifikasi mitra](/panduan/img/a_verifikasi.jpg)

Setelah venue aktif:

- **Lencana Terverifikasi** muncul otomatis saat NIB dan bukti hak tempat diterima.
- Bila mitra **mengganti rekening**, rekening masuk antrean lagi; tahan pencairan ke rekening baru sampai foto buku tabungannya diterima.
- **Bekukan** (wajib alasan) menyembunyikan venue dari pemain; booking yang sudah dibayar tetap berlaku. **Aktifkan kembali** untuk membuka lagi.

Semua keputusan tercatat di **Riwayat keputusan** (siapa, kapan, alasannya). Foto KTP dihapus otomatis oleh sistem 30 hari setelah keputusan.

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

## 8. Pencairan dana mitra

Buka **Pencairan dana**. Tab **Perlu ditransfer** berisi permintaan tarik manual dan pencairan mingguan (dibuat otomatis setiap Senin pukul 08.00).

1. Transfer jumlah di kolom **Transfer** ke rekening tujuan lewat bank. Nomor rekening lengkap hanya terlihat di sini.
2. Tekan **Sudah ditransfer** dan isi **nomor referensi** dari bank. Mitra langsung mendapat notifikasi.
3. Kalau ada masalah (misalnya nama rekening tidak cocok), tekan **Tolak** dan tulis alasannya; saldo mitra dikembalikan.

Peringatan kuning muncul bila mitra mengganti rekening setelah mengajukan; cek dulu sebelum mentransfer. Kartu **Pendapatan biaya tarik** menjumlahkan biaya dari mitra paket Gratis. Biaya dan nominal minimal diatur di **Pengaturan**.

## 9. Langganan mitra

**Lainnya → Langganan mitra**:

- Pendapatan langganan total dan bulan ini.
- Jumlah mitra **Pro**, **Uji coba**, dan **Gratis**.
- Status paket dan tanggal berakhir setiap venue.
- **Perpanjang manual**: untuk mitra yang membayar lewat transfer langsung atau mendapat bonus. Isi durasi, nominal (0 untuk bonus), dan catatan.
- Riwayat semua tagihan.

![Langganan mitra](/panduan/img/a_langganan.jpg)

## 10. Pengaturan

**Lainnya → Pengaturan**:

- **Biaya per booking** lewat aplikasi (dibayar pemain).
- **Harga paket Pro per bulan**. Paket 3 bulan otomatis hemat 10%, 12 bulan bayar 10 bulan.

![Pengaturan platform](/panduan/img/a_pengaturan.jpg)

Perubahan berlaku untuk booking/tagihan berikutnya.

## 11. Tugas rutin yang disarankan

- **Harian**: cek **Perlu tindakan** di Ringkasan (verifikasi dan sengketa terbuka) dan tab **Perlu ditransfer** di Pencairan dana.
- **Senin**: transfer semua pencairan mingguan.
- **Mingguan**: tinjau ulasan baru, promo yang berjalan, dan mitra yang uji cobanya hampir habis.
- **Bulanan**: catat GMV, take rate, dan pendapatan langganan untuk laporan.

> **Keamanan:** jangan membagikan akun admin. Kunci rahasia server (Midtrans, JWT, VAPID, CRON) hanya disimpan di pengaturan server, tidak pernah di aplikasi atau repositori.
