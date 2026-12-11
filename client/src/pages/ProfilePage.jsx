import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useOutletContext } from 'react-router-dom';
import {
  UserCircle2, KeyRound, ShieldCheck, Activity, Settings2, CheckCircle2, XCircle,
  Clock, CalendarDays, Save, Loader2, ClipboardList, Boxes, ChevronRight, Camera, Trash2,
} from 'lucide-react';
import { apiJson, ROLE_LABEL, HOME_PREF_KEY } from '../lib/api';
import { confirmDialog } from '../lib/confirm';
import Avatar from '../components/Avatar';
import PhotoCropper from '../components/PhotoCropper';
import { toast } from '../lib/toast';
import PasswordInput, { StrengthMeter } from '../components/PasswordInput';

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const fmtDateTime = (v) => {
  if (!v) return '—';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '—';
  return `${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}, ${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}`;
};
const fmtYmd = (s) => {
  if (!s) return '—';
  const [y, m, d] = String(s).split('-').map(Number);
  return `${d} ${BULAN[m - 1]} ${y}`;
};
const timeAgo = (v) => {
  if (!v) return '';
  const diff = (Date.now() - new Date(v).getTime()) / 1000;
  if (diff < 60) return 'baru saja';
  if (diff < 3600) return `${Math.floor(diff / 60)} menit lalu`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} jam lalu`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)} hari lalu`;
  return fmtDateTime(v);
};

// Hak akses per role (sama dengan aturan di App.jsx & server)
const PERMS = [
  { label: 'Melihat Dashboard', roles: ['admin', 'owner', 'operator', 'viewer'] },
  { label: 'Melihat Laporan', roles: ['admin', 'owner', 'operator', 'viewer'] },
  { label: 'Export laporan ke Excel', roles: ['admin', 'owner', 'operator'] },
  { label: 'Input & edit Produksi Harian', roles: ['admin', 'operator'] },
  { label: 'Input & edit Stok WIP', roles: ['admin', 'operator'] },
  { label: 'Menghapus data produksi / WIP', roles: ['admin', 'operator'] },
  { label: 'Mengelola akun user', roles: ['admin', 'owner'] },
];
const ROLE_DESC = {
  admin: 'Akses penuh ke semua menu dan pengelolaan semua akun.',
  owner: 'Memantau dashboard & laporan, serta mengelola akun operator dan viewer.',
  operator: 'Mengisi data produksi harian dan stok WIP, serta melihat laporan.',
  viewer: 'Hanya melihat dashboard dan laporan.',
};

const HOME_OPTIONS = [
  { value: '/', label: 'Dashboard', needInput: false },
  { value: '/input-produksi', label: 'Input Produksi Harian', needInput: true },
  { value: '/wip', label: 'Stok WIP', needInput: true },
  { value: '/laporan', label: 'Laporan', needInput: false },
];

export default function ProfilePage() {
  const { user, onUserUpdate } = useOutletContext() || {};
  const location = useLocation();
  const role = user?.role || 'viewer';
  const canInput = ['admin', 'operator'].includes(role);

  const [info, setInfo] = useState(null);
  const [loadErr, setLoadErr] = useState('');
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [savingName, setSavingName] = useState(false);

  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [pwErr, setPwErr] = useState({});
  const [savingPw, setSavingPw] = useState(false);
  const pwRef = useRef(null);

  const [home, setHome] = useState(() => localStorage.getItem(HOME_PREF_KEY) || '/');

  // Foto profil
  const fileRef = useRef(null);
  const [cropFile, setCropFile] = useState(null);
  const [removingPhoto, setRemovingPhoto] = useState(false);

  const pickPhoto = (e) => {
    const f = e.target.files?.[0];
    e.target.value = ''; // supaya file yang sama bisa dipilih lagi
    if (!f) return;
    if (!f.type.startsWith('image/')) {
      toast.error('Bukan file gambar', 'Pilih foto berformat JPG atau PNG.');
      return;
    }
    if (f.size > 15 * 1024 * 1024) {
      toast.error('Foto terlalu besar', 'Maksimal 15 MB.');
      return;
    }
    setCropFile(f);
  };

  const savePhoto = async (dataUrl) => {
    try {
      const data = await apiJson('/api/auth/me/avatar', { method: 'PUT', body: { image: dataUrl } });
      onUserUpdate?.({ avatar: data.avatar });
      setInfo((p) => (p ? { ...p, user: { ...p.user, avatar: data.avatar } } : p));
      setCropFile(null);
      toast.success('Foto profil diperbarui');
    } catch (err) {
      toast.error('Gagal menyimpan foto', err.message);
    }
  };

  const removePhoto = async () => {
    const ok = await confirmDialog({ title: 'Hapus foto profil?', message: 'Foto diganti kembali dengan inisial nama Anda.', confirmText: 'Hapus foto', danger: true });
    if (!ok) return;
    setRemovingPhoto(true);
    try {
      await apiJson('/api/auth/me/avatar', { method: 'DELETE' });
      onUserUpdate?.({ avatar: null });
      setInfo((p) => (p ? { ...p, user: { ...p.user, avatar: null } } : p));
      toast.success('Foto profil dihapus');
    } catch (err) {
      toast.error('Gagal menghapus foto', err.message);
    } finally {
      setRemovingPhoto(false);
    }
  };

  const load = async () => {
    setLoadErr('');
    try {
      const data = await apiJson('/api/auth/me');
      setInfo(data);
      setFullName(data.user.full_name || '');
      // Samakan data sesi dengan database (mis. nama diubah dari perangkat lain)
      if (user && (data.user.full_name !== user.full_name || data.user.role !== user.role || (data.user.avatar || null) !== (user.avatar || null))) {
        onUserUpdate?.({ full_name: data.user.full_name, role: data.user.role, avatar: data.user.avatar || null });
      }
    } catch (e) {
      setLoadErr(e.message);
    }
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, []);

  // Dari menu "Ganti Password" -> langsung gulir ke form password
  useEffect(() => {
    if (location.hash === '#password' && pwRef.current) {
      pwRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      pwRef.current.querySelector('input')?.focus({ preventScroll: true });
    }
  }, [location.hash, info]);

  const displayName = user?.full_name || user?.username || 'User';
  const nameChanged = fullName.trim() && fullName.trim() !== (info?.user?.full_name ?? user?.full_name ?? '');

  const saveName = async (e) => {
    e.preventDefault();
    if (!nameChanged) return;
    setSavingName(true);
    try {
      const data = await apiJson('/api/auth/me', { method: 'PATCH', body: { full_name: fullName.trim() } });
      onUserUpdate?.({ full_name: data.user.full_name });
      setInfo((p) => (p ? { ...p, user: { ...p.user, full_name: data.user.full_name } } : p));
      toast.success('Profil disimpan', 'Nama lengkap Anda sudah diperbarui.');
    } catch (err) {
      toast.error('Gagal menyimpan profil', err.message);
    } finally {
      setSavingName(false);
    }
  };

  const savePassword = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!pw.current) errs.current = 'Isi password lama.';
    if (pw.next.length < 8) errs.next = 'Minimal 8 karakter.';
    else if (pw.next.length > 72) errs.next = 'Maksimal 72 karakter.';
    else if (pw.next === pw.current) errs.next = 'Harus berbeda dari password lama.';
    if (pw.confirm !== pw.next) errs.confirm = 'Konfirmasi tidak sama dengan password baru.';
    setPwErr(errs);
    if (Object.keys(errs).length) return;

    setSavingPw(true);
    try {
      const data = await apiJson('/api/auth/change-password', {
        method: 'POST',
        body: { current_password: pw.current, new_password: pw.next },
      });
      if (data.token) onUserUpdate?.({ token: data.token });
      setPw({ current: '', next: '', confirm: '' });
      setPwErr({});
      toast.success('Password diganti', 'Perangkat lain yang memakai akun ini akan diminta login ulang.');
      load();
    } catch (err) {
      if (err.field === 'current_password') setPwErr({ current: err.message });
      else toast.error('Gagal mengganti password', err.message);
    } finally {
      setSavingPw(false);
    }
  };

  const saveHome = (val) => {
    setHome(val);
    localStorage.setItem(HOME_PREF_KEY, val);
    toast.success('Preferensi disimpan', 'Berlaku di perangkat ini mulai login berikutnya.');
  };

  const u = info?.user;
  const stats = info?.stats;

  return (
    <div className="page-scroll profile-page">
      <section className="profile-hero">
        <div className="profile-hero-bg" />
        <div className="profile-hero-body">
          <div className="avatar-edit">
            <Avatar name={displayName} src={user?.avatar} className="avatar-xl" />
            <button type="button" className="avatar-cam" onClick={() => fileRef.current?.click()} title="Ganti foto profil" aria-label="Ganti foto profil">
              <Camera size={16} />
            </button>
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={pickPhoto} />
          </div>
          <div className="profile-id">
            <h1>{displayName}</h1>
            <div className="profile-sub">
              <span>@{user?.username}</span>
              <span className={`role-badge role-${role}`}>{ROLE_LABEL[role] || role}</span>
            </div>
            <p>{ROLE_DESC[role]}</p>
            <div className="photo-actions">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => fileRef.current?.click()}>
                <Camera size={14} /> {user?.avatar ? 'Ganti foto' : 'Tambah foto'}
              </button>
              {user?.avatar && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={removePhoto} disabled={removingPhoto}>
                  <Trash2 size={14} /> Hapus foto
                </button>
              )}
            </div>
          </div>
        </div>
        <div className="profile-meta">
          <div><Clock size={15} /><span>Login terakhir</span><b>{fmtDateTime(u?.last_login_at)}</b></div>
          <div><KeyRound size={15} /><span>Password diganti</span><b>{u ? (u.password_changed_at ? fmtDateTime(u.password_changed_at) : 'Belum pernah') : '—'}</b></div>
          <div><CalendarDays size={15} /><span>Akun dibuat</span><b>{fmtDateTime(u?.created_at)}</b></div>
        </div>
      </section>

      {loadErr && (
        <div className="alert alert-error" role="alert" style={{ marginBottom: 16 }}>
          <XCircle size={17} />
          <span>{loadErr}</span>
          <button type="button" className="link-btn" onClick={load} style={{ marginLeft: 'auto' }}>Coba lagi</button>
        </div>
      )}

      <div className="profile-grid">
        <div className="profile-col">
          <form className="content-card card-pad" onSubmit={saveName}>
            <div className="card-title"><UserCircle2 size={18} /> Informasi Akun</div>
            <div className="form-grid">
              <div className="form-field span-2">
                <label htmlFor="pf-name">Nama lengkap</label>
                <input id="pf-name" className="input" value={fullName} maxLength={100} onChange={(e) => setFullName(e.target.value)} />
              </div>
              <div className="form-field">
                <label>Username</label>
                <input className="input" value={user?.username || ''} readOnly disabled />
                <div className="field-hint">Username tidak dapat diubah.</div>
              </div>
              <div className="form-field">
                <label>Role / hak akses</label>
                <input className="input" value={ROLE_LABEL[role] || role} readOnly disabled />
                <div className="field-hint">Diatur oleh admin.</div>
              </div>
            </div>
            <div className="card-actions">
              <button type="submit" className="btn btn-primary" disabled={!nameChanged || savingName}>
                {savingName ? <Loader2 size={16} className="spin" /> : <Save size={16} />} Simpan perubahan
              </button>
            </div>
          </form>

          <form className="content-card card-pad" id="password" ref={pwRef} onSubmit={savePassword} noValidate>
            <div className="card-title"><KeyRound size={18} /> Ganti Password</div>
            <p className="card-desc">Setelah diganti, perangkat lain yang sedang memakai akun ini otomatis keluar.</p>
            <div className="form-grid">
              <div className="form-field span-2">
                <label htmlFor="pw-current">Password lama</label>
                <PasswordInput id="pw-current" value={pw.current} invalid={!!pwErr.current}
                  onChange={(e) => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" />
                {pwErr.current && <div className="field-hint error">{pwErr.current}</div>}
              </div>
              <div className="form-field">
                <label htmlFor="pw-next">Password baru</label>
                <PasswordInput id="pw-next" value={pw.next} invalid={!!pwErr.next}
                  onChange={(e) => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" placeholder="Minimal 8 karakter" />
                {pwErr.next ? <div className="field-hint error">{pwErr.next}</div> : <StrengthMeter value={pw.next} />}
              </div>
              <div className="form-field">
                <label htmlFor="pw-confirm">Ulangi password baru</label>
                <PasswordInput id="pw-confirm" value={pw.confirm} invalid={!!pwErr.confirm}
                  onChange={(e) => setPw({ ...pw, confirm: e.target.value })} autoComplete="new-password" />
                {pwErr.confirm && <div className="field-hint error">{pwErr.confirm}</div>}
                {!pwErr.confirm && pw.confirm && pw.confirm === pw.next && (
                  <div className="field-hint ok"><CheckCircle2 size={13} /> Cocok</div>
                )}
              </div>
            </div>
            <div className="card-actions">
              <button type="submit" className="btn btn-primary" disabled={savingPw || !pw.current || !pw.next || !pw.confirm}>
                {savingPw ? <Loader2 size={16} className="spin" /> : <KeyRound size={16} />} Ganti password
              </button>
            </div>
          </form>
        </div>

        <div className="profile-col">
          <div className="content-card card-pad">
            <div className="card-title"><Activity size={18} /> Aktivitas Saya</div>
            <div className="mini-stats">
              <div><b>{stats ? stats.produksi_bulan_ini : '—'}</b><span>Input produksi<br />bulan ini</span></div>
              <div><b>{stats ? stats.wip_bulan_ini : '—'}</b><span>Input stok WIP<br />bulan ini</span></div>
            </div>
            {info && info.recent.length === 0 && (
              <p className="muted-note">Belum ada data yang Anda input atau ubah.</p>
            )}
            {info && info.recent.length > 0 && (
              <ul className="activity-list">
                {info.recent.map((r) => {
                  const isProd = r.jenis === 'produksi';
                  const Icon = isProd ? ClipboardList : Boxes;
                  const label = isProd ? `Produksi · ${r.shift || ''}` : 'Stok WIP';
                  const to = canInput ? (isProd ? `/input-produksi?edit=${r.id}` : `/wip?edit=${r.id}`) : null;
                  const body = (
                    <>
                      <span className={`act-icon ${isProd ? 'prod' : 'wip'}`}><Icon size={15} /></span>
                      <span className="act-text">
                        <b>{label}</b>
                        <small>Tanggal {fmtYmd(r.tanggal)} · {r.dibuat ? 'Anda input' : 'Anda ubah'} · disimpan {timeAgo(r.updated_at || r.created_at)}</small>
                      </span>
                      {to && <ChevronRight size={15} className="act-go" />}
                    </>
                  );
                  return (
                    <li key={`${r.jenis}-${r.id}`}>
                      {to ? <Link to={to} title="Buka untuk diedit">{body}</Link> : <div>{body}</div>}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="content-card card-pad">
            <div className="card-title"><ShieldCheck size={18} /> Hak Akses Anda</div>
            <ul className="perm-list">
              {PERMS.map((p) => {
                const ok = p.roles.includes(role);
                return (
                  <li key={p.label} className={ok ? 'ok' : 'no'}>
                    {ok ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
                    <span>{p.label}</span>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="content-card card-pad">
            <div className="card-title"><Settings2 size={18} /> Preferensi</div>
            <div className="form-field">
              <label htmlFor="pf-home">Halaman pertama setelah login</label>
              <select id="pf-home" className="input" value={home} onChange={(e) => saveHome(e.target.value)}>
                {HOME_OPTIONS.filter((o) => !o.needInput || canInput).map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
              <div className="field-hint">Disimpan di perangkat ini saja.</div>
            </div>
          </div>
        </div>
      </div>

      {cropFile && (
        <PhotoCropper
          file={cropFile}
          onCancel={() => setCropFile(null)}
          onSave={savePhoto}
          onError={(msg) => { setCropFile(null); toast.error('Foto tidak bisa dipakai', msg); }}
        />
      )}
    </div>
  );
}
