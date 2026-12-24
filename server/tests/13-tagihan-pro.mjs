// Tagihan Pro: buka lagi QRIS tagihan yang belum dibayar, tidak dobel, batal hanya yang belum dibayar.
const B=(process.env.API_URL || 'http://127.0.0.1:3100'); let f=0; const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c)f++;};
const call=async(m,p,b,t)=>{const r=await fetch(B+p,{method:m,headers:{'content-type':'application/json',...(t?{authorization:'Bearer '+t}:{})},body:b&&JSON.stringify(b)});return {s:r.status,j:await r.json().catch(()=>null)};};
const M=(await call('POST','/auth/login',{login:'mitra@futsalyuk.id',password:'demo1234'})).j.token;
const a=await call('POST','/mitra/plan/checkout',{months:3},M);
ok(a.s===201 && a.j.payment.qr_string,'tagihan baru dengan QRIS');
const b=await call('POST','/mitra/plan/checkout',{months:3},M);
ok(b.j.invoice.id===a.j.invoice.id && b.j.reused,'paket sama → tagihan lama dibuka lagi (tidak dobel)');
const g=await call('GET',`/mitra/plan/invoices/${a.j.invoice.id}`,null,M);
ok(g.j.payment?.qr_string===a.j.payment.qr_string,'riwayat: QRIS tagihan bisa dibuka lagi');
const c=await call('POST','/mitra/plan/checkout',{months:1},M);
ok(c.j.invoice.id!==a.j.invoice.id,'paket lain → tagihan baru');
ok((await call('GET',`/mitra/plan/invoices/${a.j.invoice.id}`,null,M)).j.invoice.status==='cancelled','tagihan lama otomatis dibatalkan');
ok((await call('POST',`/mitra/plan/invoices/${c.j.invoice.id}/cancel`,{},M)).s===200,'batalkan tagihan');
ok((await call('GET',`/mitra/plan/invoices/${c.j.invoice.id}`,null,M)).j.payment===null,'tagihan batal tidak bisa dibayar');
const d=await call('POST','/mitra/plan/checkout',{months:1},M);
await call('POST',`/mitra/plan/invoices/${d.j.invoice.id}/simulate`,null,M);
ok((await call('POST',`/mitra/plan/invoices/${d.j.invoice.id}/cancel`,{},M)).s===409,'tagihan lunas tidak bisa dibatalkan');
console.log(f?f+' GAGAL':'SEMUA LULUS');
