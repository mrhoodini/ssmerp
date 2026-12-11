// Pengganti window.confirm() dengan dialog yang rapi.
// Pemakaian: if (!(await confirmDialog({ title, message, confirmText, danger: true }))) return;
let host = null;

export function registerConfirmHost(fn) {
  host = fn;
  return () => {
    if (host === fn) host = null;
  };
}

export function confirmDialog(opts) {
  const o = typeof opts === 'string' ? { message: opts } : opts || {};
  if (!host) return Promise.resolve(window.confirm(o.message || o.title || 'Lanjutkan?'));
  return new Promise((resolve) => host({ ...o, resolve }));
}
