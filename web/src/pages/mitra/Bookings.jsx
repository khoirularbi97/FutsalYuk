import { useState } from 'react';
import { api } from '../../lib/api.js';
import { dLabel, rp, timeRange } from '../../lib/format.js';
import { Loadable, StatusChip, useLoad } from '../../components/ui.jsx';

export function BookingTable({ title, rows, showVenue }) {
  return (
    <div className="panel glass">
      <div className="phd"><h2>{title}</h2></div>
      <div className="tbox scroll">
        <table className="t stack">
          <thead><tr><th>Kode</th><th>Pemain</th>{showVenue && <th>Venue</th>}<th>Lap.</th><th>Jadwal</th><th>Status</th><th style={{ textAlign: 'right' }}>Diterima</th></tr></thead>
          <tbody>
            {rows.length ? rows.map((b) => (
              <tr key={b.id}>
                <td data-l="Kode"><b>{b.code}</b></td>
                <td data-l="Pemain">{b.customer_name}</td>
                {showVenue && <td data-l="Venue">{b.venue_name}</td>}
                <td data-l="Lap.">{b.court_name}</td>
                <td data-l="Jadwal">{dLabel(b.play_date)} · {timeRange(b)}</td>
                <td data-l="Status"><StatusChip b={b} /></td>
                <td data-l="Diterima" style={{ textAlign: 'right' }}>{b.status === 'batal' ? (b.refund_amount ? `Refund ${rp(b.refund_amount)}` : '—') : rp(b.paid_amount)}</td>
              </tr>
            )) : <tr><td colSpan={7} className="mute">Tidak ada data.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const FILTERS = [['', 'Semua status'], ['lunas', 'Lunas'], ['dp', 'DP belum lunas'], ['walkin', 'Walk-in'], ['batal', 'Dibatalkan']];

export default function MitraBookings() {
  const [status, setStatus] = useState('');
  const state = useLoad(() => api(`/mitra/bookings?status=${status}`), [status]);
  return (
    <>
      <div className="dhead">
        <h1>Semua booking</h1>
        <select className="sel" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Saring status">
          {FILTERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </div>
      <Loadable state={state}>{(d) => <BookingTable title={`${d.bookings.length} booking`} rows={d.bookings} />}</Loadable>
    </>
  );
}
