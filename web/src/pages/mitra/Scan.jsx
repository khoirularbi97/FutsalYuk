import { useState } from 'react';
import { api } from '../../lib/api.js';
import { courtLabel as court, dLabel, rp, timeRange } from '../../lib/format.js';
import { Loadable, StatusChip, useLoad, useToast } from '../../components/ui.jsx';
import { QrScanner } from '../../components/QrScanner.jsx';
import { CashierName, PayModal } from '../../components/Payment.jsx';

const clock = (t) => new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' }).format(new Date(t));

export default function MitraScan() {
  const toast = useToast();
  const today = useLoad(() => api('/mitra/bookings?status=hariini'), []);
  const [res, setRes] = useState(null);     // hasil scan: { booking, ok, problems, warnings, due_onsite, signed }
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const [lastText, setLastText] = useState('');
  const [paying, setPaying] = useState(false);

  async function check(text) {
    setErr(''); setBusy(true); setLastText(text);
    try { setRes(await api('/mitra/scan', { method: 'POST', body: { text } })); }
    catch (e) { setRes(null); setErr(e.message); }
    finally { setBusy(false); }
  }

  async function checkin(payment) {
    const r = await api(`/mitra/bookings/${res.booking.id}/checkin`, { method: 'POST', body: payment ? { settle: true, payment } : {} });
    toast(payment ? `${rp(res.due_onsite)} diterima${r.change ? `, kembalian ${rp(r.change)}` : ''}. ${res.booking.customer_name} sudah check-in.` : `${res.booking.customer_name} sudah check-in.`);
    setPaying(false);
    today.reload();
    await check(lastText);
  }
  async function checkinNoPay() {
    setBusy(true);
    try { await checkin(null); } catch (e) { setErr(e.message); setBusy(false); }
  }

  async function undo() {
    setBusy(true);
    try {
      await api(`/mitra/bookings/${res.booking.id}/checkin`, { method: 'DELETE' });
      toast('Check-in dibatalkan.');
      today.reload();
      await check(lastText);
    } catch (e) { setErr(e.message); setBusy(false); }
  }

  const next = () => { setRes(null); setErr(''); setCode(''); };
  const b = res?.booking;

  return (
    <>
      <div className="dhead"><div><h1>Scan tiket</h1><span className="mute" style={{ fontSize: 13 }}>Pindai QR di tiket pemain, cek pembayarannya, lalu catat kedatangan.</span></div><CashierName /></div>

      <div className="scangrid">
        <div className="panel glass">
          <QrScanner onResult={check} paused={Boolean(res || err) || busy} />
          <form className="row" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); if (code.trim()) check(code); }}>
            <label className="fld" style={{ flex: 1 }}>Atau ketik kode tiket
              <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="FY-2212-A1B2C3" autoCapitalize="characters" autoComplete="off" spellCheck={false} />
            </label>
            <button className="btn pri" style={{ alignSelf: 'flex-end' }} disabled={busy || !code.trim()}>Cek</button>
          </form>
        </div>

        <div className="panel glass" aria-live="polite">
          {!res && !err && <div className="empty glass">Hasil scan muncul di sini.</div>}
          {err && (
            <div className="verdict bad"><b>Tiket tidak bisa dipakai</b><span>{err}</span></div>
          )}
          {b && (
            <>
              {(() => {
                const others = res.problems.filter((p) => !p.startsWith('Tiket sudah dipakai'));
                const done = b.checked_in_at && !others.length; // sudah masuk, tidak ada masalah lain
                const warns = done ? [] : res.warnings.filter((w) => !w.startsWith('Sisa bayar'));
                const cls = done ? 'good' : res.ok ? (warns.length ? 'warn' : 'good') : 'bad';
                return (
                  <div className={`verdict ${cls}`}>
                    <b>{done ? '✓ Sudah check-in' : res.ok ? 'Tiket valid' : 'Tidak bisa check-in'}</b>
                    {done ? <span>Tiket ini sudah dipakai. Jangan izinkan masuk dua kali dengan tiket yang sama.</span> : res.problems.map((p) => <span key={p}>{p}</span>)}
                    {warns.map((w) => <span key={w}>{w}</span>)}
                  </div>
                );
              })()}
              <div className="col" style={{ gap: 6 }}>
                <div className="row"><b style={{ fontSize: 22, color: 'var(--lime)' }}>{b.code}</b><StatusChip b={b} /></div>
                <b style={{ fontSize: 17 }}>{b.customer_name}</b>
                {b.customer_phone && <span className="mute small">{b.customer_phone}</span>}
                <span style={{ color: '#DCE7FF' }}>{court(b.court_name)} · {dLabel(b.play_date)} · {timeRange(b)}</span>
                <div className="kvs"><span>Total sewa</span><b>{rp(b.total)}</b></div>
                <div className="kvs"><span>Sudah dibayar</span><b>{rp(b.paid_amount)}</b></div>
                {res.due_onsite > 0 && <div className="kvs due"><span>Sisa bayar di kasir</span><b>{rp(res.due_onsite)}</b></div>}
                {b.checked_in_at && <span className="small" style={{ color: '#A7F3C0' }}>Check-in pukul {clock(b.checked_in_at)}{b.checked_in_by_name ? ` oleh ${b.checked_in_by_name}` : ''}</span>}
                {!res.signed && <span className="note">Kode diketik manual. Cocokkan nama pemain sebelum check-in.</span>}
              </div>
              <div className="col" style={{ gap: 8 }}>
                {res.ok && res.due_onsite === 0 && <button className="btn pri" disabled={busy} onClick={checkinNoPay}>Check-in sekarang</button>}
                {res.ok && res.due_onsite > 0 && <button className="btn pri" disabled={busy} onClick={() => setPaying(true)}>Terima {rp(res.due_onsite)} & check-in</button>}
                {b.checked_in_at && <button className="btn sm" disabled={busy} onClick={undo}>Batalkan check-in (salah catat)</button>}
              </div>
            </>
          )}
          {(res || err) && <button className="btn" onClick={next}>Scan tiket berikutnya</button>}
        </div>
      </div>

      {paying && b && <PayModal title="Terima sisa & check-in" due={res.due_onsite} subtitle={`${b.customer_name} · ${b.code}`} confirmLabel="Terima & check-in" onClose={() => setPaying(false)} onSubmit={checkin} />}

      <Loadable state={today}>{(d) => {
        const done = d.bookings.filter((x) => x.checked_in_at).length;
        return (
          <div className="panel glass">
            <div className="phd"><h2>Kedatangan hari ini</h2><span className="chip c-lime">{done} dari {d.bookings.length} sudah datang</span></div>
            {d.bookings.length ? (
              <div className="col" style={{ gap: 8 }}>
                {d.bookings.map((x) => (
                  <button key={x.id} className="arrival" onClick={() => check(x.code)} aria-label={`Buka booking ${x.code} ${x.customer_name}`}>
                    <b className="t">{x.start_hour}.00</b>
                    <span className="n"><b>{x.customer_name}</b><span className="mute small">{court(x.court_name)} · {x.code}{x.paid_amount < x.total ? ` · sisa ${rp(x.total - x.paid_amount)}` : ''}</span></span>
                    {x.checked_in_at ? <span className="chip c-ok">Hadir {clock(x.checked_in_at)}</span> : <span className="chip c-mute">Belum datang</span>}
                  </button>
                ))}
              </div>
            ) : <span className="mute">Belum ada booking hari ini.</span>}
          </div>
        );
      }}</Loadable>
    </>
  );
}
