import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { rp } from '../../lib/format.js';
import { Loadable, Modal, VerifiedBadge, useLoad, useToast } from '../../components/ui.jsx';
import { ACTION_LABEL, DOC_STATUS, REASONS, VENUE_STATUS, waitHours, waitLabel, when } from '../../lib/permit.js';

export default function AdminVerifyDetail() {
  const { id } = useParams();
  const state = useLoad(() => api(`/admin/venues/${id}/permit`), [id]);
  return (
    <>
      <Link to="/admin/verifikasi" className="small" style={{ color: '#fff' }}>← Antrean verifikasi</Link>
      <Loadable state={state}>{(d) => <Body d={d} reload={state.reload} />}</Loadable>
    </>
  );
}

function Body({ d, reload }) {
  const toast = useToast();
  const [ask, setAsk] = useState(null);   // { action, title, required }
  const [preview, setPreview] = useState(null);
  const [rejectDoc, setRejectDoc] = useState(null);
  const v = d.venue;
  const [chip, label] = VENUE_STATUS[v.status];
  const h = waitHours(v.submitted_at);

  const act = async (action, note) => {
    try { await api(`/admin/venues/${v.id}/${action}`, { method: 'POST', body: { note } }); toast('Keputusan dicatat dan dikirim ke mitra.'); setAsk(null); reload(); }
    catch (e) { toast(e.message); }
  };
  const review = async (doc, status, note) => {
    try { await api(`/admin/documents/${doc.id}/review`, { method: 'POST', body: { status, note } }); setRejectDoc(null); reload(); }
    catch (e) { toast(e.message); }
  };
  const open = async (doc) => {
    try {
      const r = await api(`/admin/documents/${doc.id}/url`);
      if (r.content_type === 'application/pdf') window.open(r.url, '_blank', 'noopener');
      else setPreview({ url: r.url, title: doc.label });
    } catch (e) { toast(e.message); }
  };
  const anyRejected = d.kinds.some((k) => k.doc?.status === 'ditolak');

  return (
    <>
      <div className="dhead">
        <div>
          <h1 style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>{v.name}{v.verified && <VerifiedBadge />}</h1>
          <span className="mute" style={{ fontSize: 13 }}>{v.area}{v.address ? ` · ${v.address}` : ''} · {rp(v.price_per_hour)}/jam</span>
        </div>
        <span className={`chip ${chip}`}>{label}</span>
      </div>

      <div className="panel glass">
        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
          <span><b>{v.owner_name}</b> <span className="mute">· {v.owner_email || '—'} · {v.owner_phone || 'tanpa nomor'}</span></span>
          {v.status === 'pending' && <span className={`chip ${h >= 48 ? 'c-no' : 'c-mute'}`}>Menunggu {waitLabel(h)}{h >= 48 ? ' · lewat target 2×24 jam' : ''}</span>}
        </div>
        {v.lat != null && <a className="small" href={`https://www.google.com/maps?q=${v.lat},${v.lng}`} target="_blank" rel="noopener noreferrer">Buka titik lokasi di Google Maps ↗</a>}
        {d.photos.length > 0 && <div style={{ display: 'flex', gap: 8, overflowX: 'auto' }}>{d.photos.map((u) => <img key={u} src={u} alt="Foto venue" style={{ height: 84, borderRadius: 10 }} />)}</div>}
        {v.docs_note && <span className="note"><b>Catatan terakhir:</b> {v.docs_note}</span>}
      </div>

      <div className="panel glass">
        <h2 style={{ fontSize: 17 }}>Dokumen</h2>
        <div className="doclist">
          {d.kinds.map((k) => {
            const doc = k.doc;
            const st = doc?.purged_at ? ['c-mute', 'Berkas dihapus (privasi)'] : doc ? DOC_STATUS[doc.status] : ['c-mute', 'Belum diunggah'];
            const can = doc && !doc.purged_at && !['draf', 'ditolak'].includes(v.status);
            return (
              <div key={k.kind} className={`docrow ${doc?.status === 'ditolak' ? 'bad' : ''}`}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                  <b style={{ fontSize: 14 }}>{k.label}{k.required ? <span style={{ color: '#FCA5A5' }}> *</span> : k.badge ? <span className="mute small"> · syarat lencana</span> : null}</b>
                  <span className={`chip ${st[0]}`} style={{ alignSelf: 'flex-start' }}>{doc?.status === 'diterima' && doc.purged_at ? 'Diterima · berkas dihapus (privasi)' : st[1]}</span>
                  {doc?.status === 'ditolak' && <span className="small" style={{ color: '#FCA5A5' }}>{doc.note}</span>}
                  {doc && <span className="mute small">Diunggah {when(doc.uploaded_at)}{doc.reviewed_at ? ` · diperiksa ${when(doc.reviewed_at)}` : ''}</span>}
                  {k.kind === 'bank' && d.bank && (
                    <span className="small">Data rekening: <b>{d.bank.bank_name} {d.bank.account_no}</b> a.n. {d.bank.account_name} <span className="mute">— cocokkan dengan foto</span></span>
                  )}
                </div>
                <div className="acts">
                  {doc && !doc.purged_at && <button className="btn sm" onClick={() => open({ ...doc, label: k.label })}>Lihat</button>}
                  {can && doc.status !== 'ditolak' && <button className="btn sm" onClick={() => setRejectDoc({ ...doc, label: k.label })}>Tolak</button>}
                  {can && doc.status !== 'diterima' && <button className="btn sm pri" onClick={() => review(doc, 'diterima')}>Terima</button>}
                </div>
              </div>
            );
          })}
        </div>
        {!d.bank && <span className="note">Mitra belum mengisi data rekening.</span>}
      </div>

      <div className="panel glass">
        <h2 style={{ fontSize: 17 }}>Keputusan</h2>
        {v.status === 'pending' && (
          <>
            {d.blockers.length ? <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{d.blockers.map((b) => <li key={b}>{b}</li>)}</ul> : <span className="small" style={{ color: '#A7F3C0' }}>✓ Syarat wajib terpenuhi, venue siap disetujui.</span>}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn pri" disabled={d.blockers.length > 0} onClick={() => act('approve')}>Setujui</button>
              <button className="btn" onClick={() => (anyRejected ? act('request-fix') : setAsk({ action: 'request-fix', title: 'Minta perbaikan', required: true }))}>Minta perbaikan</button>
              <button className="btn red" onClick={() => setAsk({ action: 'reject', title: 'Tolak pengajuan', required: true, warn: 'Penolakan bersifat final. Mitra tidak bisa mengajukan ulang venue ini.' })}>Tolak</button>
            </div>
            {anyRejected && <span className="note">"Minta perbaikan" mengirim alasan dokumen yang kamu tolak ke mitra.</span>}
          </>
        )}
        {['draf', 'diminta'].includes(v.status) && (
          <>
            <span className="mute">{v.status === 'draf' ? 'Mitra belum mengajukan verifikasi.' : 'Menunggu mitra mengirim perbaikan.'}</span>
            <button className="btn red sm" style={{ alignSelf: 'flex-start' }} onClick={() => setAsk({ action: 'reject', title: 'Tolak pengajuan', required: true, warn: 'Penolakan bersifat final.' })}>Tolak</button>
          </>
        )}
        {v.status === 'aktif' && (
          <>
            <span className="mute">Venue aktif. Bekukan bila ada pelanggaran (venue disembunyikan dari pemain; booking yang sudah dibayar tetap berlaku).</span>
            <button className="btn red sm" style={{ alignSelf: 'flex-start' }} onClick={() => setAsk({ action: 'suspend', title: 'Bekukan venue', required: true })}>Bekukan</button>
          </>
        )}
        {v.status === 'dibekukan' && <button className="btn pri sm" style={{ alignSelf: 'flex-start' }} onClick={() => act('unsuspend')}>Aktifkan kembali</button>}
        {v.status === 'ditolak' && <span className="mute">Pengajuan sudah ditolak.</span>}
      </div>

      <div className="panel glass">
        <h2 style={{ fontSize: 17 }}>Riwayat keputusan</h2>
        <div className="timeline">
          {d.history.map((x, i) => (
            <div key={i}><time>{when(x.created_at)}</time><span><b>{ACTION_LABEL[x.action] || x.action}</b>{x.note ? ` · ${x.note}` : ''} <span className="mute">— {x.actor ? `${x.actor} (${x.actor_role})` : 'sistem'}</span></span></div>
          ))}
        </div>
      </div>

      {ask && <NoteModal {...ask} onClose={() => setAsk(null)} onSubmit={(note) => act(ask.action, note)} />}
      {rejectDoc && <NoteModal title={`Tolak: ${rejectDoc.label}`} required reasons onClose={() => setRejectDoc(null)} onSubmit={(note) => review(rejectDoc, 'ditolak', note)} />}
      {preview && (
        <Modal onClose={() => setPreview(null)} label={preview.title}>
          <div className="row"><b>{preview.title}</b><button className="btn sm" onClick={() => setPreview(null)}>Tutup</button></div>
          <img className="docprev" src={preview.url} alt={preview.title} referrerPolicy="no-referrer" />
          <span className="note">Tautan berlaku 5 menit. Jangan simpan atau bagikan berkas ini.</span>
        </Modal>
      )}
    </>
  );
}

function NoteModal({ title, required, reasons, warn, onClose, onSubmit }) {
  const [note, setNote] = useState('');
  return (
    <Modal onClose={onClose} label={title}>
      <form style={{ display: 'flex', flexDirection: 'column', gap: 10 }} onSubmit={(e) => { e.preventDefault(); onSubmit(note.trim()); }}>
        <h2 style={{ fontSize: 18 }}>{title}</h2>
        {reasons && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{REASONS.map((r) => <button type="button" key={r} className="btn sm" onClick={() => setNote(r)}>{r}</button>)}</div>}
        <label className="fld">Alasan untuk mitra<textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} required={required} maxLength={300} style={{ borderRadius: 12, padding: 10, background: 'rgba(255,255,255,.1)', color: '#fff', border: '1px solid rgba(255,255,255,.28)', fontSize: 15 }} /></label>
        {warn && <span className="note" style={{ color: '#FCA5A5' }}>{warn}</span>}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}><button type="button" className="btn" onClick={onClose}>Batal</button><button className="btn pri" disabled={required && !note.trim()}>Kirim</button></div>
      </form>
    </Modal>
  );
}
