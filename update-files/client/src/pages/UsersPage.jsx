import { useEffect, useState } from 'react';
import { UserPlus, RefreshCw, Shield, Trash2, CheckCircle2, AlertCircle } from 'lucide-react';

const API_BASE =
  import.meta.env.VITE_API_URL || `http://${window.location.hostname}:5000`;

const ROLES = ['admin', 'owner', 'operator', 'viewer'];

function getCurrentLoggedInUser() {
  try {
    return JSON.parse(localStorage.getItem('ssmerp_user') || 'null');
  } catch {
    return null;
  }
}

export default function UsersPage() {
  const currentUser = getCurrentLoggedInUser();
  const canManageUsers = ['admin', 'owner'].includes(currentUser?.role);

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState(null);

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('operator');

  const loadUsers = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/users`, {
        headers: {
          ...(currentUser?.token ? { Authorization: `Bearer ${currentUser.token}` } : {}),
        },
      });
      if (!res.ok) throw new Error('API not ready');
      const data = await res.json();
      const list = Array.isArray(data) ? data : data.users || [];
      setUsers(list);
      localStorage.removeItem('ssmerp_local_users');
    } catch {
      const localUsers = JSON.parse(localStorage.getItem('ssmerp_local_users') || '[]');
      if (localUsers.length > 0) {
        const synced = localUsers.map((u) =>
          u.username === currentUser?.username
            ? {
                ...u,
                full_name: currentUser.full_name || currentUser.name || u.full_name,
                role: currentUser.role || u.role,
              }
            : u
        );
        setUsers(synced);
      } else if (currentUser) {
        setUsers([
          {
            id: currentUser.id || 1,
            full_name: currentUser.full_name || currentUser.name || currentUser.username || 'Administrator',
            username: currentUser.username || 'admin',
            role: currentUser.role || 'admin',
            is_active: true,
          },
        ]);
      } else {
        setUsers([]);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCreateUser = async (e) => {
    e.preventDefault();
    if (!canManageUsers) return;

    setSaving(true);
    setStatusMsg(null);

    const payload = {
      full_name: fullName.trim(),
      username: username.trim(),
      password,
      role,
      is_active: true,
    };

    try {
      const res = await fetch(`${API_BASE}/api/users`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(currentUser?.token ? { Authorization: `Bearer ${currentUser.token}` } : {}),
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setStatusMsg({
          type: 'error',
          text: data.message || `Gagal menambah user (HTTP ${res.status}).`,
        });
      } else {
        setFullName('');
        setUsername('');
        setPassword('');
        setRole('operator');
        setStatusMsg({
          type: 'success',
          text: `User "${payload.username}" (${payload.role}) berhasil ditambahkan ke database.`,
        });
        await loadUsers();
      }
    } catch {
      const newEntry = {
        id: Date.now(),
        full_name: payload.full_name,
        username: payload.username,
        role: payload.role,
        is_active: true,
      };
      const updated = [...users, newEntry];
      setUsers(updated);
      localStorage.setItem('ssmerp_local_users', JSON.stringify(updated));
      setFullName('');
      setUsername('');
      setPassword('');
      setRole('operator');
      setStatusMsg({
        type: 'error',
        text: 'Backend /api/users belum aktif — user ditambahkan ke daftar lokal sementara.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (targetUser) => {
    if (!canManageUsers) return;
    const nextActive = !targetUser.is_active;

    try {
      const res = await fetch(`${API_BASE}/api/users/${targetUser.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(currentUser?.token ? { Authorization: `Bearer ${currentUser.token}` } : {}),
        },
        body: JSON.stringify({ is_active: nextActive }),
      });
      if (!res.ok) throw new Error('API not ready');
      await loadUsers();
    } catch {
      const updated = users.map((u) =>
        u.id === targetUser.id ? { ...u, is_active: nextActive } : u
      );
      setUsers(updated);
      localStorage.setItem('ssmerp_local_users', JSON.stringify(updated));
    }
  };

  const handleDeleteUser = async (targetUser) => {
    if (!canManageUsers) return;

    if (targetUser.username === currentUser?.username) {
      setStatusMsg({
        type: 'error',
        text: 'Akun yang sedang digunakan login tidak dapat dihapus.',
      });
      return;
    }

    const confirmed = window.confirm(
      `Hapus akun "${targetUser.full_name || targetUser.username}" (${targetUser.username}) secara permanen?`
    );
    if (!confirmed) return;

    setStatusMsg(null);

    try {
      const res = await fetch(`${API_BASE}/api/users/${targetUser.id}`, {
        method: 'DELETE',
        headers: {
          ...(currentUser?.token ? { Authorization: `Bearer ${currentUser.token}` } : {}),
        },
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setStatusMsg({
          type: 'error',
          text: data.message || `Gagal menghapus user (HTTP ${res.status}).`,
        });
      } else {
        setStatusMsg({
          type: 'success',
          text: `User "${targetUser.username}" berhasil dihapus dari database.`,
        });
        await loadUsers();
      }
    } catch {
      const updated = users.filter((u) => u.id !== targetUser.id);
      setUsers(updated);
      localStorage.setItem('ssmerp_local_users', JSON.stringify(updated));
      setStatusMsg({
        type: 'error',
        text: 'Backend /api/users belum aktif — user dihapus dari daftar lokal sementara.',
      });
    }
  };

  const scrollContainerStyle = {
    maxHeight: 'calc(100vh - 145px)',
    overflowY: 'auto',
    paddingRight: '8px',
    paddingBottom: '28px',
  };

  const cardStyle = { marginBottom: '18px' };
  const sectionTitleStyle = {
    fontSize: '15px',
    fontWeight: '700',
    marginBottom: '12px',
    paddingBottom: '8px',
    borderBottom: '1px solid #e5e7eb',
    color: '#11251b',
  };
  const labelStyle = {
    display: 'block',
    fontSize: '12px',
    fontWeight: '600',
    marginBottom: '4px',
    color: '#374151',
  };
  const inputStyle = {
    width: '100%',
    padding: '8px 10px',
    border: '1px solid #d1d5db',
    borderRadius: '6px',
    fontSize: '13px',
  };

  if (!canManageUsers) {
    return (
      <div style={scrollContainerStyle}>
        <div className="content-card">
          <div className="empty-state">
            <Shield size={35} />
            <h3>Akses Ditolak</h3>
            <p>Halaman Manajemen User hanya dapat diakses oleh role admin dan owner.</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={scrollContainerStyle}>
      <div className="welcome-section">
        <div>
          <h1>Manajemen User & Role</h1>
          <p>Kelola akun pengguna internal SSMERP (admin, owner, operator, viewer).</p>
        </div>
        <button
          type="button"
          onClick={loadUsers}
          disabled={loading}
          className="primary-button"
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
        >
          <RefreshCw size={15} />
          {loading ? 'Memuat...' : 'Refresh Daftar User'}
        </button>
      </div>

      {statusMsg && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '12px 14px',
            borderRadius: '8px',
            marginBottom: '18px',
            fontSize: '13px',
            background: statusMsg.type === 'success' ? '#dcfce7' : '#fee2e2',
            color: statusMsg.type === 'success' ? '#166534' : '#b91c1c',
          }}
        >
          {statusMsg.type === 'success' ? <CheckCircle2 size={17} /> : <AlertCircle size={17} />}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* Form Tambah User */}
      <div className="content-card" style={cardStyle}>
        <div style={sectionTitleStyle}>Tambah Akun Pengguna Baru</div>
        <form onSubmit={handleCreateUser} autoComplete="off">
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))',
              gap: '12px',
              marginBottom: '14px',
            }}
          >
            <div>
              <label style={labelStyle}>Nama Lengkap *</label>
              <input
                type="text"
                name="new-user-fullname"
                autoComplete="off"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Contoh: John Doe"
                style={inputStyle}
                required
              />
            </div>
            <div>
              <label style={labelStyle}>Username *</label>
              <input
                type="text"
                name="new-user-username"
                autoComplete="off"
                data-lpignore="true"
                data-1p-ignore="true"
                readOnly
                onFocus={(e) => e.target.removeAttribute('readonly')}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Contoh: jayd"
                style={inputStyle}
                required
              />
            </div>
            <div>
              <label style={labelStyle}>Password *</label>
              <input
                type="password"
                name="new-user-password"
                autoComplete="new-password"
                data-lpignore="true"
                data-1p-ignore="true"
                readOnly
                onFocus={(e) => e.target.removeAttribute('readonly')}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 8 karakter"
                minLength={8}
                style={inputStyle}
                required
              />
            </div>
            <div>
              <label style={labelStyle}>Role / Hak Akses</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value)}
                style={inputStyle}
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="primary-button"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <UserPlus size={15} />
            {saving ? 'Menyimpan...' : 'Tambah User'}
          </button>
        </form>
      </div>

      {/* Daftar User */}
      <div className="content-card" style={cardStyle}>
        <div style={sectionTitleStyle}>Daftar Akun Pengguna</div>

        {users.length === 0 ? (
          <div className="empty-state">
            <Shield size={35} />
            <h3>Belum ada data user</h3>
            <p>Tambahkan user baru di atas atau hubungkan endpoint /api/users.</p>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="stack-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
              <thead>
                <tr style={{ textAlign: 'left', borderBottom: '1px solid #e5e7eb', background: '#f9fafb' }}>
                  <th style={{ padding: '10px 8px' }}>Nama Lengkap</th>
                  <th style={{ padding: '10px 8px' }}>Username</th>
                  <th style={{ padding: '10px 8px' }}>Role</th>
                  <th style={{ padding: '10px 8px' }}>Status</th>
                  <th style={{ padding: '10px 8px' }}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const active = u.is_active !== false;
                  const isSelf = u.username === currentUser?.username;
                  return (
                    <tr key={u.id ?? u.username} style={{ borderBottom: '1px solid #f3f4f6' }}>
                      <td data-label="Nama" style={{ padding: '10px 8px', fontWeight: '600' }}>{u.full_name || u.name || '-'}</td>
                      <td data-label="Username" style={{ padding: '10px 8px' }}>{u.username}</td>
                      <td data-label="Role" style={{ padding: '10px 8px' }}>{u.role}</td>
                      <td data-label="Status" style={{ padding: '10px 8px' }}>
                        <span
                          style={{
                            padding: '3px 8px',
                            borderRadius: '999px',
                            fontSize: '11px',
                            fontWeight: '700',
                            background: active ? '#dcfce7' : '#fee2e2',
                            color: active ? '#166534' : '#b91c1c',
                          }}
                        >
                          {active ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </td>
                      <td data-label="Aksi" style={{ padding: '10px 8px' }}>
                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            onClick={() => handleToggleActive(u)}
                            style={{
                              padding: '5px 10px',
                              borderRadius: '6px',
                              border: '1px solid #d1d5db',
                              background: 'white',
                              cursor: 'pointer',
                              fontSize: '12px',
                            }}
                          >
                            {active ? 'Nonaktifkan' : 'Aktifkan'}
                          </button>

                          {!isSelf && (
                            <button
                              type="button"
                              onClick={() => handleDeleteUser(u)}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                padding: '5px 10px',
                                borderRadius: '6px',
                                border: '1px solid #fecaca',
                                background: '#fef2f2',
                                color: '#b91c1c',
                                cursor: 'pointer',
                                fontSize: '12px',
                                fontWeight: '600',
                              }}
                            >
                              <Trash2 size={13} />
                              Hapus
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}