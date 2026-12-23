import { Link } from 'react-router-dom';
import { usePlan } from '../lib/plan.js';
import { Spinner } from './ui.jsx';

/** Kartu ajakan upgrade untuk fitur Pro. */
export function ProUpsell({ feature, compact = false, note }) {
  const plan = usePlan();
  return (
    <div className={`panel glass proups ${compact ? 'compact' : ''}`}>
      <span className="probadge">PRO</span>
      <b style={{ fontSize: compact ? 15 : 18 }}>{feature} termasuk paket Pro</b>
      {note && <span className="small" style={{ color: '#DCE7FF' }}>{note}</span>}
      {!compact && plan && (
        <ul className="prolist">{plan.pro_features.map((f) => <li key={f}>{f}</li>)}</ul>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <Link className="btn pri" to="/mitra/paket">Lihat paket Pro</Link>
        {plan && <span className="mute small">mulai Rp{plan.price_month.toLocaleString('id-ID')}/bulan</span>}
      </div>
    </div>
  );
}

/** Tampilkan isi hanya kalau venue Pro; selain itu tampilkan ajakan upgrade. */
export function ProGate({ feature, children, title, note }) {
  const plan = usePlan();
  if (!plan) return <Spinner />;
  if (plan.pro) return children;
  return (
    <>
      {title && <div className="dhead"><div><h1>{title}</h1></div></div>}
      <ProUpsell feature={feature} note={note} />
    </>
  );
}

/** Pita status di dasbor: uji coba / hampir habis / sudah Gratis. */
export function PlanBanner() {
  const plan = usePlan();
  if (!plan) return null;
  if (plan.status === 'free') {
    return <Link to="/mitra/paket" className="planbar free"><b>Paket Gratis</b><span>Kasir walk-in, scan tiket, rekap kas, promo & tarif malam terkunci. Aktifkan Pro →</span></Link>;
  }
  if (plan.status === 'trial') {
    return <Link to="/mitra/paket" className="planbar trial"><b>Uji coba Pro · sisa {plan.days_left} hari</b><span>Semua fitur Pro terbuka sampai {plan.plan_until}. Berlangganan supaya tidak terputus →</span></Link>;
  }
  if (plan.days_left <= 7) {
    return <Link to="/mitra/paket" className="planbar trial"><b>Pro berakhir dalam {plan.days_left} hari</b><span>Perpanjang sekarang supaya fitur Pro tidak terputus →</span></Link>;
  }
  return null;
}
