import { useEffect, useState } from 'react';
import { rp } from '../lib/format.js';
import { Modal } from './ui.jsx';

/* Nama kasir jaga disimpan di perangkat kasir, dikirim bersama setiap pembayaran. */
const KEY = 'fy_kasir';
export const getCashier = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };
const saveCashier = (n) => { try { localStorage.setItem(KEY, n); } catch { /* abaikan */ } };

export function CashierName() {
  const [name, setName] = useState(getCashier);
  return (
    <label className="kasir">
      <span>Kasir jaga</span>
      <input value={name} maxLength={40} placeholder="Nama kamu" onChange={(e) => { setName(e.target.value); saveCashier(e.target.value.trim()); }} />
    </label>
  );
}

export const METHOD_LABEL = { tunai: 'Tunai', qris: 'QRIS venue', transfer: 'Transfer' };

/** Pecahan yang umum diterima: pas, lalu dibulatkan ke 10rb/50rb/100rb di atasnya. */
function quick(due) {
  const s = new Set([due]);
  for (const step of [10000, 50000, 100000]) s.add(Math.ceil(due / step) * step);
  s.add(Math.ceil(due / 100000) * 100000 + 100000);
  return [...s].filter((x) => x >= due).sort((a, b) => a - b).slice(0, 4);
}

/**
 * Pilihan cara bayar + uang diterima + kembalian.
 * onChange menerima { method, tendered, cashier_name } atau null kalau belum valid.
 */
export function PaymentFields({ due, onChange }) {
  const [method, setMethod] = useState('tunai');
  const [tendered, setTendered] = useState(String(due));
  const t = Number(String(tendered).replace(/\D/g, '')) || 0;
  const valid = method !== 'tunai' || t >= due;
  useEffect(() => {
    onChange(valid ? { method, tendered: method === 'tunai' ? t : null, cashier_name: getCashier() || undefined } : null);
  }, [method, t, valid]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="col" style={{ gap: 10 }}>
      <div className="seg" role="radiogroup" aria-label="Cara bayar">
        {Object.entries(METHOD_LABEL).map(([k, l]) => (
          <button key={k} type="button" role="radio" aria-checked={method === k} aria-pressed={method === k} onClick={() => setMethod(k)} style={{ alignItems: 'center', textAlign: 'center' }}>{l}</button>
        ))}
      </div>
      {method === 'tunai' ? (
        <>
          <label className="fld">Uang diterima
            <input inputMode="numeric" value={t ? t.toLocaleString('id-ID') : ''} onChange={(e) => setTendered(e.target.value)} aria-describedby="kembalian" />
          </label>
          <div className="chips" style={{ flexWrap: 'wrap' }}>
            {quick(due).map((q) => <button key={q} type="button" aria-pressed={t === q} onClick={() => setTendered(String(q))}>{q === due ? 'Uang pas' : rp(q)}</button>)}
          </div>
          <div id="kembalian" className={`change ${valid ? '' : 'short'}`}>
            {valid ? <>Kembalian <b>{rp(t - due)}</b></> : <>Kurang <b>{rp(due - t)}</b></>}
          </div>
        </>
      ) : (
        <span className="note">{method === 'qris' ? 'Pastikan notifikasi dana masuk di QRIS venue sudah muncul sebelum menekan simpan.' : 'Pastikan transfer sudah masuk ke rekening venue sebelum menekan simpan.'}</span>
      )}
    </div>
  );
}

/** Modal terima pembayaran di kasir untuk satu booking. */
export function PayModal({ title = 'Terima pembayaran', due, subtitle, confirmLabel, onSubmit, onClose }) {
  const [pay, setPay] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function go(e) {
    e.preventDefault();
    if (!pay) return;
    setBusy(true); setErr('');
    try { await onSubmit(pay); } catch (x) { setErr(x.message); setBusy(false); }
  }
  return (
    <Modal onClose={onClose} label={title}>
      <form onSubmit={go} className="col" style={{ gap: 14 }}>
        <h2 style={{ fontSize: 20 }}>{title}</h2>
        {subtitle && <span style={{ color: '#DCE7FF' }}>{subtitle}</span>}
        <div className="kvs due"><span>Tagihan</span><b>{rp(due)}</b></div>
        <PaymentFields due={due} onChange={setPay} />
        {!getCashier() && <span className="note">Tips: isi "Kasir jaga" di menu Rekap kas supaya laporan per kasir lengkap.</span>}
        {err && <span className="err" role="alert">{err}</span>}
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn" style={{ flex: 1 }} onClick={onClose}>Batal</button>
          <button className="btn pri" style={{ flex: 1 }} disabled={!pay || busy}>{confirmLabel || 'Simpan pembayaran'}</button>
        </div>
      </form>
    </Modal>
  );
}
