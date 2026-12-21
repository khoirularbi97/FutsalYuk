import { useState } from 'react';
import { api } from '../../lib/api.js';
import { Loadable, Stars, useLoad, useToast } from '../../components/ui.jsx';

const fmt = (s) => new Date(s).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });

export default function MitraReviews() {
  const state = useLoad(() => api('/mitra/reviews'), []);
  return (
    <>
      <div className="dhead"><div><h1>Rating & ulasan</h1><span className="mute" style={{ fontSize: 13 }}>Balasan kamu tampil di bawah ulasan pada aplikasi pemain.</span></div></div>
      <Loadable state={state}>{(d) => (
        <>
          <div className="stats">
            <div className="stat glass hi"><span className="small" style={{ color: '#DCE7FF' }}>Rating rata-rata</span><b>{d.avg != null ? String(d.avg).replace('.', ',') : '—'}</b>{d.avg != null && <Stars value={d.avg} />}</div>
            <div className="stat glass"><span className="mute small">Jumlah ulasan tampil</span><b>{d.count}</b><span className="mute small">{d.reviews.filter((r) => !r.reply).length} belum dibalas</span></div>
          </div>
          <div className="cols">
            {d.reviews.length ? d.reviews.map((r) => <Item key={r.id} r={r} reload={state.reload} />) : <div className="glass empty">Belum ada ulasan.</div>}
          </div>
        </>
      )}</Loadable>
    </>
  );
}

function Item({ r, reload }) {
  const toast = useToast();
  const [text, setText] = useState(r.reply || '');
  const [open, setOpen] = useState(false);
  async function send(e) {
    e.preventDefault();
    try { await api(`/mitra/reviews/${r.id}/reply`, { method: 'POST', body: { reply: text } }); toast('Balasan terkirim.'); setOpen(false); reload(); }
    catch (x) { toast(x.message); }
  }
  return (
    <div className="panel glass" style={{ gap: 8 }}>
      <div className="phd"><b>{r.author_name}</b><span className="mute small">{fmt(r.created_at)}{r.booking_code ? ` · ${r.booking_code}` : ''}</span></div>
      <Stars value={r.rating} />
      {r.hidden && <span className="chip c-no" style={{ alignSelf: 'flex-start' }}>Disembunyikan admin</span>}
      {r.comment ? <span style={{ color: '#E6EEFF' }}>{r.comment}</span> : <span className="mute">(tanpa komentar)</span>}
      {r.reply && !open && <div style={{ padding: '8px 10px', borderRadius: 10, background: 'rgba(47,107,255,.18)', fontSize: 13 }}><b>Balasanmu</b><div style={{ color: '#DCE7FF' }}>{r.reply}</div></div>}
      {open ? (
        <form onSubmit={send} className="col" style={{ gap: 8 }}>
          <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={500} rows={3} aria-label="Balasan"
            style={{ borderRadius: 12, border: '1px solid rgba(255,255,255,.28)', background: 'rgba(255,255,255,.10)', padding: 10, fontSize: 15, color: '#fff', font: 'inherit' }} />
          <div style={{ display: 'flex', gap: 8 }}><button type="button" className="btn sm" onClick={() => setOpen(false)}>Batal</button><button className="btn sm pri">Kirim balasan</button></div>
        </form>
      ) : <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => setOpen(true)}>{r.reply ? 'Ubah balasan' : 'Balas'}</button>}
    </div>
  );
}
