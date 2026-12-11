import { useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import AppLayout from './layouts/AppLayout';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import InputProduksiPage from './pages/InputProduksiPage';
import WipStockPage from './pages/WipStockPage';
import LaporanPage from './pages/LaporanPage';
import UsersPage from './pages/UsersPage';
import ProfilePage from './pages/ProfilePage';
import Toaster from './components/Toaster';
import ConfirmHost from './components/ConfirmHost';
import ErrorBoundary from './components/ErrorBoundary';
import { HOME_PREF_KEY } from './lib/api';
import { notifyLogout } from './lib/presence';

// Halaman awal setelah login (bisa diatur per perangkat di halaman Profil)
function homeFor(role) {
  const pref = localStorage.getItem(HOME_PREF_KEY) || '/';
  const canInput = ['admin', 'operator'].includes(role);
  if ((pref === '/input-produksi' || pref === '/wip') && !canInput) return '/';
  if (!['/', '/input-produksi', '/wip', '/laporan'].includes(pref)) return '/';
  return pref;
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

  const handleLogout = () => {
    notifyLogout(); // langsung tampil Offline di Manajemen User (token masih ada saat dikirim)
    localStorage.removeItem('ssmerp_user');
    setUser(null);
  };

  // Setelah login mulai dari halaman awal pilihan user (default Dashboard), bukan halaman terakhir
  // yang dibuka sebelum logout / sesi habis. URL di-reset sebelum router dibuat, jadi tidak ada kedipan.
  const handleLogin = (loggedInUser) => {
    window.history.replaceState(null, '', homeFor(loggedInUser?.role));
    setUser(loggedInUser);
  };

  // Profil diubah (nama / token baru setelah ganti password) -> simpan juga ke localStorage
  const handleUserUpdate = (patch) => {
    setUser((prev) => {
      const next = { ...prev, ...patch };
      localStorage.setItem('ssmerp_user', JSON.stringify(next));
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

  const role = user.role || 'viewer';
  const canInput = ['admin', 'operator'].includes(role);
  const canViewLaporan = ['admin', 'owner', 'operator', 'viewer'].includes(role);
  const canManageUsers = ['admin', 'owner'].includes(role);

  return (
    <ErrorBoundary>
      <BrowserRouter>
        <Routes>
          <Route element={<AppLayout user={user} onLogout={handleLogout} onUserUpdate={handleUserUpdate} />}>
            <Route path="/" element={<DashboardPage />} />
            <Route
              path="/input-produksi"
              element={canInput ? <InputProduksiPage /> : <Navigate to="/" replace />}
            />
            <Route
              path="/wip"
              element={canInput ? <WipStockPage /> : <Navigate to="/" replace />}
            />
            <Route
              path="/laporan"
              element={canViewLaporan ? <LaporanPage /> : <Navigate to="/" replace />}
            />
            <Route
              path="/users"
              element={canManageUsers ? <UsersPage /> : <Navigate to="/" replace />}
            />
            <Route path="/profil" element={<ProfilePage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
      <Toaster />
      <ConfirmHost />
    </ErrorBoundary>
  );
}
