import { api } from '../../lib/api.js';
import { rp } from '../../lib/format.js';
import { Loadable, useLoad, useToast } from '../../components/ui.jsx';

const LABEL = { pending: ['c-dp', 'Menunggu'], diminta: ['c-hold', 'Dokumen diminta'], ditolak: ['c-no', 'Ditolak'], aktif: ['c-ok', 'Aktif'] };

export default function AdminVerify() {
  const state = useLoad(() => api('/admin/venues'), []);
  const toast = useToast();
  const act = async (v, action, msg) => {
    try { await api(`/admin/venues/${v.id}/${action}`, { method: 'POST' }); toast(msg); state.reload(); }
    catch (e) { toast(e.message); }
  };
  return (
    <>
      <div className="dhead"><div><h1>Verifikasi mitra</h1><span className="mute" style={{ fontSize: 13 }}>Cek KTP, izin usaha, dan rekening pencairan sebelum venue tampil di aplikasi.</span></div></div>
      <Loadable state={state}>{(d) => {
        const waiting = d.venues.filter((v) => v.status !== 'aktif');
        const active = d.venues.filter((v) => v.status === 'aktif');
        return (
          <>
            <div className="panel glass">
              <div className="tbox scroll">
                <table className="t stack">
                  <thead><tr><th>Venue</th><th>Pemilik</th><th>Lokasi</th><th>Harga</th><th>Status</th><th style={{ textAlign: 'right' }}>Aksi</th></tr></thead>
                  <tbody>
                    {waiting.length ? waiting.map((v) => (
                      <tr key={v.id}>
                        <td data-l="Venue"><b>{v.name}</b><div className="mute small">{v.docs_note}</div></td>
                        <td data-l="Pemilik">{v.owner_name || '—'}</td>
                        <td data-l="Lokasi">{v.area}</td>
                        <td data-l="Harga">{rp(v.price_per_hour)}</td>
                        <td data-l="Status"><span className={`chip ${LABEL[v.status][0]}`}>{LABEL[v.status][1]}</span></td>
                        <td data-l="Aksi" style={{ textAlign: 'right' }}>
                          {v.status !== 'ditolak' && (
                            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                              <button className="btn sm" disabled={v.status === 'diminta'} onClick={() => act(v, 'request-docs', 'Permintaan dokumen dicatat.')}>Minta dokumen</button>
                              <button className="btn sm red" onClick={() => act(v, 'reject', `${v.name} ditolak.`)}>Tolak</button>
                              <button className="btn sm pri" onClick={() => act(v, 'approve', `${v.name} disetujui dan tampil di aplikasi.`)}>Setujui</button>
                            </div>
                          )}
                        </td>
                      </tr>
                    )) : <tr><td colSpan={6} className="mute">Semua mitra sudah diverifikasi.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="panel glass">
              <h2 style={{ fontSize: 17 }}>Mitra aktif</h2>
              {active.map((v) => (
                <div key={v.id} className="row" style={{ borderBottom: '1px solid rgba(255,255,255,.12)', paddingBottom: 8 }}>
                  <span><b>{v.name}</b> <span className="mute">· {v.owner_name}</span></span><span className="chip c-ok">Aktif</span>
                </div>
              ))}
            </div>
          </>
        );
      }}</Loadable>
    </>
  );
}
