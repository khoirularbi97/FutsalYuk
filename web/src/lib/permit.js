/** Label & warna status perizinan (dipakai halaman mitra dan admin). */
export const VENUE_STATUS = {
  draf:      ['c-mute', 'Draf'],
  pending:   ['c-hold', 'Sedang ditinjau'],
  diminta:   ['c-dp', 'Perlu perbaikan'],
  aktif:     ['c-ok', 'Aktif'],
  ditolak:   ['c-no', 'Ditolak'],
  dibekukan: ['c-no', 'Dibekukan'],
};
export const DOC_STATUS = {
  menunggu: ['c-hold', 'Menunggu diperiksa'],
  diterima: ['c-ok', 'Diterima'],
  ditolak:  ['c-no', 'Perlu perbaikan'],
};
export const ACTION_LABEL = {
  dibuat: 'Venue didaftarkan', unggah: 'Mengunggah', unggah_ulang: 'Mengunggah ulang', isi_rekening: 'Mengisi rekening',
  ganti_rekening: 'Mengganti rekening', ubah_data: 'Mengubah nama/daerah', diajukan: 'Mengajukan verifikasi',
  diajukan_ulang: 'Mengirim perbaikan', dokumen_diterima: 'Dokumen diterima', dokumen_ditolak: 'Dokumen ditolak',
  approve: 'Disetujui', 'request-fix': 'Diminta perbaikan', 'request-docs': 'Diminta perbaikan', reject: 'Ditolak',
  suspend: 'Dibekukan', unsuspend: 'Diaktifkan kembali', lihat_dokumen: 'Admin membuka', berkas_dihapus: 'Privasi',
};
/** Alasan siap pakai saat menolak dokumen. */
export const REASONS = [
  'Foto buram atau tidak terbaca',
  'Sebagian dokumen terpotong',
  'Nama tidak sama dengan pemilik akun / rekening',
  'Dokumen sudah tidak berlaku',
  'Bukan dokumen yang diminta',
];
export const BANKS = ['BCA', 'BRI', 'BNI', 'Mandiri', 'BSI', 'CIMB Niaga', 'Permata', 'Danamon', 'BTN', 'Bank Jago', 'SeaBank', 'Bank DKI', 'bank bjb'];
export const ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf';
export const MAX_MB = 4;
export const waitHours = (iso) => (iso ? Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 3600_000)) : null);
export const waitLabel = (h) => (h == null ? '—' : h < 1 ? 'baru saja' : h < 48 ? `${h} jam` : `${Math.floor(h / 24)} hari`);
export const when = (iso) => new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' });
