// ---------------------------------------------------------------------------
// Pembaca .xlsx minimal TANPA library tambahan (dipakai fitur Import Laporan Excel).
// Hanya MEMBACA nilai sel (+ teks rumusnya). Tidak menjalankan rumus / makro apa pun.
// File .xlsx = arsip zip berisi XML; yang dibaca hanya workbook, sharedStrings, dan sheet yang diminta.
// ---------------------------------------------------------------------------
const zlib = require('zlib');

const MAX_ENTRY_BYTES = 120 * 1024 * 1024; // batas ukuran 1 file XML setelah di-unzip (anti zip-bomb)

function unzipIndex(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 22) throw new Error('File bukan .xlsx yang valid.');
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 70000); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('File bukan .xlsx yang valid (bukan arsip zip).');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const entries = {};
  for (let k = 0; k < count; k++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new Error('Struktur file .xlsx rusak.');
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28);
    const xlen = buf.readUInt16LE(p + 30);
    const clen = buf.readUInt16LE(p + 32);
    const lho = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nlen).toString('utf8');
    p += 46 + nlen + xlen + clen;
    entries[name] = { method, csize, lho };
  }
  const read = (name) => {
    const e = entries[name];
    if (!e) return null;
    if (e.lho + 30 > buf.length || buf.readUInt32LE(e.lho) !== 0x04034b50) throw new Error('Struktur file .xlsx rusak.');
    const start = e.lho + 30 + buf.readUInt16LE(e.lho + 26) + buf.readUInt16LE(e.lho + 28);
    if (start + e.csize > buf.length) throw new Error('Struktur file .xlsx rusak.');
    const data = buf.slice(start, start + e.csize);
    if (e.method === 0) return data;
    if (e.method !== 8) throw new Error('Kompresi file .xlsx tidak didukung.');
    return zlib.inflateRawSync(data, { maxOutputLength: MAX_ENTRY_BYTES });
  };
  return { names: Object.keys(entries), read };
}

function decodeXml(s) {
  return String(s)
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&');
}

const textOf = (xml) => decodeXml(
  [...String(xml).replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join('')
);

// Hasil: { sheets: [{ name, state }], readSheet(name) -> { 'A1': { v, f }, ... } }
//   v = angka (number) / teks (string) / null;  f = teks rumus (tanpa '=') atau null
function readWorkbook(buf) {
  const zip = unzipIndex(buf);
  const str = (name) => { const b = zip.read(name); return b ? b.toString('utf8') : null; };
  const wb = str('xl/workbook.xml');
  const rels = str('xl/_rels/workbook.xml.rels');
  if (!wb || !rels) throw new Error('File bukan workbook Excel (.xlsx).');

  const shared = [];
  const ss = str('xl/sharedStrings.xml');
  if (ss) for (const m of ss.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) shared.push(textOf(m[1]));

  const relTarget = {};
  for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = /\bId="([^"]+)"/.exec(m[0]);
    const target = /\bTarget="([^"]+)"/.exec(m[0]);
    if (id && target) relTarget[id[1]] = target[1].replace(/^\/?xl\//, '').replace(/^\//, '');
  }
  const sheets = [];
  for (const m of wb.matchAll(/<sheet\b[^>]*>/g)) {
    const name = /\bname="([^"]*)"/.exec(m[0]);
    const rid = /\br:id="([^"]+)"/.exec(m[0]);
    if (!name || !rid || !relTarget[rid[1]]) continue;
    const state = (/\bstate="([^"]+)"/.exec(m[0]) || [])[1] || 'visible';
    sheets.push({ name: decodeXml(name[1]), state, path: `xl/${relTarget[rid[1]]}` });
  }

  const cache = new Map();
  function readSheet(name) {
    const sh = sheets.find((s) => s.name === name);
    if (!sh) return null;
    if (cache.has(name)) return cache.get(name);
    const xml = str(sh.path) || '';
    const cells = {};
    for (const m of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = /\br="([A-Z]+\d+)"/.exec(m[1]);
      if (!ref) continue;
      const t = (/\bt="([^"]+)"/.exec(m[1]) || [])[1];
      const inner = m[2] || '';
      const vm = /<v>([\s\S]*?)<\/v>/.exec(inner);
      const fm = /<f\b[^>]*>([\s\S]*?)<\/f>/.exec(inner);
      let v = vm ? vm[1] : null;
      if (t === 's' && v !== null) v = shared[Number(v)] ?? null;
      else if (t === 'inlineStr') v = textOf(inner);
      else if (t === 'str' && v !== null) v = decodeXml(v);
      else if (t === 'b' || t === 'e') v = v === null ? null : decodeXml(v);
      else if (v !== null) { const n = Number(v); v = Number.isFinite(n) ? n : decodeXml(v); }
      if (v === null && !fm) continue;
      cells[ref[1]] = { v, f: fm ? decodeXml(fm[1]) : null };
    }
    cache.set(name, cells);
    return cells;
  }
  return { sheets: sheets.map(({ name, state }) => ({ name, state })), readSheet };
}

function colName(n) {
  let s = '';
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

// Nomor seri tanggal Excel -> 'YYYY-MM-DD'
function serialToIso(serial) {
  if (typeof serial !== 'number' || !Number.isFinite(serial) || serial < 20000 || serial > 80000) return null;
  const d = new Date(Math.round((serial - 25569) * 86400000));
  return d.toISOString().slice(0, 10);
}

module.exports = { readWorkbook, colName, serialToIso };
