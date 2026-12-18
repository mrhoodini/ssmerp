import { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import AppLayout from './layouts/AppLayout';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import InputProduksiPage from './pages/InputProduksiPage';
import WipStockPage from './pages/WipStockPage';
import ImportExcelPage from './pages/ImportExcelPage';
import LaporanPage from './pages/LaporanPage';
import UsersPage from './pages/UsersPage';
import MasterGudangPage from './pages/MasterGudangPage';
import TransaksiInputPage from './pages/TransaksiInputPage';
import LaporanGudangPage from './pages/LaporanGudangPage';
import StokPlyVeneerPage from './pages/StokPlyVeneerPage';
import StokVeneerCorePage from './pages/StokVeneerCorePage';
import LaporanStokPlyVeneerPage from './pages/LaporanStokPlyVeneerPage';
import StokLogPage from './pages/StokLogPage';
import LaporanStokLogPage from './pages/LaporanStokLogPage';
import HrdDepartemenPage from './pages/HrdDepartemenPage';
import LaporanHrdPage from './pages/LaporanHrdPage';
import PengaturanHrdPage from './pages/PengaturanHrdPage';
import BoronganPage from './pages/BoronganPage';
import ProfilePage from './pages/ProfilePage';
import UserProfilePage from './pages/UserProfilePage';
import Toaster from './components/Toaster';
import ConfirmHost from './components/ConfirmHost';
import ErrorBoundary from './components/ErrorBoundary';
import ThemePanel from './components/ThemePanel';
import { HOME_PREF_KEY } from './lib/api';
import { notifyLogout } from './lib/presence';
import { accessOf, defaultHome } from './lib/roles';
import { syncTheme } from './lib/theme';
import { DEPTS } from './lib/hrd';

// Halaman awal setelah login (bisa diatur per perangkat di halaman Profil). Tanpa pilihan / pilihan
// tidak boleh dibuka -> halaman awal bawaan role: Dashboard, atau untuk Master Gudang / Gudang Masuk /
// Gudang Keluar langsung halaman kerjanya (mereka tidak memakai Dashboard).
function homeFor(user) {
  const pref = localStorage.getItem(HOME_PREF_KEY);
  const a = accessOf(user);
  const allowed = {
    '/': a.canDashboard,
    '/input-produksi': a.canInput,
    '/wip': a.canInput,
    '/laporan': a.canViewLaporan,
    '/master-gudang': a.canMasterGudang,
    '/transaksi-masuk': a.masukCreate,
    '/transaksi-keluar': a.keluarCreate,
    '/laporan-gudang': a.canLaporanGudang,
    '/stok-plywood': a.plywoodPage,
    '/stok-veneer': a.veneerPage,
    '/stok-veneer-core': a.corePage,
    '/laporan-stok-ply-veneer': a.canLaporanPlyVeneer,
    '/input-stok-log': a.logPage,
    '/laporan-stok-log': a.canLaporanLog,
    ...Object.fromEntries([...DEPTS.map((d) => d.path), '/hrd/borongan', '/laporan-hrd', '/pengaturan-hrd'].map((p) => [p, a.hrdPage])),
    '/users': a.canManageUsers,
  };
  return pref && allowed[pref] ? pref : defaultHome(user);
}

export default function App() {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('ssmerp_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  // Tema tersimpan di akun: diambil setelah login & saat aplikasi dibuka, jadi HP dan PC sama
  useEffect(() => {
    if (user?.id) syncTheme();
  }, [user?.id]);

  const handleLogout = () => {
    notifyLogout(); // langsung tampil Offline di Manajemen User (token masih ada saat dikirim)
    localStorage.removeItem('ssmerp_user');
    setUser(null);
  };

  // Setelah login mulai dari halaman awal pilihan user (default Dashboard), bukan halaman terakhir
  // yang dibuka sebelum logout / sesi habis. URL di-reset sebelum router dibuat, jadi tidak ada kedipan.
  const handleLogin = (loggedInUser) => {
    window.history.replaceState(null, '', homeFor(loggedInUser));
    setUser(loggedInUser);
  };

  // Profil diubah (nama / token baru setelah ganti password) -> simpan juga ke localStorage
  const handleUserUpdate = (patch) => {
    setUser((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem('ssmerp_user', JSON.stringify(next));
      } catch {
        // Penyimpanan browser penuh (mis. foto GIF besar): simpan sesi tanpa foto, foto tetap tampil sampai refresh
        try { localStorage.setItem('ssmerp_user', JSON.stringify({ ...next, avatar: null })); } catch { /* abaikan */ }
      }
      return next;
    });
  };

  if (!user) {
    return (
      <>
        <LoginPage onLogin={handleLogin} />
        <Toaster />
      </>
    );
  }

  const { canDashboard, canInput, canViewLaporan, canManageUsers, canMasterGudang, masukCreate, keluarCreate, canLaporanGudang, plywoodPage, veneerPage, corePage, canLaporanPlyVeneer, logPage, canLaporanLog, hrdPage } = accessOf(user);
  // Halaman yang tidak boleh dibuka -> kembali ke halaman awal role ini (bukan selalu Dashboard)
  const home = defaultHome(user);
  const deny = <Navigate to={home} replace />;

  return (
    <ErrorBoundary>
      <BrowserRouter>
        <Routes>
          <Route element={<AppLayout user={user} onLogout={handleLogout} onUserUpdate={handleUserUpdate} />}>
            <Route path="/" element={canDashboard ? <DashboardPage /> : deny} />
            <Route
              path="/input-produksi"
              element={canInput ? <InputProduksiPage /> : deny}
            />
            <Route
              path="/wip"
              element={canInput ? <WipStockPage /> : deny}
            />
            <Route
              path="/import-excel"
              element={canInput ? <ImportExcelPage /> : deny}
            />
            <Route
              path="/laporan"
              element={canViewLaporan ? <LaporanPage /> : deny}
            />
            <Route
              path="/master-gudang"
              element={canMasterGudang ? <MasterGudangPage /> : deny}
            />
            <Route
              path="/transaksi-masuk"
              element={masukCreate ? <TransaksiInputPage kind="masuk" /> : deny}
            />
            <Route
              path="/transaksi-keluar"
              element={keluarCreate ? <TransaksiInputPage kind="keluar" /> : deny}
            />
            <Route
              path="/laporan-gudang"
              element={canLaporanGudang ? <LaporanGudangPage /> : deny}
            />
            {/* Inventory Ply & Veneer (key: halaman yang sama untuk dua jenis -> state tidak terbawa) */}
            <Route
              path="/stok-plywood"
              element={plywoodPage ? <StokPlyVeneerPage key="plywood" jenis="plywood" /> : deny}
            />
            <Route
              path="/stok-veneer"
              element={veneerPage ? <StokPlyVeneerPage key="veneer" jenis="veneer" /> : deny}
            />
            <Route path="/stok-veneer-core" element={corePage ? <StokVeneerCorePage /> : deny} />
            <Route
              path="/laporan-stok-ply-veneer"
              element={canLaporanPlyVeneer ? <LaporanStokPlyVeneerPage /> : deny}
            />
            <Route path="/input-stok-log" element={logPage ? <StokLogPage /> : deny} />
            <Route path="/laporan-stok-log" element={canLaporanLog ? <LaporanStokLogPage /> : deny} />
            {/* HRD: satu halaman untuk empat departemen (key -> isian tidak terbawa antar departemen) */}
            {DEPTS.map((d) => (
              <Route key={d.id} path={d.path} element={hrdPage ? <HrdDepartemenPage key={d.id} dept={d.id} /> : deny} />
            ))}
            <Route path="/hrd/borongan" element={hrdPage ? <BoronganPage /> : deny} />
            <Route path="/laporan-hrd" element={hrdPage ? <LaporanHrdPage /> : deny} />
            <Route path="/pengaturan-hrd" element={hrdPage ? <PengaturanHrdPage /> : deny} />
            <Route
              path="/users"
              element={canManageUsers ? <UsersPage /> : deny}
            />
            {/* Admin & owner: lihat profil user lain */}
            <Route
              path="/users/:id"
              element={canManageUsers ? <UserProfilePage /> : deny}
            />
            <Route path="/profil" element={<ProfilePage />} />
          </Route>
          <Route path="*" element={deny} />
        </Routes>
      </BrowserRouter>
      <Toaster />
      <ConfirmHost />
      <ThemePanel />
    </ErrorBoundary>
  );
}
