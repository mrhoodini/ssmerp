// Alamat API & helper kecil untuk komponen baru (halaman lama tetap memakai API_BASE masing-masing).
export const API_BASE =
  import.meta.env.VITE_API_URL || `http://${window.location.hostname}:5000`;

// fetch JSON dengan pesan error yang ramah. Melempar Error(message) kalau gagal.
export async function apiJson(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Tidak dapat terhubung ke server. Periksa jaringan kantor lalu coba lagi.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || `Permintaan gagal (kode ${res.status}).`);
    err.status = res.status;
    err.field = data.field;
    err.data = data; // isi lengkap jawaban server (mis. daftar nomor crate dobel)
    throw err;
  }
  return data;
}

export function getSessionUser() {
  try {
    return JSON.parse(localStorage.getItem('ssmerp_user') || 'null');
  } catch {
    return null;
  }
}

export { ROLE_LABEL } from './roles';

export const initialsOf = (name) =>
  String(name || 'U')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase() || 'U';

// Halaman awal setelah login (preferensi per perangkat, diatur di halaman Profil)
export const HOME_PREF_KEY = 'ssmerp_pref_home';

// Pesan error yang bisa dimengerti karyawan (bukan "Failed to fetch")
export function friendlyError(e, fallback = 'Terjadi kesalahan. Coba lagi.') {
  const msg = e?.message || '';
  if (e instanceof TypeError || /failed to fetch|networkerror|load failed/i.test(msg)) {
    return 'Tidak dapat terhubung ke server. Periksa jaringan kantor lalu coba lagi.';
  }
  return msg || fallback;
}
