// Otomatis menambahkan token login (Authorization: Bearer ...) ke SEMUA request ke API,
// dan otomatis logout kalau server menjawab 401 (sesi habis / akun dinonaktifkan).
// Dengan begini setiap halaman tidak perlu mengurus header sendiri.
import { reportNet } from './net';

const API_BASE =
  import.meta.env.VITE_API_URL || `http://${window.location.hostname}:5000`;

function getToken() {
  try {
    return JSON.parse(localStorage.getItem('ssmerp_user') || 'null')?.token || null;
  } catch {
    return null;
  }
}

export function installAuthFetch() {
  if (window.__ssmerpAuthFetch) return;
  window.__ssmerpAuthFetch = true;

  const originalFetch = window.fetch.bind(window);

  window.fetch = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input?.url || '';
    if (!url.startsWith(API_BASE)) return originalFetch(input, init);

    const isLogin = url.startsWith(`${API_BASE}/api/auth/login`);
    // Kabar "keluar" dikirim saat logout: kalau token sudah kedaluwarsa, jangan munculkan pesan sesi habis
    const isLogout = url.startsWith(`${API_BASE}/api/auth/logout`);
    const headers = new Headers(
      init.headers || (typeof input !== 'string' ? input.headers : undefined)
    );

    if (!isLogin && !headers.has('Authorization')) {
      const token = getToken();
      if (token) headers.set('Authorization', `Bearer ${token}`);
    }

    let res;
    try {
      res = await originalFetch(input, { ...init, headers });
    } catch (err) {
      // Server tidak bisa dihubungi (mati / jaringan putus) -> tampilkan banner koneksi
      if (err?.name !== 'AbortError') reportNet(false);
      throw err;
    }
    reportNet(true);

    if (res.status === 401 && !isLogin && !isLogout) {
      // Simpan alasan supaya halaman login bisa menjelaskan kenapa harus masuk lagi
      let reason = '';
      try {
        reason = (await res.clone().json())?.message || '';
      } catch {
        /* abaikan */
      }
      try {
        sessionStorage.setItem('ssmerp_login_notice', reason || 'Sesi Anda telah berakhir. Silakan masuk kembali.');
      } catch {
        /* abaikan */
      }
      localStorage.removeItem('ssmerp_user');
      window.location.reload();
    }
    return res;
  };
}
