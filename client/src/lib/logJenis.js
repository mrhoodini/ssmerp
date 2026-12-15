// Daftar jenis kayu Inventory Log (Albazia, Jabon, Jenitri, Sengon, Mahoni, ... bisa ditambah).
// Dimuat sekali lalu dibagi ke semua isian; jenis baru langsung muncul di semua isian.
import { useEffect, useState } from 'react';
import { apiJson } from './api';

let cache = null;
let loading = null;
const subs = new Set();
const emit = () => subs.forEach((fn) => fn(cache || []));
const sortNama = (a, b) => a.nama.localeCompare(b.nama, 'id');

export function loadJenis(force = false) {
  if (!force && cache) return Promise.resolve(cache);
  if (!force && loading) return loading;
  loading = apiJson('/api/log/jenis')
    .then((d) => { cache = [...d.rows].sort(sortNama); loading = null; emit(); return cache; })
    .catch((e) => { loading = null; throw e; });
  return loading;
}

export function useJenisKayu() {
  const [list, setList] = useState(cache || []);
  const [err, setErr] = useState('');
  useEffect(() => {
    subs.add(setList);
    loadJenis().then(setList).catch((e) => setErr(e.message));
    return () => { subs.delete(setList); };
  }, []);
  return { list, err };
}

// Tambah jenis kayu. Kalau ternyata sudah ada (mis. beda huruf besar / spasi), kembalikan nama yang sudah ada.
export async function addJenis(nama) {
  try {
    const d = await apiJson('/api/log/jenis', { method: 'POST', body: { nama } });
    cache = [...(cache || []), d.row].sort(sortNama);
    emit();
    return { nama: d.row.nama, baru: true };
  } catch (e) {
    if (e.status === 409 && e.data?.nama) return { nama: e.data.nama, baru: false };
    throw e;
  }
}

// Panjang log bawaan (cm). Bisa diganti per No Induk di form.
export const PANJANG_DEFAULT = '260';
