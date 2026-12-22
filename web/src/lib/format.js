export const rp = (n) => 'Rp' + Math.round(Number(n) || 0).toLocaleString('id-ID');

const DOW = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/** Tanggal hari ini di WIB sebagai 'YYYY-MM-DD'. */
export function todayWib() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

export function addDays(date, n) {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function dateParts(date) {
  const d = new Date(date + 'T00:00:00Z');
  return { dow: DOW[d.getUTCDay()], day: d.getUTCDate(), mon: MON[d.getUTCMonth()] };
}

export const dLabel = (date) => {
  const p = dateParts(date);
  return `${p.dow}, ${p.day} ${p.mon}`;
};

/** "16.00–18.00 (2 jam)" */
export const timeRange = (b) => {
  const s = `${b.start_hour}.00–${b.start_hour + b.duration}.00`;
  return b.duration > 1 ? `${s} (${b.duration} jam)` : s;
};

export const dueNow = (b) => (b.pay_type === 'dp' ? Math.round(b.total / 2) : b.total);

/** "Lapangan 1" tetap, "A" jadi "Lapangan A". */
export const courtLabel = (n) => (/^lap/i.test(String(n || "")) ? n : `Lapangan ${n}`);
