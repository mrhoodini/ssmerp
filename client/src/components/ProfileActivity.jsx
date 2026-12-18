import { Link } from 'react-router-dom';
import { Activity, ChevronRight, ClipboardList } from 'lucide-react';
import { ACTIVITY_ICON, describeActivity, activityTarget, isCore, waktuRelatif } from '../lib/activityText';
import { accessOf, rolesOf } from '../lib/roles';

const ICON_CLASS = { produksi: 'prod', wip: 'wip', masuk: 'masuk', keluar: 'keluar', master: 'master', kode: 'master' };
const cap = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

// Kartu "Aktivitas" di halaman profil: jumlah input bulan ini + riwayat input terakhir
// (produksi / WIP / transaksi gudang / Master Gudang).
//  info    : hasil GET /api/auth/me atau GET /api/users/:id/profile
//  person  : user pemilik profil (dipakai selagi info belum termuat)
//  self    : true = profil sendiri, false = profil user lain (dibuka admin / owner)
//  viewer  : user yang sedang login — menentukan item mana yang bisa diklik
export default function ProfileActivity({ info, person, self, viewer }) {
  const target = info?.user || person;
  const ta = accessOf(target);
  const tr = rolesOf(target);
  const va = accessOf(viewer);
  const s = info?.stats;

  // Kotak jumlah: hanya yang sesuai role pemilik profil (atau yang memang ada isinya)
  const tiles = [
    { key: 'produksi_bulan_ini', label: 'Input produksi', show: ta.canInput },
    { key: 'wip_bulan_ini', label: 'Input stok WIP', show: ta.canInput },
    { key: 'masuk_bulan_ini', label: 'Transaksi masuk', show: ta.masukCreate },
    { key: 'keluar_bulan_ini', label: 'Transaksi keluar', show: ta.keluarCreate },
    { key: 'harga_bulan_ini', label: 'Harga diisi', show: tr.includes('gudang_finance') },
    { key: 'master_bulan_ini', label: 'Perubahan Master Gudang', show: tr.includes('master_gudang') },
  ].filter((t) => t.show || (s && s[t.key] > 0));

  const items = [
    ...(info?.recent || []).map((r) => ({
      jenis: r.jenis, id: r.id, tanggal: r.tanggal, shift: r.shift, aksi: r.dibuat ? 'input' : 'edit', waktu: r.updated_at || r.created_at,
    })),
    ...(info?.recent_gudang || []),
  ]
    .sort((a, b) => new Date(b.waktu) - new Date(a.waktu))
    .slice(0, 8);

  const linkOf = (i) => {
    if (i.jenis === 'produksi' || i.jenis === 'wip') {
      if (self && va.canInput) return { to: i.jenis === 'produksi' ? `/input-produksi?edit=${i.id}` : `/wip?edit=${i.id}`, title: 'Buka untuk diedit' };
      return va.canViewLaporan ? { ...activityTarget(i), title: 'Lihat di Laporan Produksi & WIP' } : null;
    }
    if (i.jenis === 'masuk' || i.jenis === 'keluar') {
      return (i.jenis === 'masuk' ? va.masukView : va.keluarView) ? { ...activityTarget(i), title: 'Lihat di Laporan Gudang SPBP' } : null;
    }
    if (i.jenis === 'plywood' || i.jenis === 'veneer') {
      if (i.jenis === 'plywood' ? va.plywoodPage : va.veneerPage) return { ...activityTarget(i), title: `Buka Input Stok ${i.jenis === 'plywood' ? 'Plywood' : 'Veneer'}` };
      return va.canLaporanPlyVeneer ? { to: '/laporan-stok-ply-veneer', state: { plyVeneer: { jenis: i.jenis } }, title: 'Lihat di Laporan Stok Ply & Veneer' } : null;
    }
    if (isCore(i.jenis)) {
      if (va.corePage) return { ...activityTarget(i), title: 'Buka Input Stok Veneer Core' };
      return va.canLaporanPlyVeneer ? { to: '/laporan-stok-ply-veneer', state: { plyVeneer: { jenis: 'core' } }, title: 'Lihat di Laporan Stok Ply & Veneer' } : null;
    }
    if (i.jenis === 'log') {
      if (va.logPage) return { ...activityTarget(i), title: 'Buka Input Stok Log' };
      return va.canLaporanLog ? { to: '/laporan-stok-log', title: 'Lihat di Laporan Stok Log' } : null;
    }
    if (i.jenis === 'hrd') return va.hrdPage ? { ...activityTarget(i), title: 'Buka di HRD' } : null;
    return va.canMasterGudang ? { ...activityTarget(i), title: 'Lihat di Master Gudang' } : null;
  };

  return (
    <div className="content-card card-pad">
      <div className="card-title"><Activity size={18} /> {self ? 'Aktivitas Saya' : 'Aktivitas'}</div>
      {tiles.length > 0 && (
        <div className="mini-stats">
          {tiles.map((t) => (
            <div key={t.key}><b>{s ? s[t.key] : '—'}</b><span>{t.label}<br />bulan ini</span></div>
          ))}
        </div>
      )}
      {info && items.length === 0 && (
        <p className="muted-note">{self ? 'Belum ada data yang Anda input atau ubah.' : 'Belum ada data yang diinput atau diubah user ini.'}</p>
      )}
      {items.length > 0 && (
        <ul className="activity-list">
          {items.map((i) => {
            const Icon = ACTIVITY_ICON[i.jenis] || ClipboardList;
            const d = describeActivity(i);
            const link = linkOf(i);
            const body = (
              <>
                <span className={`act-icon ${ICON_CLASS[i.jenis] || 'prod'}`}><Icon size={15} /></span>
                <span className="act-text">
                  <b>{cap(d.text)}</b>
                  <small>{[...d.meta.filter(Boolean), waktuRelatif(i.waktu)].join(' · ')}</small>
                </span>
                {link && <ChevronRight size={15} className="act-go" />}
              </>
            );
            return (
              <li key={i.jenis === 'produksi' || i.jenis === 'wip' ? `${i.jenis}-${i.id}` : `g-${i.id}`}>
                {link ? <Link to={link.to} state={link.state} title={link.title}>{body}</Link> : <div>{body}</div>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
