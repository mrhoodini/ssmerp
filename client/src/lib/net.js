// Status koneksi ke server (dipakai banner "koneksi terputus").
// authFetch memanggil reportNet(true/false) setiap request ke API selesai / gagal total.
let online = true;
const subs = new Set();

export function reportNet(ok) {
  if (ok === online) return;
  online = ok;
  subs.forEach((fn) => fn(online));
}

export function isServerOnline() {
  return online;
}

export function onNetChange(fn) {
  subs.add(fn);
  return () => subs.delete(fn);
}
