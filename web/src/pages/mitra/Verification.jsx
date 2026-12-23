import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { Loadable, Modal, VerifiedBadge, useLoad, useToast } from '../../components/ui.jsx';
import { ACCEPT, ACTION_LABEL, BANKS, DOC_STATUS, MAX_MB, VENUE_STATUS, when } from '../../lib/permit.js';

const STEPS = [['draf', 'Lengkapi'], ['pending', 'Ditinjau'], ['aktif', 'Disetujui']];

export default function MitraVerification() {
  const state = useLoad(() => api('/mitra/verification'), []);
  return (
    <>
      <div className="dhead"><div><h1>Verifikasi venue</h1><span className="mute" style={{ fontSize: 13 }}>Dokumen diperiksa tim FutsalYuk sebelum venue tampil di aplikasi pemain.</span></div></div>
      <Loadable state={state}>{(d) => <Body d={d} reload={state.reload} />}</Loadable>
    </>
  );
}

function Body({ d, reload }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [chip, label] = VENUE_STATUS[d.status];
  const stepAt = { draf: 0, diminta: 0, pending: 1, aktif: 2, dibekukan: 2, ditolak: 1 }[d.status];
  const canSubmit = ['draf', 'diminta'].includes(d.status);
  const submit = async () => {
    setBusy(true);
    try { await api('/mitra/verification/submit', { method: 'POST' }); toast('Pengajuan terkirim. Admin memeriksa dalam 2×24 jam.'); reload(); }
    catch (e) { toast(e.message); } finally { setBusy(false); }
  };
  const req = d.kinds.filter((k) => k.required);
  const opt = d.kinds.filter((k) => !k.required);
  return (
    <>
      <div className="panel glass">
        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
          <span style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}><span className={`chip ${chip}`}>{label}</span>{d.verified && <VerifiedBadge />}</span>
          <div className="steps" aria-label="Tahap verifikasi">
            {STEPS.map(([k, t], i) => <span key={k} className={i < stepAt ? 'done' : i === stepAt ? 'on' : ''}>{i + 1}. {t}</span>)}
          </div>
        </div>
        <StatusText d={d} />
        {canSubmit && (
          <>
            {d.missing.length ? (
              <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{d.missing.map((m) => <li key={m}>{m}</li>)}</ul>
            ) : <span className="small" style={{ color: '#A7F3C0' }}>✓ Semua syarat wajib sudah lengkap.</span>}
            {d.missing.some((m) => /lokasi|foto venue/.test(m)) && <Link to="/mitra/venue" className="small">Lengkapi lokasi & foto di halaman Venue →</Link>}
            <button className="btn pri" style={{ alignSelf: 'flex-start' }} disabled={busy || d.missing.length > 0} onClick={submit}>
              {d.status === 'diminta' ? 'Kirim perbaikan' : 'Ajukan verifikasi'}
            </button>
          </>
        )}
      </div>

      <div className="panel glass">
        <h2 style={{ fontSize: 17 }}>Dokumen wajib</h2>
        <div className="doclist">{req.map((k) => <DocRow key={k.kind} k={k} editable={d.editable} reload={reload} />)}</div>
        <h2 style={{ fontSize: 17, marginTop: 8 }}>Disarankan <span className="mute small" style={{ fontWeight: 500 }}>· NIB + bukti tempat memberi lencana <VerifiedBadge small /></span></h2>
        <div className="doclist">{opt.map((k) => <DocRow key={k.kind} k={k} editable={d.editable} reload={reload} />)}</div>
        <span className="note">🔒 Dokumen disimpan privat dan hanya bisa dibuka admin lewat tautan sementara. Foto KTP dihapus otomatis 30 hari setelah keputusan. Format JPG, PNG, WebP, atau PDF, maks {MAX_MB} MB.</span>
      </div>

      <Bank d={d} reload={reload} />

      <div className="panel glass">
        <h2 style={{ fontSize: 17 }}>Riwayat</h2>
        <div className="timeline">
          {d.history.length ? d.history.map((h, i) => (
            <div key={i}><time>{when(h.created_at)}</time><span><b>{ACTION_LABEL[h.action] || h.action}</b>{h.note ? ` · ${h.note}` : ''}</span></div>
          )) : <span className="mute">Belum ada aktivitas.</span>}
        </div>
      </div>
    </>
  );
}

function StatusText({ d }) {
  const t = {
    draf: 'Unggah dokumen wajib, isi rekening pencairan, lalu ajukan verifikasi.',
    pending: `Diajukan ${d.submitted_at ? when(d.submitted_at) : ''}. Tim kami memeriksa dalam 2×24 jam; dokumen dikunci selama ditinjau.`,
    diminta: null,
    aktif: 'Venue sudah tampil di aplikasi pemain. Dokumen tambahan atau rekening baru tetap bisa diunggah dan akan diperiksa.',
    ditolak: null,
    dibekukan: null,
  }[d.status];
  if (t) return <span className="mute">{t}</span>;
  const head = { diminta: 'Admin meminta perbaikan:', ditolak: 'Pengajuan ditolak:', dibekukan: 'Venue dibekukan dan tidak tampil di aplikasi pemain:' }[d.status];
  return (
    <div className="note" style={{ borderColor: 'rgba(248,113,113,.5)' }}>
      <b>{head}</b> {d.note || '—'}
      {d.status === 'dibekukan' && <div className="small mute" style={{ marginTop: 4 }}>Booking yang sudah dibayar tetap berlaku. Hubungi admin FutsalYuk untuk diaktifkan kembali.</div>}
    </div>
  );
}

function DocRow({ k, editable, reload }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const doc = k.doc;
  const st = doc?.purged_at ? ['c-mute', 'Dihapus demi privasi'] : doc ? DOC_STATUS[doc.status] : ['c-mute', 'Belum diunggah'];
  const upload = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (f.size > MAX_MB * 1024 * 1024) return toast(`Berkas terlalu besar (maks ${MAX_MB} MB)`);
    setBusy(true);
    try { await api(`/mitra/verification/docs/${k.kind}`, { method: 'POST', raw: f, headers: { 'X-File-Name': f.name.slice(0, 80) } }); toast(`${k.label} diunggah.`); reload(); }
    catch (err) { toast(err.message); } finally { setBusy(false); }
  };
  const view = async () => {
    try { const { url } = await api(`/mitra/verification/docs/${k.kind}/url`); window.open(url, '_blank', 'noopener'); }
    catch (err) { toast(err.message); }
  };
  return (
    <div className={`docrow ${doc?.status === 'ditolak' ? 'bad' : ''}`}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
        <b style={{ fontSize: 14 }}>{k.label}{k.required && <span style={{ color: '#FCA5A5' }}> *</span>}</b>
        <span className={`chip ${st[0]}`} style={{ alignSelf: 'flex-start' }}>{st[1]}</span>
        {doc?.status === 'ditolak' && doc.note && <span className="small" style={{ color: '#FCA5A5' }}>{doc.note}</span>}
        {doc && !doc.purged_at && <span className="mute small">{doc.file_name} · {when(doc.uploaded_at)}</span>}
      </div>
      <div className="acts">
        {doc && !doc.purged_at && <button className="btn sm" onClick={view}>Lihat</button>}
        {editable && (
          <label className={`btn sm ${!doc || doc.status === 'ditolak' ? 'pri' : ''}`} aria-disabled={busy}>
            {busy ? 'Mengunggah…' : doc ? 'Ganti' : 'Unggah'}
            <input type="file" accept={ACCEPT} hidden onChange={upload} disabled={busy} />
          </label>
        )}
      </div>
    </div>
  );
}

function Bank({ d, reload }) {
  const toast = useToast();
  const [edit, setEdit] = useState(false);
  const b = d.bank;
  const save = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    try {
      const r = await api('/mitra/verification/bank', { method: 'PUT', body: f });
      toast(r.changed ? (d.status === 'aktif' ? 'Rekening diganti. Pencairan ke rekening baru ditahan sampai diverifikasi.' : 'Rekening disimpan.') : 'Tidak ada perubahan.');
      setEdit(false); reload();
    } catch (err) { toast(err.message); }
  };
  return (
    <div className="panel glass">
      <div className="row"><h2 style={{ fontSize: 17 }}>Rekening pencairan</h2>{b && <span className={`chip ${b.verified ? 'c-ok' : 'c-hold'}`}>{b.verified ? 'Terverifikasi' : 'Belum diverifikasi'}</span>}</div>
      {b ? <span><b>{b.bank_name}</b> {b.account_masked} · a.n. {b.account_name}</span> : <span className="mute">Belum diisi.</span>}
      <span className="mute small">Nama pemilik rekening harus sama dengan nama di buku tabungan / mutasi yang diunggah.</span>
      {d.editable && <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => setEdit(true)}>{b ? 'Ganti rekening' : 'Isi rekening'}</button>}
      {edit && (
        <Modal onClose={() => setEdit(false)} label="Rekening pencairan">
          <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h2 style={{ fontSize: 18 }}>Rekening pencairan</h2>
            <label className="fld">Bank<input name="bank_name" list="banks" required defaultValue={b?.bank_name || ''} /></label>
            <datalist id="banks">{BANKS.map((x) => <option key={x} value={x} />)}</datalist>
            <label className="fld">Nomor rekening<input name="account_no" inputMode="numeric" required pattern="[0-9 \-]{6,24}" autoComplete="off" placeholder={b ? `${b.account_masked} (isi ulang lengkap)` : ''} /></label>
            <label className="fld">Nama pemilik rekening<input name="account_name" required defaultValue={b?.account_name || ''} /></label>
            {d.status === 'aktif' && b && <span className="note">Mengganti rekening memerlukan pemeriksaan ulang. Unggah juga foto buku tabungan rekening baru.</span>}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}><button type="button" className="btn" onClick={() => setEdit(false)}>Batal</button><button className="btn pri">Simpan</button></div>
          </form>
        </Modal>
      )}
    </div>
  );
}
