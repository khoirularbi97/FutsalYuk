/**
 * Pengiriman notifikasi (WhatsApp Business API / FCM).
 * Versi ini hanya mencatat ke log. Sambungkan ke penyedia asli di sini
 * tanpa mengubah route lain.
 */
export async function notify({ to, channel = 'whatsapp', message }) {
  console.log(`[notify:${channel}] -> ${to || '(tanpa nomor)'}: ${message}`);
  return { sent: false, simulated: true };
}
