import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  ClipboardList,
  Boxes,
  FileBarChart,
  Users,
  LogOut,
  Menu,
  UserCircle2,
  KeyRound,
  ChevronDown,
  AlertTriangle,
} from 'lucide-react';
import NotificationBell from '../components/NotificationBell';
import ConnectionBanner from '../components/ConnectionBanner';
import ErrorBoundary from '../components/ErrorBoundary';
import { ROLE_LABEL } from '../lib/api';
import { usePresenceHeartbeat } from '../lib/presence';
import Avatar from '../components/Avatar';
import logo from '../assets/logo-ssm.png';
import { findEditDraftId, hasDraft, purgeEmptyDrafts, useDraftTick, useUnsavedDirty } from '../lib/unsavedGuard';

const GRID = 4;          // 4x4 = 16 pieces
const SHATTER_AT = 8;    // clicks needed to shatter

function makePieces() {
  return Array.from({ length: GRID * GRID }, (_, i) => {
    const col = i % GRID;
    const row = Math.floor(i / GRID);
    // fly outward from the logo's center, with some randomness
    const angle = Math.atan2(row - 1.5, col - 1.5) + (Math.random() - 0.5) * 1.2;
    const dist = 50 + Math.random() * 70;
    return {
      col,
      row,
      dx: Math.cos(angle) * dist,
      dy: Math.sin(angle) * dist + 25, // a bit of "gravity"
      rot: (Math.random() - 0.5) * 540,
    };
  });
}

// mod = warna khas tiap menu (lihat [data-mod] di App.css): hijau, biru, oranye, ungu, toska, merah
const PAGE_META = {
  '/': { title: 'Dashboard', group: 'Utama', mod: 'dash', icon: LayoutDashboard },
  '/input-produksi': { title: 'Input Produksi Harian', group: 'Produksi', mod: 'prod', icon: ClipboardList },
  '/wip': { title: 'Stok WIP', group: 'Produksi', mod: 'wip', icon: Boxes },
  '/laporan': { title: 'Laporan', group: 'Laporan', mod: 'lap', icon: FileBarChart },
  '/users': { title: 'Manajemen User', group: 'Pengaturan', mod: 'user', icon: Users },
  '/profil': { title: 'Profil Saya', group: 'Akun', mod: 'prof', icon: UserCircle2 },
};


const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const todayLabel = () => {
  const d = new Date();
  return `${HARI[d.getDay()]}, ${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}`;
};

export default function AppLayout({ user, onLogout, onUserUpdate }) {
  usePresenceHeartbeat(!!user?.token);
  const [sidebarCollapsedRaw, setSidebarCollapsed] = useState(false);
  // HP / layar sempit: menu jadi laci (drawer) yang dibuka lewat tombol menu di atas
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 768px)').matches);
  const [mobileOpen, setMobileOpen] = useState(false);
  const sidebarCollapsed = sidebarCollapsedRaw && !isMobile;
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 768px)');
    const on = () => { setIsMobile(mq.matches); if (!mq.matches) setMobileOpen(false); };
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const location = useLocation();
  useEffect(() => { setMobileOpen(false); }, [location.pathname]);
  const navigate = useNavigate();

  // Peringatan "perubahan belum disimpan": klik menu samping saat sedang mengedit -> tampilkan konfirmasi
  const unsavedDirty = useUnsavedDirty();
  useDraftTick(); // render ulang tiap draft berubah -> titik kuning di menu selalu sesuai kondisi sebenarnya
  useEffect(() => {
    purgeEmptyDrafts(); // bersihkan draft kosong / rusak sisa versi lama supaya titik kuning tidak nyangkut
  }, []);
  const [leaveTarget, setLeaveTarget] = useState(null); // { to, state? } atau { logout: true }

  // Edit yang tertunda (draft tersimpan) -> menu membawa user kembali ke edit itu, bukan form kosong.
  // Dibaca ulang tiap pindah halaman (location berubah) sehingga selalu terbaru.
  const pendingProduksiEdit = findEditDraftId('produksi');
  const pendingWipEdit = findEditDraftId('wip');
  // Input BARU yang belum disimpan (draft di browser) -> titik penanda saja; halaman memuat draft-nya sendiri
  const pendingProduksiNew = hasDraft('ssmerp_draft_produksi_');
  const pendingWipNew = hasDraft('ssmerp_draft_wip_');

  const guardNav = (e, to) => {
    if (!unsavedDirty || to === location.pathname) return;
    e.preventDefault();
    setLeaveTarget({ to });
  };

  const handleLogoutClick = () => {
    if (unsavedDirty) {
      setLeaveTarget({ logout: true });
      return;
    }
    onLogout();
  };

  const confirmLeave = () => {
    const target = leaveTarget;
    setLeaveTarget(null);
    if (target?.logout) onLogout();
    else if (target?.to) navigate(target.to, target.state ? { state: target.state } : undefined);
  };

  // Menu akun (kanan atas)
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onDoc = (e) => { if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);
  useEffect(() => { setMenuOpen(false); }, [location.pathname, location.hash]);

  // Pindah halaman dari menu akun / bar bawah dengan peringatan "belum disimpan" yang sama
  const goTo = (to, state) => {
    setMenuOpen(false);
    const path = to.split('#')[0].split('?')[0];
    if (unsavedDirty && path !== location.pathname) {
      setLeaveTarget({ to, state });
      return;
    }
    navigate(to, state ? { state } : undefined);
  };

  // Klik aktivitas di lonceng -> buka Laporan pada tanggal itu + detail datanya (hanya lihat, bukan edit)
  const openActivity = (item) => {
    if (!item) {
      goTo('/laporan');
      return;
    }
    goTo('/laporan', { saved: { type: item.jenis, id: item.id, tanggal: item.tanggal, shift: item.shift } });
  };

    const [logoClicks, setLogoClicks] = useState(0);
  const [pieces, setPieces] = useState(null);
  const [restoring, setRestoring] = useState(false);
  const resetTimer = useRef();
  const restoreTimer = useRef();

  useEffect(
    () => () => {
      clearTimeout(resetTimer.current);
      clearTimeout(restoreTimer.current);
    },
    [],
  );

  const handleLogoClick = () => {
    if (pieces) return; // ignore clicks while shattering
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    clearTimeout(resetTimer.current);
    setRestoring(false);
    const next = logoClicks + 1;

    if (next >= SHATTER_AT) {
      setLogoClicks(0);
      setPieces(makePieces());
      restoreTimer.current = setTimeout(() => {
        setPieces(null);
        setRestoring(true);
      }, 1150);
    } else {
      setLogoClicks(next);
      // calm down if the user stops clicking
      resetTimer.current = setTimeout(() => setLogoClicks(0), 1500);
    }
  };

  // Matikan perubahan angka lewat scroll mouse pada input number (di semua halaman).
  // Input dilepas fokusnya saat roda mouse digulir, jadi roda hanya menggulir halaman.
  useEffect(() => {
    const blurNumberOnWheel = () => {
      const el = document.activeElement;
      if (el instanceof HTMLInputElement && el.type === 'number') el.blur();
    };
    document.addEventListener('wheel', blurNumberOnWheel, { passive: true, capture: true });
    return () => document.removeEventListener('wheel', blurNumberOnWheel, { capture: true });
  }, []);

  const displayName = user.full_name || user.name || user.username || 'User';
  const role = user.role || 'viewer';
  const roleLabel = ROLE_LABEL[role] || role;

  const canInput = ['admin', 'operator'].includes(role);
  const canViewLaporan = ['admin', 'owner', 'operator', 'viewer'].includes(role);
  const canManageUsers = ['admin', 'owner'].includes(role);

  const meta = PAGE_META[location.pathname] || { title: 'SSMERP', group: '', mod: 'dash', icon: LayoutDashboard };
  const MetaIcon = meta.icon;
  const showLabels = !sidebarCollapsed;

  const navCls = ({ isActive }) => `nav-item ${isActive ? 'active' : ''}`;

  // Bar navigasi bawah (khusus HP)
  const bottomItems = [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, show: true, mod: 'dash' },
    { to: pendingProduksiEdit ? `/input-produksi?edit=${pendingProduksiEdit}` : '/input-produksi', match: '/input-produksi', label: 'Produksi', icon: ClipboardList, mod: 'prod', show: canInput, dot: pendingProduksiEdit || pendingProduksiNew },
    { to: pendingWipEdit ? `/wip?edit=${pendingWipEdit}` : '/wip', match: '/wip', label: 'Stok WIP', icon: Boxes, mod: 'wip', show: canInput, dot: pendingWipEdit || pendingWipNew },
    { to: '/laporan', label: 'Laporan', icon: FileBarChart, show: canViewLaporan, mod: 'lap' },
    { to: '/users', label: 'User', icon: Users, show: canManageUsers && !canInput, mod: 'user' },
    { to: '/profil', label: 'Profil', icon: UserCircle2, show: true, mod: 'prof' },
  ].filter((x) => x.show);

  return (
    <div className={`app-container ${sidebarCollapsed ? 'sidebar-collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}>
      <div className="sidebar-backdrop" onClick={() => setMobileOpen(false)} />
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-logo"
            onClick={handleLogoClick}
            role="button"
            aria-label="Logo CV Sinar Sengon Mas"
          >
            {pieces ? (
              pieces.map((p, i) => (
                <span
                  key={i}
                  className="logo-piece"
                  style={{
                    left: `${p.col * 25}%`,
                    top: `${p.row * 25}%`,
                    backgroundImage: `url(${logo})`,
                    backgroundPosition: `${(p.col / (GRID - 1)) * 100}% ${(p.row / (GRID - 1)) * 100}%`,
                    '--dx': `${p.dx}px`,
                    '--dy': `${p.dy}px`,
                    '--rot': `${p.rot}deg`,
                  }}
                />
              ))
            ) : (
              <span
                key={logoClicks}
                className={`logo-shaker ${restoring ? 'logo-restore' : ''}`}
                data-lvl={logoClicks}
                style={{ '--lvl': logoClicks }}
              >
                <img src={logo} alt="Logo CV Sinar Sengon Mas" draggable="false" />
              </span>
            )}
          </div>
          {showLabels && (
            <div className="brand-text">
              <h2>SSMERP</h2>
              <small>CV Sinar Sengon Mas</small>
            </div>
          )}
        </div>

        <nav aria-label="Menu utama">
          {showLabels && <p className="menu-label">UTAMA</p>}
          <NavLink to="/" onClick={(e) => guardNav(e, '/')} end title="Dashboard" className={navCls} data-mod="dash">
            <span className="nav-ico"><LayoutDashboard size={17} /></span>
            {showLabels && <span>Dashboard</span>}
          </NavLink>

          {canInput && (
            <>
              {showLabels && <p className="menu-label">PRODUKSI & PPIC</p>}
              <NavLink
                to={pendingProduksiEdit ? `/input-produksi?edit=${pendingProduksiEdit}` : '/input-produksi'}
                onClick={(e) => guardNav(e, '/input-produksi')}
                title={pendingProduksiEdit ? 'Input Produksi Harian — ada edit yang belum disimpan' : pendingProduksiNew ? 'Input Produksi Harian — ada input yang belum disimpan' : 'Input Produksi Harian'}
                className={navCls}
                data-mod="prod"
              >
                <span className="nav-ico"><ClipboardList size={17} /></span>
                {showLabels && <span>Input Produksi Harian</span>}
                {(pendingProduksiEdit || pendingProduksiNew) && <span className="edit-pending-dot" title="Belum disimpan" />}
              </NavLink>
              <NavLink
                to={pendingWipEdit ? `/wip?edit=${pendingWipEdit}` : '/wip'}
                onClick={(e) => guardNav(e, '/wip')}
                title={pendingWipEdit ? 'Stok WIP — ada edit yang belum disimpan' : pendingWipNew ? 'Stok WIP — ada input yang belum disimpan' : 'Stok WIP (FB / Core / Ply)'}
                className={navCls}
                data-mod="wip"
              >
                <span className="nav-ico"><Boxes size={17} /></span>
                {showLabels && <span>Stok WIP (FB / Core / Ply)</span>}
                {(pendingWipEdit || pendingWipNew) && <span className="edit-pending-dot" title="Belum disimpan" />}
              </NavLink>
            </>
          )}

          {canViewLaporan && (
            <>
              {showLabels && <p className="menu-label">LAPORAN</p>}
              <NavLink to="/laporan" onClick={(e) => guardNav(e, '/laporan')} title="Laporan" className={navCls} data-mod="lap">
                <span className="nav-ico"><FileBarChart size={17} /></span>
                {showLabels && <span>Laporan</span>}
              </NavLink>
            </>
          )}

          {showLabels && <p className="menu-label">AKUN & PENGATURAN</p>}
          <NavLink to="/profil" onClick={(e) => guardNav(e, '/profil')} title="Profil Saya" className={navCls} data-mod="prof">
            <span className="nav-ico"><UserCircle2 size={17} /></span>
            {showLabels && <span>Profil Saya</span>}
          </NavLink>
          {canManageUsers && (
            <NavLink to="/users" onClick={(e) => guardNav(e, '/users')} title="Manajemen User" className={navCls} data-mod="user">
              <span className="nav-ico"><Users size={17} /></span>
              {showLabels && <span>Manajemen User</span>}
            </NavLink>
          )}
        </nav>

        <div className="sidebar-bottom">
          <div className="side-user" title={`${displayName} · ${roleLabel}`}>
            <Avatar name={displayName} src={user.avatar} className="avatar-sm" />
            {showLabels && (
              <div className="side-user-text">
                <strong>{displayName}</strong>
                <small>{roleLabel}</small>
              </div>
            )}
            <button type="button" onClick={handleLogoutClick} title="Keluar" aria-label="Keluar" className="side-logout">
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>

      <main className="main-content" data-mod={meta.mod}>
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-btn"
              onClick={() => (isMobile ? setMobileOpen((o) => !o) : setSidebarCollapsed((prev) => !prev))}
              aria-label="Buka/tutup menu samping"
              title="Buka/Tutup Menu"
            >
              <Menu size={21} />
            </button>
            <span className="crumb-ico" aria-hidden="true"><MetaIcon size={17} /></span>
            <div className="topbar-title">
              <span className="crumb">{meta.group ? `${meta.group} / ` : ''}<b>{meta.title}</b></span>
              <small>{todayLabel()}</small>
            </div>
          </div>

          <div className="topbar-right">
            <NotificationBell user={user} onOpenItem={openActivity} />
            <div className="menu-anchor" ref={menuRef}>
              <button
                type="button"
                className={`account-btn ${menuOpen ? 'open' : ''}`}
                onClick={() => setMenuOpen((o) => !o)}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-label="Menu akun"
              >
                <Avatar name={displayName} src={user.avatar} />
                <div className="account-text">
                  <strong>{displayName}</strong>
                  <small>{roleLabel}</small>
                </div>
                <ChevronDown size={16} className="account-chev" />
              </button>
              {menuOpen && (
                <div className="popover account-pop" role="menu">
                  <div className="account-pop-head">
                    <Avatar name={displayName} src={user.avatar} className="avatar-lg" />
                    <div>
                      <strong>{displayName}</strong>
                      <small>@{user.username} · {roleLabel}</small>
                    </div>
                  </div>
                  <button type="button" role="menuitem" className="menu-item" onClick={() => goTo('/profil')}>
                    <UserCircle2 size={17} /> Profil Saya
                  </button>
                  <button type="button" role="menuitem" className="menu-item" onClick={() => goTo('/profil#password')}>
                    <KeyRound size={17} /> Ganti Password
                  </button>
                  {canManageUsers && (
                    <button type="button" role="menuitem" className="menu-item" onClick={() => goTo('/users')}>
                      <Users size={17} /> Manajemen User
                    </button>
                  )}
                  <div className="menu-sep" />
                  <button type="button" role="menuitem" className="menu-item danger" onClick={() => { setMenuOpen(false); handleLogoutClick(); }}>
                    <LogOut size={17} /> Keluar
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <ConnectionBanner />

        <section className="dashboard-content">
          <div key={location.pathname} className="page-enter">
            <ErrorBoundary key={location.pathname}>
              <Outlet context={{ user, onUserUpdate }} />
            </ErrorBoundary>
          </div>
        </section>
      </main>

      <nav className="bottom-nav" aria-label="Navigasi cepat">
        {bottomItems.map((it) => {
          const Icon = it.icon;
          const path = it.match || it.to;
          const active = path === '/' ? location.pathname === '/' : location.pathname.startsWith(path);
          return (
            <NavLink
              key={it.label}
              to={it.to}
              onClick={(e) => guardNav(e, path)}
              className={`bn-item ${active ? 'active' : ''}`}
              data-mod={it.mod}
            >
              <span className="bn-icon">
                <Icon size={21} />
                {it.dot && <span className="bn-dot" />}
              </span>
              <span>{it.label}</span>
            </NavLink>
          );
        })}
      </nav>

      {leaveTarget && (
        <div className="modal-backdrop" role="presentation" onMouseDown={() => setLeaveTarget(null)}>
          <div
            className="modal-card confirm-card"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="leave-title"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="confirm-icon warn"><AlertTriangle size={22} /></div>
            <div className="confirm-text">
              <h3 id="leave-title">Perubahan belum disimpan</h3>
              <p>
                Isian di halaman ini belum disimpan ke server. Isian tersimpan otomatis di browser ini — buka
                menu yang sama lagi untuk melanjutkan. Data baru masuk ke laporan setelah Anda menekan tombol Simpan.
              </p>
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={confirmLeave}>
                {leaveTarget.logout ? 'Tetap keluar' : 'Pindah halaman'}
              </button>
              <button type="button" className="btn btn-primary" autoFocus onClick={() => setLeaveTarget(null)}>
                Lanjut mengedit
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
