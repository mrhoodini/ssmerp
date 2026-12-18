import { Flag, PackageMinus, PackagePlus, PackageCheck } from 'lucide-react';
import { fmtTanggal } from '../lib/gudang';
import { fmtInt, fmtM3 } from '../lib/plyVeneer';

// Stok awal, penerimaan, pengeluaran & stok akhir (m = mutasi dari server: { from, to, awal, masuk, keluar, akhir }).
// Stok awal = stok akhir bulan sebelumnya; stok akhir = stok awal + penerimaan - pengeluaran.
export default function MutasiStok({ m }) {
  const kotak = [
    ['awal', 'Stok awal', `per ${m ? fmtTanggal(m.from) : '-'}`, Flag, ''],
    ['masuk', 'Penerimaan', 'crate masuk', PackagePlus, 'ok'],
    ['keluar', 'Pengeluaran', 'crate keluar', PackageMinus, 'off'],
    ['akhir', 'Stok akhir', `per ${m ? fmtTanggal(m.to) : '-'}`, PackageCheck, ''],
  ];
  return (
    <div className="u-stats pv-stats">
      {kotak.map(([k, label, ket, Icon, cls]) => (
        <div key={k}>
          <span className={`u-stat-icon ${cls}`}><Icon size={18} /></span>
          <b>{m ? fmtInt(m[k].crate) : '—'}</b>
          <small>{label} <span className="u-muted">({ket})</span><br /><span className="u-muted">{m ? `${fmtInt(m[k].pcs)} pcs · ${fmtM3(m[k].m3)} m³` : '—'}</span></small>
        </div>
      ))}
    </div>
  );
}
