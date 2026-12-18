// Maskot "si kayu": tampil / sembunyi (diingat per perangkat) + sinyal antara lonceng dan maskot.
// Bawaan: TIDAK tampil. Baru muncul setelah user memilih "Tampilkan Maskot" di menu akun.
import { useSyncExternalStore } from 'react';

const KEY = 'ssmerp_maskot_on';
const listeners = new Set();

const read = () => {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
};
let on = read();
const emit = () => listeners.forEach((fn) => fn());

export function setMaskotOn(value) {
  on = !!value;
  try {
    if (on) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch { /* penyimpanan browser penuh: berlaku sampai halaman ditutup */ }
  emit();
}

// Diubah di tab lain pada perangkat yang sama
window.addEventListener('storage', (e) => {
  if (e.key === KEY) {
    on = read();
    emit();
  }
});

const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const useMaskotOn = () => useSyncExternalStore(subscribe, () => on);

// Lonceng -> maskot: ada aktivitas baru. Maskot mengisi detail.handled = true kalau ia yang memukul lonceng;
// kalau tidak (maskot disembunyikan / sedang diseret / sedang tumbuh lagi), lonceng bergoyang sendiri.
export const BELL_NEW = 'ssm-bell-new';
// Maskot -> lonceng: pemukul kena lonceng (lonceng bergoyang)
export const BELL_HIT = 'ssm-bell-hit';
