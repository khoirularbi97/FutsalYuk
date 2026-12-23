import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { dLabel, rp } from '../../lib/format.js';
import { Loadable, Modal, useLoad, useToast } from '../../components/ui.jsx';
import { when } from '../../lib/permit.js';

const PSTATUS = { diminta: ['c-hold', 'Diproses'], dibayar: ['c-ok', 'Ditransfer'], ditolak: ['c-no', 'Ditolak'], dibatalkan: ['c-mute', 'Dibatalkan'] };

export default function MitraBalance() {
  const state = useLoad(() => api('/mitra/balance'), []);
  return (
    <>
      <div className="dhead"><div><h1>Saldo & penarikan</h1><span className="mute" style={{ fontSize: 13 }}>Hasil booking online lewat aplikasi. Uang walk-in dan sisa DP di kasir sudah kamu pegang, jadi tidak masuk saldo.</span></div></div>
      <Loadable state={state}>{(d) => <Body d={d} reload={state.reload} />}</Loadable>
    </>
  );
}

function Body({ d, reload }) {
  const toast = useToast();
  const [ask, setAsk] = useState(false);
  const [all, setAll] = useState(false);
  const shown = all ? d.entries : d.entries.slice(0, 8);
  const open = d.payouts.find((p) => p.status === 'diminta' && p.kind === 'manual');
  const blocked = !d.bank ? 'Isi rekening pencairan dulu.' : !d.bank.verified ? 'Rekening pencairan belum diverifikasi admin.'
    : d.venue_status !== 'aktif' ? 'Venue tidak aktif; penarikan ditahan.' : open ? 'Masih ada penarikan yang diproses.'
      : d.available < d.min ? `Saldo tersedia belum mencapai minimal ${rp(d.min)}.` : null;
  const cancel = async (p) => {
    try { await api(`/mitra/payouts/${p.id}/cancel`, { method: 'POST' }); toast('Penarikan dibatalkan, saldo dikembalikan.'); reload(); }
    catch (e) { toast(e.message); }
  };
  return (
    <>
      <div className="stats stats2">
        <div className="stat glass"><span className="mute small">Saldo tersedia</span><b style={{ fontSize: 24, color: d.available < 0 ? '#FCA5A5' : undefined }}>{rp(d.available)}</b><span className="mute small">bisa ditarik</span></div>
        <div className="stat glass"><span className="mute small">Tertahan</span><b style={{ fontSize: 24 }}>{rp(d.pending)}</b><span className="mute small">lepas H+{d.hold_days} setelah main</span></div>
        <div className="stat glass"><span className="mute small">Sedang diproses</span><b style={{ fontSize: 24 }}>{rp(d.in_process)}</b><span className="mute small">menunggu transfer</span></div>
        <div className="stat glass"><span className="mute small">Sudah ditransfer</span><b style={{ fontSize: 24 }}>{rp(d.paid_out)}</b><span className="mute small">total</span></div>
      </div>

      <div className="panel glass">
        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
          <h2 style={{ fontSize: 17 }}>Tarik dana</h2>
          <span className={`chip ${d.pro ? 'c-ok' : 'c-mute'}`}>{d.pro ? 'Pro · tanpa biaya' : `Biaya ${rp(d.fee)} per tarik`}</span>
        </div>
        {d.bank ? <span>Ke <b>{d.bank.bank_name}</b> {d.bank.account_masked} a.n. {d.bank.account_name} {!d.bank.verified && <span className="chip c-hold">belum diverifikasi</span>}</span>
          : <span className="mute">Rekening belum diisi.</span>}
        {blocked ? <span className="note">{blocked} {(!d.bank || !d.bank.verified) && <Link to="/mitra/verifikasi">Buka verifikasi →</Link>}</span> : null}
        <button className="btn pri" style={{ alignSelf: 'flex-start' }} disabled={Boolean(blocked)} onClick={() => setAsk(true)}>Tarik dana</button>
        <ul className="small mute" style={{ margin: 0, paddingLeft: 18 }}>
          <li><b>Pencairan mingguan otomatis gratis</b>: setiap Senin, seluruh saldo tersedia (minimal {rp(d.min)}) ditransfer tanpa perlu mengajukan.</li>
          <li>Tarik kapan saja: diproses maksimal 1×24 jam kerja{d.pro ? ', gratis untuk Pro' : `, biaya ${rp(d.fee)} (gratis dengan paket Pro)`}.</li>
          <li>Dana booking tertahan sampai H+{d.hold_days} setelah jam main untuk masa keluhan dan refund. Refund setelah dana ditarik dipotong dari pencairan berikutnya.</li>
        </ul>
        {!d.pro && <Link to="/mitra/paket" className="small">Lihat paket Pro →</Link>}
      </div>

      <div className="panel glass">
        <h2 style={{ fontSize: 17 }}>Riwayat penarikan</h2>
        <div className="tbox scroll">
          <table className="t stack">
            <thead><tr><th>Tanggal</th><th>Jenis</th><th>Dipotong</th><th>Biaya</th><th>Ditransfer</th><th>Status</th><th /></tr></thead>
            <tbody>
              {d.payouts.length ? d.payouts.map((p) => (
                <tr key={p.id}>
                  <td data-l="Tanggal">{when(p.created_at)}</td>
                  <td data-l="Jenis">{p.kind === 'mingguan' ? 'Mingguan' : 'Manual'}</td>
                  <td data-l="Dipotong">{rp(p.amount)}</td>
                  <td data-l="Biaya">{p.fee ? rp(p.fee) : 'Gratis'}</td>
                  <td data-l="Ditransfer"><b>{rp(p.net)}</b><div className="mute small">{p.bank_name} {p.account_masked}</div></td>
                  <td data-l="Status"><span className={`chip ${PSTATUS[p.status][0]}`}>{PSTATUS[p.status][1]}</span>{p.transfer_ref && <div className="mute small">ref {p.transfer_ref}</div>}{p.status === 'ditolak' && p.note && <div className="small" style={{ color: '#FCA5A5' }}>{p.note}</div>}</td>
                  <td data-l="">{p.status === 'diminta' && p.kind === 'manual' && <button className="btn sm" onClick={() => cancel(p)}>Batalkan</button>}</td>
                </tr>
              )) : <tr><td colSpan={7} className="mute">Belum ada penarikan.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <div className="panel glass">
        <h2 style={{ fontSize: 17 }}>Rincian pemasukan</h2>
        <div className="tbox scroll">
          <table className="t stack">
            <thead><tr><th>Booking</th><th>Main</th><th>Masuk saldo</th><th>Status</th></tr></thead>
            <tbody>
              {shown.length ? shown.map((e) => (
                <tr key={e.id}>
                  <td data-l="Booking"><b>{e.code}</b><div className="mute small">{e.customer_name} · {e.pay_type === 'dp' ? 'DP online' : 'Lunas online'}</div></td>
                  <td data-l="Main">{dLabel(e.play_date)} · {e.start_hour}.00</td>
                  <td data-l="Masuk saldo"><b>{rp(e.amount)}</b>{e.subsidy > 0 && <div className="mute small">+{rp(e.subsidy)} promo FutsalYuk</div>}{e.refund > 0 && <div className="small" style={{ color: '#FCA5A5' }}>−{rp(e.refund)} refund</div>}</td>
                  <td data-l="Status">{e.released ? <span className="chip c-ok">Tersedia</span> : <span className="chip c-mute">Tertahan s.d. {when(e.release_at)}</span>}</td>
                </tr>
              )) : <tr><td colSpan={4} className="mute">Belum ada booking online.</td></tr>}
            </tbody>
          </table>
        </div>
        {d.entries.length > 8 && <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => setAll(!all)}>{all ? 'Tampilkan lebih sedikit' : `Tampilkan semua (${d.entries.length})`}</button>}
      </div>

      {ask && <WithdrawModal d={d} onClose={() => setAsk(false)} onDone={() => { setAsk(false); reload(); }} />}
    </>
  );
}

function WithdrawModal({ d, onClose, onDone }) {
  const toast = useToast();
  const [amount, setAmount] = useState(String(d.available));
  const [busy, setBusy] = useState(false);
  const n = Number(amount) || 0;
  const net = n - d.fee;
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try { await api('/mitra/payouts', { method: 'POST', body: { amount: n } }); toast(`Penarikan ${rp(net)} diajukan.`); onDone(); }
    catch (err) { toast(err.message); } finally { setBusy(false); }
  };
  return (
    <Modal onClose={onClose} label="Tarik dana">
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h2 style={{ fontSize: 18 }}>Tarik dana</h2>
        <label className="fld">Nominal (maks {rp(d.available)})<input type="number" inputMode="numeric" min={d.min} max={d.available} step="1000" value={amount} onChange={(e) => setAmount(e.target.value)} required /></label>
        <div className="row"><span className="mute">Biaya</span><span>{d.fee ? rp(d.fee) : 'Gratis'}</span></div>
        <div className="row"><span className="mute">Diterima di {d.bank.bank_name} {d.bank.account_masked}</span><b>{rp(Math.max(0, net))}</b></div>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}><button type="button" className="btn" onClick={onClose}>Batal</button><button className="btn pri" disabled={busy || n < d.min || n > d.available || net <= 0}>Ajukan</button></div>
      </form>
    </Modal>
  );
}
