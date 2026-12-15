import { CheckCircle2, XCircle } from 'lucide-react';

// Daftar hak akses per role (sama dengan aturan di lib/roles.js & server). Hanya ditampilkan untuk admin.
const PERMS = [
  { label: 'Melihat Dashboard', ok: (a) => a.canDashboard },
  { label: 'Melihat Laporan Produksi & WIP', ok: (a) => a.canViewLaporan },
  { label: 'Export laporan ke Excel', ok: (a) => a.canExport },
  { label: 'Input & edit Produksi Harian', ok: (a) => a.canInput },
  { label: 'Input & edit Stok WIP', ok: (a) => a.canInput },
  { label: 'Menghapus data produksi / WIP', ok: (a) => a.canInput },
  { label: 'Melihat Master Gudang', ok: (a) => a.canMasterGudang },
  { label: 'Mengubah data barang di Master Gudang', ok: (a) => a.masterEditData },
  { label: 'Melihat harga barang', ok: (a) => a.masterViewHarga },
  { label: 'Mengubah harga barang', ok: (a) => a.masterEditHarga },
  { label: 'Input Transaksi Masuk', ok: (a) => a.masukCreate },
  { label: 'Input Transaksi Keluar', ok: (a) => a.keluarCreate },
  { label: 'Melihat Laporan Gudang SPBP & Summary Stok', ok: (a) => a.canLaporanGudang },
  { label: 'Melihat nilai (Rp) di Summary Stok', ok: (a) => a.summaryNilai },
  { label: 'Mengisi harga transaksi masuk', ok: (a) => a.editHarga },
  { label: 'Melihat harga & total nilai keluar di Laporan Gudang SPBP', ok: (a) => a.viewHarga },
  { label: 'Input & kelola stok Plywood', ok: (a) => a.plywoodPage },
  { label: 'Input & kelola stok Veneer', ok: (a) => a.veneerPage },
  { label: 'Melihat & export Laporan Stok Ply & Veneer', ok: (a) => a.canLaporanPlyVeneer },
  { label: 'Input Stok Log (masuk, keluar, jual)', ok: (a) => a.logPage },
  { label: 'Melihat & export Laporan Stok Log', ok: (a) => a.canLaporanLog },
  { label: 'Mengelola akun user', ok: (a) => a.canManageUsers },
];

export default function PermissionList({ access }) {
  return (
    <ul className="perm-list">
      {PERMS.map((p) => {
        const ok = p.ok(access);
        return (
          <li key={p.label} className={ok ? 'ok' : 'no'}>
            {ok ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
            <span>{p.label}</span>
          </li>
        );
      })}
    </ul>
  );
}
