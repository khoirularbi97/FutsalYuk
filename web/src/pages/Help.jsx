import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { GUIDES, GUIDES_FOR, pdfUrl, printUrl } from '../lib/guides.js';
import { Markdown, guideTitle, guideToc } from '../components/Markdown.jsx';
import { Icon, Logo, Word } from '../components/ui.jsx';

/** Panduan pengguna di dalam aplikasi, sesuai peran, dengan tombol unduh PDF per panduan. */
export default function Help({ player = false }) {
  const { user } = useAuth();
  const keys = GUIDES_FOR[user?.role] || ['pemain'];
  const [key, setKey] = useState(keys[0]);
  const g = GUIDES[key];
  const toc = guideToc(g.md);
  useEffect(() => { window.scrollTo({ top: 0 }); }, [key]);

  const head = (
    <div className="ghead glass">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
        <b style={{ fontSize: 18 }}>{guideTitle(g.md)}</b>
        <span className="mute small">{g.desc}</span>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <a className="btn pri sm" href={pdfUrl(key)} download={`Panduan-${g.label}-FutsalYuk.pdf`} target="_blank" rel="noreferrer">{Icon.download}Unduh PDF</a>
        <a className="btn sm" href={printUrl(key)} target="_blank" rel="noreferrer">Buka versi cetak</a>
      </div>
    </div>
  );
  const body = (
    <>
      {keys.length > 1 && (
        <div className="chips gtabs" role="tablist" aria-label="Pilih panduan">
          {keys.map((k) => <button key={k} role="tab" aria-selected={k === key} aria-pressed={k === key} onClick={() => setKey(k)}>Panduan {GUIDES[k].label}</button>)}
        </div>
      )}
      {head}
      <nav className="gtoc" aria-label="Daftar isi">{toc.map((t) => <a key={t.id} href={`#${t.id}`} onClick={(e) => { e.preventDefault(); document.getElementById(t.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>{t.text}</a>)}</nav>
      <article className="guide glass"><Markdown md={g.md} skipTitle /></article>
    </>
  );

  if (player) {
    return (
      <>
        <div className="ptop"><div style={{ display: 'flex', gap: 10, alignItems: 'center' }}><Link className="back glass" to="/app/profil" aria-label="Kembali">{Icon.back}</Link><h1 style={{ fontSize: 22, fontWeight: 800 }}>Panduan</h1></div></div>
        <div style={{ padding: '0 16px 120px', display: 'flex', flexDirection: 'column', gap: 14 }}>{body}</div>
      </>
    );
  }
  return (
    <>
      <div className="dhead"><div><h1>Panduan pengguna</h1><span className="mute" style={{ fontSize: 13 }}>Langkah-langkah memakai FutsalYuk. Bisa diunduh sebagai PDF untuk dicetak atau dibagikan ke staf.</span></div></div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 860 }}>{body}</div>
    </>
  );
}

/** Versi cetak (terang, A4) di /panduan/:key. Dipakai juga untuk membuat file PDF. Tidak perlu login. */
export function GuidePrint() {
  const { key } = useParams();
  const g = GUIDES[key];
  useEffect(() => {
    document.documentElement.classList.add('printmode');
    if (g) document.title = `${guideTitle(g.md)} · FutsalYuk`;
    return () => document.documentElement.classList.remove('printmode');
  }, [g]);
  if (!g) return <div className="gprint"><p>Panduan tidak ditemukan. <a href="/">Kembali</a></p></div>;
  const toc = guideToc(g.md);
  return (
    <div className="gprint">
      <header className="gcover">
        <div className="gbrand"><Logo size={44} /><b><Word /></b></div>
        <h1>{guideTitle(g.md)}</h1>
        <p>{g.desc}</p>
        <span className="gdate">Versi {new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(new Date())}</span>
        <button className="gprintbtn" onClick={() => window.print()}>Cetak / simpan PDF</button>
      </header>
      <section className="gtocp"><b>Daftar isi</b><ol>{toc.map((t) => <li key={t.id}><a href={`#${t.id}`}>{t.text.replace(/^\d+\.\s*/, '')}</a></li>)}</ol></section>
      <article className="guide"><Markdown md={g.md} skipTitle eager /></article>
      <footer className="gfoot">FutsalYuk · Panduan {g.label}</footer>
    </div>
  );
}
