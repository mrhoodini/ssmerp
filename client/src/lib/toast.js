// Notifikasi kecil (toast) di pojok layar. Pesan yang sama tidak ditumpuk berulang,
// dan maksimal 3 sekaligus — supaya tidak mengganggu.
let items = [];
let seq = 0;
const subs = new Set();
const emit = () => subs.forEach((fn) => fn(items));

export function subscribeToasts(fn) {
  subs.add(fn);
  fn(items);
  return () => subs.delete(fn);
}

export function dismissToast(id) {
  items = items.filter((t) => t.id !== id);
  emit();
}

function push(type, title, message, opts = {}) {
  const dup = items.find((t) => t.type === type && t.title === title && t.message === message);
  if (dup) {
    dismissToast(dup.id);
  }
  const id = ++seq;
  const duration = opts.duration ?? (type === 'error' ? 6500 : 3800);
  items = [...items.slice(-2), { id, type, title, message }];
  emit();
  if (duration > 0) setTimeout(() => dismissToast(id), duration);
  return id;
}

export const toast = {
  success: (title, message, opts) => push('success', title, message, opts),
  error: (title, message, opts) => push('error', title, message, opts),
  info: (title, message, opts) => push('info', title, message, opts),
  warning: (title, message, opts) => push('warning', title, message, opts),
};
