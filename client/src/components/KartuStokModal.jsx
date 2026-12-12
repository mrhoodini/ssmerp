import { useCallback, useEffect, useMemo, useState } from 'react';
import { X, Download, Printer, Loader2, BookOpenText, CalendarRange } from 'lucide-react';
import { apiJson } from '../lib/api';
import { toYmd, fmtTanggal, fmtNum, fmtRp, downloadFile } from '../lib/gudang';
import { printDocument } from '../lib/print';
import { toast } from '../lib/toast';
import { useLiveDoing } from '../lib/liveActivity';

const lastDay = (y, m) => new Date(y, m, 0).getDate();
const monthRange = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return { from: `${ym}-01`, to: `${ym}-${String(lastDay(y, m)).padStart(2, '0')}` };
};

function presets() {
  const now = new Date();
  const ym = toYmd(now).slice(0, 7);
  const prev = toYmd(new Date(now.getFullYear(), now.getMonth() - 1, 1)).slice(0, 7);
  const three = toYmd(new Date(now.getFullYear(), now.getMonth() - 2, 1));
  return [
    { id: 'this', label: 'Bulan ini', ...monthRange(ym) },
    { id: 'prev', label: 'Bulan lalu', ...monthRange(prev) },
    { id: '3m', label: '3 bulan terakhir', from: three, to: monthRange(ym).to },
    { id: 'year', label: 'Tahun ini', from: `${now.getFullYear()}-01-01`, to: `${now.getFullYear()}-12-31` },
  ];
}

// Kartu Stok satu barang: stok awal, setiap transaksi masuk / keluar berurutan, stok setelah tiap baris.
export default function KartuStokModal({ kode, nama, onClose }) {
  useLiveDoing(`Melihat kartu stok ${kode}`);
  const ps = useMemo(presets, []);
  const [from, setFrom] = useState(ps[0].from);
  const [to, setTo] = useState(ps[0].to);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [exporting, setExporting] = useState(false);

  const lo = from && to && from > to ? to : from;
  const hi = from && to && from > to ? from : to;

  const load = useCallback(async () => {
    if (!lo || !hi) return;
    setLoading(true);
    setErr('');
    try {
      setData(await apiJson(`/api/gudang/kartu-stok?${new URLSearchParams({ kode, from: lo, to: hi })}`));
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }, [kode, lo, hi]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const it = data?.item;
  const showHarga = !!data?.permissions?.viewHarga;
  const showNilai = !!data?.permissions?.viewNilai;
  const satuan = it?.satuan || '';
  const periodLabel = lo === hi ? fmtTanggal(lo) : `${fmtTanggal(lo)} – ${fmtTanggal(hi)}`;
  const activePreset = ps.find((p) => p.from === from && p.to === to)?.id;

  const exportExcel = async () => {
    setExporting(true);
    try {
      await downloadFile(`/api/gudang/kartu-stok/export?${new URLSearchParams({ kode, from: lo, to: hi })}`, `Kartu-Stok_${kode}.xlsx`);
    } catch (e) {
      toast.error('Export gagal', e.message);
    } finally {
      setExporting(false);
    }
  };

  const print = () => {
    if (!data) return;
    const cols = [
      { label: 'Tanggal', align: 'center' }, { label: 'Jenis', align: 'center' }, { label: 'No SJ / No PB' }, { label: 'Keterangan' },
      { label: 'Masuk', align: 'right' }, { label: 'Keluar', align: 'right' }, { label: 'Stok', align: 'right' },
      ...(showHarga ? [{ label: 'Harga Satuan', align: 'right' }, { label: 'Total Harga', align: 'right' }] : []),
      ...(showNilai ? [{ label: 'Total Nilai Keluar', align: 'right' }] : []),
      { label: 'Diinput oleh' },
    ];
    const blankPrices = [...(showHarga ? ['', ''] : []), ...(showNilai ? [''] : [])];
    const rows = [
      [fmtTanggal(lo), '', '', 'Stok awal', '', '', fmtNum(data.stok_awal), ...blankPrices, ''],
      ...data.rows.map((r) => [
        fmtTanggal(r.tanggal), r.jenis === 'masuk' ? 'Masuk' : 'Keluar', r.dokumen || '-', r.keterangan || '-',
        r.masuk ? fmtNum(r.masuk) : '', r.keluar ? fmtNum(r.keluar) : '', fmtNum(r.saldo),
        ...(showHarga ? [r.jenis === 'masuk' ? fmtRp(r.harga_satuan) : '', r.jenis === 'masuk' ? fmtRp(r.total_harga) : ''] : []),
        ...(showNilai ? [r.jenis === 'keluar' ? fmtRp(Math.round(r.nilai_keluar || 0)) : ''] : []),
        r.oleh || '',
      ]),
    ];
    printDocument({
      title: `Kartu Stok — ${it.kode_barang} ${it.nama_barang}`,
      subtitle: `Periode ${periodLabel} · Satuan ${satuan || '-'} · Kategori ${it.detail || it.kategori || '-'} · Minimum stok ${fmtNum(it.minimum_stok)}`,
      sections: [{
        title: 'Riwayat Masuk & Keluar',
        columns: cols,
        rows,
        foot: ['', '', '', 'Total / Stok akhir', fmtNum(data.total_masuk), fmtNum(data.total_keluar), fmtNum(data.stok_akhir), ...blankPrices, ''],
      }],
    });
  };

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <div className="modal-card gd-day-modal ks-modal" role="dialog" aria-modal="true" aria-labelledby="ks-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="mg-modal-head">
          <div className="modal-title" id="ks-title"><BookOpenText size={18} /> Kartu Stok — {kode}{(it?.nama_barang || nama) ? ` · ${it?.nama_barang || nama}` : ''}</div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}><X size={14} /> Tutup</button>
        </div>

        <div className="ks-filter">
          <div className="gd-presets">
            {ps.map((p) => (
              <button key={p.id} type="button" className={`chip ${activePreset === p.id ? 'active' : ''}`} onClick={() => { setFrom(p.from); setTo(p.to); }}>{p.label}</button>
            ))}
          </div>
          <div className="gd-dates">
            <input className="input" type="date" aria-label="Dari tanggal" value={from} onChange={(e) => setFrom(e.target.value)} />
            <span className="gd-dash">–</span>
            <input className="input" type="date" aria-label="Sampai tanggal" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <div className="ks-actions">
            <button type="button" className="btn btn-secondary btn-sm" onClick={print} disabled={!data || loading}><Printer size={14} /> Print / PDF</button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={exportExcel} disabled={!data || exporting}>
              {exporting ? <Loader2 size={14} className="spin" /> : <Download size={14} />} Export Excel
            </button>
          </div>
        </div>

        {err && <div className="alert alert-error" role="alert">{err}</div>}

        {data && (
          <div className="ks-stats">
            <div><small>Stok awal</small><b>{fmtNum(data.stok_awal)}</b><span>{satuan}</span></div>
            <div className="in"><small>Total masuk</small><b>{fmtNum(data.total_masuk)}</b><span>{satuan}</span></div>
            <div className="out"><small>Total keluar</small><b>{fmtNum(data.total_keluar)}</b><span>{satuan}</span></div>
            <div className={data.stok_akhir < 0 ? 'neg' : ''}><small>Stok akhir</small><b>{fmtNum(data.stok_akhir)}</b><span>{satuan}</span></div>
            <div className={data.status === 'Restock' ? 'warn' : 'ok'}><small>Status (min. {fmtNum(it.minimum_stok)})</small><b>{data.status === 'Restock' ? 'Perlu restock' : 'Aman'}</b>{data.nilai_stok_akhir !== undefined ? <span>Nilai {fmtRp(Math.round(data.nilai_stok_akhir))}</span> : <span>&nbsp;</span>}</div>
          </div>
        )}

        <div className="u-table-wrap gd-day-scroll">
          <table className="gd-grid gd-day-table ks-table">
            <thead>
              <tr>
                <th>Tanggal</th><th>Jenis</th><th>No SJ / No PB</th><th>Keterangan</th>
                <th className="num">Masuk</th><th className="num">Keluar</th><th className="num">Stok</th>
                {showHarga && <><th className="num">Harga Satuan</th><th className="num">Total Harga</th></>}
                {showNilai && <th className="num">Total Nilai Keluar</th>}
                <th>Diinput oleh</th>
              </tr>
            </thead>
            <tbody>
              {loading && !data && <tr><td colSpan={12} className="u-muted" style={{ padding: 18, textAlign: 'center' }}><Loader2 size={16} className="spin" /> Memuat…</td></tr>}
              {data && (
                <>
                  <tr className="ks-open">
                    <td>{fmtTanggal(lo)}</td><td /><td /><td><b>Stok awal</b></td><td /><td />
                    <td className={`num ${data.stok_awal < 0 ? 'mg-neg' : ''}`}><b>{fmtNum(data.stok_awal)}</b></td>
                    {showHarga && <><td /><td /></>}{showNilai && <td />}<td />
                  </tr>
                  {data.rows.map((r) => (
                    <tr key={`${r.jenis}-${r.id}`}>
                      <td>{fmtTanggal(r.tanggal)}</td>
                      <td><span className={`ks-badge ${r.jenis}`}>{r.jenis === 'masuk' ? 'Masuk' : 'Keluar'}</span></td>
                      <td>{r.dokumen || <span className="u-muted">-</span>}</td>
                      <td className="gd-nama">{r.keterangan || <span className="u-muted">-</span>}</td>
                      <td className="num ks-in">{r.masuk ? `+${fmtNum(r.masuk)}` : ''}</td>
                      <td className="num ks-out">{r.keluar ? `−${fmtNum(r.keluar)}` : ''}</td>
                      <td className={`num ${r.saldo < 0 ? 'mg-neg' : ''}`}><b>{fmtNum(r.saldo)}</b></td>
                      {showHarga && (
                        <>
                          <td className="num">{r.jenis === 'masuk' ? (r.harga_satuan != null ? fmtRp(r.harga_satuan) : <span className="gd-nopice">belum diisi</span>) : ''}</td>
                          <td className="num">{r.jenis === 'masuk' && r.total_harga != null ? fmtRp(r.total_harga) : ''}</td>
                        </>
                      )}
                      {showNilai && <td className="num">{r.jenis === 'keluar' ? fmtRp(Math.round(r.nilai_keluar || 0)) : ''}</td>}
                      <td className="u-muted">{r.oleh}</td>
                    </tr>
                  ))}
                  {data.rows.length === 0 && (
                    <tr><td colSpan={12} className="u-muted" style={{ padding: 14, textAlign: 'center' }}>Tidak ada transaksi pada periode ini.</td></tr>
                  )}
                </>
              )}
            </tbody>
            {data && (
              <tfoot>
                <tr className="ks-total">
                  <td colSpan={4}><b>Total / Stok akhir</b></td>
                  <td className="num"><b>{fmtNum(data.total_masuk)}</b></td>
                  <td className="num"><b>{fmtNum(data.total_keluar)}</b></td>
                  <td className={`num ${data.stok_akhir < 0 ? 'mg-neg' : ''}`}><b>{fmtNum(data.stok_akhir)}</b></td>
                  {showHarga && <><td /><td /></>}{showNilai && <td />}<td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        <div className="modal-actions">
          <span className="gd-count" style={{ marginRight: 'auto' }}><CalendarRange size={14} /> {periodLabel} · {fmtNum(data?.rows.length || 0)} transaksi</span>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Tutup</button>
        </div>
      </div>
    </div>
  );
}
