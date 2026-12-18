// Penjaga "perubahan belum disimpan" untuk halaman edit (Input Produksi, Stok WIP, Transaksi Masuk & Keluar).
//
// 1) Draft edit: isian yang sedang diedit disimpan otomatis ke localStorage per record,
//    jadi tidak hilang saat pindah halaman / refresh. Saat record itu dibuka lagi,
//    isian dipulihkan (lihat readEditDraft di tiap halaman).
// 2) Status "dirty": halaman melapor lewat useRegisterUnsaved(); AppLayout membaca status ini
//    untuk menampilkan peringatan saat menu samping diklik, dan browser menampilkan
//    peringatan bawaan saat tab ditutup / di-refresh.
// 3) Menu samping memakai findEditDraftId() supaya klik menu membawa user kembali ke edit
//    yang tertunda (?edit=ID), bukan ke form kosong.
import { useEffect, useSyncExternalStore } from 'react';
import { confirmDialog } from './confirm';

const PREFIX = 'ssmerp_editdraft_';

const keyFor = (type, id) => `${PREFIX}${type}_${id}`;

export function writeEditDraft(type, id, payload) {
  try {
    const savedAt = new Date().toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    localStorage.setItem(keyFor(type, id), JSON.stringify({ ...payload, savedAt, savedTs: Date.now() }));
  } catch {
    // abaikan error kuota storage
  }
  notifyDraftsChanged();
}

export function readEditDraft(type, id) {
  try {
    const raw = localStorage.getItem(keyFor(type, id));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function removeEditDraft(type, id) {
  try {
    localStorage.removeItem(keyFor(type, id));
  } catch {
    // abaikan
  }
  notifyDraftsChanged();
}

// ID record yang punya draft edit tertunda untuk jenis ini ('produksi' | 'wip'), atau null.
export function findEditDraftId(type) {
  try {
    const prefix = `${PREFIX}${type}_`;
    let found = null;
    let foundAt = -1;
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(prefix)) continue;
      const id = Number(k.slice(prefix.length));
      if (!id) continue;
      // kalau ada beberapa, pakai yang terakhir disimpan
      const at = Number(JSON.parse(localStorage.getItem(k) || '{}').savedTs) || 0;
      if (at >= foundAt) {
        found = id;
        foundAt = at;
      }
    }
    return found;
  } catch {
    return null;
  }
}

// ---- draft input BARU (bukan edit) ----
// Draft input baru disimpan halaman dengan key `${prefix}<tanggal>_<shift>`.
// Semua tulis/hapus lewat saveNewDraft / clearNewDraft supaya menu samping langsung ikut berubah
// (tidak perlu pindah halaman dulu) dan tanda kuning hanya muncul kalau draft benar-benar berisi data.
const NEW_DRAFT_PREFIXES = ['ssmerp_draft_produksi_', 'ssmerp_draft_wip_', 'ssmerp_draft_gudang_masuk_', 'ssmerp_draft_gudang_keluar_', 'ssmerp_draft_plyveneer_', 'ssmerp_draft_stoklog_', 'ssmerp_draft_hrd_'];
const SKIP_TOP = new Set(['tanggal', 'shift', 'catatan']);

// true kalau ada isian bermakna (teks tidak kosong / angka > 0). tanggal, shift & catatan tidak dihitung.
export function draftHasData(form) {
  const leaf = (v) => {
    if (v == null) return false;
    if (typeof v === 'object') return Object.values(v).some(leaf);
    const t = String(v).trim();
    if (t === '') return false;
    const n = parseFloat(t.replace(',', '.'));
    return Number.isNaN(n) ? true : n > 0;
  };
  return Object.entries(form || {}).some(([k, v]) => !SKIP_TOP.has(k) && leaf(v));
}

let draftTick = 0;
const draftSubs = new Set();
export function notifyDraftsChanged() {
  draftTick += 1;
  draftSubs.forEach((fn) => fn());
}
if (typeof window !== 'undefined') {
  // draft diubah dari tab browser lain
  window.addEventListener('storage', (e) => {
    if (!e.key || e.key.startsWith('ssmerp_draft_') || e.key.startsWith(PREFIX)) notifyDraftsChanged();
  });
}
// Komponen yang memanggil ini ikut render ulang setiap draft berubah.
export function useDraftTick() {
  return useSyncExternalStore(
    (cb) => {
      draftSubs.add(cb);
      return () => draftSubs.delete(cb);
    },
    () => draftTick,
  );
}

export function saveNewDraft(key, payload) {
  try {
    localStorage.setItem(key, JSON.stringify({ ...payload, savedTs: Date.now() }));
  } catch {
    // abaikan error kuota storage
  }
  notifyDraftsChanged();
}

export function clearNewDraft(key) {
  try {
    if (localStorage.getItem(key) === null) return; // tidak ada yang dihapus -> tidak perlu memberi tahu
    localStorage.removeItem(key);
  } catch {
    // abaikan
  }
  notifyDraftsChanged();
}

// Semua draft input baru yang BERISI DATA untuk prefix itu, terbaru dulu: [{ key, parsed }]
export function listDrafts(prefix) {
  const out = [];
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(prefix)) continue;
      try {
        const parsed = JSON.parse(localStorage.getItem(k) || 'null');
        if (parsed?.form && draftHasData(parsed.form)) out.push({ key: k, parsed });
      } catch {
        // draft rusak -> dibersihkan purgeEmptyDrafts()
      }
    }
  } catch {
    return [];
  }
  return out.sort((x, y) => (Number(y.parsed.savedTs) || 0) - (Number(x.parsed.savedTs) || 0));
}

export const hasDraft = (prefix) => listDrafts(prefix).length > 0;

// Pembersihan otomatis saat aplikasi dibuka: hapus draft kosong / rusak yang bisa membuat tanda kuning "nyangkut".
// Draft yang berisi data TIDAK pernah dihapus otomatis.
export function purgeEmptyDrafts() {
  try {
    const dead = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (!k || !NEW_DRAFT_PREFIXES.some((p) => k.startsWith(p))) continue;
      try {
        const parsed = JSON.parse(localStorage.getItem(k) || 'null');
        if (!parsed?.form || !draftHasData(parsed.form)) dead.push(k);
      } catch {
        dead.push(k);
      }
    }
    dead.forEach((k) => localStorage.removeItem(k));
    if (dead.length) notifyDraftsChanged();
  } catch {
    // abaikan
  }
}

// Teks " (diketik Senin, 14 Des 15.20)" untuk banner "isian dipulihkan". ts = savedTs dari draft.
export function fmtDraftTime(ts) {
  const n = typeof ts === 'number' ? ts : 0;
  if (n < 1e11) return ''; // tidak ada waktu tersimpan
  const d = new Date(n);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const jam = d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  return sameDay
    ? ` (diketik hari ini ${jam})`
    : ` (diketik ${d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short' })} ${jam})`;
}

// Tutup form edit: kalau ada perubahan yang belum disimpan, tanya dulu supaya isian tidak hilang karena salah klik.
// Pemakaian: const close = () => guardClose(dirty, onClose);
export async function guardClose(isDirty, onClose) {
  if (isDirty) {
    const ok = await confirmDialog({
      title: 'Tutup tanpa menyimpan?',
      message: 'Perubahan yang sudah diketik di form ini belum disimpan dan akan hilang.',
      confirmText: 'Tutup tanpa simpan',
      cancelText: 'Lanjut mengisi',
      danger: true,
    });
    if (!ok) return;
  }
  onClose();
}

// ---- status dirty (dibaca AppLayout) ----
let dirty = false;
const subs = new Set();

function setDirty(next) {
  if (dirty === next) return;
  dirty = next;
  subs.forEach((fn) => fn());
}

export function useUnsavedDirty() {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => dirty,
  );
}

// Dipanggil halaman edit: isDirty = true selama ada perubahan yang belum disimpan.
export function useRegisterUnsaved(isDirty) {
  useEffect(() => {
    setDirty(!!isDirty);
  }, [isDirty]);

  useEffect(() => () => setDirty(false), []);

  useEffect(() => {
    if (!isDirty) return undefined;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);
}
