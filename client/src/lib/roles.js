// Role & hak akses di sisi browser. HANYA untuk menampilkan / menyembunyikan menu —
// penjaga sebenarnya ada di server (src/config/roles.js dan tiap route).
// Satu user boleh punya banyak role; hak akses = gabungan semuanya. Admin selalu punya akses penuh.

export const ALL_ROLES = [
  'admin', 'owner', 'manager', 'produksi', 'gudang_in', 'gudang_out', 'gudang_finance', 'master_gudang', 'viewer', 'user_admin',
  'stok_plywood', 'stok_veneer', 'stok_awal', 'stok_log', 'hrd',
];

export const ROLE_LABEL = {
  admin: 'Admin',
  owner: 'Owner',
  manager: 'Manager',
  produksi: 'Produksi',
  gudang_in: 'Gudang Masuk',
  gudang_out: 'Gudang Keluar',
  gudang_finance: 'Gudang Finance',
  master_gudang: 'Master Gudang',
  viewer: 'Viewer',
  user_admin: 'Manajemen User',
  stok_plywood: 'Stok Plywood',
  stok_veneer: 'Stok Veneer',
  stok_awal: 'Stok Awal Ply & Veneer',
  stok_log: 'Stok Log',
  hrd: 'HRD',
};

export const ROLE_HINT = {
  admin: 'Akses penuh ke semua menu & semua akun',
  owner: 'Seperti admin (lihat semua, edit, hapus, export, kelola akun) — kecuali halaman input',
  manager: 'Hanya melihat & export semua laporan (termasuk harga) — tidak bisa input, edit, atau hapus',
  produksi: 'Input produksi harian & stok WIP, laporan produksi',
  gudang_in: 'Input transaksi masuk (barang datang)',
  gudang_out: 'Input transaksi keluar (pemakaian barang)',
  gudang_finance: 'Ubah harga Master Gudang, isi harga transaksi masuk, lihat & export Laporan Gudang SPBP lengkap dengan nilai Rp',
  master_gudang: 'Kelola Master Gudang (tanpa melihat / mengubah harga)',
  viewer: 'Hanya melihat dashboard & laporan produksi',
  user_admin: 'Kelola akun user (tambah, ubah role, reset password, nonaktifkan) — kecuali akun admin & owner',
  stok_plywood: 'Input & kelola stok crate Plywood (keluarkan crate, kelola grade), lihat Laporan Stok Ply & Veneer',
  stok_veneer: 'Input & kelola stok crate Veneer F/B dan Veneer Core (keluarkan crate, kelola grade & supplier), lihat Laporan Stok Ply & Veneer',
  stok_awal: 'Memunculkan tombol Stok Awal (hapus & ganti semua data crate). Centang bersama role Stok Plywood / Stok Veneer. Hanya Admin yang bisa memberi role ini',
  stok_log: 'Input stok log (masuk per No Induk, keluar / jual), lihat & export Laporan Stok Log',
  hrd: 'Input kehadiran semua departemen, data karyawan, pengaturan UMK & lembur, lihat & export Laporan HRD (termasuk upah)',
};

export const ROLE_DESC = {
  admin: 'Akses penuh ke semua menu dan pengelolaan semua akun.',
  owner: 'Seperti admin: melihat dan mengelola semua data serta akun (selain admin dan owner), kecuali halaman input (Produksi, Stok WIP, Transaksi Masuk & Keluar).',
  manager: 'Melihat detail dan export semua laporan (termasuk harga dan nilai Rp), tanpa bisa menginput, mengubah, atau menghapus data.',
  produksi: 'Mengisi data produksi harian dan stok WIP, serta melihat laporan.',
  gudang_in: 'Mencatat transaksi barang masuk gudang SPBP.',
  gudang_out: 'Mencatat transaksi barang keluar gudang SPBP.',
  gudang_finance: 'Mengatur harga Master Gudang, mengisi harga transaksi masuk, serta melihat & export Laporan Gudang SPBP lengkap dengan harga dan total nilai keluar.',
  master_gudang: 'Mengelola data barang di Master Gudang (kecuali harga).',
  viewer: 'Hanya melihat dashboard dan laporan.',
  user_admin: 'Mengelola akun user: menambah user, mengubah role, reset password, menonaktifkan, dan melihat siapa yang sedang online beserta aktivitasnya (kecuali akun admin dan owner).',
  stok_plywood: 'Mencatat crate Plywood yang masuk gudang, mengisi tanggal keluar, mengelola grade Plywood, serta melihat & export Laporan Stok Ply & Veneer.',
  stok_veneer: 'Mencatat crate Veneer F/B dan Veneer Core (basah, kering, jadi) yang masuk gudang, mengisi tanggal keluar, mengelola grade Veneer & daftar supplier, serta melihat & export Laporan Stok Ply & Veneer.',
  stok_awal: 'Memakai tombol Stok Awal di Input Stok Plywood / Veneer F/B / Veneer Core: menghapus semua data crate lalu menggantinya dengan isian baru.',
  stok_log: 'Mencatat log yang masuk per No Induk, memilih Keluar / Jual / Keluar & Jual, serta melihat & export Laporan Stok Log.',
  hrd: 'Mengisi kehadiran harian semua departemen, mengelola data karyawan, mengatur UMK dan tarif lembur, serta melihat & export Laporan HRD lengkap dengan upah.',
};

// Hanya admin yang boleh memberi / mengelola role admin & owner (sama dengan aturan server)
export const ADMIN_ONLY_ROLES = ['admin', 'owner'];
// Role yang hanya muncul di daftar pilihan admin (akun pemiliknya tetap boleh dikelola owner & Manajemen User)
export const ADMIN_GRANT_ROLES = ['stok_awal'];

export function rolesOf(user) {
  if (!user) return [];
  const raw = Array.isArray(user.roles) && user.roles.length ? user.roles : [user.role];
  return [...new Set(raw.filter(Boolean).map((r) => String(r).toLowerCase()))];
}

// Admin = akses penuh. Owner = seperti admin kecuali halaman input.
// Manager = hanya melihat & export (tidak bisa input / edit / hapus / kelola akun).
const isAdmin = (roles) => roles.includes('admin');
const seesAll = (roles) => isAdmin(roles) || roles.includes('owner') || roles.includes('manager');

export function hasAnyRole(user, ...allowed) {
  const mine = rolesOf(user);
  return isAdmin(mine) || allowed.some((r) => mine.includes(r));
}

// Admin kelola semua; owner & Manajemen User kelola semua kecuali admin & owner; lainnya tidak boleh
export function canAssignRoles(actor, roles) {
  const mine = rolesOf(actor);
  if (isAdmin(mine)) return true;
  if (mine.includes('owner') || mine.includes('user_admin')) return roles.every((r) => !ADMIN_ONLY_ROLES.includes(r));
  return false;
}

// Role gudang operasional & Manajemen User tidak memakai Dashboard (langsung ke halaman kerjanya)
const NO_DASHBOARD_ROLES = ['master_gudang', 'gudang_in', 'gudang_out', 'user_admin', 'stok_plywood', 'stok_veneer', 'stok_awal', 'stok_log', 'hrd'];

export const roleLabels = (user) => rolesOf(user).map((r) => ROLE_LABEL[r] || r).join(', ');

// Satu tempat untuk semua aturan menu (dipakai App.jsx & AppLayout.jsx). Sama dengan src/config/roles.js.
export function accessOf(user) {
  const r = rolesOf(user);
  const adm = isAdmin(r);
  const full = adm || r.includes('owner'); // boleh edit / hapus (owner: tanpa halaman input)
  const see = seesAll(r); // boleh melihat semuanya (termasuk manager)
  const data = full || r.includes('master_gudang');
  const finEdit = full || r.includes('gudang_finance');
  const fin = see || r.includes('gudang_finance'); // boleh melihat harga / nilai Rp
  const gin = full || r.includes('gudang_in');
  const gout = full || r.includes('gudang_out');
  const plywoodPage = full || r.includes('stok_plywood') || r.includes('manager');
  const veneerPage = full || r.includes('stok_veneer') || r.includes('manager');
  const corePage = full || r.includes('stok_veneer') || r.includes('manager');
  return {
    canDashboard: r.some((x) => !NO_DASHBOARD_ROLES.includes(x)),
    canInput: hasAnyRole(user, 'produksi'),
    canViewLaporan: hasAnyRole(user, 'owner', 'manager', 'produksi', 'viewer'),
    canExport: hasAnyRole(user, 'owner', 'manager', 'produksi'),
    canManageUsers: hasAnyRole(user, 'owner', 'user_admin'),
    canMasterGudang: see || data || fin,
    masterEditData: data,
    masterViewHarga: fin,
    masterEditHarga: finEdit,
    // Transaksi Masuk / Keluar & Laporan Gudang (sama dengan transaksiPerms di server)
    masukEdit: gin,
    masukCreate: adm || r.includes('gudang_in'),
    keluarCreate: adm || r.includes('gudang_out'),
    masukView: gin || fin,
    keluarEdit: gout,
    keluarView: gout || fin,
    viewHarga: fin,
    editHarga: finEdit, // harga transaksi masuk diisi manual (finance / admin / owner)
    viewConsumption: fin, // Total Nilai Keluar
    summaryView: gin || gout || fin || r.includes('master_gudang'),
    summaryNilai: fin,
    canLaporanGudang: gin || gout || fin || r.includes('master_gudang'),
    // Inventory Ply & Veneer (sama dengan plyVeneerPerms di server)
    plywoodPage, // halaman Input Stok Plywood
    plywoodCreate: adm || r.includes('stok_plywood'),
    veneerPage, // halaman Input Stok Veneer F/B
    veneerCreate: adm || r.includes('stok_veneer'),
    corePage, // halaman Input Stok Veneer Core
    canStokAwal: adm || (r.includes('stok_awal') && (plywoodPage || veneerPage || corePage)), // tombol Stok Awal
    canLaporanPlyVeneer: see || r.includes('stok_plywood') || r.includes('stok_veneer'),
    // Inventory Log (sama dengan logPerms di server)
    logPage: full || r.includes('stok_log'), // halaman Input Stok Log
    logCreate: adm || r.includes('stok_log'),
    canLaporanLog: see || r.includes('stok_log'),
    // HRD (sama dengan hrdPerms di server)
    hrdPage: see || r.includes('hrd'), // semua halaman HRD (manager: hanya melihat & export)
    hrdEdit: full || r.includes('hrd'),
    hrdCreate: adm || r.includes('hrd'), // mengisi kehadiran baru
  };
}

// Halaman pertama setelah login bila user belum memilih sendiri (atau pilihannya tidak boleh dibuka)
export function defaultHome(user) {
  const a = accessOf(user);
  if (a.canDashboard) return '/';
  if (a.canMasterGudang) return '/master-gudang';
  if (a.masukCreate) return '/transaksi-masuk';
  if (a.keluarCreate) return '/transaksi-keluar';
  if (a.canLaporanGudang) return '/laporan-gudang';
  if (a.plywoodPage) return '/stok-plywood';
  if (a.veneerPage) return '/stok-veneer';
  if (a.corePage) return '/stok-veneer-core';
  if (a.canLaporanPlyVeneer) return '/laporan-stok-ply-veneer';
  if (a.logPage) return '/input-stok-log';
  if (a.canLaporanLog) return '/laporan-stok-log';
  if (a.hrdPage) return '/hrd/veneer-fb';
  if (a.canManageUsers) return '/users';
  return '/profil';
}
