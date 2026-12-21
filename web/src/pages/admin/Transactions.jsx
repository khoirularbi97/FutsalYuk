import { api } from '../../lib/api.js';
import { Loadable, useLoad } from '../../components/ui.jsx';
import { BookingTable } from '../mitra/Bookings.jsx';

export default function AdminTransactions() {
  const state = useLoad(() => api('/admin/transactions?limit=50'), []);
  return (
    <>
      <div className="dhead"><h1>Transaksi terbaru</h1></div>
      <Loadable state={state}>{(d) => <BookingTable title="50 transaksi terakhir" rows={d.bookings} showVenue />}</Loadable>
    </>
  );
}
