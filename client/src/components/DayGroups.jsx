import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Loader2, PackageSearch, Pencil, ChevronLeft, ChevronRight, ChevronDown, ChevronUp, ChevronsUpDown, ChevronsDownUp,
} from 'lucide-react';
import { apiJson } from '../lib/api';
import { fmtTanggal } from '../lib/gudang';

// Daftar yang dikelompokkan per tanggal (Input Stok Plywood / Veneer / Log): satu bagian per tanggal dengan ringkasan
// dan satu tombol Edit untuk seluruh tanggal itu. Isi tanggal baru dimuat saat dibuka, supaya halaman tetap ringan.
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const namaHari = (ymd) => HARI[new Date(`${ymd}T00:00:00`).getDay()];
const PAGE_SIZES = [10, 25, 50]; // tanggal per halaman
const FIRST_ROWS = 50; // baris yang langsung tampil per tanggal, sisanya lewat tombol
const keyOf = (d) => d.tanggal || 'kosong';

const ymdAgo = (today, n) => {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};
// Alamat isi satu tanggal: filter yang sama, ditambah tanggalnya, urut sesuai urutan input (sama dengan kertasnya)
const queryHari = (query, tgl, sort) => {
  const p = new URLSearchParams(query);
  p.set('tgl', tgl);
  p.set('sort', sort);
  p.set('size', '2000');
  return p.toString();
};
export const judulTanggal = (tgl) => (tgl && tgl !== 'kosong' ? fmtTanggal(tgl) : 'Tanpa tanggal');

// Isi satu tanggal: dimuat saat dibuka, dimuat ulang (tanpa berkedip) setelah ada yang disimpan
function DayBody({ url, reloadKey, unit, children }) {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [all, setAll] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let alive = true;
    setErr('');
    apiJson(url)
      .then((d) => { if (alive) setRows(d.rows); })
      .catch((e) => { if (alive) setErr(e.message); });
    return () => { alive = false; };
  }, [url, reloadKey, retry]);

  if (err) {
    return (
      <div className="alert alert-error" role="alert">
        <span>{err}</span>
        <button type="button" className="link-btn" style={{ marginLeft: 'auto' }} onClick={() => setRetry((n) => n + 1)}>Coba lagi</button>
      </div>
    );
  }
  if (!rows) return <div className="u-skel">{[0, 1].map((i) => <div key={i} className="skeleton" style={{ height: 38 }} />)}</div>;
  const shown = all ? rows : rows.slice(0, FIRST_ROWS);
  return (
    <>
      {children(shown, rows)}
      {rows.length > shown.length && (
        <div className="dg-more">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAll(true)}>
            <ChevronDown size={14} /> Tampilkan semua {rows.length} {unit}
          </button>
        </div>
      )}
    </>
  );
}

// hariUrl / rowsUrl : alamat API tanpa & dengan tgl;  query : filter (teks query string) yang sama untuk keduanya
// rowSort           : urutan baris di dalam satu tanggal
// onEditDay(day, qs): qs = query string untuk memuat persis baris yang tampil di tanggal itu
// openAll           : sedang mencari nomor -> semua tanggal yang cocok langsung dibuka
// summary(day)      : ringkasan di judul tanggal;  children(rows tampil, semua rows, day) : tabel isi tanggal
export default function DayGroups({
  hariUrl, rowsUrl, rowSort, query, reloadKey = 0, openAll = false, unit, editTitle, canEditDay, onEditDay, onTotals, summary, empty, children,
}) {
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(PAGE_SIZES[0]);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [open, setOpen] = useState(() => new Set());
  const topRef = useRef(null);

  // Filter berubah -> kembali ke halaman 1
  const [lastQuery, setLastQuery] = useState(query);
  if (lastQuery !== query) { setLastQuery(query); setPage(1); }

  // Tanggal yang langsung terbuka: yang teratas, atau semua saat mencari. Setelah simpan, yang sedang terbuka dibiarkan.
  const viewKey = `${query}|${page}|${size}`;
  const seenView = useRef('');
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setErr('');
    apiJson(`${hariUrl}?${query}&page=${page}&size=${size}`)
      .then((d) => {
        if (!alive) return;
        if (!d.days.length && page > 1) { setPage(1); return; } // halaman terakhir habis (mis. semua dikeluarkan)
        setData({ ...d, query });
        onTotals?.(d);
        if (seenView.current !== viewKey) {
          seenView.current = viewKey;
          setOpen(new Set((openAll ? d.days : d.days.slice(0, 1)).map(keyOf)));
        }
      })
      .catch((e) => { if (alive) setErr(e.message); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hariUrl, viewKey, reloadKey]);

  const toggle = useCallback((k) => setOpen((prev) => {
    const next = new Set(prev);
    if (next.has(k)) next.delete(k); else next.add(k);
    return next;
  }), []);
  const goPage = (p) => { setPage(p); topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };

  const days = data?.days || [];
  const totalHari = data?.totalHari || 0;
  const pageCount = Math.max(1, Math.ceil(totalHari / size));
  const semuaTerbuka = days.length > 0 && days.every((d) => open.has(keyOf(d)));

  if (err) return <div className="alert alert-error" role="alert">{err}</div>;
  if (!data) return <div className="u-skel">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton" style={{ height: 52 }} />)}</div>;
  if (!days.length) return <div className="empty-state" style={{ minHeight: 150 }}><PackageSearch size={30} />{empty}</div>;

  return (
    <div className="dg-list" ref={topRef} aria-busy={loading}>
      {days.length > 1 && (
        <div className="dg-tools">
          <span>{loading && <Loader2 size={14} className="spin" />} {totalHari.toLocaleString('id-ID')} tanggal</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(semuaTerbuka ? new Set() : new Set(days.map(keyOf)))}>
            {semuaTerbuka ? <><ChevronsDownUp size={14} /> Tutup semua</> : <><ChevronsUpDown size={14} /> Buka semua</>}
          </button>
        </div>
      )}
      {days.map((d) => {
        const k = keyOf(d);
        const isOpen = open.has(k);
        const tag = d.tanggal === data.today ? 'Hari ini' : d.tanggal === ymdAgo(data.today, 1) ? 'Kemarin' : '';
        return (
          <section key={k} className={`dg-day ${isOpen ? 'open' : ''}`} aria-label={judulTanggal(d.tanggal)}>
            <header className="dg-head">
              <button type="button" className="dg-title" onClick={() => toggle(k)} aria-expanded={isOpen}>
                {isOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                <span>
                  <b>{judulTanggal(d.tanggal)}</b>
                  <small>{d.tanggal ? namaHari(d.tanggal) : 'belum diisi'}{tag && <em>{tag}</em>}</small>
                </span>
              </button>
              <div className="dg-sum">{summary(d)}</div>
              <div className="dg-actions">
                {canEditDay?.(d) && (
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => onEditDay(d, queryHari(data.query, k, rowSort))} title={editTitle(judulTanggal(d.tanggal))}
                    aria-label={editTitle(judulTanggal(d.tanggal))}><Pencil size={14} /> Edit</button>
                )}
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => toggle(k)} aria-label={`${isOpen ? 'Tutup' : 'Buka'} ${judulTanggal(d.tanggal)}`}>
                  {isOpen ? <><ChevronUp size={14} /> Tutup</> : <><ChevronDown size={14} /> Buka</>}
                </button>
              </div>
            </header>
            {isOpen && (
              <div className="dg-body">
                <DayBody url={`${rowsUrl}?${queryHari(data.query, k, rowSort)}`} reloadKey={reloadKey} unit={unit}>
                  {(shown, rows) => children(shown, rows, d)}
                </DayBody>
              </div>
            )}
          </section>
        );
      })}
      <div className="mg-pager">
        <span>
          {(page - 1) * size + 1}–{Math.min(page * size, totalHari)} dari {totalHari.toLocaleString('id-ID')} tanggal
          <label className="pv-size">Tampilkan
            <select className="input" value={size} onChange={(e) => { setSize(Number(e.target.value)); setPage(1); }} aria-label="Jumlah tanggal per halaman">
              {PAGE_SIZES.map((n) => <option key={n} value={n}>{n} tanggal</option>)}
            </select>
          </label>
        </span>
        {pageCount > 1 && (
          <div>
            <button type="button" className="btn btn-secondary btn-sm" disabled={page <= 1 || loading} onClick={() => goPage(page - 1)}><ChevronLeft size={15} /> Sebelumnya</button>
            <b>Hal. {page} / {pageCount}</b>
            <button type="button" className="btn btn-secondary btn-sm" disabled={page >= pageCount || loading} onClick={() => goPage(page + 1)}><span>Berikutnya</span> <ChevronRight size={15} /></button>
          </div>
        )}
      </div>
    </div>
  );
}

// Pilih banyak baris (untuk Keluarkan / Jual / Batal keluar sekaligus), dikosongkan setiap kali data berubah
export function usePilihan(reloadKey) {
  const [selected, setSelected] = useState(() => new Map()); // id -> row
  useEffect(() => { setSelected(new Map()); }, [reloadKey]);
  const toggle = (row) => setSelected((prev) => {
    const next = new Map(prev);
    if (next.has(row.id)) next.delete(row.id); else next.set(row.id, row);
    return next;
  });
  const toggleMany = (rows) => setSelected((prev) => {
    const next = new Map(prev);
    const semua = rows.every((r) => next.has(r.id));
    rows.forEach((r) => { if (semua) next.delete(r.id); else next.set(r.id, r); });
    return next;
  });
  return { selected, rows: [...selected.values()], toggle, toggleMany, clear: () => setSelected(new Map()) };
}
