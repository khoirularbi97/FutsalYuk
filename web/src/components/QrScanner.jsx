import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Kamera pemindai QR. Pakai BarcodeDetector bawaan browser kalau ada (Chrome Android, macOS),
 * selain itu jsQR (dimuat hanya saat dibutuhkan, misalnya di iPhone dan Windows).
 * paused=true menghentikan pemindaian tanpa mematikan kamera.
 */
export function QrScanner({ onResult, paused }) {
  const video = useRef(null);
  const canvas = useRef(null);
  const stream = useRef(null);
  const timer = useRef(0);
  const decode = useRef(null);
  const pausedRef = useRef(paused);
  const last = useRef({ text: '', at: 0 });
  const [state, setState] = useState('idle'); // idle | starting | on | error
  const [error, setError] = useState('');

  pausedRef.current = paused;

  const stop = useCallback(() => {
    clearTimeout(timer.current);
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
    setState('idle');
  }, []);

  useEffect(() => stop, [stop]);

  async function makeDecoder() {
    if ('BarcodeDetector' in window) {
      try {
        const formats = await window.BarcodeDetector.getSupportedFormats();
        if (formats.includes('qr_code')) {
          const det = new window.BarcodeDetector({ formats: ['qr_code'] });
          return async (v) => (await det.detect(v))[0]?.rawValue || null;
        }
      } catch { /* pakai jsQR */ }
    }
    const { default: jsQR } = await import('jsqr');
    return async (v) => {
      const w = Math.min(640, v.videoWidth);
      const h = Math.round((v.videoHeight / v.videoWidth) * w);
      if (!w || !h) return null;
      const c = canvas.current;
      c.width = w; c.height = h;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(v, 0, 0, w, h);
      return jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' })?.data || null;
    };
  }

  async function start() {
    setError('');
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setState('error');
      setError('Kamera hanya bisa dipakai lewat HTTPS. Ketik kode tiket di bawah.');
      return;
    }
    setState('starting');
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } } });
      stream.current = s;
      video.current.srcObject = s;
      await video.current.play();
      decode.current = await makeDecoder();
      setState('on');
      loop();
    } catch (e) {
      stop();
      setState('error');
      setError(e?.name === 'NotAllowedError'
        ? 'Izin kamera ditolak. Izinkan kamera untuk situs/aplikasi ini di pengaturan, atau ketik kode tiket di bawah.'
        : e?.name === 'NotFoundError' ? 'Kamera tidak ditemukan di perangkat ini. Ketik kode tiket di bawah.'
          : 'Kamera tidak bisa dibuka. Ketik kode tiket di bawah.');
    }
  }

  /** Baca QR dari foto/tangkapan layar (misal tiket yang dikirim lewat WhatsApp, atau saat uji pakai satu HP). */
  async function fromImage(e) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setError('');
    try {
      const bmp = await createImageBitmap(f);
      let text = null;
      if ('BarcodeDetector' in window) {
        try { text = (await new window.BarcodeDetector({ formats: ['qr_code'] }).detect(bmp))[0]?.rawValue || null; } catch { /* pakai jsQR */ }
      }
      if (!text) {
        const { default: jsQR } = await import('jsqr');
        const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
        const c = canvas.current;
        c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(bmp, 0, 0, c.width, c.height);
        text = jsQR(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: 'attemptBoth' })?.data || null;
      }
      if (!text) { setError('QR tidak terbaca di gambar itu. Pastikan QR terlihat utuh dan tidak buram.'); return; }
      beep();
      onResult(text);
    } catch {
      setError('Gambar tidak bisa dibaca. Coba foto lain atau ketik kode tiket.');
    }
  }

  function loop() {
    timer.current = setTimeout(async () => {
      if (!stream.current) return;
      const v = video.current;
      if (!pausedRef.current && v.readyState >= 2) {
        try {
          const text = await decode.current(v);
          const now = Date.now();
          if (text && !(text === last.current.text && now - last.current.at < 3000)) {
            last.current = { text, at: now };
            beep();
            onResult(text);
          }
        } catch { /* frame berikutnya */ }
      }
      loop();
    }, 160);
  }

  return (
    <div className="scanner">
      <video ref={video} playsInline muted aria-label="Tampilan kamera pemindai" />
      <canvas ref={canvas} hidden />
      {state === 'on' && <div className="aim" aria-hidden="true"><i /><i /><i /><i /></div>}
      {state !== 'on' && (
        <div className="scover">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" /><path d="M7 12h10" /></svg>
          {error ? <span className="err" role="alert" style={{ textAlign: 'center' }}>{error}</span> : <span style={{ color: '#DCE7FF', textAlign: 'center' }}>Arahkan kamera ke QR di tiket pemain</span>}
          <button className="btn pri" onClick={start} disabled={state === 'starting'}>{state === 'starting' ? 'Membuka kamera…' : error ? 'Coba lagi' : 'Buka kamera'}</button>
          <label className="btn sm">Pindai dari gambar<input type="file" accept="image/*" hidden onChange={fromImage} /></label>
        </div>
      )}
      {state === 'on' && <button className="btn sm stopcam" onClick={stop}>Matikan kamera</button>}
      {state === 'on' && paused && <div className="spaused">Pemindaian dijeda</div>}
    </div>
  );
}

/** Bunyi pendek + getar sebagai tanda QR terbaca. */
function beep() {
  try { navigator.vibrate?.(80); } catch { /* abaikan */ }
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    const ac = beep.ac || (beep.ac = new AC());
    const o = ac.createOscillator(); const g = ac.createGain();
    o.frequency.value = 1320; g.gain.value = 0.08;
    o.connect(g); g.connect(ac.destination);
    o.start(); o.stop(ac.currentTime + 0.09);
  } catch { /* abaikan */ }
}
