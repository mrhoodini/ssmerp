import { useEffect, useSyncExternalStore } from 'react';
import { fmtTanggal, shiftLabel } from './activityText';

// ---------------------------------------------------------------------------
// Aktivitas saat ini ("sedang apa") yang ikut terkirim bersama detak status online.
// Halaman / jendela edit memanggil useLiveDoing('Mengedit barang SPR001') selama jendela itu terbuka.
// Admin / owner / Manajemen User melihatnya di kolom Kehadiran (Manajemen User) & profil pengguna.
// ---------------------------------------------------------------------------

const stack = []; // jendela yang terbuka paling akhir = yang ditampilkan
const subs = new Set();
let seq = 0;
const notify = () => subs.forEach((fn) => fn());

export function useLiveDoing(text) {
  useEffect(() => {
    if (!text) return undefined;
    const entry = { id: ++seq, text: String(text) };
    stack.push(entry);
    notify();
    return () => {
      const i = stack.indexOf(entry);
      if (i >= 0) stack.splice(i, 1);
      notify();
    };
  }, [text]);
}

const current = () => (stack.length ? stack[stack.length - 1].text : null);

export function useLiveDoingValue() {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    current,
  );
}

// ---- Tampilan di Manajemen User / profil ----
const PAGE_LABEL = {
  '/': 'Dashboard',
  '/input-produksi': 'Input Produksi Harian',
  '/wip': 'Stok WIP',
  '/laporan': 'Laporan Produksi & WIP',
  '/master-gudang': 'Master Gudang',
  '/transaksi-masuk': 'Transaksi Masuk',
  '/transaksi-keluar': 'Transaksi Keluar',
  '/laporan-gudang': 'Laporan Gudang SPBP',
  '/stok-plywood': 'Input Stok Plywood',
  '/stok-veneer': 'Input Stok Veneer F/B',
  '/stok-veneer-core': 'Input Stok Veneer Core',
  '/laporan-stok-ply-veneer': 'Laporan Stok Ply & Veneer',
  '/input-stok-log': 'Input Stok Log',
  '/laporan-stok-log': 'Laporan Stok Log',
  '/hrd/veneer-fb': 'Kehadiran Veneer F/B',
  '/hrd/veneer-core': 'Kehadiran Veneer Core',
  '/hrd/plywood': 'Kehadiran Plywood',
  '/hrd/supporting': 'Kehadiran Supporting',
  '/hrd/borongan': 'Borongan',
  '/laporan-hrd': 'Laporan HRD',
  '/pengaturan-hrd': 'Pengaturan HRD',
  '/users': 'Manajemen User',
  '/profil': 'Profil Saya',
};

export function pageLabel(path) {
  if (!path) return '';
  const p = String(path).split('?')[0].replace(/\/+$/, '') || '/';
  if (PAGE_LABEL[p]) return PAGE_LABEL[p];
  if (p.startsWith('/users/')) return 'Profil Pengguna';
  return p;
}

// "sejak 10.32" (hari ini) / "sejak kemarin 16.05" / "sejak 8 Des 16.05"
function sinceText(iso) {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return '';
  const jam = t.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  const now = new Date();
  if (t.toDateString() === now.toDateString()) return `sejak ${jam}`;
  const kemarin = new Date(now);
  kemarin.setDate(now.getDate() - 1);
  if (t.toDateString() === kemarin.toDateString()) return `sejak kemarin ${jam}`;
  return `sejak ${t.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })} ${jam}`;
}

// { page, doing, since, dirty } untuk user yang online / idle; null kalau tidak ada info
export function describeLive(u) {
  if (!u || !u.current_path) return null;
  const page = pageLabel(u.current_path);
  const isEdit = /[?&]edit=\d+/.test(u.current_path);
  const ref = u.current_ref;
  let doing = u.current_doing || '';
  if (!doing && isEdit) {
    const what = /^\/wip/.test(u.current_path) ? 'stok WIP' : 'laporan produksi';
    const when = ref ? ` ${fmtTanggal(ref.tanggal)}${ref.shift ? ` · ${shiftLabel(ref.shift)}` : ''}` : '';
    doing = `Mengedit ${what}${when}`;
  }
  if (!doing && u.current_dirty) doing = 'Mengisi data baru';
  return {
    page,
    doing,
    dirty: !!u.current_dirty,
    since: u.current_since ? sinceText(u.current_since) : '',
  };
}
