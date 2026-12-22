import { useState } from 'react';
import { api } from '../../lib/api.js';
import { addDays, courtLabel, dLabel, rp, timeRange, todayWib } from '../../lib/format.js';
import { Loadable, Modal, useLoad, useToast } from '../../components/ui.jsx';
import { CashierName, METHOD_LABEL, PayModal, getCashier } from '../../components/Payment.jsx';

const clock = (t) => new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' }).format(new Date(t));
const num = (s) => Number(String(s).replace(/\D/g, '')) || 0;

export default function MitraCash() {
  const toast = useToast();
  const [date, setDate] = useState(todayWib());
  const state = useLoad(() => api(`/mitra/cash?date=${date}`), [date]);
  const [paying, setPaying] = useState(null);
  const [closing, setClosing] = useState(false);

  async function reopen() {
    try { await api(`/mitra/cash/close?date=${date}`, { method: 'DELETE' }); toast('Kas dibuka kembali.'); state.reload(); }
    catch (e) { toast(e.message); }
  }

  return (
    <>
      <div className="dhead">
        <div><h1>Rekap kas</h1><span className="mute" style={{ fontSize: 13 }}>Uang yang diterima di kasir (tunai, QRIS venue, transfer), dipisah dari uang yang masuk lewat aplikasi.</span></div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <CashierName />
          <div className="daynav">
            <button className="btn sm" aria-label="Hari sebelumnya" onClick={() => setDate(addDays(date, -1))}>‹</button>
            <input type="date" className="sel" value={date} max={todayWib()} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Tanggal kas" />
            <button className="btn sm" aria-label="Hari berikutnya" disabled={date >= todayWib()} onClick={() => setDate(addDays(date, 1))}>›</button>
          </div>
        </div>
      </div>

      <Loadable state={state}>{(d) => {
        const bm = d.by_method;
        const closed = d.closing;
        return (
          <>
            <div className="stats">
              <div className="stat glass hi"><span className="small" style={{ color: '#DCE7FF' }}>Total diterima kasir</span><b>{rp(d.total_cashier)}</b><span className="small" style={{ color: '#DCE7FF' }}>{d.payments.length} transaksi · {dLabel(d.date)}</span></div>
              {Object.keys(METHOD_LABEL).map((m) => (
                <div key={m} className="stat glass">
                  <span className="mute small">{METHOD_LABEL[m]}</span><b>{rp(bm[m].net)}</b>
                  <span className="mute small">{bm[m].count} bayar{bm[m].out ? ` · keluar ${rp(bm[m].out)}` : ''}</span>
                </div>
              ))}
              <div className="stat glass"><span className="mute small">Lewat aplikasi</span><b>{rp(d.app_income.amount)}</b><span className="mute small">{d.app_income.n} booking · masuk saldo platform, bukan laci</span></div>
            </div>

            <div className="cols">
              <div className="panel glass">
                <div className="phd"><h2>Tutup kas</h2>{closed ? <span className="chip c-ok">Sudah ditutup</span> : <span className="chip c-dp">Belum ditutup</span>}</div>
                {closed ? (
                  <>
                    <div className="kvs"><span>Modal awal laci</span><b>{rp(closed.opening_cash)}</b></div>
                    <div className="kvs"><span>Tunai menurut sistem</span><b>{rp(closed.expected_cash - closed.opening_cash)}</b></div>
                    <div className="kvs"><span>Seharusnya di laci</span><b>{rp(closed.expected_cash)}</b></div>
                    <div className="kvs"><span>Dihitung</span><b>{rp(closed.counted_cash)}</b></div>
                    <div className={`kvs ${closed.difference ? 'due' : ''}`}><span>Selisih</span><b>{closed.difference === 0 ? 'Cocok' : `${closed.difference > 0 ? '+' : '−'}${rp(Math.abs(closed.difference))}`}</b></div>
                    {closed.note && <span className="note">Catatan: {closed.note}</span>}
                    <span className="note">Ditutup {closed.closed_by_name || ''} pukul {clock(closed.closed_at)}. Transaksi tanggal ini terkunci.</span>
                    <button className="btn sm" onClick={reopen}>Buka kembali kas</button>
                  </>
                ) : (
                  <>
                    <span className="mute small">Hitung uang tunai di laci di akhir hari, lalu cocokkan dengan catatan sistem. Setelah ditutup, transaksi hari itu tidak bisa berubah.</span>
                    <div className="kvs"><span>Tunai bersih hari ini</span><b>{rp(bm.tunai.net)}</b></div>
                    <button className="btn pri" onClick={() => setClosing(true)}>Tutup kas {dLabel(d.date)}</button>
                  </>
                )}
              </div>

              <div className="panel glass">
                <div className="phd"><h2>Per kasir</h2></div>
                {d.cashiers.length ? (
                  <div className="tbox scroll">
                    <table className="t stack">
                      <thead><tr><th>Kasir</th><th>Tunai</th><th>QRIS</th><th>Transfer</th><th style={{ textAlign: 'right' }}>Total</th></tr></thead>
                      <tbody>{d.cashiers.map((c) => (
                        <tr key={c.name}><td data-l="Kasir"><b>{c.name}</b> <span className="mute small">({c.count})</span></td><td data-l="Tunai">{rp(c.tunai)}</td><td data-l="QRIS">{rp(c.qris)}</td><td data-l="Transfer">{rp(c.transfer)}</td><td data-l="Total" style={{ textAlign: 'right' }}><b>{rp(c.total)}</b></td></tr>
                      ))}</tbody>
                    </table>
                  </div>
                ) : <span className="mute">Belum ada transaksi.</span>}
              </div>
            </div>

            {d.unpaid.length > 0 && (
              <div className="panel glass">
                <div className="phd"><h2>Belum dibayar</h2><span className="chip c-dp">{d.unpaid.length} booking · {rp(d.unpaid.reduce((a, b) => a + b.total - b.paid_amount, 0))}</span></div>
                <div className="col" style={{ gap: 8 }}>
                  {d.unpaid.map((b) => (
                    <div key={b.id} className="arrival">
                      <b className="t">{b.start_hour}.00</b>
                      <span className="n"><b>{b.customer_name}</b><span className="mute small">{dLabel(b.play_date)} · {courtLabel(b.court_name)} · {b.code} · {b.source === 'walkin' ? 'walk-in' : 'sisa DP'}</span></span>
                      {!closed && d.date === d.today ? <button className="btn sm pri" onClick={() => setPaying(b)}>Terima {rp(b.total - b.paid_amount)}</button> : <span className="chip c-dp">{rp(b.total - b.paid_amount)}</span>}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="panel glass">
              <div className="phd"><h2>Transaksi kasir</h2></div>
              <div className="tbox scroll">
                <table className="t stack">
                  <thead><tr><th>Jam</th><th>Booking</th><th>Cara bayar</th><th>Kasir</th><th style={{ textAlign: 'right' }}>Jumlah</th></tr></thead>
                  <tbody>
                    {d.payments.length ? d.payments.map((p) => (
                      <tr key={p.id}>
                        <td data-l="Jam">{clock(p.created_at)}</td>
                        <td data-l="Booking"><b>{p.customer_name || '—'}</b> <span className="mute small">{p.code}</span>{p.note && <><br /><span className="mute small">{p.note}</span></>}</td>
                        <td data-l="Cara bayar">{METHOD_LABEL[p.method]}{p.tendered && p.tendered > p.amount ? <span className="mute small"> · diterima {rp(p.tendered)}, kembali {rp(p.tendered - p.amount)}</span> : null}</td>
                        <td data-l="Kasir">{p.cashier || '—'}</td>
                        <td data-l="Jumlah" style={{ textAlign: 'right', color: p.amount < 0 ? '#FCA5A5' : undefined }}><b>{p.amount < 0 ? `−${rp(-p.amount)}` : rp(p.amount)}</b>{p.kind === 'refund' && <><br /><span className="mute small">dikembalikan</span></>}</td>
                      </tr>
                    )) : <tr><td colSpan={5} className="mute">Belum ada transaksi di tanggal ini.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>

            {paying && <PayModal due={paying.total - paying.paid_amount} subtitle={`${paying.customer_name} · ${paying.code} · ${timeRange(paying)}`} onClose={() => setPaying(null)}
              onSubmit={async (payment) => { const r = await api(`/mitra/bookings/${paying.id}/settle`, { method: 'POST', body: { payment } }); setPaying(null); toast(r.change ? `Pembayaran dicatat. Kembalian ${rp(r.change)}.` : 'Pembayaran dicatat.'); state.reload(); }} />}
            {closing && <CloseModal d={d} onClose={() => setClosing(false)} onDone={() => { setClosing(false); toast('Kas ditutup.'); state.reload(); }} />}
          </>
        );
      }}</Loadable>
    </>
  );
}

function CloseModal({ d, onClose, onDone }) {
  const [opening, setOpening] = useState('');
  const [counted, setCounted] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const expected = num(opening) + d.by_method.tunai.net;
  const diff = counted === '' ? null : num(counted) - expected;
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      await api('/mitra/cash/close', { method: 'POST', body: { date: d.date, opening_cash: num(opening), counted_cash: num(counted), note: note || undefined, cashier_name: getCashier() || undefined } });
      onDone();
    } catch (x) { setErr(x.message); setBusy(false); }
  }
  const fmt = (v) => (v === '' ? '' : num(v).toLocaleString('id-ID'));
  return (
    <Modal onClose={onClose} label="Tutup kas">
      <form onSubmit={submit} className="col" style={{ gap: 12 }}>
        <h2 style={{ fontSize: 20 }}>Tutup kas {dLabel(d.date)}</h2>
        <label className="fld">Modal awal di laci (uang kembalian pagi)<input inputMode="numeric" value={fmt(opening)} onChange={(e) => setOpening(e.target.value)} placeholder="0" /></label>
        <div className="kvs"><span>Tunai bersih menurut sistem</span><b>{rp(d.by_method.tunai.net)}</b></div>
        <div className="kvs"><span>Seharusnya di laci</span><b>{rp(expected)}</b></div>
        <label className="fld">Uang tunai yang dihitung<input inputMode="numeric" required value={fmt(counted)} onChange={(e) => setCounted(e.target.value)} placeholder="Hitung semua uang di laci" /></label>
        {diff !== null && (
          <div className={`change ${diff === 0 ? '' : 'short'}`}>{diff === 0 ? <>Cocok, tidak ada selisih</> : <>Selisih <b>{diff > 0 ? 'lebih ' : 'kurang '}{rp(Math.abs(diff))}</b></>}</div>
        )}
        {diff !== null && diff !== 0 && (
          <label className="fld">Catatan selisih (wajib)<input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Misal: kembalian salah, uang dipakai beli galon" required /></label>
        )}
        <span className="note">QRIS venue {rp(d.by_method.qris.net)} dan transfer {rp(d.by_method.transfer.net)} dicocokkan dengan mutasi rekening, bukan uang di laci.</span>
        {err && <span className="err" role="alert">{err}</span>}
        <div style={{ display: 'flex', gap: 8 }}><button type="button" className="btn" style={{ flex: 1 }} onClick={onClose}>Batal</button><button className="btn pri" style={{ flex: 1 }} disabled={busy || counted === ''}>Tutup kas</button></div>
      </form>
    </Modal>
  );
}
