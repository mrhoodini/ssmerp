import { useEffect, useRef, useState } from 'react';
import { Search, Loader2, PackageSearch, ChevronLeft, ChevronRight, X, AlertTriangle } from 'lucide-react';
import { apiJson } from '../lib/api';
import { fmtTanggal } from '../lib/gudang';
import { AGING_CATS, agingClass, fmtInt, fmtM3, fmtTebal } from '../lib/plyVeneer';

const PAGE_SIZES = [10, 25, 50, 100]; // bawaan 10 supaya halaman ringan; bisa diganti

// Tabel crate (sheet "Data Stok") di Laporan Stok Ply & Veneer: filter, urutan, halaman. Hanya lihat;
// halaman Input Stok memakai CrateDays (per tanggal, bisa edit).
export default function CrateTable({ jenis, grades = [], tebalList = [], initial = {} }) {
  const [status, setStatus] = useState(initial.status || 'stok');
  const [qInput, setQInput] = useState(initial.cari || '');
  const [q, setQ] = useState(initial.cari || '');
  const [grade, setGrade] = useState('');
  const [tebal, setTebal] = useState('');
  const [kategori, setKategori] = useState(initial.kategori || '');
  const [dup, setDup] = useState(Boolean(initial.dup));
  const [sort, setSort] = useState('baru');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  // Ketik di kotak cari -> tunggu sebentar sebelum memuat
  useEffect(() => {
    const t = setTimeout(() => setQ(qInput.trim()), 350);
    return () => clearTimeout(t);
  }, [qInput]);

  // Filter / urutan berubah -> kembali ke halaman 1
  const filterKey = `${status}|${q}|${grade}|${tebal}|${kategori}|${dup}|${sort}|${pageSize}`;
  const lastFilter = useRef(filterKey);
  useEffect(() => {
    if (lastFilter.current !== filterKey) {
      lastFilter.current = filterKey;
      setPage(1);
    }
  }, [filterKey]);

  useEffect(() => {
    let alive = true;
    const p = new URLSearchParams({ status, sort, page: String(page), size: String(pageSize) });
    if (q) p.set('q', q);
    if (grade) p.set('grade', grade);
    if (tebal) p.set('tebal', tebal);
    if (kategori && status === 'stok') p.set('kategori', kategori);
    if (dup && status === 'stok') p.set('dup', '1');
    setLoading(true);
    setErr('');
    apiJson(`/api/ply-veneer/${jenis}/crates?${p}`)
      .then((d) => { if (alive) setData(d); })
      .catch((e) => { if (alive) setErr(e.message); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [jenis, status, q, grade, tebal, kategori, dup, sort, page, pageSize]);

  const rows = data?.rows || [];
  const total = data?.total || 0;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));

  const resetFilters = () => {
    setQInput(''); setQ(''); setGrade(''); setTebal(''); setKategori(''); setDup(false);
  };
  const filtered = q || grade || tebal || (kategori && status === 'stok') || (dup && status === 'stok');

  return (
    <div className="pv-table-card">
      <div className="pv-filters">
        <div className="chip-row pv-status" role="group" aria-label="Status crate">
          {[['stok', 'Masih di gudang (Stok)'], ['out', 'Sudah keluar (Out)'], ['semua', 'Semua']].map(([v, label]) => (
            <button key={v} type="button" className={`chip ${status === v ? 'active' : ''}`} onClick={() => setStatus(v)}>{label}</button>
          ))}
        </div>
        <div className="pv-filter-row">
          <div className="field-wrap u-search pv-search">
            <Search size={15} className="field-icon" />
            <input value={qInput} onChange={(e) => setQInput(e.target.value)} placeholder="Cari nomor crate / keterangan (beberapa nomor: pisahkan spasi)" aria-label="Cari crate" />
          </div>
          <select className="input" value={grade} onChange={(e) => setGrade(e.target.value)} aria-label="Filter grade">
            <option value="">Semua grade</option>
            {grades.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
          <select className="input" value={tebal} onChange={(e) => setTebal(e.target.value)} aria-label="Filter tebal">
            <option value="">Semua tebal</option>
            {tebalList.map((t) => <option key={t.tebal} value={t.tebal}>{fmtTebal(t.tebal)} mm</option>)}
          </select>
          {status === 'stok' && (
            <select className="input" value={kategori} onChange={(e) => setKategori(e.target.value)} aria-label="Filter umur stok">
              <option value="">Semua umur</option>
              {AGING_CATS.map((c) => <option key={c.filter} value={c.filter}>{c.key}</option>)}
              <option value="kosong">Tanpa tgl produksi</option>
            </select>
          )}
          <select className="input" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Urutkan">
            <option value="baru">Urut: terakhir diinput</option>
            <option value="no">Urut: No (urutan input)</option>
            <option value="crate">Urut: nomor crate</option>
            <option value="umur">Urut: paling lama di gudang</option>
            <option value="produksi">Urut: tgl produksi terbaru</option>
            <option value="keluar">Urut: tgl keluar terbaru</option>
          </select>
          {filtered && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={resetFilters}><X size={14} /> Hapus filter</button>
          )}
        </div>
        {dup && status === 'stok' && (
          <div className="pv-dup-note"><AlertTriangle size={14} /> Menampilkan nomor crate yang tercatat lebih dari sekali di stok.
            <button type="button" className="link-btn" onClick={() => setDup(false)}>Tampilkan semua</button>
          </div>
        )}
      </div>

      <div className="pv-sum-line" aria-live="polite">
        {loading ? <Loader2 size={14} className="spin" /> : null}
        <span><b>{fmtInt(total)}</b> crate</span>
        <span><b>{fmtInt(data?.totalPcs || 0)}</b> pcs</span>
        <span><b>{fmtM3(data?.totalM3 || 0)}</b> m³</span>
      </div>

      {err && <div className="alert alert-error" role="alert">{err}</div>}

      {!data && loading ? (
        <div className="u-skel">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton" style={{ height: 40 }} />)}</div>
      ) : rows.length === 0 ? (
        <div className="empty-state" style={{ minHeight: 150 }}>
          <PackageSearch size={30} />
          <h3>{filtered ? 'Tidak ada crate yang cocok' : status === 'stok' ? 'Tidak ada crate di gudang' : 'Belum ada data'}</h3>
          <p>{filtered ? 'Coba kata kunci atau filter lain.' : 'Crate yang diinput akan tampil di sini.'}</p>
        </div>
      ) : (
        <div className="u-table-wrap pv-table-wrap">
          <table className="stack-table u-table pv-table">
            <thead>
              <tr>
                <th>Nomor Crate</th>
                <th>Tgl Produksi</th>
                <th className="num">Tebal (mm)</th>
                <th>Grade</th>
                <th className="num">Isi (pcs)</th>
                <th>Status / Umur</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td data-label="Nomor Crate">
                    <b className="pv-crate">{r.no_crate}</b>
                    {r.keterangan && <div className="pv-ket" title={r.keterangan}>{r.keterangan}</div>}
                  </td>
                  <td data-label="Tgl Produksi">{r.tgl_produksi ? fmtTanggal(r.tgl_produksi) : <span className="pv-missing">belum diisi</span>}</td>
                  <td data-label="Tebal (mm)" className="num">{fmtTebal(r.tebal)}</td>
                  <td data-label="Grade"><span className="mg-pill">{r.grade}</span></td>
                  <td data-label="Isi (pcs)" className="num" title={`Kubikasi ${fmtM3(r.kubikasi)} m³`}>{fmtInt(r.isi)}</td>
                  <td data-label="Status / Umur">
                    <span className={`pv-status-pill ${r.status === 'Stok' ? 'stok' : 'out'}`}>{r.status}</span>
                    {r.aging !== null && r.aging !== undefined && (
                      <span className={`pv-aging ${r.kategori ? agingClass(r.kategori) : ''}`} title={r.kategori || ''}>{fmtInt(r.aging)} hari</span>
                    )}
                    {r.tgl_keluar && <div className="pv-ket">keluar {fmtTanggal(r.tgl_keluar)}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {total > 0 && (
        <div className="mg-pager">
          <span>
            {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} dari {fmtInt(total)}
            <label className="pv-size">Tampilkan
              <select className="input" value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))} aria-label="Jumlah baris per halaman">
                {PAGE_SIZES.map((n) => <option key={n} value={n}>{n} baris</option>)}
              </select>
            </label>
          </span>
          {pageCount > 1 && (
            <div>
              <button type="button" className="btn btn-secondary btn-sm" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}><ChevronLeft size={15} /> Sebelumnya</button>
              <b>Hal. {page} / {pageCount}</b>
              <button type="button" className="btn btn-secondary btn-sm" disabled={page >= pageCount || loading} onClick={() => setPage(page + 1)}><span>Berikutnya</span> <ChevronRight size={15} /></button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
