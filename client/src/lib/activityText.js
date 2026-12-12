// Teks aktivitas (dipakai lonceng "Aktivitas Terbaru" dan halaman profil)
import { ClipboardList, Boxes, PackagePlus, PackageMinus, Warehouse, Tags } from 'lucide-react';

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
export const fmtTanggal = (ymd) => {
  const [y, m, d] = String(ymd || '').split('-').map(Number);
  return y ? `${d} ${BULAN[m - 1]} ${y}` : '-';
};
export const shiftLabel = (s) => String(s || '').replace('SHIFT ', 'Shift ');

// "baru saja", "5 menit lalu", "3 jam lalu", "kemarin 14.20", "8 Des, 14.20"
export function waktuRelatif(iso) {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return '';
  const diff = (Date.now() - t.getTime()) / 1000;
  if (diff < 60) return 'baru saja';
  if (diff < 3600) return `${Math.floor(diff / 60)} menit lalu`;
  const jam = t.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  const today = new Date();
  const sameDay = (a, b) => a.toDateString() === b.toDateString();
  if (sameDay(t, today)) return `${Math.floor(diff / 3600)} jam lalu`;
  const kemarin = new Date(today);
  kemarin.setDate(today.getDate() - 1);
  if (sameDay(t, kemarin)) return `kemarin ${jam}`;
  return `${t.getDate()} ${BULAN[t.getMonth()]}, ${jam}`;
}

export const ACTIVITY_ICON = { produksi: ClipboardList, wip: Boxes, masuk: PackagePlus, keluar: PackageMinus, master: Warehouse, kode: Tags };
const n = (v) => Number(v || 0).toLocaleString('id-ID');

// Kalimat aktivitas: { text: 'menginput Transaksi Masuk', meta: ['12 Des 2026', 'SJ 123', '5 barang'] }
export function describeActivity(i) {
  const tgl = i.tanggal ? fmtTanggal(i.tanggal) : null;
  const jml = Number(i.jumlah) || 1;
  if (i.jenis === 'produksi' || i.jenis === 'wip') {
    return {
      text: `${i.aksi === 'edit' ? 'mengubah' : 'menginput'} ${i.jenis === 'wip' ? 'Stok WIP' : 'Laporan Produksi'}`,
      meta: [tgl, i.jenis !== 'wip' && i.shift ? shiftLabel(i.shift) : null],
    };
  }
  if (i.jenis === 'masuk' || i.jenis === 'keluar') {
    const nama = i.jenis === 'masuk' ? 'Transaksi Masuk' : 'Transaksi Keluar';
    const pre = i.jenis === 'masuk' ? 'SJ' : 'PB';
    const doc = !i.ref ? null : String(i.ref).toUpperCase().startsWith(pre) ? i.ref : `${pre} ${i.ref}`;
    const verb = { input: 'menginput', edit: 'mengubah', harga: 'mengisi harga', hapus: 'menghapus' }[i.aksi] || 'mengubah';
    const unit = i.aksi === 'input' || i.aksi === 'harga' ? 'barang' : 'baris';
    return { text: `${verb} ${nama}`, meta: [tgl, doc, `${n(jml)} ${unit}`] };
  }
  if (i.jenis === 'master') {
    const verb = { input: 'menambah', edit: 'mengubah', harga: 'mengubah harga', hapus: 'menghapus' }[i.aksi] || 'mengubah';
    const where = i.aksi === 'hapus' ? 'dari Master Gudang' : 'di Master Gudang';
    if (jml > 1) return { text: `${verb} ${n(jml)} barang ${where}`, meta: [i.ref ? `terakhir ${i.ref}` : null] };
    return { text: `${verb} barang ${where}`, meta: [i.ref, i.keterangan] };
  }
  if (i.jenis === 'kode') {
    const verb = { input: 'menambah', edit: 'mengubah', hapus: 'menghapus' }[i.aksi] || 'mengubah';
    return { text: `${verb} Kode & Detail`, meta: [i.ref, i.keterangan] };
  }
  return { text: 'memperbarui data', meta: [tgl] };
}

// Ke mana item aktivitas dibuka: { to, state } — laporan pada tanggal itu / barang di Master Gudang
export function activityTarget(i) {
  if (i.jenis === 'masuk' || i.jenis === 'keluar') {
    return { to: '/laporan-gudang', state: { gudang: { tanggal: i.tanggal, kind: i.jenis, open: i.aksi !== 'hapus' } } };
  }
  if (i.jenis === 'master' || i.jenis === 'kode') {
    const ref = i.aksi !== 'hapus' ? i.ref || '' : '';
    return { to: '/master-gudang', state: { master: i.jenis === 'kode' ? { kode: ref } : { cari: ref } } };
  }
  return { to: '/laporan', state: { saved: { type: i.jenis, id: i.id, tanggal: i.tanggal, shift: i.shift } } };
}
