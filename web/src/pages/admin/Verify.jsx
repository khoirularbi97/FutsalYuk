import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { Loadable, VerifiedBadge, useLoad } from '../../components/ui.jsx';
import { VENUE_STATUS, waitHours, waitLabel } from '../../lib/permit.js';

const TABS = [
  ['tinjau', 'Perlu ditinjau', (v) => v.status === 'pending' || (['aktif', 'dibekukan'].includes(v.status) && v.docs_waiting > 0)],
  ['perbaikan', 'Menunggu mitra', (v) => ['draf', 'diminta'].includes(v.status)],
  ['aktif', 'Aktif', (v) => v.status === 'aktif'],
  ['lain', 'Beku & ditolak', (v) => ['dibekukan', 'ditolak'].includes(v.status)],
];

export default function AdminVerify() {
  const state = useLoad(() => api('/admin/venues'), []);
  const [tab, setTab] = useState('tinjau');
  return (
    <>
      <div className="dhead"><div><h1>Verifikasi mitra</h1><span className="mute" style={{ fontSize: 13 }}>Periksa KTP, rekening pencairan, dan dokumen usaha. Target tinjau 2×24 jam sejak diajukan.</span></div></div>
      <Loadable state={state}>{(d) => {
        const rows = d.venues.filter(TABS.find((t) => t[0] === tab)[2]);
        return (
          <div className="panel glass">
            <div className="chips" role="tablist">
              {TABS.map(([k, t, f]) => <button key={k} role="tab" aria-pressed={tab === k} onClick={() => setTab(k)}>{t} ({d.venues.filter(f).length})</button>)}
            </div>
            <div className="tbox scroll">
              <table className="t stack">
                <thead><tr><th>Venue</th><th>Pemilik</th><th>Dokumen</th><th>Rekening</th><th>Status</th><th style={{ textAlign: 'right' }}>Aksi</th></tr></thead>
                <tbody>
                  {rows.length ? rows.map((v) => {
                    const h = waitHours(v.submitted_at);
                    return (
                      <tr key={v.id}>
                        <td data-l="Venue"><b>{v.name}</b> {v.verified && <VerifiedBadge small />}<div className="mute small">{v.area}</div></td>
                        <td data-l="Pemilik">{v.owner_name || '—'}</td>
                        <td data-l="Dokumen">{v.docs_ok} diterima{v.docs_waiting ? <> · <b style={{ color: '#BFDBFE' }}>{v.docs_waiting} menunggu</b></> : ''}</td>
                        <td data-l="Rekening">{v.bank_verified == null ? <span className="mute">belum diisi</span> : v.bank_verified ? 'terverifikasi' : <span style={{ color: '#FDE68A' }}>perlu dicek</span>}</td>
                        <td data-l="Status">
                          <span className={`chip ${VENUE_STATUS[v.status][0]}`}>{VENUE_STATUS[v.status][1]}</span>
                          {v.status === 'pending' && <div className="small" style={{ color: h >= 48 ? '#FCA5A5' : undefined, marginTop: 4 }}>menunggu {waitLabel(h)}</div>}
                        </td>
                        <td data-l="Aksi" style={{ textAlign: 'right' }}><Link className={`btn sm ${tab === 'tinjau' ? 'pri' : ''}`} to={`/admin/verifikasi/${v.id}`}>{tab === 'tinjau' ? 'Tinjau' : 'Detail'}</Link></td>
                      </tr>
                    );
                  }) : <tr><td colSpan={6} className="mute">Tidak ada venue di sini.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        );
      }}</Loadable>
    </>
  );
}
