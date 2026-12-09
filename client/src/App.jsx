import { useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import AppLayout from './layouts/AppLayout';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import InputProduksiPage from './pages/InputProduksiPage';
import WipStockPage from './pages/WipStockPage';
import LaporanPage from './pages/LaporanPage';
import UsersPage from './pages/UsersPage';

export default function App() {
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('ssmerp_user');
    return saved ? JSON.parse(saved) : null;
  });

  const handleLogout = () => {
    localStorage.removeItem('ssmerp_user');
    setUser(null);
  };

  // Setelah login selalu mulai dari Dashboard ("/"), bukan halaman terakhir yang dibuka sebelum logout / sesi habis.
  // Dashboard bisa dibuka semua role. URL di-reset sebelum router dibuat, jadi tidak ada kedipan halaman lain.
  const handleLogin = (loggedInUser) => {
    window.history.replaceState(null, '', '/');
    setUser(loggedInUser);
  };

  if (!user) {
    return <LoginPage onLogin={handleLogin} />;
  }

  const role = user.role || 'viewer';
  const canInput = ['admin', 'operator'].includes(role);
  const canViewLaporan = ['admin', 'owner', 'operator', 'viewer'].includes(role);
  const canManageUsers = ['admin', 'owner'].includes(role);

  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppLayout user={user} onLogout={handleLogout} />}>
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
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}