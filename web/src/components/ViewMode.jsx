import { useEffect, useRef, useState } from 'react';
import { effectiveMode, setMode } from '../lib/viewmode.js';

const phoneIcon = (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="7" y="2" width="10" height="20" rx="2" /><path d="M11 18h2" /></svg>
);
const deskIcon = (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="2" y="4" width="20" height="13" rx="2" /><path d="M8 21h8M12 17v4" /></svg>
);

/** Tombol ganti tampilan: Mode HP / Mode desktop. */
export function ViewModeSwitch({ compact = false }) {
  const cur = effectiveMode();
  return (
    <div className="seg" role="group" aria-label="Mode tampilan" style={{ gap: 6 }}>
      <button type="button" title="Mode HP" aria-label="Mode HP" aria-pressed={cur === 'mobile'} onClick={() => cur !== 'mobile' && setMode('mobile')}
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 40, padding: '0 10px', fontSize: 12, whiteSpace: 'nowrap', flex: '1 0 auto' }}>
        {phoneIcon}<span className="vlbl">{compact ? 'HP' : 'Mode HP'}</span>
      </button>
      <button type="button" title="Mode desktop" aria-label="Mode desktop" aria-pressed={cur === 'desktop'} onClick={() => cur !== 'desktop' && setMode('desktop')}
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 40, padding: '0 10px', fontSize: 12, whiteSpace: 'nowrap', flex: '1 0 auto' }}>
        {deskIcon}<span className="vlbl">{compact ? 'Desktop' : 'Mode desktop'}</span>
      </button>
    </div>
  );
}

/**
 * Di laptop dengan Mode HP: aplikasi dibuka dalam bingkai ponsel (iframe),
 * jadi tata letak HP yang asli tampil dan semua tombol tetap berfungsi.
 */
export function PhoneFrame() {
  const ref = useRef(null);
  const [scale, setScale] = useState(1);
  const src = location.pathname + location.search;

  useEffect(() => {
    const fit = () => setScale(Math.min(1, (window.innerHeight - 110) / 844));
    fit();
    addEventListener('resize', fit);
    const onMsg = (e) => {
      if (e.origin !== location.origin || e.data?.type !== 'fy-view') return;
      try { localStorage.setItem('fy_view', e.data.mode); } catch { /* abaikan */ }
      location.href = e.data.path || '/';
    };
    addEventListener('message', onMsg);
    return () => { removeEventListener('resize', fit); removeEventListener('message', onMsg); };
  }, []);

  function toDesktop() {
    let path = '/';
    try { path = ref.current.contentWindow.location.pathname + ref.current.contentWindow.location.search; } catch { /* abaikan */ }
    try { localStorage.setItem('fy_view', 'auto'); } catch { /* abaikan */ }
    location.href = path;
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, padding: '18px 16px' }}>
      <div className="glass" style={{ display: 'flex', alignItems: 'center', gap: 12, borderRadius: 16, padding: '8px 10px 8px 16px', flexWrap: 'wrap', justifyContent: 'center' }}>
        <span className="small"><b>Mode HP</b> <span className="mute">· pratinjau tampilan ponsel 390 × 844</span></span>
        <button className="btn sm pri" onClick={toDesktop}>{deskIcon}Kembali ke mode desktop</button>
      </div>
      <div style={{ width: 390 * scale + 24, height: 844 * scale + 24, borderRadius: 48 * scale + 12, padding: 12, background: '#0A1022', border: '1px solid rgba(255,255,255,.18)', boxShadow: '0 30px 80px rgba(0,0,0,.55)' }}>
        <iframe ref={ref} title="FutsalYuk mode HP" src={src}
          style={{ width: 390, height: 844, border: 0, borderRadius: 40, transform: `scale(${scale})`, transformOrigin: 'top left', background: '#071533', display: 'block' }} />
      </div>
    </div>
  );
}
