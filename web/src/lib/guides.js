import pemain from '../guides/pemain.md?raw';
import mitra from '../guides/mitra.md?raw';
import kasir from '../guides/kasir.md?raw';
import admin from '../guides/admin.md?raw';

/** Panduan per peran. PDF dibuat dari isi yang sama (lihat scripts/build_guides.py). */
export const GUIDES = {
  pemain: { md: pemain, label: 'Pemain', desc: 'Cari lapangan, booking, bayar QRIS, tiket, batal & ulasan.' },
  mitra: { md: mitra, label: 'Mitra', desc: 'Venue, tarif, jadwal & walk-in, scan, rekap kas, promo, paket Pro.' },
  kasir: { md: kasir, label: 'Kasir', desc: 'Alur jaga harian: scan tiket, walk-in, terima bayar, tutup kas.' },
  admin: { md: admin, label: 'Admin', desc: 'Verifikasi, transaksi, sengketa, ulasan, promo, langganan, pengaturan.' },
};

/** Panduan yang terlihat oleh tiap peran. */
export const GUIDES_FOR = { pemain: ['pemain'], mitra: ['mitra', 'kasir'], admin: ['admin', 'mitra', 'kasir', 'pemain'] };

const SITE = (import.meta.env.VITE_SITE_URL || '').replace(/\/$/, '');
const native = () => Boolean(window.Capacitor?.isNativePlatform?.() || /Electron/.test(navigator.userAgent));
/** Di aplikasi native, file PDF dibuka dari situs web supaya bisa diunduh lewat browser. */
export const pdfUrl = (key) => `${native() && SITE ? SITE : ''}/panduan/panduan-${key}.pdf`;
export const printUrl = (key) => `${native() && SITE ? SITE : ''}/panduan/${key}`;
