// Daftar alamat pemasok Inventory Log (dipakai di Input Stok Log).
// Dimuat sekali lalu dibagi ke semua isian alamat; alamat baru langsung muncul di semua isian.
import { useEffect, useState } from 'react';
import { apiJson } from './api';

let cache = null;
let loading = null;
const subs = new Set();
const emit = () => subs.forEach((fn) => fn(cache || []));
const sortNama = (a, b) => a.nama.localeCompare(b.nama, 'id');

export function loadAlamat(force = false) {
  if (!force && cache) return Promise.resolve(cache);
  if (!force && loading) return loading;
  loading = apiJson('/api/log/alamat')
    .then((d) => { cache = [...d.rows].sort(sortNama); loading = null; emit(); return cache; })
    .catch((e) => { loading = null; throw e; });
  return loading;
}

export function useAlamat() {
  const [list, setList] = useState(cache || []);
  const [err, setErr] = useState('');
  useEffect(() => {
    subs.add(setList);
    loadAlamat().then(setList).catch((e) => setErr(e.message));
    return () => { subs.delete(setList); };
  }, []);
  return { list, err, ready: Boolean(cache) };
}

// Tambah alamat. Kalau ternyata sudah ada (mis. beda spasi), kembalikan nama yang sudah ada.
export async function addAlamat(nama) {
  try {
    const d = await apiJson('/api/log/alamat', { method: 'POST', body: { nama } });
    cache = [...(cache || []), d.row].sort(sortNama);
    emit();
    return { nama: d.row.nama, baru: true };
  } catch (e) {
    if (e.status === 409 && e.data?.nama) return { nama: e.data.nama, baru: false };
    throw e;
  }
}

export const normAlamat = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().toUpperCase();
const squash = (v) => normAlamat(v).replace(/ /g, '');

// Cari: yang DIAWALI kata kunci dulu ("banjar" -> BANJARNEGARA), lalu yang salah satu katanya diawali kata kunci
// ("anyar" -> KARANG ANYAR). Spasi diabaikan, jadi "banjar negara" tetap ketemu BANJARNEGARA.
export function matchAlamat(list, q) {
  const k = squash(q);
  const kw = normAlamat(q);
  if (!k) return list;
  const starts = [];
  const words = [];
  list.forEach((a) => {
    if (squash(a.nama).startsWith(k)) starts.push(a);
    else if (normAlamat(a.nama).split(' ').some((w) => w.startsWith(kw))) words.push(a);
  });
  return [...starts, ...words];
}

export const findAlamat = (list, q) => {
  const k = squash(q);
  return k ? list.find((a) => squash(a.nama) === k) || null : null;
};
