import { useState } from 'react';
import { api } from '../../lib/api.js';
import { rp } from '../../lib/format.js';
import { Loadable, Modal, useLoad, useToast } from '../../components/ui.jsx';

const ST = { pro: ['Pro', 'c-ok'], trial: ['Uji coba', 'c-lime'], free: ['Gratis', 'c-mute'] };
const INV = { paid: ['Lunas', 'c-ok'], pending: ['Menunggu', 'c-dp'], cancelled: ['Batal', 'c-mute'], expired: ['Kedaluwarsa', 'c-mute'] };
const tgl = (d) => (d ? new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`)) : '—');

/** Langganan Pro mitra: ringkasan pendapatan, status tiap venue, perpanjang manual, riwayat tagihan. */
export default function AdminSubscriptions() {
  const state = useLoad(() => api('/admin/subscriptions'), []);
  const toast = useToast();
  const [ext, setExt] = useState(null);
  return (
    <>
      <div className="dhead"><div><h1>Langganan mitra</h1><span className="mute" style={{ fontSize: 13 }}>Paket Gratis / Pro. Pendapatan berulang di luar biaya layanan.</span></div></div>
      <Loadable state={state}>{(d) => (
        <>
          <div className="stats">
            <div className="stat glass hi"><span className="small" style={{ color: '#DCE7FF' }}>Pendapatan langganan</span><b>{rp(d.revenue_total)}</b><span className="small" style={{ color: '#DCE7FF' }}>{rp(d.revenue_month)} bulan ini</span></div>
            <div className="stat glass"><span className="mute small">Mitra Pro</span><b>{d.counts.pro}</b><span className="mute small">berbayar & aktif</span></div>
            <div className="stat glass"><span className="mute small">Uji coba</span><b>{d.counts.trial}</b><span className="mute small">calon pelanggan</span></div>
            <div className="stat glass"><span className="mute small">Gratis</span><b>{d.counts.free}</b><span className="mute small">harga Pro {rp(d.price_month)}/bulan</span></div>
          </div>
          <div className="panel glass">
            <h2 style={{ fontSize: 17 }}>Status paket per venue</h2>
            <div className="tbox scroll">
              <table className="t stack">
                <thead><tr><th>Venue</th><th>Paket</th><th>Berlaku sampai</th><th></th></tr></thead>
                <tbody>{d.venues.map((v) => (
                  <tr key={v.id}>
                    <td data-l="Venue"><b>{v.name}</b><br /><span className="mute small">{v.area} · {v.owner_name}{v.status !== 'aktif' ? ` · ${v.status}` : ''}</span></td>
                    <td data-l="Paket"><span className={`chip ${ST[planKey(v)][1]}`}>{ST[planKey(v)][0]}</span></td>
                    <td data-l="Sampai">{tgl(v.plan_until)}{v.pro && <span className="mute small"> · sisa {v.days_left} hari</span>}</td>
                    <td data-l=""><button className="btn sm" onClick={() => setExt(v)}>Perpanjang manual</button></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </div>
          <div className="panel glass">
            <h2 style={{ fontSize: 17 }}>Tagihan terbaru</h2>
            {d.invoices.length ? (
              <div className="tbox scroll">
                <table className="t stack">
                  <thead><tr><th>Kode</th><th>Venue</th><th>Paket</th><th>Status</th><th style={{ textAlign: 'right' }}>Jumlah</th></tr></thead>
                  <tbody>{d.invoices.map((i) => (
                    <tr key={i.id}>
                      <td data-l="Kode">{i.code}<br /><span className="mute small">{new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'Asia/Jakarta' }).format(new Date(i.created_at))} · {i.provider}</span></td>
                      <td data-l="Venue">{i.venue_name}{i.note && <><br /><span className="mute small">{i.note}</span></>}</td>
                      <td data-l="Paket">{i.months} bulan{i.period_from ? <><br /><span className="mute small">{tgl(i.period_from)} – {tgl(i.period_to)}</span></> : ''}</td>
                      <td data-l="Status"><span className={`chip ${INV[i.status][1]}`}>{INV[i.status][0]}</span></td>
                      <td data-l="Jumlah" style={{ textAlign: 'right' }}><b>{rp(i.amount)}</b></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            ) : <span className="mute">Belum ada tagihan.</span>}
          </div>
          {ext && <Extend v={ext} price={d.price_month} onClose={() => setExt(null)} onDone={(until) => { setExt(null); toast(`${ext.name}: Pro sampai ${tgl(until)}.`); state.reload(); }} />}
        </>
      )}</Loadable>
    </>
  );
}

const planKey = (v) => v.status;

function Extend({ v, price, onClose, onDone }) {
  const [months, setMonths] = useState(1);
  const [amount, setAmount] = useState(String(price));
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      const r = await api(`/admin/subscriptions/${v.id}/extend`, { method: 'POST', body: { months: Number(months), amount: Number(amount || 0), note: note || undefined } });
      onDone(r.plan_until);
    } catch (x) { setErr(x.message); setBusy(false); }
  }
  return (
    <Modal onClose={onClose} label="Perpanjang Pro manual">
      <form onSubmit={submit} className="col" style={{ gap: 12 }}>
        <h2 style={{ fontSize: 20 }}>Perpanjang Pro: {v.name}</h2>
        <span className="mute small">Untuk mitra yang membayar lewat transfer langsung, atau bonus/kompensasi. Tercatat di riwayat tagihan.</span>
        <label className="fld">Durasi<select value={months} onChange={(e) => { setMonths(e.target.value); setAmount(String(price * Number(e.target.value))); }}>{[1, 2, 3, 6, 12].map((m) => <option key={m} value={m}>{m} bulan</option>)}</select></label>
        <label className="fld">Nominal diterima (Rp, isi 0 untuk bonus)<input type="number" min={0} step={1000} value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
        <label className="fld">Catatan<input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="Misal: transfer BCA 23/12" /></label>
        {err && <span className="err" role="alert">{err}</span>}
        <div style={{ display: 'flex', gap: 8 }}><button type="button" className="btn" style={{ flex: 1 }} onClick={onClose}>Batal</button><button className="btn pri" style={{ flex: 1 }} disabled={busy}>Perpanjang</button></div>
      </form>
    </Modal>
  );
}
