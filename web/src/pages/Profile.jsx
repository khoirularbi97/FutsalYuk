import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../auth.jsx';
import { Icon, useToast } from '../components/ui.jsx';

const ROLE = { pemain: 'Pemain', mitra: 'Mitra (pemilik lapangan)', admin: 'SuperAdmin' };

/** Profil akun untuk semua peran: nama, email, nomor WhatsApp, dan kata sandi. */
export default function Profile({ player = false }) {
  const { user, login } = useAuth();
  const toast = useToast();
  const [f, setF] = useState({ name: user.name || '', email: user.email || '', phone: user.phone || '' });
  const [pw, setPw] = useState({ current: '', next: '', again: '' });
  const [err, setErr] = useState('');
  const [pwErr, setPwErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const setP = (k) => (e) => setPw({ ...pw, [k]: e.target.value });
  const changed = f.name !== (user.name || '') || f.email !== (user.email || '') || f.phone !== (user.phone || '');

  async function save(e) {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      const r = await api('/auth/me', { method: 'PATCH', body: f });
      login({ token: r.token, user: r.user });
      setF({ name: r.user.name || '', email: r.user.email || '', phone: r.user.phone || '' });
      toast('Profil disimpan.');
    } catch (x) { setErr(x.message); }
    finally { setBusy(false); }
  }

  async function changePw(e) {
    e.preventDefault();
    setPwErr('');
    if (pw.next !== pw.again) { setPwErr('Ulangi kata sandi baru dengan sama persis'); return; }
    setBusy(true);
    try {
      await api('/auth/password', { method: 'POST', body: { current: pw.current, next: pw.next } });
      setPw({ current: '', next: '', again: '' });
      toast('Kata sandi diganti.');
    } catch (x) { setPwErr(x.message); }
    finally { setBusy(false); }
  }

  const initials = (user.name || '?').split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  const body = (
    <>
      <div className="glass" style={{ borderRadius: 18, padding: 16, display: 'flex', gap: 14, alignItems: 'center' }}>
        <div className="avatar">{initials}</div>
        <div style={{ display: 'flex', flexDirection: 'column' }}><b style={{ fontSize: 18 }}>{user.name}</b><span className="mute small">{ROLE[user.role]}</span></div>
      </div>

      <form className="panel glass" onSubmit={save}>
        <h2 style={{ fontSize: 17 }}>Data akun</h2>
        <label className="fld">Nama{user.role === 'pemain' && <span className="mute small"> (tampil di booking & ulasan)</span>}<input required minLength={2} maxLength={60} value={f.name} onChange={set('name')} autoComplete="name" /></label>
        <label className="fld">Email<input type="email" value={f.email} onChange={set('email')} autoComplete="email" placeholder="nama@email.com" /></label>
        <label className="fld">Nomor WhatsApp<input inputMode="tel" value={f.phone} onChange={set('phone')} autoComplete="tel" placeholder="0812xxxxxxxx" /></label>
        <span className="note">Email atau nomor WhatsApp dipakai untuk masuk. Minimal salah satu harus diisi.</span>
        {err && <span className="err" role="alert">{err}</span>}
        <button className="btn pri" style={{ alignSelf: 'flex-start' }} disabled={busy || !changed}>Simpan profil</button>
      </form>

      {player && (
        <Link to="/app/bantuan" className="panel glass" style={{ textDecoration: 'none', color: '#fff', flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <span style={{ fontSize: 26 }} aria-hidden="true">📘</span>
          <span style={{ flex: 1, display: 'flex', flexDirection: 'column' }}><b>Panduan pemain</b><span className="mute small">Cara booking, bayar, tiket, batal & ulasan. Bisa diunduh PDF.</span></span>
          <span aria-hidden="true">›</span>
        </Link>
      )}

      <form className="panel glass" onSubmit={changePw}>
        <h2 style={{ fontSize: 17 }}>Ganti kata sandi</h2>
        <label className="fld">Kata sandi lama<input type="password" required value={pw.current} onChange={setP('current')} autoComplete="current-password" /></label>
        <label className="fld">Kata sandi baru<input type="password" required minLength={8} value={pw.next} onChange={setP('next')} autoComplete="new-password" placeholder="Minimal 8 karakter" /></label>
        <label className="fld">Ulangi kata sandi baru<input type="password" required minLength={8} value={pw.again} onChange={setP('again')} autoComplete="new-password" /></label>
        {pwErr && <span className="err" role="alert">{pwErr}</span>}
        <button className="btn" style={{ alignSelf: 'flex-start' }} disabled={busy}>Ganti kata sandi</button>
      </form>
    </>
  );

  if (player) {
    return (
      <>
        <div className="ptop"><div style={{ display: 'flex', gap: 10, alignItems: 'center' }}><Link className="back glass" to="/app" aria-label="Kembali">{Icon.back}</Link><h1 style={{ fontSize: 22, fontWeight: 800 }}>Profil</h1></div></div>
        <div style={{ padding: '0 18px 120px', display: 'flex', flexDirection: 'column', gap: 14 }}>{body}</div>
      </>
    );
  }
  return (
    <>
      <div className="dhead"><div><h1>Profil akun</h1><span className="mute" style={{ fontSize: 13 }}>Ubah nama, kontak, dan kata sandi.</span></div></div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 560 }}>{body}</div>
    </>
  );
}
