import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useParams, useOutletContext } from 'react-router-dom';
import {
  ArrowLeft, Clock, KeyRound, CalendarDays, UserCircle2, ShieldCheck, XCircle, BadgeCheck, Ban, RefreshCw, Loader2,
} from 'lucide-react';
import { apiJson } from '../lib/api';
import { rolesOf, accessOf, ROLE_LABEL, ROLE_DESC } from '../lib/roles';
import Avatar from '../components/Avatar';
import ProfileActivity from '../components/ProfileActivity';
import PermissionList from '../components/PermissionList';
import LiveDoing, { liveOf } from '../components/LiveDoing';

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const fmtDateTime = (v) => {
  if (!v) return '—';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '—';
  return `${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}, ${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}`;
};
const agoText = (v) => {
  const diff = (Date.now() - new Date(v).getTime()) / 1000;
  if (Number.isNaN(diff)) return '';
  if (diff < 60) return 'baru saja';
  if (diff < 3600) return `${Math.floor(diff / 60)} menit lalu`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} jam lalu`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)} hari lalu`;
  return fmtDateTime(v);
};

// Kehadiran (sama dengan Manajemen User): Online / Idle / Offline
const PRESENCE_LABEL = { online: 'Online', idle: 'Idle', offline: 'Offline' };
function presenceText(u) {
  const p = u.presence === 'online' || u.presence === 'idle' ? u.presence : 'offline';
  const live = liveOf(u);
  let sub;
  if (p === 'online') sub = live ? `Di ${live.page}${!live.doing && live.since ? ` · ${live.since}` : ''}` : 'Sedang membuka SSMERP';
  else if (p === 'idle') sub = `Tab terbuka · tidak dipakai${live ? ` · di ${live.page}` : ''}`;
  else if (u.last_seen_at) sub = `Terakhir dilihat ${agoText(u.last_seen_at)}`;
  else if (u.last_login_at) sub = `Login terakhir ${agoText(u.last_login_at)}`;
  else sub = 'Belum pernah login';
  return { p, label: PRESENCE_LABEL[p], sub, live: p === 'online' ? live : null };
}

// Profil user lain — hanya dilihat (admin & owner). Mengubah role / password / status tetap lewat Manajemen User.
export default function UserProfilePage() {
  const { id } = useParams();
  const { user: viewer } = useOutletContext() || {};
  const [info, setInfo] = useState(null);
  const [loadErr, setLoadErr] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    if (!silent) setLoadErr('');
    try {
      setInfo(await apiJson(`/api/users/${encodeURIComponent(id)}/profile`));
    } catch (e) {
      if (!silent) setLoadErr(e.message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
    // Kehadiran & aktivitas saat ini diperbarui tiap 15 detik selama halaman terlihat
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(true); }, 15000);
    return () => clearInterval(t);
  }, [load]);

  // Profil sendiri -> halaman Profil Saya (yang bisa diubah)
  if (viewer && String(viewer.id) === String(id)) return <Navigate to="/profil" replace />;

  const u = info?.user;
  const roles = rolesOf(u);
  const name = u ? u.full_name || u.username : '';
  const pres = u ? presenceText(u) : null;
  const active = u?.is_active !== false;
  const viewerIsAdmin = rolesOf(viewer).includes('admin');

  return (
    <div className="page-scroll profile-page">
      <div className="up-top">
        <Link to="/users" className="btn btn-secondary btn-sm"><ArrowLeft size={14} /> Kembali ke Manajemen User</Link>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => load()} disabled={loading}>
          {loading ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />} Muat ulang
        </button>
      </div>

      {loadErr && (
        <div className="alert alert-error" role="alert" style={{ marginBottom: 16 }}>
          <XCircle size={17} />
          <span>{loadErr}</span>
          <button type="button" className="link-btn" onClick={() => load()} style={{ marginLeft: 'auto' }}>Coba lagi</button>
        </div>
      )}

      {!u && loading && (
        <div className="content-card card-pad"><div className="u-skel">{[0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: 44 }} />)}</div></div>
      )}

      {u && (
        <>
          <section className="profile-hero">
            <div className="profile-hero-bg" />
            <div className="profile-hero-body">
              <div className="avatar-edit">
                <Avatar name={name} src={u.avatar} className="avatar-xl" />
              </div>
              <div className="profile-id">
                <h1>{name}</h1>
                <div className="profile-sub">
                  <span>@{u.username}</span>
                  {roles.map((r) => <span key={r} className={`role-badge role-${r}`}>{ROLE_LABEL[r] || r}</span>)}
                </div>
                <p>{roles.map((r) => ROLE_DESC[r]).filter(Boolean).join(' ')}</p>
                <div className="up-status">
                  <span className={`status-pill ${active ? 'on' : 'off'}`}>
                    {active ? <BadgeCheck size={13} /> : <Ban size={13} />} {active ? 'Akun aktif' : 'Akun nonaktif'}
                  </span>
                  <span className={`presence p-${pres.p}`}>
                    <span className="presence-dot" />
                    <span className="presence-text"><b>{pres.label}</b><small>{pres.sub}</small><LiveDoing live={pres.live} /></span>
                  </span>
                </div>
              </div>
            </div>
            <div className="profile-meta">
              <div><Clock size={15} /><span>Login terakhir</span><b>{fmtDateTime(u.last_login_at)}</b></div>
              <div><KeyRound size={15} /><span>Password diganti</span><b>{u.password_changed_at ? fmtDateTime(u.password_changed_at) : 'Belum pernah'}</b></div>
              <div><CalendarDays size={15} /><span>Akun dibuat</span><b>{fmtDateTime(u.created_at)}</b></div>
            </div>
          </section>

          <div className="profile-grid">
            <div className="profile-col">
              <div className="content-card card-pad">
                <div className="card-title"><UserCircle2 size={18} /> Informasi Akun</div>
                <div className="form-grid">
                  <div className="form-field span-2">
                    <label>Nama lengkap</label>
                    <input className="input" value={u.full_name || ''} readOnly disabled />
                  </div>
                  <div className="form-field">
                    <label>Username</label>
                    <input className="input" value={u.username || ''} readOnly disabled />
                  </div>
                  <div className="form-field">
                    <label>Role</label>
                    <input className="input" value={roles.map((r) => ROLE_LABEL[r] || r).join(', ')} readOnly disabled />
                  </div>
                </div>
                <p className="muted-note" style={{ marginTop: 12 }}>
                  Profil ini hanya untuk dilihat. Role, password, dan status akun diatur lewat halaman Manajemen User.
                </p>
              </div>

              {viewerIsAdmin && (
                <div className="content-card card-pad">
                  <div className="card-title"><ShieldCheck size={18} /> Hak Akses</div>
                  <PermissionList access={accessOf(u)} />
                </div>
              )}
            </div>

            <div className="profile-col">
              <ProfileActivity info={info} person={u} self={false} viewer={viewer} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
