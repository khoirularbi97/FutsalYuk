import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { rp } from '../../lib/format.js';
import { Loadable, Modal, useLoad, useToast } from '../../components/ui.jsx';
import { waitHours, waitLabel, when } from '../../lib/permit.js';

const TABS = [['diminta', 'Perlu ditransfer'], ['dibayar', 'Sudah ditransfer'], ['ditolak', 'Ditolak'], ['semua', 'Semua']];
const PSTATUS = { diminta: ['c-hold', 'Perlu ditransfer'], dibayar: ['c-ok', 'Ditransfer'], ditolak: ['c-no', 'Ditolak'], dibatalkan: ['c-mute', 'Dibatalkan'] };

export default function AdminPayouts() {
  const [tab, setTab] = useState('diminta');
  const state = useLoad(() => api(`/admin/payouts?status=${tab}`), [tab]);
  const toast = useToast();
  const [act, setAct] = useState(null);  // { p, kind: 'paid' | 'reject' }
  const submit = async (val) => {
    try {
      await api(`/admin/payouts/${act.p.id}/${act.kind}`, { method: 'POST', body: act.kind === 'paid' ? { transfer_ref: val } : { note: val } });
      toast(act.kind === 'paid' ? 'Ditandai sudah ditransfer. Mitra diberi tahu.' : 'Penarikan ditolak, saldo mitra dikembalikan.');
      setAct(null); state.reload();
    } catch (e) { toast(e.message); }
  };
  return (
    <>
      <div className="dhead"><div><h1>Pencairan dana mitra</h1><span className="mute" style={{ fontSize: 13 }}>Transfer lewat bank, lalu catat nomor referensinya. Target 1×24 jam kerja.</span></div></div>
      <Loadable state={state}>{(d) => (
        <>
          <div className="stats">
            <div className="stat glass"><span className="mute small">Perlu ditransfer</span><b style={{ fontSize: 24 }}>{rp(d.totals.waiting)}</b><span className="mute small">{d.totals.waiting_count} permintaan</span></div>
            <div className="stat glass"><span className="mute small">Sudah ditransfer</span><b style={{ fontSize: 24 }}>{rp(d.totals.paid)}</b><span className="mute small">total ke mitra</span></div>
            <div className="stat glass"><span className="mute small">Pendapatan biaya tarik</span><b style={{ fontSize: 24 }}>{rp(d.totals.fees)}</b><span className="mute small">dari mitra Gratis</span></div>
          </div>
          <div className="panel glass">
            <div className="chips" role="tablist">{TABS.map(([k, t]) => <button key={k} role="tab" aria-pressed={tab === k} onClick={() => setTab(k)}>{t}</button>)}</div>
            <div className="tbox scroll">
              <table className="t stack">
                <thead><tr><th>Venue</th><th>Rekening tujuan</th><th>Transfer</th><th>Diajukan</th><th>Status</th><th style={{ textAlign: 'right' }}>Aksi</th></tr></thead>
                <tbody>
                  {d.payouts.length ? d.payouts.map((p) => {
                    const h = waitHours(p.created_at);
                    return (
                      <tr key={p.id}>
                        <td data-l="Venue"><Link to={`/admin/verifikasi/${p.venue_id}`} style={{ color: '#fff' }}><b>{p.venue_name}</b></Link><div className="mute small">{p.kind === 'mingguan' ? 'Pencairan mingguan' : 'Tarik manual'}</div></td>
                        <td data-l="Rekening"><b>{p.bank_name} {p.account_no}</b><div className="mute small">a.n. {p.account_name}</div>{p.status === 'diminta' && !p.bank_same && <div className="small" style={{ color: '#FDE68A' }}>Rekening venue sudah berganti sejak diajukan</div>}</td>
                        <td data-l="Transfer"><b>{rp(p.net)}</b>{p.fee > 0 && <div className="mute small">{rp(p.amount)} − biaya {rp(p.fee)}</div>}</td>
                        <td data-l="Diajukan">{when(p.created_at)}{p.status === 'diminta' && <div className="small" style={{ color: h >= 24 ? '#FCA5A5' : undefined }}>{waitLabel(h)}</div>}</td>
                        <td data-l="Status"><span className={`chip ${PSTATUS[p.status][0]}`}>{PSTATUS[p.status][1]}</span>{p.transfer_ref && <div className="mute small">ref {p.transfer_ref}</div>}{p.note && <div className="mute small">{p.note}</div>}</td>
                        <td data-l="Aksi" style={{ textAlign: 'right' }}>
                          {p.status === 'diminta' && (
                            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                              <button className="btn sm red" onClick={() => setAct({ p, kind: 'reject' })}>Tolak</button>
                              <button className="btn sm pri" onClick={() => setAct({ p, kind: 'paid' })}>Sudah ditransfer</button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  }) : <tr><td colSpan={6} className="mute">Tidak ada data.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}</Loadable>
      {act && <ActModal act={act} onClose={() => setAct(null)} onSubmit={submit} />}
    </>
  );
}

function ActModal({ act, onClose, onSubmit }) {
  const [v, setV] = useState('');
  const paid = act.kind === 'paid';
  return (
    <Modal onClose={onClose} label={paid ? 'Tandai sudah ditransfer' : 'Tolak penarikan'}>
      <form onSubmit={(e) => { e.preventDefault(); onSubmit(v.trim()); }} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h2 style={{ fontSize: 18 }}>{paid ? 'Tandai sudah ditransfer' : 'Tolak penarikan'}</h2>
        {paid && <span>Transfer <b>{rp(act.p.net)}</b> ke <b>{act.p.bank_name} {act.p.account_no}</b> a.n. {act.p.account_name}.</span>}
        <label className="fld">{paid ? 'Nomor referensi transfer dari bank' : 'Alasan untuk mitra'}<input value={v} onChange={(e) => setV(e.target.value)} required minLength={paid ? 4 : 3} maxLength={paid ? 80 : 300} /></label>
        {!paid && <span className="note">Saldo mitra dikembalikan dan bisa diajukan lagi.</span>}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}><button type="button" className="btn" onClick={onClose}>Batal</button><button className={`btn ${paid ? 'pri' : 'red'}`}>{paid ? 'Simpan' : 'Tolak'}</button></div>
      </form>
    </Modal>
  );
}
