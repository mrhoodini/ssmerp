import { useState } from 'react';
import { Lock, User } from 'lucide-react';
import logo from '../assets/logo-ssm.png';

const API_BASE =
  import.meta.env.VITE_API_URL || `http://${window.location.hostname}:5000`;

export default function LoginPage({ onLogin }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const res = await fetch(`${API_BASE}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.message || 'Invalid username or password');
      } else {
        const sessionUser = { ...data.user, token: data.token };
        localStorage.setItem('ssmerp_user', JSON.stringify(sessionUser));
        onLogin(sessionUser);
      }
    } catch {
      setError(`Cannot reach backend server at ${API_BASE} (make sure node src/server.js is running on port 5000).`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-bg">
      <form
        className="login-card"
        onSubmit={handleSubmit}
        style={{ background: 'white', padding: '36px', borderRadius: '12px', width: '100%', maxWidth: '380px' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '24px' }}>
          <div className="brand-logo" style={{ width: '56px', height: '56px' }}>
            <img src={logo} alt="Logo CV Sinar Sengon Mas" />
          </div>
          <div>
            <h2 style={{ fontSize: '20px' }}>SSMERP Login</h2>
            <small style={{ color: '#8a9a90' }}>CV Sinar Sengon Mas — Internal</small>
          </div>
        </div>

        {error && (
          <div style={{ background: '#fee2e2', color: '#b91c1c', padding: '10px', borderRadius: '6px', fontSize: '13px', marginBottom: '15px' }}>
            {error}
          </div>
        )}

        <div style={{ marginBottom: '15px' }}>
          <label style={{ display: 'block', fontSize: '13px', marginBottom: '6px' }}>Username</label>
          <div style={{ display: 'flex', alignItems: 'center', border: '1px solid #d1d5db', borderRadius: '7px', padding: '0 10px' }}>
            <User size={16} color="#8a9a90" />
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. admin"
              style={{ border: 'none', outline: 'none', padding: '10px', width: '100%' }}
              required
            />
          </div>
        </div>

        <div style={{ marginBottom: '22px' }}>
          <label style={{ display: 'block', fontSize: '13px', marginBottom: '6px' }}>Password</label>
          <div style={{ display: 'flex', alignItems: 'center', border: '1px solid #d1d5db', borderRadius: '7px', padding: '0 10px' }}>
            <Lock size={16} color="#8a9a90" />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              style={{ border: 'none', outline: 'none', padding: '10px', width: '100%' }}
              required
            />
          </div>
        </div>

        <button type="submit" disabled={loading} className="primary-button" style={{ width: '100%', fontWeight: 'bold' }}>
          {loading ? 'Signing in...' : 'Sign In to Office ERP'}
        </button>
      </form>
    </div>
  );
}