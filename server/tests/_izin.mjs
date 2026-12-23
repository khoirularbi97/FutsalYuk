// Bantuan uji: bawa venue melewati alur perizinan sampai disetujui.
import { readFile } from 'node:fs/promises';
const B = (process.env.API_URL || 'http://127.0.0.1:3100');
const jpg = await readFile(new URL('../scripts/demo-docs/ktp.jpg', import.meta.url));
const req = async (method, path, token, body, type) => {
  const r = await fetch(B + path, { method, headers: { 'content-type': type || 'application/json', authorization: 'Bearer ' + token }, body: type ? body : body && JSON.stringify(body) });
  return r.json().catch(() => null);
};
/** mitraToken boleh null bila venue sudah diajukan (status pending). */
export async function approveVenue(adminToken, venueId, mitraToken = null) {
  if (mitraToken) {
    for (const k of ['ktp', 'bank']) await req('POST', `/mitra/verification/docs/${k}`, mitraToken, jpg, 'image/jpeg');
    await req('PUT', '/mitra/verification/bank', mitraToken, { bank_name: 'BCA', account_name: 'Pemilik Uji', account_no: '1234567890' });
    await req('PATCH', '/mitra/venue', mitraToken, { lat: -6.26, lng: 107.15 });
    await req('POST', '/mitra/verification/submit', mitraToken, {});
  }
  const pm = await req('GET', `/admin/venues/${venueId}/permit`, adminToken);
  for (const k of pm.kinds) if (k.doc && k.doc.status !== 'diterima') await req('POST', `/admin/documents/${k.doc.id}/review`, adminToken, { status: 'diterima' });
  return req('POST', `/admin/venues/${venueId}/approve`, adminToken, {});
}
