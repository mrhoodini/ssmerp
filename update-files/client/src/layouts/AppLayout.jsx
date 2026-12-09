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
} from 'lucide-react';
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

export default function AppLayout({ user, onLogout }) {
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
  const [leaveTarget, setLeaveTarget] = useState(null); // { to } atau { logout: true }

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
    else if (target?.to) navigate(target.to);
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

  const canInput = ['admin', 'operator'].includes(role);
  const canViewLaporan = ['admin', 'owner', 'operator', 'viewer'].includes(role);
  const canManageUsers = ['admin', 'owner'].includes(role);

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
          {!sidebarCollapsed && <h2>SSMERP</h2>}
        </div>

        {!sidebarCollapsed && <p className="menu-label">PRODUKSI & PPIC</p>}

        <nav>
          <NavLink
            to="/"
            onClick={(e) => guardNav(e, '/')}
            end
            title="Dashboard"
            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
          >
            <LayoutDashboard size={19} />
            {!sidebarCollapsed && <span>Dashboard</span>}
          </NavLink>

          {canInput && (
            <NavLink
              to={pendingProduksiEdit ? `/input-produksi?edit=${pendingProduksiEdit}` : '/input-produksi'}
              onClick={(e) => guardNav(e, '/input-produksi')}
              title={pendingProduksiEdit ? 'Input Produksi Harian — ada edit yang belum disimpan' : pendingProduksiNew ? 'Input Produksi Harian — ada input yang belum disimpan' : 'Input Produksi Harian'}
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            >
              <ClipboardList size={19} />
              {!sidebarCollapsed && <span>Input Produksi Harian</span>}
              {(pendingProduksiEdit || pendingProduksiNew) && <span className="edit-pending-dot" title="Belum disimpan" />}
            </NavLink>
          )}

          {canInput && (
            <NavLink
              to={pendingWipEdit ? `/wip?edit=${pendingWipEdit}` : '/wip'}
              onClick={(e) => guardNav(e, '/wip')}
              title={pendingWipEdit ? 'Stok WIP — ada edit yang belum disimpan' : pendingWipNew ? 'Stok WIP — ada input yang belum disimpan' : 'Stok WIP (FB / Core / Ply)'}
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            >
              <Boxes size={19} />
              {!sidebarCollapsed && <span>Stok WIP (FB / Core / Ply)</span>}
              {(pendingWipEdit || pendingWipNew) && <span className="edit-pending-dot" title="Belum disimpan" />}
            </NavLink>
          )}

          {canViewLaporan && (
            <NavLink
              to="/laporan"
              onClick={(e) => guardNav(e, '/laporan')}
              title="Laporan"
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            >
              <FileBarChart size={19} />
              {!sidebarCollapsed && <span>Laporan</span>}
            </NavLink>
          )}

          {canManageUsers && (
            <NavLink
              to="/users"
              onClick={(e) => guardNav(e, '/users')}
              title="Manajemen User"
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            >
              <Users size={19} />
              {!sidebarCollapsed && <span>Manajemen User</span>}
            </NavLink>
          )}
        </nav>

        <div className="sidebar-bottom">
          <button
            type="button"
            onClick={handleLogoutClick}
            title="Keluar"
            className="nav-item"
            style={{ background: 'none', border: 'none', width: '100%' }}
          >
            <LogOut size={19} />
            {!sidebarCollapsed && <span>Keluar</span>}
          </button>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              onClick={() => (isMobile ? setMobileOpen((o) => !o) : setSidebarCollapsed((prev) => !prev))}
              aria-label="Toggle menu samping"
              title="Buka/Tutup Menu"
              style={{
                background: 'transparent',
                border: 'none',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '6px',
                borderRadius: '6px',
                color: 'inherit',
              }}
            >
              <Menu size={22} />
            </button>
            <span>CV Sinar Sengon Mas — ERP</span>
          </div>

          <div className="topbar-right">
            <div className="profile">
              <div className="avatar">{displayName[0].toUpperCase()}</div>
              <div>
                <strong>{displayName}</strong>
                <small>{role}</small>
              </div>
            </div>
          </div>
        </header>

        <section className="dashboard-content">
          <div key={location.pathname} className="page-enter">
            <Outlet />
          </div>
        </section>
      </main>
      {leaveTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="leave-title"
          onClick={() => setLeaveTarget(null)}
          style={{
            position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(15,23,42,0.45)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: 'white', borderRadius: '12px', padding: '20px 22px', maxWidth: '440px', width: '100%',
              boxShadow: '0 20px 50px rgba(0,0,0,0.25)',
            }}
          >
            <h3 id="leave-title" style={{ margin: '0 0 8px', fontSize: '16px', color: '#92400e' }}>
              Perubahan belum disimpan
            </h3>
            <p style={{ margin: '0 0 16px', fontSize: '13px', lineHeight: 1.5, color: '#374151' }}>
              Isian di halaman ini belum disimpan ke server. Isian tersimpan otomatis di browser ini — buka
              menu yang sama lagi untuk melanjutkan. Data baru masuk ke laporan setelah Anda menekan tombol Simpan.
            </p>
            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={confirmLeave}
                style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid #d1d5db', background: 'white', fontSize: '13px', cursor: 'pointer' }}
              >
                {leaveTarget.logout ? 'Tetap keluar' : 'Pindah halaman'}
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => setLeaveTarget(null)}
                style={{ padding: '8px 14px', borderRadius: '8px', border: 'none', background: '#14532d', color: 'white', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}
              >
                Lanjut mengedit
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}