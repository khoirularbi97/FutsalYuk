import { useState } from 'react';
import { useAuth } from '../auth.jsx';
import { api } from '../lib/api.js';
import { InstallButton, Logo, useToast } from '../components/ui.jsx';
import { ViewModeSwitch } from '../components/ViewMode.jsx';

const DEMO = import.meta.env.VITE_DEMO !== 'false';
const DEMO_ACCOUNTS = [['Pemain', 'arbi@futsalyuk.id'], ['Mitra', 'mitra@futsalyuk.id'], ['Admin', 'admin@futsalyuk.id']];

export default function Login() {
  const { login } = useAuth();
  const toast = useToast();
  // /login?daftar=mitra atau ?daftar=pemain (dari landing page) langsung membuka form daftar.
  const daftar = new URLSearchParams(window.location.search).get('daftar');
  const [mode, setMode] = useState(daftar ? 'up' : 'in');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [f, setF] = useState({ login: '', password: '', name: '', contact: '', role: daftar === 'mitra' ? 'mitra' : 'pemain' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e, body, path) {
    e?.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const s = await api(path, { method: 'POST', body });
      login(s);
      toast(`Selamat datang, ${s.user.name}!`);
    } catch (x) {
      setErr(x.message);
    } finally {
      setBusy(false);
    }
  }

  const signIn = (e) => submit(e, { login: f.login, password: f.password }, '/auth/login');
  const signUp = (e) => {
    const isEmail = f.contact.includes('@');
    submit(e, { name: f.name, password: f.password, role: f.role, [isEmail ? 'email' : 'phone']: f.contact }, '/auth/register');
  };

  return (
    <section className="login">
      <div className={`lcard glass ${mode === 'up' ? 'up' : ''}`}>
        <form className={`lform up ${mode === 'up' ? '' : 'off'}`} onSubmit={signUp}>
          <h2 style={{ fontSize: 30 }}>Buat akun</h2>
          <span className="mute" style={{ fontSize: 13, marginTop: -6 }}>Gratis, cuma butuh semenit.</span>
          <label className="fld">Nama lengkap<input required value={f.name} onChange={set('name')} autoComplete="name" /></label>
          <label className="fld">Email atau nomor WhatsApp<input required value={f.contact} onChange={set('contact')} autoComplete="username" /></label>
          <label className="fld">Kata sandi<input required type="password" minLength={8} value={f.password} onChange={set('password')} autoComplete="new-password" placeholder="Minimal 8 karakter" /></label>
          <div className="seg" role="group" aria-label="Daftar sebagai">
            <button type="button" aria-pressed={f.role === 'pemain'} onClick={() => setF({ ...f, role: 'pemain' })}>Pemain<small>Cari & booking</small></button>
            <button type="button" aria-pressed={f.role === 'mitra'} onClick={() => setF({ ...f, role: 'mitra' })}>Pemilik lapangan<small>Kelola jadwal</small></button>
          </div>
          {mode === 'up' && err && <span className="err" role="alert">{err}</span>}
          <button className="btn pri" disabled={busy}>{busy ? 'Memproses…' : 'Buat akun'}</button>
          <div className="lswap">Sudah punya akun? <button type="button" onClick={() => { setMode('in'); setErr(''); }}>Masuk</button></div>
          {!(window.Capacitor?.isNativePlatform?.() || /Electron/.test(navigator.userAgent) || window.matchMedia?.('(display-mode: standalone)').matches) && (
            <a href="/" className="small" style={{ textAlign: 'center', color: '#DCE7FF' }}>← Kenalan dulu dengan FutsalYuk</a>
          )}
        </form>

        <form className={`lform in ${mode === 'in' ? '' : 'off'}`} onSubmit={signIn}>
          <h2 style={{ fontSize: 30 }}>Masuk</h2>
          <span className="mute" style={{ fontSize: 13, marginTop: -6 }}>Pakai email atau nomor WhatsApp yang terdaftar.</span>
          <label className="fld">Email atau nomor WhatsApp<input required value={f.login} onChange={set('login')} autoComplete="username" /></label>
          <label className="fld">Kata sandi<input required type="password" value={f.password} onChange={set('password')} autoComplete="current-password" /></label>
          {mode === 'in' && err && <span className="err" role="alert">{err}</span>}
          <button className="btn pri" disabled={busy}>{busy ? 'Memproses…' : 'Masuk'}</button>
          {DEMO && (
            <div className="col" style={{ gap: 8 }}>
              <span className="note">Akun demo (kata sandi demo1234):</span>
              <div className="seg">
                {DEMO_ACCOUNTS.map(([label, email]) => (
                  <button type="button" key={email} disabled={busy} onClick={() => submit(null, { login: email, password: 'demo1234' }, '/auth/login')}>{label}<small>{email.split('@')[0]}</small></button>
                ))}
              </div>
            </div>
          )}
          <div className="lswap">Belum punya akun? <button type="button" onClick={() => { setMode('up'); setErr(''); }}>Daftar</button></div>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}><InstallButton /><ViewModeSwitch compact /></div>
          {!(window.Capacitor?.isNativePlatform?.() || /Electron/.test(navigator.userAgent) || window.matchMedia?.('(display-mode: standalone)').matches) && (
            <a href="/" className="small" style={{ textAlign: 'center', color: '#DCE7FF' }}>← Kenalan dulu dengan FutsalYuk</a>
          )}
        </form>

        <div className="lpanel">
          <img src="/ball.png" alt="" className="fl b1" /><img src="/ball.png" alt="" className="fl b2" /><img src="/ball.png" alt="" className="fl b3" />
          <div className="lbrand"><Logo size={40} /><span>Futsal<span style={{ color: 'var(--cyan)' }}>Yuk</span></span></div>
          <div className="ltext">
            {mode === 'up' ? (
              <><h1>HALO, TEMAN BARU!</h1><b style={{ color: '#CFE0FF', fontSize: 13 }}>Gabung di FutsalYuk</b><span style={{ color: '#DCE7FF' }}>Pemain: cari lapangan dan bayar dari HP. Pemilik lapangan: kelola jadwal tanpa bentrok.</span></>
            ) : (
              <><h1>SELAMAT DATANG KEMBALI</h1><b style={{ color: '#CFE0FF', fontSize: 13 }}>Lapangan kosong, tinggal main</b><span style={{ color: '#DCE7FF' }}>Jadwal, booking, dan pembayaranmu tersimpan di satu tempat.</span></>
            )}
          </div>
        </div>
      </div>
      <img src="/ball.png" alt="" className="fl cornerball" />
    </section>
  );
}
