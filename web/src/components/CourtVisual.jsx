import { useRef, useState } from 'react';

/**
 * Gambar lapangan bila mitra belum mengunggah foto: warna & tekstur mengikuti
 * permukaan (vinyl, rumput sintetis, interlock, parket, semen), plus atap untuk indoor.
 */
const SURFACE = {
  'Vinyl': { floor: '#1F5FC4', alt: '#2A6BD2', out: '#E07A2E', tex: 'none' },
  'Rumput sintetis': { floor: '#2F8F3E', alt: '#37A048', out: '#26773A', tex: 'stripes' },
  'Interlock': { floor: '#C2562B', alt: '#B04C24', out: '#3B4A5C', tex: 'tiles' },
  'Parket kayu': { floor: '#B9783C', alt: '#A86B33', out: '#5A3B22', tex: 'planks' },
  'Semen': { floor: '#7D8895', alt: '#86919E', out: '#4E5865', tex: 'none' },
};

export function CourtVisual({ court, height = 200, label = true }) {
  const s = SURFACE[court.surface] || SURFACE.Vinyl;
  const id = `cv${court.id}`;
  const indoor = court.indoor !== false;
  // Lantai digambar dalam perspektif: trapesium dari belakang (atas) ke depan (bawah)
  const P = (x, y) => { // x,y dalam koordinat lapangan 0..1 (y=0 belakang)
    const top = 60, bot = 228, w0 = 250, w1 = 380;
    const yy = top + (bot - top) * y;
    const w = w0 + (w1 - w0) * y;
    return [200 - w / 2 + w * x, yy];
  };
  const pt = (x, y) => P(x, y).join(',');
  const line = (x1, y1, x2, y2) => `M${pt(x1, y1)} L${pt(x2, y2)}`;
  const arc = (cx, cy, r, a0, a1, sx = 1) => {
    let d = '';
    for (let i = 0; i <= 24; i++) {
      const a = a0 + ((a1 - a0) * i) / 24;
      d += `${i ? 'L' : 'M'}${pt(cx + Math.cos(a) * r * sx, cy + Math.sin(a) * r)} `;
    }
    return d;
  };
  const marks = [
    line(0.03, 0.05, 0.97, 0.05), line(0.97, 0.05, 0.97, 0.95), line(0.97, 0.95, 0.03, 0.95), line(0.03, 0.95, 0.03, 0.05),
    line(0.5, 0.05, 0.5, 0.95), arc(0.5, 0.5, 0.12, 0, Math.PI * 2, 0.6),
    arc(0.03, 0.5, 0.2, -Math.PI / 2, Math.PI / 2, 0.6), arc(0.97, 0.5, 0.2, Math.PI / 2, Math.PI * 1.5, 0.6),
  ].join(' ');
  const goal = (x, dir) => {
    const [ax, ay] = P(x, 0.42), [bx, by] = P(x, 0.58);
    const h = 26 + (ay - 60) * 0.12;
    return `M${ax},${ay} L${ax},${ay - h} L${bx},${by - h - 4} L${bx},${by} M${ax},${ay - h} L${ax + dir * 10},${ay - h + 6} M${bx},${by - h - 4} L${bx + dir * 12},${by - h + 2}`;
  };
  return (
    <div style={{ position: 'relative', width: '100%', height, borderRadius: 16, overflow: 'hidden' }}>
      <svg viewBox="0 0 400 240" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" role="img"
        aria-label={`Ilustrasi ${court.name}: ${court.surface || 'lapangan'} ${indoor ? 'indoor' : 'outdoor'}`}>
        <defs>
          <linearGradient id={`${id}sky`} x1="0" y1="0" x2="0" y2="1">
            {indoor ? <><stop offset="0" stopColor="#0B1630" /><stop offset="1" stopColor="#1C2B4A" /></> : <><stop offset="0" stopColor="#5BA4E6" /><stop offset="1" stopColor="#BFE0F7" /></>}
          </linearGradient>
          <pattern id={`${id}tex`} width="24" height="12" patternUnits="userSpaceOnUse">
            {s.tex === 'stripes' && <rect width="12" height="12" fill={s.alt} />}
            {s.tex === 'tiles' && <path d="M0 0H24V12H0Z M12 0V6 M0 6H24 M6 6V12 M18 6V12" fill="none" stroke={s.alt} strokeWidth="1" />}
            {s.tex === 'planks' && <path d="M0 4H24 M0 8H24 M8 0V4 M18 4V8 M4 8V12" fill="none" stroke={s.alt} strokeWidth="0.8" />}
          </pattern>
          <radialGradient id={`${id}light`} cx="0.5" cy="0.3" r="0.7"><stop offset="0" stopColor="#fff" stopOpacity=".18" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></radialGradient>
        </defs>
        <rect width="400" height="240" fill={`url(#${id}sky)`} />
        {indoor ? (
          <g stroke="#2F4266" strokeWidth="2">
            {[0, 1, 2, 3, 4, 5, 6].map((i) => <path key={i} d={`M${20 + i * 60} 0 L${200 + (i - 3) * 40} 48`} />)}
            <path d="M0 48 H400" />
            {[90, 160, 240, 310].map((x) => <g key={x}><circle cx={x} cy={30} r="4" fill="#FFF6D8" stroke="none" /><circle cx={x} cy={30} r="12" fill="#FFF6D8" opacity=".25" stroke="none" /></g>)}
          </g>
        ) : (
          <g>
            <circle cx="330" cy="26" r="14" fill="#FFE8A3" opacity=".9" />
            <path d="M0 52 Q60 36 120 50 T240 46 T400 50 V60 H0Z" fill="#3E7A4B" />
          </g>
        )}
        <path d={`M${pt(-0.08, -0.06)} L${pt(1.08, -0.06)} L${pt(1.08, 1.08)} L${pt(-0.08, 1.08)}Z`} fill={s.out} />
        <path d={`M${pt(0, 0)} L${pt(1, 0)} L${pt(1, 1)} L${pt(0, 1)}Z`} fill={s.floor} />
        {s.tex !== 'none' && <path d={`M${pt(0, 0)} L${pt(1, 0)} L${pt(1, 1)} L${pt(0, 1)}Z`} fill={`url(#${id}tex)`} opacity=".55" />}
        <path d={`M${pt(0, 0)} L${pt(1, 0)} L${pt(1, 1)} L${pt(0, 1)}Z`} fill={`url(#${id}light)`} />
        <path d={marks} fill="none" stroke="#fff" strokeWidth="1.6" opacity=".9" />
        <path d={goal(0.03, -1)} fill="none" stroke="#fff" strokeWidth="2" />
        <path d={goal(0.97, 1)} fill="none" stroke="#fff" strokeWidth="2" />
      </svg>
      {label && (
        <div style={{ position: 'absolute', left: 10, bottom: 10, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <span className="chip c-mute" style={{ background: 'rgba(6,16,44,.75)' }}>Ilustrasi · belum ada foto</span>
        </div>
      )}
    </div>
  );
}

/** Galeri foto satu lapangan (geser), atau ilustrasi bila belum ada foto. */
export function CourtGallery({ court, height = 210 }) {
  const ref = useRef(null);
  const [i, setI] = useState(0);
  const photos = court.photos || [];
  if (!photos.length) return <CourtVisual court={court} height={height} />;
  const go = (n) => {
    const el = ref.current;
    const k = Math.max(0, Math.min(photos.length - 1, n));
    el?.children[k]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'start' });
  };
  return (
    <div style={{ position: 'relative' }}>
      <div ref={ref} onScroll={(e) => setI(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
        style={{ display: 'flex', overflowX: 'auto', scrollSnapType: 'x mandatory', borderRadius: 16, height }} aria-label={`Foto ${court.name}`}>
        {photos.map((p, k) => (
          <img key={p} src={p} alt={`${court.name}, foto ${k + 1} dari ${photos.length}`} loading="lazy"
            style={{ flex: '0 0 100%', width: '100%', height, objectFit: 'cover', scrollSnapAlign: 'start' }} />
        ))}
      </div>
      {photos.length > 1 && (
        <>
          <button type="button" className="back gdark" aria-label="Foto sebelumnya" onClick={() => go(i - 1)} disabled={i === 0}
            style={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)', border: 0, opacity: i === 0 ? 0.4 : 1 }}>‹</button>
          <button type="button" className="back gdark" aria-label="Foto berikutnya" onClick={() => go(i + 1)} disabled={i === photos.length - 1}
            style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', border: 0, opacity: i === photos.length - 1 ? 0.4 : 1 }}>›</button>
          <span className="chip c-mute" style={{ position: 'absolute', right: 10, bottom: 10, background: 'rgba(6,16,44,.75)' }}>{i + 1}/{photos.length}</span>
        </>
      )}
    </div>
  );
}
