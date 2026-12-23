import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { rp } from '../lib/format.js';
import { InstallButton, Logo, Stars, Word } from '../components/ui.jsx';

const APK_URL = 'https://github.com/khoirularbi97/FutsalYuk/releases/latest';

const PLAYER = [
  ['📅', 'Jadwal real-time', 'Lihat jam kosong tiap lapangan tanpa telepon atau chat admin.'],
  ['📱', 'Bayar QRIS', 'Bayar DP 50% atau lunas dari e-wallet dan mobile banking apa pun.'],
  ['🎟️', 'Tiket QR', 'Datang, tunjukkan QR ke kasir, langsung main.'],
  ['🏷️', 'Promo jam sepi', 'Harga coret otomatis di jam promo, plus kode voucher.'],
  ['⭐', 'Rating & ulasan', 'Pilih lapangan dari pengalaman pemain lain.'],
  ['🔔', 'Pengingat main', 'Notifikasi 2 jam sebelum jadwal, biar tim tidak telat.'],
];
const MITRA = [
  ['🗓️', 'Jadwal online 24 jam', 'Booking masuk sendiri, slot terkunci otomatis, tidak ada jadwal bentrok.'],
  ['💵', 'Kasir & rekap kas', 'Catat walk-in tunai/QRIS/transfer, hitung kembalian, tutup kas harian.'],
  ['📷', 'Scan tiket', 'Cek pembayaran dan catat kedatangan dalam sekali pindai.'],
  ['📈', 'Tarif & promo', 'Harga malam/akhir pekan dan diskon jam sepi untuk mengisi lapangan kosong.'],
];
const FAQ = [
  ['Berapa biaya untuk pemain?', (d) => `Harga sewa sesuai tarif lapangan, ditambah biaya layanan ${rp(d?.service_fee ?? 5000)} per booking. Tidak ada biaya pendaftaran.`],
  ['Bisa bayar DP dulu?', () => 'Bisa. Bayar uang muka 50% di aplikasi, sisanya dibayar di kasir saat datang (tunai, QRIS, atau transfer).'],
  ['Bagaimana kalau batal?', () => 'Batal 24 jam atau lebih sebelum main: uang kembali penuh. Kurang dari 24 jam: kembali 50%. Kalau venue yang membatalkan, uang kembali penuh.'],
  ['Pemilik lapangan bayar berapa?', (d) => `Gabung gratis dan langsung bisa menerima booking online. Fitur kasir, scan tiket, rekap kas, promo, dan tarif dinamis ada di paket Pro mulai ${rp(d?.pro.price_month ?? 99000)}/bulan, dengan uji coba ${d?.pro.trial_days ?? 30} hari.`],
  ['Perlu pasang aplikasi?', () => 'Tidak wajib. FutsalYuk jalan di browser HP. Bisa juga dipasang ke layar utama (PWA) atau unduh APK Android.'],
];

export default function Landing() {
  const [d, setD] = useState(null);
  const [venues, setVenues] = useState([]);
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    document.title = 'FutsalYuk · Booking lapangan futsal dari HP';
    api('/public/landing').then(setD).catch(() => {});
    api('/venues?sort=rating').then((r) => setVenues(r.venues.slice(0, 6))).catch(() => {});
  }, []);
  const s = d?.stats;

  return (
    <div className="lp">
      <header className="lp-nav">
        <a href="#top" className="lp-brand" aria-label="FutsalYuk, ke atas"><Logo size={36} /><b><Word /></b></a>
        <nav className={menu ? 'open' : ''} aria-label="Navigasi halaman">
          <a href="#pemain" onClick={() => setMenu(false)}>Pemain</a>
          <a href="#mitra" onClick={() => setMenu(false)}>Pemilik lapangan</a>
          <a href="#harga" onClick={() => setMenu(false)}>Harga</a>
          <a href="#faq" onClick={() => setMenu(false)}>FAQ</a>
          <Link to="/login" className="btn sm">Masuk</Link>
        </nav>
        <button className="lp-burger" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d={menu ? 'M6 6l12 12M18 6L6 18' : 'M4 7h16M4 12h16M4 17h16'} /></svg>
        </button>
      </header>

      <main>
        <section id="top" className="lp-hero">
          <div className="lp-hero-txt">
            <span className="lp-kicker">⚽ Marketplace lapangan futsal</span>
            <h1>Booking lapangan futsal <span>tanpa telepon-teleponan.</span></h1>
            <p>Cek jam kosong, bayar QRIS, tunjukkan tiket QR, langsung main. Untuk pemilik lapangan: jadwal online, kasir, dan rekap kas dalam satu aplikasi.</p>
            <div className="lp-cta">
              <Link to="/login?daftar=pemain" className="btn pri lg">Cari lapangan</Link>
              <Link to="/login?daftar=mitra" className="btn lg">Daftarkan lapanganmu</Link>
            </div>
            {s && (
              <dl className="lp-stats">
                <div><dt>Venue aktif</dt><dd>{s.venues}</dd></div>
                <div><dt>Lapangan</dt><dd>{s.courts}</dd></div>
                <div><dt>Booking</dt><dd>{s.bookings.toLocaleString('id-ID')}+</dd></div>
                {s.rating && <div><dt>Rating rata-rata</dt><dd>★ {String(s.rating).replace('.', ',')}</dd></div>}
              </dl>
            )}
          </div>
          <div className="lp-phone" aria-hidden="true">
            <div className="lp-screen">
              <div className="lp-mini-top"><b>Lapangan Garuda</b><span>Rp120.000/jam</span></div>
              <div className="lp-mini-slots">
                {['08', '09', '10', '11', '16', '17', '18', '19', '20'].map((h, i) => <span key={h} className={i === 6 || i === 7 ? 'on' : i === 4 ? 'off' : ''}>{h}.00</span>)}
              </div>
              <div className="lp-mini-sum">Lap. 1 · 18.00–20.00 · 2 jam<br /><b>DP Rp125.000</b></div>
              <div className="lp-mini-btn">Bayar QRIS</div>
            </div>
            <img src="/ball.png" alt="" className="lp-ball" width="120" height="120" />
          </div>
        </section>

        <section className="lp-sec" id="cara">
          <h2>Main futsal dalam 3 langkah</h2>
          <ol className="lp-steps">
            <li><b>Pilih lapangan</b><span>Cari berdasarkan lokasi, harga, atau rating. Lihat foto lapangan dan fasilitasnya.</span></li>
            <li><b>Pilih jam & bayar</b><span>Ketuk jam kosong, pilih DP atau lunas, bayar QRIS. Slot dikunci untukmu.</span></li>
            <li><b>Tunjukkan tiket QR</b><span>Kasir memindai tiket, sisa DP dibayar di tempat, langsung main.</span></li>
          </ol>
        </section>

        <section className="lp-sec" id="pemain">
          <span className="lp-kicker">Untuk pemain</span>
          <h2>Semua yang tim butuhkan sebelum kick-off</h2>
          <div className="lp-grid">{PLAYER.map(([i, t, x]) => <div key={t} className="lp-card glass"><span className="lp-ic" aria-hidden="true">{i}</span><b>{t}</b><span>{x}</span></div>)}</div>
        </section>

        {venues.length > 0 && (
          <section className="lp-sec">
            <span className="lp-kicker">Venue di FutsalYuk</span>
            <h2>Lapangan pilihan{s?.areas?.length ? ` di ${s.areas.slice(0, 3).join(', ')}` : ''}</h2>
            <div className="lp-venues">
              {venues.map((v) => (
                <Link key={v.id} to="/login?daftar=pemain" className="lp-venue glass">
                  <div className="lp-vimg" style={v.photo_url ? { backgroundImage: `url(${v.photo_url})` } : undefined}>{v.promo && <span className="ptag">🏷️ {v.promo}</span>}</div>
                  <div className="lp-vbody">
                    <b>{v.name}</b>
                    <span className="mute small">{v.area}{v.courts ? ` · ${v.courts} lapangan` : ''}</span>
                    <div className="row">
                      <span className="small">{v.rating_count ? <><Stars value={v.rating_avg} size={12} /> {String(v.rating_avg).replace('.', ',')}</> : 'Baru'}</span>
                      <b className="small">{v.price_from !== v.price_to ? 'mulai ' : ''}{rp(v.price_from ?? v.price_per_hour)}/jam</b>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        <section className="lp-sec lp-mitra" id="mitra">
          <span className="lp-kicker">Untuk pemilik lapangan</span>
          <h2>Lapangan penuh, kasir rapi, laporan jelas</h2>
          <p className="lp-lead">Tinggalkan buku jadwal dan chat WhatsApp satu per satu. Pemain booking dan bayar sendiri, kamu fokus melayani di lapangan.</p>
          <div className="lp-grid two">{MITRA.map(([i, t, x]) => <div key={t} className="lp-card glass"><span className="lp-ic" aria-hidden="true">{i}</span><b>{t}</b><span>{x}</span></div>)}</div>
        </section>

        <section className="lp-sec" id="harga">
          <span className="lp-kicker">Harga untuk mitra</span>
          <h2>Gabung gratis. Upgrade kalau butuh.</h2>
          <div className="lp-plans">
            <div className="lp-plan glass">
              <b className="lp-pname">Gratis</b>
              <div className="lp-price">Rp0<span>/bulan</span></div>
              <ul className="prolist">{(d?.pro.free_features || ['Tampil di aplikasi FutsalYuk', 'Terima booking & pembayaran online']).map((f) => <li key={f}>{f}</li>)}</ul>
              <Link to="/login?daftar=mitra" className="btn">Daftar gratis</Link>
            </div>
            <div className="lp-plan glass pro">
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><b className="lp-pname">Pro</b><span className="probadge">UJI COBA {d?.pro.trial_days ?? 30} HARI</span></div>
              <div className="lp-price">{rp(d?.pro.price_month ?? 99000)}<span>/bulan</span></div>
              <span className="small" style={{ color: '#DCE7FF' }}>Semua fitur Gratis, ditambah:</span>
              <ul className="prolist">{(d?.pro.features || []).map((f) => <li key={f}>{f}</li>)}</ul>
              {d && <span className="mute small">3 bulan {rp(d.pro.packages[1].amount)} · 12 bulan {rp(d.pro.packages[2].amount)} (bayar 10 bulan)</span>}
              <Link to="/login?daftar=mitra" className="btn pri">Coba Pro {d?.pro.trial_days ?? 30} hari gratis</Link>
            </div>
          </div>
          <p className="mute small" style={{ textAlign: 'center' }}>Pemain membayar biaya layanan {rp(d?.service_fee ?? 5000)} per booking. Tidak ada komisi yang dipotong dari harga sewa mitra.</p>
        </section>

        <section className="lp-sec" id="faq">
          <h2>Pertanyaan yang sering ditanyakan</h2>
          <div className="lp-faq">
            {FAQ.map(([q, a]) => <details key={q} className="glass"><summary>{q}</summary><p>{a(d)}</p></details>)}
          </div>
        </section>

        <section className="lp-sec lp-final">
          <h2>Siap main malam ini?</h2>
          <p>Gratis daftar, tanpa unduh. Buka dari browser HP atau pasang ke layar utama.</p>
          <div className="lp-cta" style={{ justifyContent: 'center' }}>
            <Link to="/login?daftar=pemain" className="btn pri lg">Mulai booking</Link>
            <InstallButton />
            <a className="btn lg" href={APK_URL} target="_blank" rel="noreferrer">Unduh APK Android</a>
          </div>
        </section>
      </main>

      <footer className="lp-foot">
        <div className="lp-brand"><Logo size={36} /><b><Word /></b></div>
        <span className="mute small">Marketplace reservasi lapangan futsal · Cikarang & sekitarnya</span>
        <nav className="lp-flinks" aria-label="Tautan bawah"><a href="#pemain">Pemain</a><a href="#mitra">Mitra</a><a href="#harga">Harga</a><a href="#faq">FAQ</a><Link to="/login">Masuk</Link></nav>
        <span className="mute small">© {new Date().getFullYear()} FutsalYuk</span>
      </footer>
    </div>
  );
}
