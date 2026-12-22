// Buat pasangan kunci VAPID untuk Web Push. Salin hasilnya ke env Render (jangan di-commit).
import webpush from 'web-push';
const k = webpush.generateVAPIDKeys();
console.log('Tambahkan ke environment backend (Render / .env):\n');
console.log(`VAPID_PUBLIC_KEY=${k.publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${k.privateKey}`);
console.log('VAPID_SUBJECT=mailto:emailkamu@domain.com');
