import { api } from '../../lib/api.js';
import { Loadable, useLoad, useToast } from '../../components/ui.jsx';

export default function AdminDisputes() {
  const state = useLoad(() => api('/admin/disputes'), []);
  const toast = useToast();
  const resolve = async (d, resolution) => {
    try { await api(`/admin/disputes/${d.id}/resolve`, { method: 'POST', body: { resolution } }); toast(`Sengketa ditutup: ${resolution}`); state.reload(); }
    catch (e) { toast(e.message); }
  };
  return (
    <>
      <div className="dhead"><h1>Sengketa & refund</h1></div>
      <Loadable state={state}>{(data) => (
        <div className="cols">
          {data.disputes.length ? data.disputes.map((d) => (
            <div key={d.id} className="panel glass">
              <div className="phd"><h2>{d.booking_code || `#${d.id}`}</h2>{d.status === 'open' ? <span className="chip c-no">Terbuka</span> : <span className="chip c-ok">{d.resolution}</span>}</div>
              <b>{d.title}</b>
              <span className="mute" style={{ fontSize: 13 }}>{d.description}{d.venue_name ? ` · ${d.venue_name}` : ''}</span>
              {d.status === 'open' && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button className="btn sm pri" onClick={() => resolve(d, 'Refund penuh')}>Setujui refund penuh</button>
                  <button className="btn sm" onClick={() => resolve(d, 'Klaim ditolak')}>Tolak klaim</button>
                </div>
              )}
            </div>
          )) : <div className="glass empty">Tidak ada sengketa.</div>}
        </div>
      )}</Loadable>
    </>
  );
}
