import { useEffect, useMemo, useState } from 'react';
import { Search, X, AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, BookOpenText } from 'lucide-react';
import { apiJson } from '../lib/api';
import { fmtNum, fmtRp } from '../lib/gudang';
import KartuStokModal from '../components/KartuStokModal';

const PAGE = 100;

// Summary stok gudang untuk satu periode (dari-sampai). Tanpa kolom nilai = Dashboard Summary (jumlah),
// dengan kolom nilai (Gudang Finance / Manager / Admin) = Dashboard Stok.
export default function GudangSummary({ from, to, defaultOnlyMoving = false }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [onlyMoving, setOnlyMoving] = useState(defaultOnlyMoving);
  const [onlyLow, setOnlyLow] = useState(false);
  const [page, setPage] = useState(1);
  const [kartu, setKartu] = useState(null); // { kode, nama }

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setErr('');
    apiJson(`/api/gudang/summary?${new URLSearchParams({ from, to })}`)
      .then((d) => { if (alive) setRows(d.rows || []); })
      .catch((e) => { if (alive) setErr(e.message); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [from, to]);

  const hasNilai = rows.length > 0 && rows[0].nilai_stok_akhir !== undefined;
  const lowCount = useMemo(() => rows.filter((r) => r.status === 'Restock').length, [rows]);
  const movingCount = useMemo(() => rows.filter((r) => r.total_masuk > 0 || r.total_keluar > 0).length, [rows]);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (onlyMoving && !(r.total_masuk > 0 || r.total_keluar > 0)) return false;
      if (onlyLow && r.status !== 'Restock') return false;
      return !s || r.kode_barang.toLowerCase().includes(s) || r.nama_barang.toLowerCase().includes(s);
    });
  }, [rows, q, onlyMoving, onlyLow]);

  useEffect(() => { setPage(1); }, [q, onlyMoving, onlyLow, from, to]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const cur = Math.min(page, pages);
  const view = filtered.slice((cur - 1) * PAGE, cur * PAGE);

  return (
    <div className="gs">
      <div className="gs-toolbar">
        <div className="field-wrap u-search">
          <Search size={15} className="field-icon" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari kode / nama barang" aria-label="Cari barang" />
          {q && <button type="button" className="gs-clear" onClick={() => setQ('')} aria-label="Hapus pencarian"><X size={14} /></button>}
        </div>
        <label className="gs-check"><input type="checkbox" checked={onlyMoving} onChange={(e) => setOnlyMoving(e.target.checked)} /> Hanya yang bergerak ({fmtNum(movingCount)})</label>
        <label className="gs-check"><input type="checkbox" checked={onlyLow} onChange={(e) => setOnlyLow(e.target.checked)} /> Perlu restock ({fmtNum(lowCount)})</label>
        <span className="gs-total">{fmtNum(filtered.length)} dari {fmtNum(rows.length)} barang</span>
      </div>

      {err && <div className="alert alert-error" role="alert">{err}</div>}
      {loading ? (
        <div className="u-skel">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton" style={{ height: 38 }} />)}</div>
      ) : filtered.length === 0 ? (
        <div className="empty-state" style={{ minHeight: 120 }}><h3>Tidak ada barang</h3><p>Tidak ada barang yang cocok dengan filter ini.</p></div>
      ) : (
        <>
          <div className="u-table-wrap gs-scroll">
            <table className="gs-table">
              <thead>
                <tr>
                  <th>Kode</th><th>Nama Barang</th><th>UoM</th>
                  <th className="num">Stok Awal</th><th className="num">Penerimaan</th><th className="num">Pengeluaran</th><th className="num">Stok Akhir</th>
                  <th className="num">Min.</th><th>Status</th><th>Riwayat</th>
                  {hasNilai && (
                    <>
                      <th className="num gs-sep">Nilai Stok Awal</th><th className="num">Nilai Masuk</th><th className="num">Harga / Unit</th><th className="num">Total Nilai Keluar</th><th className="num">Nilai Stok Akhir</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {view.map((r) => (
                  <tr key={r.kode_barang}>
                    <td><b className="mg-kode">{r.kode_barang}</b></td>
                    <td className="gs-nama">{r.nama_barang}</td>
                    <td>{r.satuan}</td>
                    <td className="num">{fmtNum(r.stok_awal)}</td>
                    <td className={`num ${r.total_masuk > 0 ? 'gs-in' : 'gs-zero'}`}>{r.total_masuk > 0 ? `+${fmtNum(r.total_masuk)}` : '0'}</td>
                    <td className={`num ${r.total_keluar > 0 ? 'gs-out' : 'gs-zero'}`}>{r.total_keluar > 0 ? `−${fmtNum(r.total_keluar)}` : '0'}</td>
                    <td className={`num gs-akhir ${r.stok_akhir < 0 ? 'neg' : ''}`}>{fmtNum(r.stok_akhir)}</td>
                    <td className="num gs-zero">{r.minimum_stok ? fmtNum(r.minimum_stok) : '-'}</td>
                    <td>
                      <span className={`gs-status ${r.status === 'Restock' ? 'low' : 'ok'}`}>
                        {r.status === 'Restock' ? <AlertTriangle size={12} /> : <CheckCircle2 size={12} />} {r.status}
                      </span>
                    </td>
                    <td>
                      <button type="button" className="btn btn-secondary btn-sm gs-kartu" title={`Kartu stok ${r.kode_barang}: semua masuk & keluar`} onClick={() => setKartu({ kode: r.kode_barang, nama: r.nama_barang })}>
                        <BookOpenText size={13} /> Kartu Stok
                      </button>
                    </td>
                    {hasNilai && (
                      <>
                        <td className="num gs-sep">{fmtRp(Math.round(r.nilai_stok_awal))}</td>
                        <td className="num">{fmtRp(Math.round(r.nilai_masuk))}</td>
                        <td className="num">{fmtRp(r.harga_rata)}</td>
                        <td className="num">{fmtRp(Math.round(r.nilai_keluar))}</td>
                        <td className="num gs-akhir">{fmtRp(Math.round(r.nilai_stok_akhir))}</td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pages > 1 && (
            <div className="mg-pager">
              <span>{(cur - 1) * PAGE + 1}–{Math.min(cur * PAGE, filtered.length)} dari {fmtNum(filtered.length)}</span>
              <div>
                <button type="button" className="btn btn-secondary btn-sm" disabled={cur <= 1} onClick={() => setPage(cur - 1)} ><ChevronLeft size={15} /> Sebelumnya</button>
                <b>Hal. {cur} / {pages}</b>
                <button type="button" className="btn btn-secondary btn-sm" disabled={cur >= pages} onClick={() => setPage(cur + 1)} >Berikutnya <ChevronRight size={15} /></button>
              </div>
            </div>
          )}
        </>
      )}
      {kartu && <KartuStokModal kode={kartu.kode} nama={kartu.nama} onClose={() => setKartu(null)} />}
    </div>
  );
}
