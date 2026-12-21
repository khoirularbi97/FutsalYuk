import { api } from '../../lib/api.js';
import { Loadable, Stars, useLoad, useToast } from '../../components/ui.jsx';

const fmt = (s) => new Date(s).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });

export default function AdminReviews() {
  const state = useLoad(() => api('/admin/reviews'), []);
  const toast = useToast();
  const act = async (r, action) => {
    try { await api(`/admin/reviews/${r.id}/${action}`, { method: 'POST' }); toast(action === 'hide' ? 'Ulasan disembunyikan dari aplikasi.' : 'Ulasan ditampilkan lagi.'); state.reload(); }
    catch (e) { toast(e.message); }
  };
  return (
    <>
      <div className="dhead"><div><h1>Moderasi ulasan</h1><span className="mute" style={{ fontSize: 13 }}>Sembunyikan ulasan yang berisi kata kasar, data pribadi, atau spam. Ulasan tersembunyi tidak dihitung dalam rating.</span></div></div>
      <Loadable state={state}>{(d) => (
        <div className="panel glass">
          <div className="tbox scroll">
            <table className="t stack">
              <thead><tr><th>Venue</th><th>Penulis</th><th>Rating</th><th>Ulasan</th><th>Tanggal</th><th style={{ textAlign: 'right' }}>Aksi</th></tr></thead>
              <tbody>
                {d.reviews.length ? d.reviews.map((r) => (
                  <tr key={r.id} style={r.hidden ? { opacity: 0.6 } : undefined}>
                    <td data-l="Venue">{r.venue_name}</td>
                    <td data-l="Penulis">{r.author_name}</td>
                    <td data-l="Rating"><Stars value={r.rating} size={12} /></td>
                    <td data-l="Ulasan">{r.comment || <span className="mute">—</span>}{r.reply && <div className="mute small">Dibalas: {r.reply}</div>}</td>
                    <td data-l="Tanggal">{fmt(r.created_at)}</td>
                    <td data-l="Aksi" style={{ textAlign: 'right' }}>
                      {r.hidden ? <button className="btn sm" onClick={() => act(r, 'show')}>Tampilkan</button> : <button className="btn sm red" onClick={() => act(r, 'hide')}>Sembunyikan</button>}
                    </td>
                  </tr>
                )) : <tr><td colSpan={6} className="mute">Belum ada ulasan.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}</Loadable>
    </>
  );
}
