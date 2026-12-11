const API_BASE =
  import.meta.env.VITE_API_URL || `http://${window.location.hostname}:5000`;

function getToken() {
  try {
    return JSON.parse(localStorage.getItem('ssmerp_user') || 'null')?.token || null;
  } catch {
    return null;
  }
}

// Role yang boleh export / cetak. Viewer hanya boleh melihat.
// (Penjaga sebenarnya ada di server: route GET /api/laporan/export — ini hanya untuk menyembunyikan tombol.)
const EXPORT_ROLES = ['admin', 'owner', 'operator'];
export function canExport() {
  try {
    const role = JSON.parse(localStorage.getItem('ssmerp_user') || 'null')?.role;
    return EXPORT_ROLES.includes(role);
  } catch {
    return false;
  }
}

// Unduh file Excel dari backend (butuh header Authorization, jadi tidak bisa pakai link biasa)
export async function downloadExcel(params, fallbackName = 'laporan.xlsx') {
  if (!canExport()) throw new Error('Akun viewer hanya bisa melihat data, tidak bisa export.');
  const token = getToken();
  const qs = new URLSearchParams(params).toString();
  const res = await fetch(`${API_BASE}/api/laporan/export?${qs}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    let msg = `Gagal membuat file Excel (HTTP ${res.status}).`;
    try {
      msg = (await res.json()).message || msg;
    } catch {
      /* abaikan */
    }
    throw new Error(msg);
  }
  const cd = res.headers.get('Content-Disposition') || '';
  const m = /filename="?([^";]+)"?/.exec(cd);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = m ? m[1] : fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const escHtml = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Cetak / simpan PDF: membuka jendela baru berisi tabel + kop + kolom tanda tangan, lalu print().
// options: { title, subtitle, extra, fontPx, dropLastColumn }
export function printTable(tableEl, options = {}) {
  if (!canExport()) return false;
  if (!tableEl) return false;
  const { title = 'Laporan', subtitle = '', extra = '', fontPx = 9, dropLastColumn = false } = options;

  const clone = tableEl.cloneNode(true);
  clone.querySelectorAll('[data-old]').forEach((n) => n.remove()); // versi lama tidak ikut dicetak
  if (dropLastColumn) {
    clone.querySelectorAll('tr').forEach((tr) => {
      if (tr.lastElementChild) tr.removeChild(tr.lastElementChild);
    });
  }

  const w = window.open('', '_blank');
  if (!w) return false; // popup diblokir browser

  const printedAt = new Date().toLocaleString('id-ID', { dateStyle: 'long', timeStyle: 'short' });
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escHtml(title)}</title>
<style>
  @page { size: A4 landscape; margin: 10mm; }
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; color: #111827; margin: 0; }
  h1 { font-size: 15px; margin: 0 0 2px; }
  h2 { font-size: 13px; margin: 0 0 2px; }
  .sub { font-size: 11px; color: #4b5563; margin-bottom: 2px; }
  .extra { font-size: 11px; font-weight: 700; color: #14532d; margin-bottom: 8px; }
  table { border-collapse: collapse !important; width: 100%; font-size: ${fontPx}px; }
  table *, table { position: static !important; box-shadow: none !important; }
  th, td { border: 1px solid #9ca3af !important; padding: 2px 4px !important; min-width: 0 !important; max-width: none !important; }
  thead { display: table-header-group; }
  tr { page-break-inside: avoid; }
  button, svg { display: none !important; }
  .sign { display: flex; justify-content: space-around; margin-top: 22px; font-size: 11px; page-break-inside: avoid; }
  .sign div { text-align: center; width: 28%; }
  .sign .line { margin-top: 48px; border-top: 1px solid #111; padding-top: 2px; }
  .foot { margin-top: 10px; font-size: 9px; color: #6b7280; }
</style></head><body>
  <h1>CV. SSM — LAPORAN PRODUKSI</h1>
  <h2>${escHtml(title)}</h2>
  <div class="sub">${escHtml(subtitle)}</div>
  ${extra ? `<div class="extra">${escHtml(extra)}</div>` : ''}
  ${clone.outerHTML}
  <div class="sign">
    <div>Dibuat oleh,<div class="line">&nbsp;</div></div>
    <div>Diperiksa,<div class="line">&nbsp;</div></div>
    <div>Mengetahui,<div class="line">&nbsp;</div></div>
  </div>
  <div class="foot">Dicetak dari SSMERP pada ${escHtml(printedAt)}</div>
</body></html>`);
  w.document.close();
  w.focus();
  // beri waktu render sebelum dialog print muncul
  setTimeout(() => w.print(), 350);
  return true;
}
