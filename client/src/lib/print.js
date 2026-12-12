// Cetak / simpan PDF: membuat halaman cetak yang rapi (kop, judul, periode, tabel) di iframe tersembunyi,
// lalu membuka dialog print browser. Di dialog itu pengguna bisa memilih printer atau "Save as PDF".
import logo from '../assets/logo-ssm.png';
import { getSessionUser } from './api';

const esc = (v) => String(v ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

// sections: [{ title, note?, columns: [{ label, align?: 'right'|'center' }], rows: [[...]], foot?: [...] }]
// Isi sel sudah berupa teks yang diformat (mis. "Rp 25.000"). Sel kosong boleh ''.
export function printDocument({ title, subtitle = '', sections = [], landscape = true }) {
  const user = getSessionUser();
  const printedAt = new Date().toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
  const logoUrl = new URL(logo, window.location.href).href;

  const table = (s) => {
    const cls = (c) => (c.align ? ` class="${c.align}"` : '');
    const head = s.columns.map((c) => `<th${cls(c)}>${esc(c.label)}</th>`).join('');
    const body = s.rows.length
      ? s.rows.map((r) => `<tr>${r.map((v, i) => `<td${cls(s.columns[i] || {})}>${esc(v)}</td>`).join('')}</tr>`).join('')
      : `<tr><td colspan="${s.columns.length}" class="empty">Tidak ada data.</td></tr>`;
    const foot = s.foot ? `<tfoot><tr>${s.foot.map((v, i) => `<td${cls(s.columns[i] || {})}>${esc(v)}</td>`).join('')}</tr></tfoot>` : '';
    return `<section>
      <h2>${esc(s.title)} <small>${s.rows.length.toLocaleString('id-ID')} baris</small></h2>
      ${s.note ? `<p class="note">${esc(s.note)}</p>` : ''}
      <table><thead><tr>${head}</tr></thead><tbody>${body}</tbody>${foot}</table>
    </section>`;
  };

  const html = `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><title>${esc(title)}</title>
  <style>
    @page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: 10mm; }
    * { box-sizing: border-box; }
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #1f2937; font-size: 9.5px; margin: 0; }
    .kop { display: flex; align-items: center; gap: 10px; border-bottom: 2px solid #166534; padding-bottom: 6px; margin-bottom: 8px; }
    .kop img { width: 34px; height: 34px; object-fit: contain; }
    .kop .co { font-size: 13px; font-weight: 800; color: #14532d; }
    .kop .sys { font-size: 9px; color: #6b7280; }
    .kop .meta { margin-left: auto; text-align: right; font-size: 8.5px; color: #6b7280; }
    h1 { font-size: 15px; margin: 2px 0 1px; }
    .sub { font-size: 10px; color: #374151; margin-bottom: 8px; }
    section { margin-top: 10px; }
    section + section { break-before: page; }
    h2 { font-size: 11.5px; margin: 0 0 5px; color: #14532d; }
    h2 small { font-weight: 400; color: #6b7280; font-size: 9px; }
    .note { margin: 0 0 5px; color: #6b7280; }
    table { width: 100%; border-collapse: collapse; }
    thead { display: table-header-group; }
    tfoot { display: table-row-group; }
    tr { break-inside: avoid; }
    th, td { border: 1px solid #cbd5d1; padding: 3px 5px; vertical-align: top; }
    th { background: #e7f0ea; font-weight: 700; text-align: left; }
    tfoot td { font-weight: 800; background: #f3f7f4; }
    .right { text-align: right; white-space: nowrap; }
    .center { text-align: center; white-space: nowrap; }
    .empty { text-align: center; color: #9ca3af; padding: 10px; }
  </style></head><body>
    <div class="kop">
      <img src="${esc(logoUrl)}" alt="">
      <div><div class="co">CV Sinar Sengon Mas</div><div class="sys">SSMERP</div></div>
      <div class="meta">Dicetak ${esc(printedAt)}${user ? `<br>oleh ${esc(user.full_name || user.username)}` : ''}</div>
    </div>
    <h1>${esc(title)}</h1>
    ${subtitle ? `<div class="sub">${esc(subtitle)}</div>` : ''}
    ${sections.map(table).join('')}
  </body></html>`;

  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  frame.onload = () => {
    const w = frame.contentWindow;
    setTimeout(() => {
      w.focus();
      w.print();
      // beri waktu dialog print dibuka sebelum iframe dibuang
      setTimeout(() => frame.remove(), 60000);
    }, 150);
  };
  frame.srcdoc = html;
  document.body.appendChild(frame);
}
