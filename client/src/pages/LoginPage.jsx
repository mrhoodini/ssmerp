import { useEffect, useState } from 'react';
import { User, ClipboardList, Boxes, BarChart3, AlertCircle, Info, Loader2, ShieldCheck } from 'lucide-react';
import logo from '../assets/logo-ssm.png';
import PasswordInput from '../components/PasswordInput';

const API_BASE =
  import.meta.env.VITE_API_URL || `http://${window.location.hostname}:5000`;

const REMEMBER_KEY = 'ssmerp_remember_username';

export default function LoginPage({ onLogin }) {
  const remembered = (() => {
    try {
      return localStorage.getItem(REMEMBER_KEY) || '';
    } catch {
      return '';
    }
  })();
  const [username, setUsername] = useState(remembered);
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(!!remembered);
  const [error, setError] = useState('');
  // Pesan dari sesi sebelumnya (mis. sesi habis / password diganti) — tampil sekali saja
  const [notice] = useState(() => {
    try {
      return sessionStorage.getItem('ssmerp_login_notice') || '';
    } catch {
      return '';
    }
  });
  const [showHelp, setShowHelp] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    try {
      sessionStorage.removeItem('ssmerp_login_notice');
    } catch {
      /* abaikan */
    }
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!username.trim() || !password) {
      setError('Isi username dan password terlebih dahulu.');
      return;
    }
    setLoading(true);

    try {
      const res = await fetch(`${API_BASE}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data.message || 'Username atau password salah.');
        setPassword('');
      } else {
        try {
          if (remember) localStorage.setItem(REMEMBER_KEY, username.trim());
          else localStorage.removeItem(REMEMBER_KEY);
        } catch {
          /* abaikan */
        }
        const sessionUser = { ...data.user, token: data.token };
        localStorage.setItem('ssmerp_user', JSON.stringify(sessionUser));
        onLogin(sessionUser);
      }
    } catch {
      setError('Tidak dapat terhubung ke server. Pastikan komputer server menyala dan perangkat ini terhubung ke jaringan kantor.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <aside className="login-brand">
        <div className="login-brand-inner">
          <div className="login-logo">
            <img src={logo} alt="Logo CV Sinar Sengon Mas" draggable="false" />
          </div>
          <h1>SSMERP</h1>
          <p className="login-tagline">Sistem Informasi Produksi &amp; PPIC</p>
          <p className="login-company">CV Sinar Sengon Mas</p>

          <ul className="login-features">
            <li><span><ClipboardList size={18} /></span>Input produksi harian per shift</li>
            <li><span><Boxes size={18} /></span>Stok WIP F/B, Core &amp; Plywood</li>
            <li><span><BarChart3 size={18} /></span>Dashboard &amp; laporan Excel otomatis</li>
          </ul>
        </div>
        <small className="login-foot">© {new Date().getFullYear()} CV Sinar Sengon Mas · Khusus penggunaan internal</small>
      </aside>

      <main className="login-main">
        <form className="login-form" onSubmit={handleSubmit} noValidate>
          <div className="login-mobile-brand">
            <img src={logo} alt="" draggable="false" />
            <div>
              <strong>SSMERP</strong>
              <small>CV Sinar Sengon Mas</small>
            </div>
          </div>

          <h2>Masuk ke akun Anda</h2>
          <p className="login-sub">Gunakan username dan password yang diberikan oleh admin.</p>

          {notice && !error && (
            <div className="alert alert-info" role="status">
              <Info size={17} />
              <span>{notice}</span>
            </div>
          )}
          {error && (
            <div className="alert alert-error" role="alert">
              <AlertCircle size={17} />
              <span>{error}</span>
            </div>
          )}

          <div className="form-field">
            <label htmlFor="login-username">Username</label>
            <div className="field-wrap">
              <User size={16} className="field-icon" />
              <input
                id="login-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Masukkan username"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                autoFocus={!remembered}
              />
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="login-password">Password</label>
            <PasswordInput
              id="login-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Masukkan password"
              autoComplete="current-password"
              autoFocus={!!remembered}
            />
          </div>

          <div className="login-row">
            <label className="check">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
              <span>Ingat username</span>
            </label>
            <button type="button" className="link-btn" onClick={() => setShowHelp((v) => !v)} aria-expanded={showHelp}>
              Lupa password?
            </button>
          </div>
          {showHelp && (
            <div className="alert alert-muted">
              <ShieldCheck size={17} />
              <span>
                Hubungi <strong>admin</strong> atau <strong>owner</strong>. Mereka dapat mereset password Anda lewat
                menu Manajemen User.
              </span>
            </div>
          )}

          <button type="submit" disabled={loading} className="btn btn-primary btn-block btn-lg">
            {loading ? (<><Loader2 size={18} className="spin" /> Memeriksa…</>) : 'Masuk'}
          </button>
        </form>
      </main>
    </div>
  );
}
