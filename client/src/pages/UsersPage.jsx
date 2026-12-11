import { useEffect, useMemo, useState } from 'react';
import {
  UserPlus, RefreshCw, Shield, Trash2, KeyRound, Search, Users as UsersIcon, UserCheck, UserX, Loader2, X, Power,
} from 'lucide-react';
import { apiJson, getSessionUser, ROLE_LABEL } from '../lib/api';
import Avatar from '../components/Avatar';
import { toast } from '../lib/toast';
import { confirmDialog } from '../lib/confirm';
import PasswordInput, { StrengthMeter } from '../components/PasswordInput';

const ROLES = ['admin', 'owner', 'operator', 'viewer'];
const ROLE_HINT = {
  admin: 'Akses penuh semua menu',
  owner: 'Dashboard, laporan, kelola operator/viewer',
  operator: 'Input produksi & stok WIP, laporan',
  viewer: 'Hanya melihat dashboard & laporan',
};

// Sama dengan aturan server: owner hanya boleh mengelola operator & viewer
const canManageRole = (actorRole, targetRole) =>
  actorRole === 'admin' || (actorRole === 'owner' && ['operator', 'viewer'].includes(targetRole));

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const fmtLogin = (v) => {
  if (!v) return 'Belum pernah';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '—';
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return 'Baru saja';
  if (diff < 3600) return `${Math.floor(diff / 60)} menit lalu`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} jam lalu`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)} hari lalu`;
  return `${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}`;
};

export default function UsersPage() {
  const currentUser = getSessionUser();
  const actorRole = currentUser?.role;
  const canManageUsers = ['admin', 'owner'].includes(actorRole);
  const allowedRoles = ROLES.filter((r) => canManageRole(actorRole, r));

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadErr, setLoadErr] = useState('');
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('operator');

  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');

  const [resetFor, setResetFor] = useState(null);
  const [resetPw, setResetPw] = useState('');
  const [resetErr, setResetErr] = useState('');
  const [resetting, setResetting] = useState(false);

  const loadUsers = async () => {
    setLoading(true);
    setLoadErr('');
    try {
      const data = await apiJson('/api/users');
      setUsers(Array.isArray(data) ? data : data.users || []);
    } catch (e) {
      setLoadErr(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (canManageUsers) loadUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stats = useMemo(() => ({
    total: users.length,
    aktif: users.filter((u) => u.is_active !== false).length,
    nonaktif: users.filter((u) => u.is_active === false).length,
  }), [users]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (!q) return true;
      return `${u.full_name || ''} ${u.username}`.toLowerCase().includes(q);
    });
  }, [users, query, roleFilter]);

  const resetForm = () => {
    setFullName('');
    setUsername('');
    setPassword('');
    setRole(allowedRoles.includes('operator') ? 'operator' : allowedRoles[0]);
    setFormErr('');
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    if (!canManageUsers) return;
    setFormErr('');
    if (!fullName.trim() || !username.trim() || !password) {
      setFormErr('Nama lengkap, username, dan password wajib diisi.');
      return;
    }
    if (!/^[A-Za-z0-9._-]{3,50}$/.test(username.trim())) {
      setFormErr('Username 3–50 karakter: huruf, angka, titik, garis bawah, atau strip (tanpa spasi).');
      return;
    }
    if (password.length < 8) {
      setFormErr('Password minimal 8 karakter.');
      return;
    }
    setSaving(true);
    try {
      await apiJson('/api/users', {
        method: 'POST',
        body: { full_name: fullName.trim(), username: username.trim(), password, role, is_active: true },
      });
      toast.success('User ditambahkan', `Akun "${username.trim()}" (${ROLE_LABEL[role]}) siap dipakai.`);
      resetForm();
      setShowForm(false);
      await loadUsers();
    } catch (err) {
      setFormErr(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (u) => {
    const nextActive = u.is_active === false;
    if (!nextActive) {
      const ok = await confirmDialog({
        title: 'Nonaktifkan akun?',
        message: `${u.full_name || u.username} tidak akan bisa login sampai diaktifkan kembali. Sesi yang sedang berjalan langsung berakhir.`,
        confirmText: 'Nonaktifkan',
        danger: true,
      });
      if (!ok) return;
    }
    setBusyId(u.id);
    try {
      await apiJson(`/api/users/${u.id}`, { method: 'PATCH', body: { is_active: nextActive } });
      toast.success(nextActive ? 'Akun diaktifkan' : 'Akun dinonaktifkan', u.full_name || u.username);
      await loadUsers();
    } catch (err) {
      toast.error('Gagal mengubah status', err.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteUser = async (u) => {
    const ok = await confirmDialog({
      title: 'Hapus akun permanen?',
      message: `Akun "${u.full_name || u.username}" (@${u.username}) akan dihapus dan tidak bisa dikembalikan.\nData produksi yang pernah diinputnya tetap aman.\n\nTips: pilih "Nonaktifkan" bila hanya ingin memblokir sementara.`,
      confirmText: 'Hapus permanen',
      danger: true,
    });
    if (!ok) return;
    setBusyId(u.id);
    try {
      await apiJson(`/api/users/${u.id}`, { method: 'DELETE' });
      toast.success('Akun dihapus', `@${u.username}`);
      await loadUsers();
    } catch (err) {
      toast.error('Gagal menghapus akun', err.message);
    } finally {
      setBusyId(null);
    }
  };

  const openReset = (u) => {
    setResetFor(u);
    setResetPw('');
    setResetErr('');
  };

  const submitReset = async (e) => {
    e.preventDefault();
    if (resetPw.length < 8) {
      setResetErr('Password minimal 8 karakter.');
      return;
    }
    setResetting(true);
    try {
      const data = await apiJson(`/api/users/${resetFor.id}/password`, { method: 'PATCH', body: { password: resetPw } });
      toast.success('Password direset', `${data.message} Berikan password baru ini ke pemilik akun.`);
      setResetFor(null);
    } catch (err) {
      setResetErr(err.message);
    } finally {
      setResetting(false);
    }
  };

  if (!canManageUsers) {
    return (
      <div className="page-scroll">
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
    <div className="page-scroll users-page">
      <div className="welcome-section">
        <div>
          <h1>Manajemen User &amp; Role</h1>
          <p>Kelola akun karyawan yang dapat masuk ke SSMERP{actorRole === 'owner' ? ' (owner dapat mengelola operator & viewer)' : ''}.</p>
        </div>
        <div className="head-actions">
          <button type="button" onClick={loadUsers} disabled={loading} className="btn btn-secondary">
            <RefreshCw size={15} className={loading ? 'spin' : ''} /> Muat ulang
          </button>
          <button type="button" className="btn btn-primary" onClick={() => { resetForm(); setShowForm((s) => !s); }}>
            {showForm ? <X size={16} /> : <UserPlus size={16} />} {showForm ? 'Tutup form' : 'Tambah user'}
          </button>
        </div>
      </div>

      <div className="u-stats">
        <div><span className="u-stat-icon"><UsersIcon size={18} /></span><b>{stats.total}</b><small>Total akun</small></div>
        <div><span className="u-stat-icon ok"><UserCheck size={18} /></span><b>{stats.aktif}</b><small>Aktif</small></div>
        <div><span className="u-stat-icon off"><UserX size={18} /></span><b>{stats.nonaktif}</b><small>Nonaktif</small></div>
      </div>

      {showForm && (
        <form className="content-card card-pad u-form" onSubmit={handleCreateUser} autoComplete="off" noValidate>
          <div className="card-title"><UserPlus size={18} /> Tambah Akun Baru</div>
          {formErr && <div className="alert alert-error" role="alert">{formErr}</div>}
          <div className="u-form-grid">
            <div className="form-field">
              <label htmlFor="nu-name">Nama lengkap</label>
              <input id="nu-name" className="input" name="new-user-fullname" autoComplete="off" value={fullName}
                onChange={(e) => setFullName(e.target.value)} placeholder="Contoh: Budi Santoso" maxLength={100} />
            </div>
            <div className="form-field">
              <label htmlFor="nu-user">Username</label>
              <input id="nu-user" className="input" name="new-user-username" autoComplete="off" data-lpignore="true" data-1p-ignore="true"
                value={username} onChange={(e) => setUsername(e.target.value.replace(/\s/g, ''))} placeholder="Contoh: budi" maxLength={50} />
              <div className="field-hint">Tanpa spasi. Dipakai untuk login.</div>
            </div>
            <div className="form-field">
              <label htmlFor="nu-pass">Password awal</label>
              <PasswordInput id="nu-pass" name="new-user-password" value={password} onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password" placeholder="Minimal 8 karakter" icon={false} />
              <StrengthMeter value={password} />
            </div>
            <div className="form-field">
              <label htmlFor="nu-role">Role / hak akses</label>
              <select id="nu-role" className="input" value={role} onChange={(e) => setRole(e.target.value)}>
                {allowedRoles.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
              </select>
              <div className="field-hint">{ROLE_HINT[role]}</div>
            </div>
          </div>
          <div className="card-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setShowForm(false)}>Batal</button>
            <button type="submit" disabled={saving} className="btn btn-primary">
              {saving ? <Loader2 size={16} className="spin" /> : <UserPlus size={16} />} {saving ? 'Menyimpan…' : 'Tambah user'}
            </button>
          </div>
        </form>
      )}

      <div className="content-card card-pad">
        <div className="u-toolbar">
          <div className="card-title" style={{ margin: 0 }}><Shield size={18} /> Daftar Akun</div>
          <div className="u-filters">
            <div className="field-wrap u-search">
              <Search size={15} className="field-icon" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari nama / username" aria-label="Cari user" />
            </div>
            <select className="input u-role-filter" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} aria-label="Filter role">
              <option value="all">Semua role</option>
              {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
            </select>
          </div>
        </div>

        {loadErr && (
          <div className="alert alert-error" role="alert" style={{ marginTop: 14 }}>
            <span>{loadErr}</span>
            <button type="button" className="link-btn" style={{ marginLeft: 'auto' }} onClick={loadUsers}>Coba lagi</button>
          </div>
        )}

        {loading && users.length === 0 ? (
          <div className="u-skel">{[0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: 54 }} />)}</div>
        ) : filtered.length === 0 ? (
          <div className="empty-state" style={{ minHeight: 160 }}>
            <Shield size={30} />
            <h3>{users.length === 0 ? 'Belum ada data user' : 'Tidak ada yang cocok'}</h3>
            <p>{users.length === 0 ? 'Tambahkan user baru lewat tombol "Tambah user".' : 'Coba kata kunci atau filter role lain.'}</p>
          </div>
        ) : (
          <div className="u-table-wrap">
            <table className="stack-table u-table">
              <thead>
                <tr>
                  <th>Pengguna</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Login terakhir</th>
                  <th className="u-act-col">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((u) => {
                  const active = u.is_active !== false;
                  const isSelf = u.id === currentUser?.id || u.username === currentUser?.username;
                  const manageable = !isSelf && canManageRole(actorRole, u.role);
                  const busy = busyId === u.id;
                  return (
                    <tr key={u.id ?? u.username} className={active ? '' : 'is-off'}>
                      <td data-label="Pengguna">
                        <div className="u-person">
                          <Avatar name={u.full_name || u.username} src={u.avatar} className="avatar-sm" />
                          <div>
                            <b>{u.full_name || '-'}{isSelf && <span className="u-you">Anda</span>}</b>
                            <small>@{u.username}</small>
                          </div>
                        </div>
                      </td>
                      <td data-label="Role"><span className={`role-badge role-${u.role}`}>{ROLE_LABEL[u.role] || u.role}</span></td>
                      <td data-label="Status">
                        <span className={`status-pill ${active ? 'on' : 'off'}`}>{active ? 'Aktif' : 'Nonaktif'}</span>
                      </td>
                      <td data-label="Login terakhir" className="u-muted">{fmtLogin(u.last_login_at)}</td>
                      <td data-label="Aksi" className="u-act-col">
                        {manageable ? (
                          <div className="u-actions">
                            <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => openReset(u)} title="Reset password">
                              <KeyRound size={14} /> Reset
                            </button>
                            <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => handleToggleActive(u)}>
                              <Power size={14} /> {active ? 'Nonaktifkan' : 'Aktifkan'}
                            </button>
                            <button type="button" className="btn btn-sm u-del" disabled={busy} onClick={() => handleDeleteUser(u)} title="Hapus akun" aria-label={`Hapus akun ${u.username}`}>
                              <Trash2 size={14} />
                            </button>
                          </div>
                        ) : (
                          <span className="u-muted u-note">{isSelf ? 'Ubah lewat Profil' : 'Hanya admin'}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {resetFor && (
        <div className="modal-backdrop" role="presentation" onMouseDown={() => !resetting && setResetFor(null)}>
          <form className="modal-card" role="dialog" aria-modal="true" aria-labelledby="rp-title" onMouseDown={(e) => e.stopPropagation()} onSubmit={submitReset} noValidate>
            <div className="modal-title" id="rp-title">Reset password</div>
            <p className="modal-desc">
              Buat password baru untuk <b>{resetFor.full_name || resetFor.username}</b> (@{resetFor.username}).
              Sesi yang sedang login akan berakhir, lalu ia masuk dengan password baru ini.
            </p>
            {resetErr && <div className="alert alert-error" role="alert">{resetErr}</div>}
            <div className="form-field">
              <label htmlFor="rp-pass">Password baru</label>
              <PasswordInput id="rp-pass" value={resetPw} onChange={(e) => setResetPw(e.target.value)} autoComplete="new-password" placeholder="Minimal 8 karakter" autoFocus />
              <StrengthMeter value={resetPw} />
            </div>
            <div className="modal-actions" style={{ marginTop: 4 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setResetFor(null)} disabled={resetting}>Batal</button>
              <button type="submit" className="btn btn-primary" disabled={resetting}>
                {resetting ? <Loader2 size={16} className="spin" /> : <KeyRound size={16} />} Simpan password
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
