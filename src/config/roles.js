// Definisi role & hak akses. Satu user boleh punya BANYAK role (kolom users.roles).
// Hak akses = gabungan semua role yang dimiliki. Role "admin" selalu punya akses penuh.
//
// Role lama "operator" sudah dihapus -> diganti "produksi" (dimigrasi otomatis di config/migrate.js).

const ALL_ROLES = [
  'admin',
  'owner',
  'manager',
  'produksi',
  'gudang_in',
  'gudang_out',
  'gudang_finance',
  'master_gudang',
  'viewer',
  'user_admin',
  'stok_plywood',
  'stok_veneer',
  'stok_awal',
  'stok_log',
  'hrd',
];

const ROLE_LABEL = {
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

// Role yang TIDAK boleh diberikan / dikelola oleh owner (hanya admin)
const ADMIN_ONLY_ROLES = ['admin', 'owner'];
// Role yang hanya boleh DIBERIKAN / DICABUT oleh admin. Akun pemiliknya tetap boleh dikelola owner & Manajemen User
// (reset password, role lain, dst.) selama role ini tidak berubah.
const ADMIN_GRANT_ROLES = ['stok_awal'];

// Daftar role milik user (selalu array; mendukung baris lama yang hanya punya kolom `role`)
function rolesOf(user) {
  if (!user) return [];
  const raw = Array.isArray(user.roles) && user.roles.length ? user.roles : [user.role];
  return [...new Set(raw.filter(Boolean).map((r) => String(r).trim().toLowerCase()))];
}

// Admin = akses penuh (selalu lolos semua pengecekan).
// Owner   = seperti admin (lihat, edit, hapus, export, kelola akun) KECUALI halaman input.
// Manager = HANYA melihat & export semua data (termasuk harga / nilai). Tidak bisa input, edit,
//           hapus, atau mengelola akun.
const isAdmin = (roles) => roles.includes('admin');
// Boleh melihat semua menu & data (termasuk harga / nilai Rp)
const seesAll = (roles) => isAdmin(roles) || roles.includes('owner') || roles.includes('manager');

// true bila user punya salah satu role yang diminta (admin selalu lolos)
function hasAnyRole(user, ...allowed) {
  const mine = rolesOf(user);
  return isAdmin(mine) || allowed.some((r) => mine.includes(r));
}

// Boleh membuka Manajemen User: admin, owner, dan role khusus "Manajemen User" (user_admin)
const USER_MANAGER_ROLES = ['admin', 'owner', 'user_admin'];
const canManageUsers = (user) => hasAnyRole(user, ...USER_MANAGER_ROLES);

// Admin: kelola semua role. Owner & Manajemen User: kelola semua role kecuali admin & owner. Lainnya: tidak boleh.
function canAssignRoles(actor, roles) {
  const mine = rolesOf(actor);
  if (isAdmin(mine)) return true;
  if (mine.includes('owner') || mine.includes('user_admin')) return roles.every((r) => !ADMIN_ONLY_ROLES.includes(r));
  return false;
}

// true = perubahan role ini menyentuh role khusus admin padahal pelakunya bukan admin
const changesAdminGrant = (actor, before, after) =>
  !isAdmin(rolesOf(actor)) && ADMIN_GRANT_ROLES.some((r) => before.includes(r) !== after.includes(r));

// Hak akses Master Gudang:
//  - master_gudang  : lihat & ubah semua kolom KECUALI harga (harga disembunyikan)
//  - gudang_finance : lihat semua kolom, hanya boleh ubah harga
//  - admin / owner  : lihat & ubah semuanya
//  - manager        : lihat semuanya (termasuk harga), tidak boleh mengubah apa pun
function masterPerms(user) {
  const r = rolesOf(user);
  const full = isAdmin(r) || r.includes('owner');
  const data = full || r.includes('master_gudang');
  const finance = full || r.includes('gudang_finance');
  const see = seesAll(r);
  return {
    canView: see || data || finance,
    canEditData: data,
    canViewHarga: see || finance,
    canEditHarga: finance,
  };
}

// Hak akses Transaksi Masuk / Keluar & Laporan Gudang:
//  gudang_in      : input/edit/hapus Transaksi Masuk KECUALI harga (harga tidak terlihat)
//  gudang_out     : input/edit/hapus Transaksi Keluar (kolom Total Nilai Keluar tidak terlihat)
//  gudang_finance : lihat & export semua (termasuk harga & nilai keluar); hanya boleh mengisi harga transaksi masuk
//  admin          : semuanya
//  owner          : seperti admin, TETAPI tidak memakai halaman input (tambah transaksi baru)
//  manager        : lihat & export semuanya, tidak boleh input / edit / hapus
// (Kunci "consumption" / viewConsumption = Total Nilai Keluar; nama lama dipertahankan di kode.)
function transaksiPerms(user) {
  const r = rolesOf(user);
  const adm = isAdmin(r);
  const full = adm || r.includes('owner'); // boleh edit / hapus
  const see = seesAll(r); // boleh melihat semuanya
  const fin = see || r.includes('gudang_finance'); // boleh melihat harga / nilai
  const finEdit = full || r.includes('gudang_finance'); // boleh mengisi harga
  const gin = full || r.includes('gudang_in');
  const gout = full || r.includes('gudang_out');
  return {
    masuk: { canView: gin || fin, canEdit: gin, canCreate: adm || r.includes('gudang_in'), viewHarga: fin, editHarga: finEdit },
    keluar: { canView: gout || fin, canEdit: gout, canCreate: adm || r.includes('gudang_out'), viewConsumption: fin },
    // Summary Gudang: jumlah stok (Dashboard Summary) untuk semua role gudang; nilai Rp (Stok Gudang) khusus finance/manager/admin/owner
    summary: { canView: gin || gout || fin || r.includes('master_gudang'), viewNilai: fin },
    canLookup: gin || gout || fin || r.includes('master_gudang'),
  };
}

// Hak akses Inventory Ply & Veneer (Input Stok Plywood, Input Stok Veneer F/B, Input Stok Veneer Core, Laporan Stok Ply & Veneer):
//  stok_plywood / stok_veneer : input, edit, keluarkan, hapus crate + kelola grade untuk jenisnya sendiri (stok_veneer =
//                               Veneer F/B dan Veneer Core, termasuk kelola supplier Core); melihat & export Laporan Stok Ply & Veneer (semua jenis, tidak ada harga)
//  admin                      : semuanya
//  owner                      : seperti admin, TETAPI tidak menambah crate baru (halaman input)
//  manager                    : melihat & export laporan; satu-satunya (selain admin / owner) yang boleh mengubah
//                               crate yang SUDAH KELUAR (Out): Batal keluar, Edit, Hapus. Role stok_plywood /
//                               stok_veneer tidak punya akses itu.
//  stok_awal                  : tombol "Stok Awal" (hapus semua crate satu jenis lalu ganti dengan isian baru) di halaman
//                               input yang memang boleh ia buka. Tanpa role ini tombolnya hanya ada untuk admin.
function plyVeneerPerms(user) {
  const r = rolesOf(user);
  const adm = isAdmin(r);
  const full = adm || r.includes('owner');
  const see = seesAll(r);
  const one = (role) => ({
    canEdit: full || r.includes(role), // edit / keluarkan / hapus crate + kelola grade
    canCreate: adm || r.includes(role), // tambah crate baru
    canEditOut: full || r.includes('manager'), // aksi pada crate yang sudah keluar (Out)
    canStokAwal: adm || (r.includes('stok_awal') && (full || r.includes('manager') || r.includes(role))),
  });
  const plywood = one('stok_plywood');
  const veneer = one('stok_veneer');
  const core = one('stok_veneer'); // Veneer Core basah, kering & jadi (role yang sama dengan Veneer F/B)
  const laporan = see || r.includes('stok_plywood') || r.includes('stok_veneer');
  return {
    plywood: { ...plywood, canView: laporan },
    veneer: { ...veneer, canView: laporan },
    core: { ...core, canView: laporan },
    laporan,
  };
}

// Hak akses Inventory Log (Input Stok Log, Laporan Stok Log):
//  stok_log : input, edit, keluar / jual, hapus + melihat & export laporan
//  admin    : semuanya;  owner : seperti admin tetapi tidak menambah masuk baru;  manager : hanya melihat & export
function logPerms(user) {
  const r = rolesOf(user);
  const adm = isAdmin(r);
  const full = adm || r.includes('owner');
  const laporan = seesAll(r) || r.includes('stok_log');
  return {
    canView: laporan,
    canEdit: full || r.includes('stok_log'), // edit / keluar / jual / batal / hapus
    canCreate: adm || r.includes('stok_log'), // tambah masuk baru
    canSaldo: adm || r.includes('stok_log'), // ubah saldo awal (Admin & Stok Log)
    canHarga: full, // ubah daftar harga log (pembanding di Tambah Masuk)
    laporan,
  };
}

// Hak akses HRD (Kehadiran per departemen, Laporan HRD, Pengaturan HRD):
//  hrd     : semuanya (input kehadiran, data karyawan, pengaturan, laporan)
//  admin   : semuanya
//  owner   : seperti admin, TETAPI tidak mengisi kehadiran tanggal baru (hanya mengoreksi yang sudah diisi)
//  manager : hanya melihat & export
//  Buku gaji yang sudah ditutup hanya bisa dibuka lagi oleh admin.
function hrdPerms(user) {
  const r = rolesOf(user);
  const adm = isAdmin(r);
  const full = adm || r.includes('owner') || r.includes('hrd');
  return {
    canView: seesAll(r) || r.includes('hrd'),
    canEdit: full, // koreksi kehadiran, data karyawan, pengaturan
    canCreate: adm || r.includes('hrd'), // isi kehadiran baru
    canBukaLagi: adm, // membuka lagi buku gaji yang sudah ditutup
  };
}

// Dashboard (ringkasan produksi): tidak untuk user yang HANYA punya role gudang operasional
// (master_gudang / gudang_in / gudang_out) atau Manajemen User — mereka langsung ke halaman kerjanya.
const NO_DASHBOARD_ROLES = ['master_gudang', 'gudang_in', 'gudang_out', 'user_admin', 'stok_plywood', 'stok_veneer', 'stok_awal', 'stok_log', 'hrd'];
function canViewDashboard(user) {
  return rolesOf(user).some((r) => !NO_DASHBOARD_ROLES.includes(r));
}

module.exports = {
  ALL_ROLES, ROLE_LABEL, ADMIN_ONLY_ROLES, USER_MANAGER_ROLES, rolesOf, hasAnyRole, canAssignRoles, changesAdminGrant, canManageUsers,
  masterPerms, transaksiPerms, plyVeneerPerms, logPerms, hrdPerms, canViewDashboard,
};
