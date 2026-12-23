import pg from 'pg';
const db=new pg.Client(process.env.DATABASE_URL);await db.connect();
const B=(process.env.API_URL || 'http://127.0.0.1:3100');
const j=async(m,p,b,t)=>{const r=await fetch(B+p,{method:m,headers:{'content-type':'application/json',authorization:'Bearer '+t},body:b?JSON.stringify(b):undefined});return {s:r.status,j:await r.json()}};
const P=(await j('POST','/auth/login',{login:'arbi@futsalyuk.id',password:'demo1234'})).j.token;
const M=(await j('POST','/auth/login',{login:'mitra@futsalyuk.id',password:'demo1234'})).j.token;
const {rows:[b]}=await db.query('select * from bookings where id=96');
await db.query("update bookings set hold_expires_at=now()-interval '1 minute' where id=96");
await j('GET','/venues');
console.log('status after expire:',(await db.query('select status from bookings where id=96')).rows[0].status);
// someone else (walk-in) takes the slot
const w=await j('POST','/mitra/bookings',{court_id:b.court_id,date:b.play_date,start_hour:b.start_hour,duration:1,name:'Ambil'},M);
console.log('walkin takes freed slot:',w.s);
const late=await j('POST','/bookings/96/simulate-payment',null,P);
console.log('late payment:',late.s,late.j.error);
console.log('payment row:',(await db.query("select status from payments where booking_id=96")).rows);
await db.end();
