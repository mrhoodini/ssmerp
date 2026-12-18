import Marquee from '../components/Marquee';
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
  ChevronRight,
  AlertTriangle,
  Factory,
  Warehouse,
  PackagePlus,
  PackageMinus,
  ClipboardCheck,
  Wrench,
  Coins,
  ChevronUp,
  X,
  FileUp,
  Layers,
  SquareStack,
  Grid2x2,
  FileSpreadsheet,
  TreePine,
  Palette,
  IdCard,
  SlidersHorizontal,
  Eye,
  EyeOff,
} from 'lucide-react';
import NotificationBell from '../components/NotificationBell';
import Maskot from '../components/Maskot';
import { setMaskotOn, useMaskotOn } from '../lib/maskot';
import ConnectionBanner from '../components/ConnectionBanner';
import ErrorBoundary from '../components/ErrorBoundary';
import { accessOf, roleLabels } from '../lib/roles';
import { activityTarget, isCore } from '../lib/activityText';
import { usePresenceHeartbeat } from '../lib/presence';
import { useLiveDoingValue } from '../lib/liveActivity';
import { openTheme } from '../lib/theme';
import { DEPTS, draftPrefixHrd } from '../lib/hrd';
import { CORE_JENIS, draftCore } from '../lib/veneerCore';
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
  '/input-produksi': { title: 'Input Produksi Harian', group: 'Produksi & WIP Stok', mod: 'prod', icon: ClipboardList },
  '/wip': { title: 'Stok WIP', group: 'Produksi & WIP Stok', mod: 'wip', icon: Boxes },
  '/laporan': { title: 'Laporan Produksi & WIP', group: 'Produksi & WIP Stok', mod: 'lap', icon: FileBarChart },
  '/import-excel': { title: 'Import Laporan Excel', group: 'Produksi & WIP Stok', mod: 'lap', icon: FileUp },
  '/master-gudang': { title: 'Master Gudang', group: 'Inventory SPBP', mod: 'gud', icon: Warehouse },
  '/transaksi-masuk': { title: 'Transaksi Masuk', group: 'Inventory SPBP', mod: 'gin', icon: PackagePlus },
  '/transaksi-keluar': { title: 'Transaksi Keluar', group: 'Inventory SPBP', mod: 'gout', icon: PackageMinus },
  '/laporan-gudang': { title: 'Laporan Gudang SPBP', group: 'Inventory SPBP', mod: 'glap', icon: ClipboardCheck },
  '/stok-plywood': { title: 'Input Stok Plywood', group: 'Inventory Ply & Veneer', mod: 'ply', icon: Layers },
  '/stok-veneer': { title: 'Input Stok Veneer F/B', group: 'Inventory Ply & Veneer', mod: 'ven', icon: SquareStack },
  '/stok-veneer-core': { title: 'Input Stok Veneer Core', group: 'Inventory Ply & Veneer', mod: 'vco', icon: Grid2x2 },
  '/laporan-stok-ply-veneer': { title: 'Laporan Stok Ply & Veneer', group: 'Inventory Ply & Veneer', mod: 'plap', icon: FileSpreadsheet },
  '/input-stok-log': { title: 'Input Stok Log', group: 'Inventory Log', mod: 'log', icon: TreePine },
  '/laporan-stok-log': { title: 'Laporan Stok Log', group: 'Inventory Log', mod: 'lgap', icon: FileSpreadsheet },
  '/hrd/veneer-fb': { title: 'Kehadiran Veneer F/B', group: 'HRD', mod: 'hfb', icon: SquareStack },
  '/hrd/veneer-core': { title: 'Kehadiran Veneer Core', group: 'HRD', mod: 'hcr', icon: Boxes },
  '/hrd/plywood': { title: 'Kehadiran Plywood', group: 'HRD', mod: 'hpl', icon: Layers },
  '/hrd/supporting': { title: 'Kehadiran Supporting', group: 'HRD', mod: 'hsp', icon: Wrench },
  '/hrd/borongan': { title: 'Borongan', group: 'HRD', mod: 'hbr', icon: Coins },
  '/laporan-hrd': { title: 'Laporan HRD', group: 'HRD', mod: 'hlap', icon: FileSpreadsheet },
  '/pengaturan-hrd': { title: 'Pengaturan HRD', group: 'HRD', mod: 'hset', icon: SlidersHorizontal },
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
  useEffect(() => { setMobileOpen(false); setBnSheet(null); }, [location.pathname]);
  const navigate = useNavigate();

  // Peringatan "perubahan belum disimpan": klik menu samping saat sedang mengedit -> tampilkan konfirmasi
  const unsavedDirty = useUnsavedDirty();
  // Status online + aktivitas saat ini (halaman, sedang mengerjakan apa, isian belum disimpan)
  const liveDoing = useLiveDoingValue();
  usePresenceHeartbeat(!!user?.token, { path: location.pathname + location.search, doing: liveDoing, dirty: unsavedDirty });
  useDraftTick(); // render ulang tiap draft berubah -> titik kuning di menu selalu sesuai kondisi sebenarnya
  useEffect(() => {
    purgeEmptyDrafts(); // bersihkan draft kosong / rusak sisa versi lama supaya titik kuning tidak nyangkut
  }, []);
  const [leaveTarget, setLeaveTarget] = useState(null); // { to, state? } atau { logout: true }
  const [bnSheet, setBnSheet] = useState(null); // grup bar bawah yang sedang dibuka (HP): 'prod' | 'gud' | 'hrd'

  // Grup menu yang sedang dibuka (diingat per perangkat). Grup yang berisi halaman aktif selalu terbuka.
  const [openGroups, setOpenGroups] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('ssmerp_nav_open') || '{}') || {};
    } catch {
      return {};
    }
  });
  const toggleGroup = (id, isOpen) => {
    setOpenGroups((prev) => {
      const next = { ...prev, [id]: !isOpen };
      try { localStorage.setItem('ssmerp_nav_open', JSON.stringify(next)); } catch { /* abaikan */ }
      return next;
    });
  };

  // Edit yang tertunda (draft tersimpan) -> menu membawa user kembali ke edit itu, bukan form kosong.
  // Dibaca ulang tiap pindah halaman (location berubah) sehingga selalu terbaru.
  const pendingProduksiEdit = findEditDraftId('produksi');
  const pendingWipEdit = findEditDraftId('wip');
  // Input BARU yang belum disimpan (draft di browser) -> titik penanda saja; halaman memuat draft-nya sendiri
  const pendingProduksiNew = hasDraft('ssmerp_draft_produksi_');
  const pendingWipNew = hasDraft('ssmerp_draft_wip_');
  // Isian Transaksi Masuk / Keluar yang belum disimpan (draft per user, lihat TransaksiInputPage)
  const pendingMasuk = hasDraft(`ssmerp_draft_gudang_masuk_u${user?.id || 'x'}_`);
  const pendingKeluar = hasDraft(`ssmerp_draft_gudang_keluar_u${user?.id || 'x'}_`);
  // Isian Tambah Crate Plywood / Veneer yang belum disimpan (lihat lib/plyVeneer.js draftKeyFor)
  const pendingPly = hasDraft(`ssmerp_draft_plyveneer_plywood_u${user?.id || 'x'}_`);
  const pendingVen = hasDraft(`ssmerp_draft_plyveneer_veneer_u${user?.id || 'x'}_`);
  const pendingCore = CORE_JENIS.some((j) => hasDraft(draftCore(j, user?.id)));
  const pendingLog = hasDraft(`ssmerp_draft_stoklog_u${user?.id || 'x'}_`);
  // Isian kehadiran HRD yang belum disimpan, per departemen
  const pendingHrd = Object.fromEntries(DEPTS.map((d) => [d.id, hasDraft(draftPrefixHrd(d.id, user?.id))]));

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
  const maskotOn = useMaskotOn();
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

  // Klik aktivitas di lonceng -> buka laporan pada tanggal itu + detail datanya (hanya lihat, bukan edit)
  const openActivity = (item) => {
    if (!item) {
      goTo(canViewLaporan ? '/laporan' : canLaporanGudang ? '/laporan-gudang' : canMasterGudang ? '/master-gudang' : canLaporanPlyVeneer ? '/laporan-stok-ply-veneer' : canLaporanLog ? '/laporan-stok-log' : hrdPage ? '/laporan-hrd' : '/profil');
      return;
    }
    if (item.jenis === 'plywood' || item.jenis === 'veneer') {
      // Yang boleh membuka halaman input -> ke sana (crate langsung dicari); lainnya -> Laporan Stok Ply & Veneer
      const canPage = item.jenis === 'plywood' ? plywoodPage : veneerPage;
      if (canPage) {
        const t = activityTarget(item);
        goTo(t.to, t.state);
      } else {
        goTo('/laporan-stok-ply-veneer', { plyVeneer: { jenis: item.jenis } });
      }
      return;
    }
    if (isCore(item.jenis)) {
      if (corePage) { const t = activityTarget(item); goTo(t.to, t.state); } else goTo('/laporan-stok-ply-veneer', { plyVeneer: { jenis: 'core' } });
      return;
    }
    if (item.jenis === 'log') {
      if (logPage) { const t = activityTarget(item); goTo(t.to, t.state); } else goTo('/laporan-stok-log');
      return;
    }
    if (item.jenis === 'hrd') {
      const t = activityTarget(item);
      goTo(t.to, t.state);
      return;
    }
    if (item.jenis === 'masuk' || item.jenis === 'keluar') {
      goTo('/laporan-gudang', { gudang: { tanggal: item.tanggal, kind: item.jenis, open: item.aksi !== 'hapus' } });
      return;
    }
    if (item.jenis === 'master' || item.jenis === 'kode') {
      const ref = item.aksi !== 'hapus' ? item.ref || '' : '';
      goTo('/master-gudang', { master: item.jenis === 'kode' ? { kode: ref } : { cari: ref } });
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
  const roleLabel = roleLabels(user);

  const { canDashboard, canInput, canViewLaporan, canManageUsers, canMasterGudang, masukCreate, keluarCreate, canLaporanGudang, plywoodPage, veneerPage, corePage, canLaporanPlyVeneer, logPage, canLaporanLog, hrdPage } = accessOf(user);

  const meta = PAGE_META[location.pathname]
    || (location.pathname.startsWith('/users/') ? { title: 'Profil Pengguna', group: 'Manajemen User', mod: 'user', icon: UserCircle2 } : null)
    || { title: 'SSMERP', group: '', mod: 'dash', icon: LayoutDashboard };
  const MetaIcon = meta.icon;
  const showLabels = !sidebarCollapsed;

  const navCls = ({ isActive }) => `nav-item ${isActive ? 'active' : ''}`;

  // Menu bergrup. Tiap grup = tombol yang membuka / menutup daftar menu di bawahnya. Grup boleh berisi
  // sub-grup (groups) — Inventory / Warehouse berisi Inventory SPBP dan Inventory Ply & Veneer;
  // Inventory Log nanti cukup ditambah sebagai sub-grup berikutnya di 'inventory'.
  // Grup yang (untuk user ini) hanya berisi SATU sub-grup tidak ditampilkan: sub-grupnya langsung jadi
  // menu utama. Mis. Gudang Masuk hanya melihat "Inventory SPBP", tanpa pembungkus "Inventory / Warehouse".
  const isActivePath = (to) => location.pathname === to || location.pathname.startsWith(`${to}/`);
  const prepGroup = (g) => {
    const items = (g.items || []).filter((it) => it.show);
    const groups = (g.groups || []).map(prepGroup).filter(Boolean);
    if (items.length === 0 && groups.length === 0) return null;
    if (items.length === 0 && groups.length === 1) return groups[0];
    return { ...g, items, groups, active: items.some((it) => isActivePath(it.to)) || groups.some((sg) => sg.active) };
  };
  const navGroups = [
    {
      id: 'produksi', title: 'Produksi & WIP Stok', icon: Factory, mod: 'prod',
      items: [
        {
          to: '/input-produksi', label: 'Input Produksi Harian', icon: ClipboardList, mod: 'prod', show: canInput,
          href: pendingProduksiEdit ? `/input-produksi?edit=${pendingProduksiEdit}` : '/input-produksi',
          tip: pendingProduksiEdit ? 'Input Produksi Harian — ada edit yang belum disimpan' : pendingProduksiNew ? 'Input Produksi Harian — ada input yang belum disimpan' : 'Input Produksi Harian',
          dot: pendingProduksiEdit || pendingProduksiNew,
        },
        {
          to: '/wip', label: 'Stok WIP (FB / Core / Ply)', icon: Boxes, mod: 'wip', show: canInput,
          href: pendingWipEdit ? `/wip?edit=${pendingWipEdit}` : '/wip',
          tip: pendingWipEdit ? 'Stok WIP — ada edit yang belum disimpan' : pendingWipNew ? 'Stok WIP — ada input yang belum disimpan' : 'Stok WIP (FB / Core / Ply)',
          dot: pendingWipEdit || pendingWipNew,
        },
        { to: '/laporan', label: 'Laporan Produksi & WIP', icon: FileBarChart, mod: 'lap', show: canViewLaporan },
        { to: '/import-excel', label: 'Import Laporan Excel', icon: FileUp, mod: 'lap', show: canInput },
      ],
    },
    {
      id: 'inventory', title: 'Inventory / Warehouse', icon: Warehouse, mod: 'gud',
      groups: [
        {
          // id 'gudang' dipertahankan supaya status buka/tutup yang tersimpan di perangkat tetap berlaku
          id: 'gudang', title: 'Inventory SPBP', icon: Wrench, mod: 'gud',
          items: [
            { to: '/master-gudang', label: 'Master Gudang', icon: Warehouse, mod: 'gud', show: canMasterGudang },
            { to: '/transaksi-masuk', label: 'Transaksi Masuk', icon: PackagePlus, mod: 'gin', show: masukCreate, dot: pendingMasuk, tip: pendingMasuk ? 'Transaksi Masuk — ada isian yang belum disimpan' : undefined },
            { to: '/transaksi-keluar', label: 'Transaksi Keluar', icon: PackageMinus, mod: 'gout', show: keluarCreate, dot: pendingKeluar, tip: pendingKeluar ? 'Transaksi Keluar — ada isian yang belum disimpan' : undefined },
            { to: '/laporan-gudang', label: 'Laporan Gudang SPBP', icon: ClipboardCheck, mod: 'glap', show: canLaporanGudang },
          ],
        },
        {
          id: 'plyveneer', title: 'Inventory Ply & Veneer', icon: Layers, mod: 'ply',
          items: [
            { to: '/stok-plywood', label: 'Input Stok Plywood', icon: Layers, mod: 'ply', show: plywoodPage, dot: pendingPly, tip: pendingPly ? 'Input Stok Plywood — ada isian yang belum disimpan' : undefined },
            { to: '/stok-veneer', label: 'Input Stok Veneer F/B', icon: SquareStack, mod: 'ven', show: veneerPage, dot: pendingVen, tip: pendingVen ? 'Input Stok Veneer F/B — ada isian yang belum disimpan' : undefined },
            { to: '/stok-veneer-core', label: 'Input Stok Veneer Core', icon: Grid2x2, mod: 'vco', show: corePage, dot: pendingCore, tip: pendingCore ? 'Input Stok Veneer Core — ada isian yang belum disimpan' : undefined },
            { to: '/laporan-stok-ply-veneer', label: 'Laporan Stok Ply & Veneer', icon: FileSpreadsheet, mod: 'plap', show: canLaporanPlyVeneer },
          ],
        },
        {
          id: 'log', title: 'Inventory Log', icon: TreePine, mod: 'log',
          items: [
            { to: '/input-stok-log', label: 'Input Stok Log', icon: TreePine, mod: 'log', show: logPage, dot: pendingLog, tip: pendingLog ? 'Input Stok Log — ada isian yang belum disimpan' : undefined },
            { to: '/laporan-stok-log', label: 'Laporan Stok Log', icon: FileSpreadsheet, mod: 'lgap', show: canLaporanLog },
          ],
        },
      ],
    },
    {
      id: 'hrd', title: 'HRD', icon: IdCard, mod: 'hfb',
      items: [
        ...DEPTS.map((d) => ({
          to: d.path, label: `Kehadiran ${d.nama}`, icon: PAGE_META[d.path].icon, mod: d.mod, show: hrdPage, dot: pendingHrd[d.id],
          tip: pendingHrd[d.id] ? `Kehadiran ${d.nama} — ada isian yang belum disimpan` : undefined,
        })),
        { to: '/hrd/borongan', label: 'Borongan', icon: Coins, mod: 'hbr', show: hrdPage },
        { to: '/laporan-hrd', label: 'Laporan HRD', icon: FileSpreadsheet, mod: 'hlap', show: hrdPage },
        { to: '/pengaturan-hrd', label: 'Pengaturan HRD', icon: SlidersHorizontal, mod: 'hset', show: hrdPage },
      ],
    },
  ].map(prepGroup).filter(Boolean);

  // Pindah ke halaman di grup yang tertutup (mis. dari lonceng / tautan) -> grup & sub-grupnya otomatis terbuka
  const activeIds = [];
  const collectActive = (list) => list.forEach((g) => { if (g.active) { activeIds.push(g.id); collectActive(g.groups); } });
  collectActive(navGroups);
  const activeKey = activeIds.join('|');
  useEffect(() => {
    if (!activeKey) return;
    setOpenGroups((prev) => {
      const ids = activeKey.split('|').filter((id) => !prev[id]);
      if (ids.length === 0) return prev;
      const next = { ...prev };
      ids.forEach((id) => { next[id] = true; });
      try { localStorage.setItem('ssmerp_nav_open', JSON.stringify(next)); } catch { /* abaikan */ }
      return next;
    });
  }, [activeKey]);

  const renderNavItem = (it) => {
    const Icon = it.icon;
    return (
      <NavLink
        key={it.to}
        to={it.href || it.to}
        onClick={(e) => guardNav(e, it.to)}
        title={it.tip || it.label}
        className={navCls}
        data-mod={it.mod}
      >
        <span className="nav-ico"><Icon size={17} /></span>
        {showLabels && <span>{it.label}</span>}
        {it.dot && <span className="edit-pending-dot" title="Belum disimpan" />}
      </NavLink>
    );
  };

  // Grup tertutup yang berisi isian belum disimpan -> titik kuning di tombol grupnya
  const groupDot = (g) => g.items.some((it) => it.dot) || g.groups.some(groupDot);

  // Menu lebar dan menu ikon saja memakai susunan grup yang sama (buka / tutupnya juga sama).
  // Di menu ikon saja: tombol grup = ikon grup + panah kecil; isi grup yang terbuka tampil di dalam "baki".
  const renderNavGroup = (g, depth = 0) => {
    const GroupIcon = g.icon;
    const open = !!openGroups[g.id];
    return (
      <div key={g.id} className={`nav-group ${depth ? 'nav-subgroup' : ''} ${open ? 'open' : ''} ${g.active ? 'has-active' : ''}`} data-mod={g.mod}>
        <button
          type="button"
          className="nav-group-btn"
          onClick={() => toggleGroup(g.id, open)}
          aria-expanded={open}
          aria-controls={`nav-sub-${g.id}`}
          aria-label={g.title}
          title={showLabels ? g.title : `${g.title} (klik untuk ${open ? 'menutup' : 'membuka'})`}
        >
          <span className="nav-ico"><GroupIcon size={depth ? 15 : 17} /></span>
          {showLabels && <span className="nav-group-text">{g.title}</span>}
          {!open && groupDot(g) && <span className="edit-pending-dot" title="Ada isian yang belum disimpan" />}
          <ChevronRight size={showLabels ? 15 : 11} className={`nav-group-chev ${showLabels ? '' : 'nav-group-chev-mini'}`} />
        </button>
        {open && (
          <div className="nav-sub" id={`nav-sub-${g.id}`}>
            {g.groups.map((sg) => renderNavGroup(sg, depth + 1))}
            {g.items.map(renderNavItem)}
          </div>
        )}
      </div>
    );
  };

  // ---- Bar navigasi bawah (khusus HP) ----
  // Berisi halaman yang memang dipakai role tersebut (paling banyak 5 tombol). Kalau lebih dari 5,
  // halaman Produksi dan/atau Gudang digabung jadi satu tombol yang membuka panel kecil berisi halamannya.
  const pick = (list) => list.filter((x) => x.show);
  const bnSections = [
    { id: 'dash', items: pick([{ to: '/', label: 'Dashboard', short: 'Dashboard', icon: LayoutDashboard, mod: 'dash', show: canDashboard }]) },
    {
      id: 'prod', label: 'Produksi', icon: Factory, mod: 'prod',
      items: pick([
        { to: pendingProduksiEdit ? `/input-produksi?edit=${pendingProduksiEdit}` : '/input-produksi', match: '/input-produksi', label: 'Input Produksi Harian', short: 'Produksi', icon: ClipboardList, mod: 'prod', show: canInput, dot: pendingProduksiEdit || pendingProduksiNew },
        { to: pendingWipEdit ? `/wip?edit=${pendingWipEdit}` : '/wip', match: '/wip', label: 'Stok WIP', short: 'Stok WIP', icon: Boxes, mod: 'wip', show: canInput, dot: pendingWipEdit || pendingWipNew },
        { to: '/laporan', label: 'Laporan Produksi & WIP', short: 'Laporan', icon: FileBarChart, mod: 'lap', show: canViewLaporan },
      ]),
    },
    {
      id: 'gud', label: 'Gudang', icon: Warehouse, mod: 'gud',
      items: pick([
        { to: '/transaksi-masuk', label: 'Transaksi Masuk', short: 'Masuk', icon: PackagePlus, mod: 'gin', show: masukCreate, dot: pendingMasuk },
        { to: '/transaksi-keluar', label: 'Transaksi Keluar', short: 'Keluar', icon: PackageMinus, mod: 'gout', show: keluarCreate, dot: pendingKeluar },
        { to: '/master-gudang', label: 'Master Gudang', short: 'Master', icon: Warehouse, mod: 'gud', show: canMasterGudang },
        { to: '/laporan-gudang', label: 'Laporan Gudang SPBP', short: 'Lap. SPBP', icon: ClipboardCheck, mod: 'glap', show: canLaporanGudang },
        { to: '/stok-plywood', label: 'Input Stok Plywood', short: 'Plywood', icon: Layers, mod: 'ply', show: plywoodPage, dot: pendingPly },
        { to: '/stok-veneer', label: 'Input Stok Veneer F/B', short: 'Veneer F/B', icon: SquareStack, mod: 'ven', show: veneerPage, dot: pendingVen },
        { to: '/stok-veneer-core', label: 'Input Stok Veneer Core', short: 'Veneer Core', icon: Grid2x2, mod: 'vco', show: corePage, dot: pendingCore },
        { to: '/laporan-stok-ply-veneer', label: 'Laporan Stok Ply & Veneer', short: 'Lap. Stok', icon: FileSpreadsheet, mod: 'plap', show: canLaporanPlyVeneer },
        { to: '/input-stok-log', label: 'Input Stok Log', short: 'Log', icon: TreePine, mod: 'log', show: logPage, dot: pendingLog },
        { to: '/laporan-stok-log', label: 'Laporan Stok Log', short: 'Lap. Log', icon: FileSpreadsheet, mod: 'lgap', show: canLaporanLog },
      ]),
    },
    {
      id: 'hrd', label: 'HRD', icon: IdCard, mod: 'hfb',
      items: pick([
        ...DEPTS.map((d) => ({ to: d.path, label: `Kehadiran ${d.nama}`, short: d.nama, icon: PAGE_META[d.path].icon, mod: d.mod, show: hrdPage, dot: pendingHrd[d.id] })),
        { to: '/hrd/borongan', label: 'Borongan', short: 'Borongan', icon: Coins, mod: 'hbr', show: hrdPage },
        { to: '/laporan-hrd', label: 'Laporan HRD', short: 'Lap. HRD', icon: FileSpreadsheet, mod: 'hlap', show: hrdPage },
        { to: '/pengaturan-hrd', label: 'Pengaturan HRD', short: 'Pengaturan', icon: SlidersHorizontal, mod: 'hset', show: hrdPage },
      ]),
    },
    { id: 'user', items: pick([{ to: '/users', label: 'Manajemen User', short: 'User', icon: Users, mod: 'user', show: canManageUsers }]) },
    { id: 'prof', items: [{ to: '/profil', label: 'Profil Saya', short: 'Profil', icon: UserCircle2, mod: 'prof' }] },
  ];
  const BN_MAX = 5;
  const bnCollapsed = new Set();
  const bnCount = () => bnSections.reduce((n, sec) => n + (bnCollapsed.has(sec.id) ? 1 : sec.items.length), 0);
  // Gabungkan grup yang paling banyak halamannya lebih dulu, berhenti begitu muat
  bnSections.filter((sec) => ['gud', 'prod', 'hrd'].includes(sec.id))
    .sort((x, y) => y.items.length - x.items.length)
    .forEach((sec) => {
      if (bnCount() > BN_MAX && sec.items.length > 1) bnCollapsed.add(sec.id);
    });
  // Masih lebih dari 5 (admin / owner): Manajemen User cukup lewat menu samping & menu akun di kanan atas
  const bnTanpaUser = bnCount() > BN_MAX;
  const bottomItems = bnSections.flatMap((sec) => {
    if (!sec.items.length || (sec.id === 'user' && bnTanpaUser)) return [];
    if (!bnCollapsed.has(sec.id)) return sec.items;
    return [{ group: sec.id, label: sec.label, short: sec.label, icon: sec.icon, mod: sec.mod, items: sec.items, dot: sec.items.some((i) => i.dot) }];
  });
  const isPathActive = (it) => {
    const path = it.match || it.to;
    return path === '/' ? location.pathname === '/' : location.pathname.startsWith(path.split('?')[0]);
  };
  const openSheet = bottomItems.find((it) => it.group && it.group === bnSheet) || null;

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
          {canDashboard && (
            <>
              {showLabels && <p className="menu-label">UTAMA</p>}
              <NavLink to="/" onClick={(e) => guardNav(e, '/')} end title="Dashboard" className={navCls} data-mod="dash">
                <span className="nav-ico"><LayoutDashboard size={17} /></span>
                {showLabels && <span>Dashboard</span>}
              </NavLink>
            </>
          )}
          {!canDashboard && showLabels && <p className="menu-label">MENU</p>}

          {navGroups.map((g) => renderNavGroup(g))}

          {showLabels && <p className="menu-label">AKUN & PENGATURAN</p>}
          <NavLink to="/profil" onClick={(e) => guardNav(e, '/profil')} title="Profil Saya" className={navCls} data-mod="prof">
            <span className="nav-ico"><UserCircle2 size={17} /></span>
            {showLabels && <span>Profil Saya</span>}
          </NavLink>
          <button type="button" onClick={() => { setMobileOpen(false); openTheme(); }} title="Tema Tampilan" className="nav-item" data-mod="tema">
            <span className="nav-ico"><Palette size={17} /></span>
            {showLabels && <span>Tema Tampilan</span>}
          </button>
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
              <Marquee className="crumb">{meta.group ? `${meta.group} / ` : ''}<b>{meta.title}</b></Marquee>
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
                  <button type="button" role="menuitem" className="menu-item" onClick={() => { setMenuOpen(false); openTheme(); }}>
                    <Palette size={17} /> Tema Tampilan
                  </button>
                  <button type="button" role="menuitem" className="menu-item" onClick={() => { setMenuOpen(false); setMaskotOn(!maskotOn); }}>
                    {maskotOn ? <><EyeOff size={17} /> Sembunyikan Groot</> : <><Eye size={17} /> Tampilkan Groot</>}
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

      {openSheet && (
        <>
          <div className="bn-sheet-backdrop" onClick={() => setBnSheet(null)} />
          <div className="bn-sheet" role="dialog" aria-label={`Menu ${openSheet.label}`} data-mod={openSheet.mod}>
            <div className="bn-sheet-head">
              <b>{openSheet.label}</b>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setBnSheet(null)}><X size={14} /> Tutup</button>
            </div>
            <div className="bn-sheet-list">
              {openSheet.items.map((it) => {
                const Icon = it.icon;
                const path = it.match || it.to;
                return (
                  <NavLink
                    key={it.label}
                    to={it.to}
                    onClick={(e) => { setBnSheet(null); guardNav(e, path); }}
                    className={`bn-sheet-item ${isPathActive(it) ? 'active' : ''}`}
                    data-mod={it.mod}
                  >
                    <span className="bn-sheet-icon"><Icon size={19} />{it.dot && <span className="bn-dot" />}</span>
                    <span>{it.label}</span>
                    {it.dot && <small>belum disimpan</small>}
                  </NavLink>
                );
              })}
            </div>
          </div>
        </>
      )}

      <nav className={`bottom-nav n-${bottomItems.length}`} aria-label="Navigasi cepat">
        {bottomItems.map((it) => {
          const Icon = it.icon;
          if (it.group) {
            const active = it.items.some(isPathActive);
            const open = bnSheet === it.group;
            return (
              <button
                key={it.group}
                type="button"
                className={`bn-item bn-group ${active ? 'active' : ''} ${open ? 'open' : ''}`}
                data-mod={it.mod}
                aria-expanded={open}
                onClick={() => setBnSheet(open ? null : it.group)}
              >
                <span className="bn-icon">
                  <Icon size={21} />
                  {it.dot && <span className="bn-dot" />}
                </span>
                <span className="bn-label">{it.short}<ChevronUp size={11} className="bn-caret" /></span>
              </button>
            );
          }
          const path = it.match || it.to;
          return (
            <NavLink
              key={it.label}
              to={it.to}
              onClick={(e) => { setBnSheet(null); guardNav(e, path); }}
              className={`bn-item ${isPathActive(it) ? 'active' : ''}`}
              data-mod={it.mod}
            >
              <span className="bn-icon">
                <Icon size={21} />
                {it.dot && <span className="bn-dot" />}
              </span>
              <span className="bn-label">{it.short}</span>
            </NavLink>
          );
        })}
      </nav>

      <Maskot path={location.pathname} />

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
