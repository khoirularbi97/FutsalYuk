# Uji API FutsalYuk

Skrip uji black-box: memanggil endpoint API sungguhan dan mencetak `PASS`/`FAIL` per kasus, lalu `SEMUA LULUS` atau jumlah yang gagal.

## Menjalankan

Setiap skrip mengubah data, jadi jalankan **satu skrip di atas database baru** berisi data demo. Jangan pernah memakai database produksi.

```bash
cd server
# 1. database kosong (contoh: Postgres lokal atau branch Neon khusus uji)
export DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/futsalyuk_test
export JWT_SECRET=test CRON_SECRET=cron WEBHOOK_SECRET=wh PAYMENT_PROVIDER=mock PORT=3100
npm run migrate && npm run seed
# 2. jalankan API
node src/index.js &
# 3. jalankan satu skrip
node tests/05-scan-checkin.mjs
```

`API_URL` bisa diisi kalau API tidak berjalan di `http://127.0.0.1:3100`.

`02-midtrans-storage.mjs` butuh server tiruan Midtrans dan S3: jalankan `npm i --no-save s3rver` sekali, lalu `node tests/fakes.mjs` (port 4100 dan 4569), lalu API dengan `PAYMENT_PROVIDER=midtrans MIDTRANS_SERVER_KEY=SB-test MIDTRANS_BASE_URL=http://127.0.0.1:4100` serta `S3_ENDPOINT=http://127.0.0.1:4569 S3_BUCKET=futsalyuk-photos S3_ACCESS_KEY_ID=S3RVER S3_SECRET_ACCESS_KEY=S3RVER S3_REGION=us-east-1`.

## Daftar skrip

| Skrip | Fitur |
| --- | --- |
| `01-booking-dasar.mjs` | Booking, hold, jadwal bentrok, pembayaran mock, refund, hak akses |
| `02-midtrans-storage.mjs` | Webhook Midtrans (tanda tangan, nominal, idempoten), unggah foto |
| `03-detail-venue-ulasan.mjs` | Detail venue, fasilitas, rating, ulasan, moderasi |
| `04-foto-lapangan.mjs` | Foto per lapangan (batas 6, hak pemilik) |
| `05-scan-checkin.mjs` | QR bertanda tangan, check-in sekali, sisa DP |
| `06-kas-kasir.mjs` | Pembayaran di kasir, kembalian, refund kasir, tutup kas |
| `07-notifikasi.mjs` | Notifikasi, pengingat cron, Web Push (isi `VAPID_*` untuk bagian push) |
| `08-promo-profil.mjs` | Promo, kuota, profil akun, ganti kata sandi, edit venue |
| `09-tarif.mjs` | Harga per lapangan, aturan hari/jam |
| `10-paket-pro.mjs` | Paket Gratis/Pro, webhook langganan, pembatasan fitur |
| `12-saldo-penarikan.mjs` | Saldo mitra, tarik dana manual/mingguan, biaya Gratis/Pro, proses admin |
| `13-tagihan-pro.mjs` | Tagihan Pro: buka lagi QRIS, tidak dobel, batal hanya yang belum dibayar |
| `11-perizinan.mjs` | Dokumen mitra, rekening, ajukan/perbaikan/setuju/tolak/bekukan, lencana, hapus KTP otomatis |

`_izin.mjs` adalah bantuan (bukan skrip uji) untuk membawa venue baru melewati alur perizinan sampai disetujui.

## Catatan

Skrip `07` bergantung pada jam (kasus "booking dalam 2 jam" hanya lulus saat venue buka). Skrip `01` dan sebagian kecil skrip lain ditulis sebelum promo jam sepi dan lapangan ketiga ditambahkan ke data demo, sehingga beberapa kasus mengharapkan harga penuh atau 2 lapangan. Kegagalan itu karena asumsi skrip, bukan cacat aplikasi; perbarui nilai yang diharapkan sebelum dipakai sebagai uji regresi otomatis.
