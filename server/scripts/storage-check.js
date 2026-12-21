import 'dotenv/config';
import { checkStorage } from '../src/lib/storage.js';

try {
  const r = await checkStorage();
  console.log('Object storage siap:', r);
} catch (err) {
  console.error('Object storage belum siap:', err.message || err);
  process.exit(1);
}
