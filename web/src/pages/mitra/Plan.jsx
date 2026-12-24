import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { api } from '../../lib/api.js';
import { rp } from '../../lib/format.js';
import { refreshPlan } from '../../lib/plan.js';
import { Loadable, Modal, useLoad, useToast } from '../../components/ui.jsx';

const STATUS = { pro: ['Pro aktif', 'c-ok'], trial: ['Uji coba Pro', 'c-lime'], free: ['Gratis', 'c-mute'] };
const INV = { paid: ['Lunas', 'c-ok'], pending: ['Menunggu bayar', 'c-dp'], cancelled: ['Dibatalkan', 'c-mute'], expired: ['Kedaluwarsa', 'c-mute'] };
const tgl = (d) => new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));

export default function MitraPlan() {
  const state = useLoad(() => api('/mitra/plan'), []);
  const [pkg, setPkg] = useState(3);
  const [pay, setPay] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  async function checkout() {
    setBusy(true); setErr('');
    try { setPay(await api('/mitra/plan/checkout', { method: 'POST', body: { months: pkg } })); }
    catch (x) { setErr(x.message); }
    finally { setBusy(false); }
  }
  async function reopen(inv) {
    try {
      const r = await api(`/mitra/plan/invoices/${inv.id}`);
      if (r.invoice.status === 'paid') { done(r.invoice.period_to); return; }
      if (!r.payment) { toast(r.invoice.status === 'expired' ? 'Tagihan sudah kedaluwarsa. Buat tagihan baru.' : 'Tagihan ini sudah tidak menunggu pembayaran.'); state.reload(); return; }
      setPay({ invoice: r.invoice, payment: r.payment });
    } catch (x) { toast(x.message); }
  }
  function done(until) {
    setPay(null);
    toast(`Paket Pro aktif sampai ${tgl(until)}. Terima kasih!`);
    state.reload(); refreshPlan();
  }

  return (
    <>
      <div className="dhead"><div><h1>Paket mitra</h1><span className="mute" style={{ fontSize: 13 }}>Gabung gratis. Upgrade ke Pro untuk alat kasir dan strategi harga.</span></div></div>
      <Loadable state={state}>{(d) => {
        const [label, chip] = STATUS[d.status];
        const waiting = d.invoices.find((i) => i.status === 'pending' && new Date(i.expires_at) > new Date());
        return (
          <>
            {waiting && (
              <button type="button" className="paywarn" onClick={() => reopen(waiting)} style={{ width: '100%', textAlign: 'left', font: 'inherit', cursor: 'pointer' }}>
                <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <b style={{ fontSize: 14 }}>Tagihan Pro {waiting.months} bulan belum dibayar</b>
                  <span className="small" style={{ color: '#FDE68A' }}>{waiting.code} · {rp(waiting.amount)} · berlaku s.d. {new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).format(new Date(waiting.expires_at))}</span>
                </span>
                <span className="btn pri sm">Bayar</span>
              </button>
            )}
            <div className={`panel glass planhead ${d.status}`}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span className={`chip ${chip}`}>{label}</span>
                {d.pro ? <b style={{ fontSize: 18 }}>berlaku sampai {tgl(d.plan_until)} · sisa {d.days_left} hari</b> : <b style={{ fontSize: 18 }}>Fitur Pro sedang terkunci</b>}
              </div>
              <span className="small" style={{ color: '#DCE7FF' }}>
                {d.status === 'trial' && 'Venue baru mendapat uji coba Pro 30 hari. Setelah habis, venue tetap tampil dan bisa menerima booking online (paket Gratis).'}
                {d.status === 'free' && 'Booking online tetap jalan. Promo venue dan aturan tarif yang sudah kamu buat dijeda, dan aktif lagi begitu Pro diperpanjang.'}
                {d.status === 'pro' && 'Perpanjangan ditambahkan setelah tanggal berakhir, jadi tidak ada hari yang hilang.'}
              </span>
            </div>

            <div className="plancols">
              <div className="panel glass plancard">
                <b style={{ fontSize: 18 }}>Gratis</b>
                <div className="pprice">Rp0<span>/bulan</span></div>
                <ul className="prolist">{d.free_features.map((f) => <li key={f}>{f}</li>)}</ul>
                <span className="mute small">Biaya layanan per booking dibayar pemain, bukan mitra.</span>
              </div>
              <div className="panel glass plancard pro">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><b style={{ fontSize: 18 }}>Pro</b><span className="probadge">PALING LENGKAP</span></div>
                <div className="pprice">{rp(d.price_month)}<span>/bulan</span></div>
                <span className="small" style={{ color: '#DCE7FF' }}>Semua fitur Gratis, ditambah:</span>
                <ul className="prolist">{d.pro_features.map((f) => <li key={f}>{f}</li>)}</ul>
                <div className="pkgs" role="radiogroup" aria-label="Durasi langganan">
                  {d.packages.map((p) => (
                    <button key={p.months} type="button" role="radio" aria-checked={pkg === p.months} aria-pressed={pkg === p.months} onClick={() => setPkg(p.months)}>
                      <b>{p.label}</b><span>{rp(p.amount)}</span>{p.save > 0 && <small>hemat {rp(p.save)}</small>}
                    </button>
                  ))}
                </div>
                {err && <span className="err" role="alert">{err}</span>}
                <button className="btn pri" style={{ minHeight: 50 }} disabled={busy} onClick={checkout}>{busy ? 'Membuat tagihan…' : `${d.pro ? 'Perpanjang' : 'Aktifkan'} Pro ${d.packages.find((p) => p.months === pkg)?.label} · ${rp(d.packages.find((p) => p.months === pkg)?.amount)}`}</button>
                <span className="mute small">Bayar dengan QRIS (semua e-wallet & mobile banking). Pro aktif otomatis begitu pembayaran masuk.</span>
              </div>
            </div>

            <div className="panel glass">
              <h2 style={{ fontSize: 17 }}>Riwayat tagihan</h2>
              {d.invoices.length ? (
                <div className="tbox scroll">
                  <table className="t stack">
                    <thead><tr><th>Tanggal</th><th>Paket</th><th>Periode</th><th>Status</th><th style={{ textAlign: 'right' }}>Jumlah</th></tr></thead>
                    <tbody>{d.invoices.map((i) => (
                      <tr key={i.id}>
                        <td data-l="Tanggal">{new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(new Date(i.created_at))}<br /><span className="mute small">{i.code}</span></td>
                        <td data-l="Paket">Pro {i.months} bulan{i.provider === 'manual' ? <span className="mute small"> · dicatat admin</span> : ''}</td>
                        <td data-l="Periode">{i.period_from ? `${tgl(i.period_from)} – ${tgl(i.period_to)}` : '—'}</td>
                        <td data-l="Status">
                          <span className={`chip ${INV[i.status][1]}`}>{INV[i.status][0]}</span>
                          {i.status === 'pending' && new Date(i.expires_at) > new Date() && <div style={{ marginTop: 6 }}><button className="btn pri sm" onClick={() => reopen(i)}>Bayar sekarang</button></div>}
                        </td>
                        <td data-l="Jumlah" style={{ textAlign: 'right' }}><b>{rp(i.amount)}</b></td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              ) : <span className="mute">Belum ada tagihan.</span>}
            </div>
            {pay && <PayInvoice pay={pay} onClose={() => { setPay(null); state.reload(); }} onPaid={done} onCancelled={() => { setPay(null); toast('Tagihan dibatalkan.'); state.reload(); }} />}
          </>
        );
      }}</Loadable>
    </>
  );
}

/** QRIS tagihan + cek status otomatis tiap 4 detik. */
function PayInvoice({ pay, onClose, onPaid, onCancelled }) {
  const { invoice, payment } = pay;
  const [qr, setQr] = useState('');
  const [left, setLeft] = useState(() => Math.max(0, Math.round((new Date(pay.invoice.expires_at) - Date.now()) / 1000)));
  const [err, setErr] = useState('');
  useEffect(() => { QRCode.toDataURL(payment.qr_string, { margin: 1, width: 400 }).then(setQr); }, [payment.qr_string]);
  useEffect(() => {
    const t = setInterval(() => setLeft(Math.max(0, Math.round((new Date(invoice.expires_at) - Date.now()) / 1000))), 1000);
    const poll = setInterval(async () => {
      try {
        const r = await api(`/mitra/plan/invoices/${invoice.id}`);
        if (r.invoice.status === 'paid') { clearInterval(poll); onPaid(r.invoice.period_to); }
        if (r.invoice.status === 'expired') { clearInterval(poll); setErr('Tagihan kedaluwarsa. Tutup lalu buat tagihan baru.'); }
      } catch { /* coba lagi */ }
    }, 4000);
    return () => { clearInterval(t); clearInterval(poll); };
  }, [invoice.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [ask, setAsk] = useState(false);
  const toast = useToast();
  async function cancel() {
    try { await api(`/mitra/plan/invoices/${invoice.id}/cancel`, { method: 'POST' }); onCancelled(); }
    catch (x) { setErr(x.message); setAsk(false); }
  }
  async function simulate() {
    try { const r = await api(`/mitra/plan/invoices/${invoice.id}/simulate`, { method: 'POST' }); onPaid(r.plan_until); }
    catch (x) { setErr(x.message); }
  }
  const mm = String(Math.floor(left / 60)).padStart(2, '0');
  const ss = String(left % 60).padStart(2, '0');
  return (
    <Modal onClose={onClose} label="Bayar paket Pro">
      <div className="col" style={{ gap: 12, alignItems: 'center', textAlign: 'center' }}>
        <h2 style={{ fontSize: 20 }}>Bayar Pro {invoice.months} bulan</h2>
        <b style={{ fontSize: 26, color: 'var(--lime)' }}>{rp(invoice.amount)}</b>
        <div className="qrbox">{qr ? <img src={qr} alt={`QRIS tagihan ${invoice.code}`} width="240" height="240" /> : <div className="spin" />}</div>
        <span className="small" style={{ color: '#DCE7FF' }}>Pindai dengan e-wallet atau mobile banking. Berlaku {left >= 3600 ? "60:00" : `${mm}:${ss}`}. Halaman ini otomatis berubah begitu pembayaran masuk.</span>
        <span className="mute small">{invoice.code}</span>
        {payment.sandbox && (
          <>
            <span className="note">Mode sandbox Midtrans: bayar lewat simulator QRIS sandbox.</span>
            {payment.qr_url && <button className="btn sm" style={{ width: '100%' }} onClick={() => navigator.clipboard?.writeText(payment.qr_url).then(() => toast('URL QR disalin.'), () => toast(payment.qr_url))}>Salin URL QR</button>}
          </>
        )}
        {err && <span className="err" role="alert">{err}</span>}
        {payment.mock && <button className="btn pri" style={{ width: '100%' }} onClick={simulate}>Simulasikan pembayaran berhasil (mode demo)</button>}
        <button className="btn" style={{ width: '100%' }} onClick={onClose}>Tutup, bayar nanti</button>
        {ask ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%' }}>
            <span className="small">Batalkan tagihan ini? Jangan batalkan kalau sudah membayar.</span>
            <div style={{ display: 'flex', gap: 8 }}><button className="btn sm" style={{ flex: 1 }} onClick={() => setAsk(false)}>Tidak jadi</button><button className="btn sm red" style={{ flex: 1 }} onClick={cancel}>Ya, batalkan</button></div>
          </div>
        ) : <button className="btn sm red" onClick={() => setAsk(true)}>Batalkan tagihan</button>}
      </div>
    </Modal>
  );
}
