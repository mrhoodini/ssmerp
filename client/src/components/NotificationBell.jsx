import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Bell, ChevronRight, ClipboardList, Boxes, FileText } from 'lucide-react';
import { API_BASE } from '../lib/api';
import Avatar from './Avatar';

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const fmtTanggal = (ymd) => {
  const [y, m, d] = String(ymd || '').split('-').map(Number);
  return y ? `${d} ${BULAN[m - 1]} ${y}` : '-';
};
const shiftLabel = (s) => String(s || '').replace('SHIFT ', 'Shift ');

// "baru saja", "5 menit lalu", "3 jam lalu", "kemarin 14.20", "8 Des, 14.20"
function waktuRelatif(iso) {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return '';
  const diff = (Date.now() - t.getTime()) / 1000;
  if (diff < 60) return 'baru saja';
  if (diff < 3600) return `${Math.floor(diff / 60)} menit lalu`;
  const jam = t.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  const today = new Date();
  const sameDay = (a, b) => a.toDateString() === b.toDateString();
  if (sameDay(t, today)) return `${Math.floor(diff / 3600)} jam lalu`;
  const kemarin = new Date(today);
  kemarin.setDate(today.getDate() - 1);
  if (sameDay(t, kemarin)) return `kemarin ${jam}`;
  return `${t.getDate()} ${BULAN[t.getMonth()]}, ${jam}`;
}

const seenKey = (userId) => `ssmerp_activity_seen_${userId || 'x'}`;

// Lonceng: aktivitas terbaru — siapa menginput / mengubah laporan apa.
// Angka merah = aktivitas ORANG LAIN yang belum dilihat sejak lonceng terakhir dibuka.
export default function NotificationBell({ user, onOpenItem }) {
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(() => Number(localStorage.getItem(seenKey(user?.id))) || 0);
  const [highlightAfter, setHighlightAfter] = useState(0);
  const ref = useRef(null);
  const location = useLocation();
  const lastLoad = useRef(0);

  const markSeen = (items) => {
    const newest = Math.max(0, ...(items || []).map((i) => new Date(i.waktu).getTime() || 0));
    if (newest > seen) {
      localStorage.setItem(seenKey(user?.id), String(newest));
      setSeen(newest);
    }
  };

  const load = useCallback(async (force) => {
    if (!force && Date.now() - lastLoad.current < 30000) return;
    lastLoad.current = Date.now();
    try {
      const res = await fetch(`${API_BASE}/api/dashboard/activity`);
      if (!res.ok) return;
      const json = await res.json();
      setData(json);
      // Pertama kali dipakai: anggap riwayat lama sudah dilihat (tidak langsung muncul angka besar)
      if (!localStorage.getItem(seenKey(user?.id))) {
        const newest = Math.max(0, ...(json.items || []).map((i) => new Date(i.waktu).getTime() || 0));
        localStorage.setItem(seenKey(user?.id), String(newest || Date.now()));
        setSeen(newest || Date.now());
      }
    } catch {
      /* banner koneksi yang menangani */
    }
  }, [user?.id]);

  // Muat saat mulai, tiap pindah halaman (maks. 1x / 30 detik), dan tiap 5 menit
  useEffect(() => { load(); }, [load, location.pathname]);
  useEffect(() => {
    const t = setInterval(() => load(true), 5 * 60 * 1000);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // Selama popover terbuka, aktivitas yang masuk ikut ditandai sudah dilihat
  useEffect(() => {
    if (open && data) markSeen(data.items);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, data]);

  const items = data?.items || [];
  const isMine = (i) => user?.id != null && i.userId === user.id;
  const unread = items.filter((i) => !isMine(i) && new Date(i.waktu).getTime() > seen).length;

  const toggle = () => {
    if (!open) {
      setHighlightAfter(seen); // yang lebih baru dari ini diberi tanda "baru" selama popover terbuka
      load(true);
    }
    setOpen((o) => !o);
  };

  const pick = (i) => {
    setOpen(false);
    onOpenItem?.(i);
  };

  return (
    <div className="menu-anchor" ref={ref}>
      <button
        type="button"
        className="icon-btn"
        aria-label={unread ? `Aktivitas terbaru: ${unread} baru` : 'Aktivitas terbaru'}
        title="Aktivitas terbaru"
        aria-expanded={open}
        onClick={toggle}
      >
        <Bell size={19} />
        {unread > 0 && <span className="badge-dot">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div className="popover act-pop" role="dialog" aria-label="Aktivitas terbaru">
          <div className="popover-head">
            <strong>Aktivitas Terbaru</strong>
            <small>Input &amp; perubahan laporan oleh semua pengguna</small>
          </div>
          {!data ? (
            <div className="popover-empty">Memuat…</div>
          ) : items.length === 0 ? (
            <div className="popover-empty">Belum ada aktivitas.</div>
          ) : (
            <ul className="act-list">
              {items.map((i) => {
                const actor = data.actors?.[i.userId];
                const nama = isMine(i) ? 'Anda' : i.nama || 'Seseorang';
                const isNew = !isMine(i) && new Date(i.waktu).getTime() > highlightAfter;
                const Icon = i.jenis === 'wip' ? Boxes : ClipboardList;
                return (
                  <li key={i.key}>
                    <button type="button" className={`act-item ${isNew ? 'is-new' : ''}`} onClick={() => pick(i)}>
                      <span className="act-ava">
                        <Avatar name={i.nama || '?'} src={actor?.avatar} className="avatar-sm" />
                        <span className={`act-type ${i.jenis}`}><Icon size={10} /></span>
                      </span>
                      <span className="act-body">
                        <span className="act-text">
                          <b>{nama}</b> {i.aksi === 'edit' ? 'mengubah' : 'menginput'}{' '}
                          {i.jenis === 'wip' ? 'Stok WIP' : 'Laporan Produksi'}
                        </span>
                        <span className="act-meta">
                          {fmtTanggal(i.tanggal)}
                          {i.jenis !== 'wip' && i.shift ? ` · ${shiftLabel(i.shift)}` : ''}
                          <span className="act-dot">•</span>
                          {waktuRelatif(i.waktu)}
                        </span>
                      </span>
                      {isNew && <span className="act-new" aria-label="baru" />}
                      <ChevronRight size={15} className="act-go" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <button type="button" className="act-all" onClick={() => pick(null)}>
            <FileText size={14} /> Buka halaman Laporan
          </button>
        </div>
      )}
    </div>
  );
}
