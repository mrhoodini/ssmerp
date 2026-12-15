import { useEffect, useMemo, useState } from 'react';
import { Download, Loader2, TreePine, CalendarDays, ListTree, ChevronLeft, ChevronRight, Scale,
  PackagePlus, Truck, ShoppingCart, Boxes, Ruler, Clock, X,
} from 'lucide-react';
import { apiJson, getSessionUser } from '../lib/api';
import { accessOf } from '../lib/roles';
import { downloadFile, fmtTanggal } from '../lib/gudang';
import { toast } from '../lib/toast';
import PeriodFilter, { usePeriod } from '../components/PeriodFilter';
import { fmtPcs, fmtVol, fmtDia } from '../lib/stokLog';
import { agingClass } from '../lib/plyVeneer';

const PAGE_SIZES = [10, 25, 50, 100];
const TIPE = { masuk: ['Masuk', 'stok'], keluar: ['Keluar', 'out'], jual: ['Jual', 'jual'] };

// Laporan Stok Log: sama dengan sheet bulanan Excel SSM Stok Log (Masuk / Keluar / Jual / Stock),
// ditambah Stok & Aging (umur No Induk sejak tgl masuk, per kategori umur dan per jenis kayu).
export default function LaporanStokLogPage() {
  const user = getSessionUser();
  const access = accessOf(user);
  const period = usePeriod(null, 'bulanan');
  const { rangeFrom, rangeTo } = period;

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [exporting, setExporting] = useState(false);
  const [section, setSection] = useState('harian');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const load = async () => {
    if (!rangeFrom || !rangeTo) return;
    setLoading(true);
    setErr('');
    try {
      setData(await apiJson(`/api/log/laporan?${new URLSearchParams({ from: rangeFrom, to: rangeTo })}`));
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [rangeFrom, rangeTo]);
  useEffect(() => { setPage(1); }, [section, pageSize, rangeFrom, rangeTo]);

  // Ringkasan per hari (dari baris buku stok)
  const harian = useMemo(() => {
    const m = new Map();
    (data?.rows || []).forEach((r) => {
      if (!m.has(r.tgl)) m.set(r.tgl, { tgl: r.tgl, mp: 0, mv: 0, kp: 0, kv: 0, jp: 0, jv: 0, sp: 0, sv: 0 });
      const d = m.get(r.tgl);
      if (r.t === 'masuk') { d.mp += r.pcs; d.mv += r.volume; } else if (r.t === 'keluar') { d.kp += r.pcs; d.kv += r.volume; } else { d.jp += r.pcs; d.jv += r.volume; }
      d.sp = r.stokPcs; d.sv = r.stokVol;
    });
    return [...m.values()];
  }, [data]);

  const [exportingRekap, setExportingRekap] = useState(false);
  const [minUmur, setMinUmur] = useState(''); // kosong = semua No Induk
  const doExportRekap = async () => {
    const mu = String(minUmur).trim();
    if (mu !== '' && !/^\d{1,4}$/.test(mu)) { toast.error('Umur stok tidak valid', 'Isi angka hari, misalnya 30, atau kosongkan untuk semua.'); return; }
    setExportingRekap(true);
    try {
      const q = new URLSearchParams({ from: rangeFrom, to: rangeTo });
      if (mu !== '') q.set('minUmur', mu);
      await downloadFile(`/api/log/export-rekap?${q}`, `Rekap-Volume-Log-${rangeFrom}_${rangeTo}${mu !== '' ? `_umur-lebih-${mu}-hari` : ''}.xlsx`);
    } catch (e) {
      toast.error('Export gagal', e.message);
    } finally {
      setExportingRekap(false);
    }
  };

  const doExport = async () => {
    setExporting(true);
    try {
      await downloadFile(`/api/log/export?${new URLSearchParams({ from: rangeFrom, to: rangeTo })}`, `Laporan-Stok-Log-${rangeFrom}_${rangeTo}.xlsx`);
    } catch (e) {
      toast.error('Export gagal', e.message);
    } finally {
      setExporting(false);
    }
  };

  const list = section === 'harian' ? harian : data?.rows || [];
  const total = list.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const slice = list.slice((page - 1) * pageSize, page * pageSize);
  const t = data?.total;

  return (
    <div className="page-scroll users-page pv-page lg-page" data-mod="lgap">
      <div className="welcome-section">
        <div>
          <h1>Laporan Stok Log</h1>
          <p>Laporan stok log harian: masuk, keluar, jual, dan stock — sama dengan Excel SSM Stok Log — plus umur stok (aging) per No Induk.</p>
        </div>
      </div>

      <div className="content-card gd-filter">
        <div className="gd-filter-top">
          <div className="gd-seg" role="tablist" aria-label="Tampilan laporan">
            <button type="button" role="tab" aria-selected={section === 'harian'} className={section === 'harian' ? 'on' : ''} onClick={() => setSection('harian')}><CalendarDays size={15} /> Ringkasan Harian</button>
            <button type="button" role="tab" aria-selected={section === 'detail'} className={section === 'detail' ? 'on' : ''} onClick={() => setSection('detail')}><ListTree size={15} /> Buku Stok Log</button>
            <button type="button" role="tab" aria-selected={section === 'aging'} className={section === 'aging' ? 'on' : ''} onClick={() => setSection('aging')}><Clock size={15} /> Stok &amp; Aging</button>
          </div>
          <div className="gd-export-group">
            <button type="button" className="btn btn-primary gd-export" onClick={doExport} disabled={exporting || !rangeFrom || !rangeTo}>
              {exporting ? <Loader2 size={15} className="spin" /> : <Download size={15} />} Export Stok Log
            </button>
            <button type="button" className="btn btn-primary gd-export" onClick={doExportRekap} disabled={exportingRekap || !rangeFrom || !rangeTo}>
              {exportingRekap ? <Loader2 size={15} className="spin" /> : <Download size={15} />} Export Rekap Volume
            </button>
          </div>
        </div>
        <PeriodFilter period={period} />
        <div className="gd-filter-row lg-umur">
          <label className="gd-f">
            <span><Clock size={13} /> Rekap Volume: hanya stok dengan umur lebih dari</span>
            <span className="lg-umur-in">
              <input className="input" type="number" min="0" max="3650" step="1" inputMode="numeric" value={minUmur} placeholder="semua" aria-label="Umur stok lebih dari (hari)"
                onChange={(e) => setMinUmur(e.target.value)} />
              <b>hari</b>
              {String(minUmur).trim() !== '' && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setMinUmur('')}><X size={13} /> Hapus filter</button>}
            </span>
          </label>
        </div>
        <p className="pv-period-note"><TreePine size={14} /> Export berisi satu sheet per bulan pada periode ini: Stok Log (sama dengan Excel SSM Stok Log, plus sheet Stok &amp; Aging) dan Rekap Volume (sama dengan Excel SSM Rekap Volume, dengan jenis kayu dan panjang).</p>
      </div>

      {err && <div className="alert alert-error" role="alert"><span>{err}</span><button type="button" className="link-btn" style={{ marginLeft: 'auto' }} onClick={load}>Coba lagi</button></div>}

      {!data && loading ? (
        <div className="u-skel">{[0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: 90 }} />)}</div>
      ) : data ? (
        <>
          <div className="u-stats lg-stats">
            <div><span className="u-stat-icon"><Scale size={18} /></span><b>{fmtPcs(data.awal.pcs)}</b><small>Saldo awal · {fmtVol(data.awal.volume)} m³</small></div>
            <div><span className="u-stat-icon ok"><PackagePlus size={18} /></span><b>{fmtPcs(t.masukPcs)}</b><small>Masuk · {fmtVol(t.masukVol)} m³</small></div>
            <div><span className="u-stat-icon"><Truck size={18} /></span><b>{fmtPcs(t.keluarPcs)}</b><small>Keluar · {fmtVol(t.keluarVol)} m³</small></div>
            <div><span className="u-stat-icon"><ShoppingCart size={18} /></span><b>{fmtPcs(t.jualPcs)}</b><small>Jual · {fmtVol(t.jualVol)} m³</small></div>
            <div><span className="u-stat-icon ok"><Boxes size={18} /></span><b>{fmtPcs(data.akhir.pcs)}</b><small>Stock akhir · {fmtVol(data.akhir.volume)} m³</small></div>
          </div>
          <p className="pv-period-note lg-dia"><Ruler size={14} /> Diameter rata-rata log masuk: <b>{fmtDia(data.diameter)} cm</b> ({fmtPcs(t.masukRows)} No Induk masuk)</p>

          {section === 'aging' ? <AgingSection ag={data.aging} /> : (
          <div className="content-card card-pad">
            {total === 0 ? (
              <div className="empty-state" style={{ minHeight: 150 }}><TreePine size={30} /><h3>Tidak ada pergerakan di periode ini</h3><p>Coba ganti periode di atas.</p></div>
            ) : (
              <div className="u-table-wrap pv-table-wrap">
                {section === 'harian' ? (
                  <table className="stack-table u-table pv-table lg-table">
                    <thead>
                      <tr><th>Tanggal</th><th className="num">Masuk (pcs)</th><th className="num">Masuk (m³)</th><th className="num">Keluar (pcs)</th><th className="num">Keluar (m³)</th>
                        <th className="num">Jual (pcs)</th><th className="num">Jual (m³)</th><th className="num">Stock (pcs)</th><th className="num">Stock (m³)</th></tr>
                    </thead>
                    <tbody>
                      {slice.map((d) => (
                        <tr key={d.tgl}>
                          <td data-label="Tanggal"><b>{fmtTanggal(d.tgl)}</b></td>
                          <td data-label="Masuk (pcs)" className="num">{d.mp ? fmtPcs(d.mp) : '-'}</td>
                          <td data-label="Masuk (m³)" className="num">{d.mp || d.mv ? fmtVol(d.mv) : '-'}</td>
                          <td data-label="Keluar (pcs)" className="num">{d.kp ? fmtPcs(d.kp) : '-'}</td>
                          <td data-label="Keluar (m³)" className="num">{d.kp || d.kv ? fmtVol(d.kv) : '-'}</td>
                          <td data-label="Jual (pcs)" className="num">{d.jp ? fmtPcs(d.jp) : '-'}</td>
                          <td data-label="Jual (m³)" className="num">{d.jp || d.jv ? fmtVol(d.jv) : '-'}</td>
                          <td data-label="Stock (pcs)" className="num"><b>{fmtPcs(d.sp)}</b></td>
                          <td data-label="Stock (m³)" className="num"><b>{fmtVol(d.sv)}</b></td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="pv-rekap">
                      <tr><td data-label="Tanggal">TOTAL</td><td data-label="Masuk (pcs)" className="num">{fmtPcs(t.masukPcs)}</td><td data-label="Masuk (m³)" className="num">{fmtVol(t.masukVol)}</td>
                        <td data-label="Keluar (pcs)" className="num">{fmtPcs(t.keluarPcs)}</td><td data-label="Keluar (m³)" className="num">{fmtVol(t.keluarVol)}</td>
                        <td data-label="Jual (pcs)" className="num">{fmtPcs(t.jualPcs)}</td><td data-label="Jual (m³)" className="num">{fmtVol(t.jualVol)}</td>
                        <td data-label="Stock (pcs)" className="num">{fmtPcs(data.akhir.pcs)}</td><td data-label="Stock (m³)" className="num">{fmtVol(data.akhir.volume)}</td></tr>
                    </tfoot>
                  </table>
                ) : (
                  <table className="stack-table u-table pv-table lg-table">
                    <thead>
                      <tr><th>Tanggal</th><th>Jenis</th><th>No Induk</th><th>Jenis Kayu</th><th className="num">Pcs</th><th className="num">Volume (m³)</th><th className="num">Stock (pcs)</th><th className="num">Stock (m³)</th></tr>
                    </thead>
                    <tbody>
                      {slice.map((r) => (
                        <tr key={`${r.t}-${r.id}`}>
                          <td data-label="Tanggal">{fmtTanggal(r.tgl)}</td>
                          <td data-label="Jenis"><span className={`lg-status ${TIPE[r.t][1]}`}>{TIPE[r.t][0]}</span></td>
                          <td data-label="No Induk"><b className="pv-crate">{r.no || '-'}</b></td>
                          <td data-label="Jenis Kayu">{r.jenis || <span className="u-muted">—</span>}{r.panjang && r.panjang !== 260 ? <span className="u-muted"> · {fmtPcs(r.panjang)} cm</span> : null}</td>
                          <td data-label="Pcs" className="num">{fmtPcs(r.pcs)}</td>
                          <td data-label="Volume (m³)" className="num">{fmtVol(r.volume)}</td>
                          <td data-label="Stock (pcs)" className="num">{fmtPcs(r.stokPcs)}</td>
                          <td data-label="Stock (m³)" className="num">{fmtVol(r.stokVol)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
            {total > 0 && (
              <div className="mg-pager">
                <span>
                  {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} dari {fmtPcs(total)} {section === 'harian' ? 'hari' : 'baris'}
                  <label className="pv-size">Tampilkan
                    <select className="input" value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))} aria-label="Jumlah baris per halaman">
                      {PAGE_SIZES.map((n) => <option key={n} value={n}>{n} baris</option>)}
                    </select>
                  </label>
                </span>
                {pageCount > 1 && (
                  <div>
                    <button type="button" className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={15} /> Sebelumnya</button>
                    <b>Hal. {page} / {pageCount}</b>
                    <button type="button" className="btn btn-secondary btn-sm" disabled={page >= pageCount} onClick={() => setPage(page + 1)}><span>Berikutnya</span> <ChevronRight size={15} /></button>
                  </div>
                )}
              </div>
            )}
          </div>
          )}
        </>
      ) : null}
    </div>
  );
}

// Stok & Aging: No Induk yang masih ada sisa stok di akhir periode, dikelompokkan per umur (sejak tgl masuk) dan jenis kayu
function AgingSection({ ag }) {
  if (!ag) return null;
  return (
    <>
      <p className="pv-period-note lg-aging-note">
        <Clock size={14} /> Posisi stok per <b>{fmtTanggal(ag.asOf)}</b> · {fmtPcs(ag.total.no)} No Induk masih ada stok
        · rata-rata umur <b>{ag.rataUmur === null ? '-' : `${fmtPcs(ag.rataUmur)} hari`}</b>
        · tertua <b>{ag.umurMax === null ? '-' : `${fmtPcs(ag.umurMax)} hari`}</b>
        · <b className={ag.kritis ? 'lg-red' : ''}>{fmtPcs(ag.kritis)}</b> No Induk lebih dari 60 hari
      </p>
      <div className="pv-rekap-grid">
        <div className="content-card card-pad">
          <div className="pv-rekap-head">Stok per umur (sejak tgl masuk)</div>
          <table className="stack-table u-table pv-rekap">
            <thead><tr><th>Umur</th><th>Keterangan</th><th className="num">No Induk</th><th className="num">Pcs</th><th className="num">Volume (m³)</th></tr></thead>
            <tbody>
              {ag.perAging.map((a) => (
                <tr key={a.kategori} className={a.no ? '' : 'pv-zero'}>
                  <td data-label="Umur"><span className={`pv-aging ${agingClass(a.kategori)}`}>{a.kategori}</span></td>
                  <td data-label="Keterangan">{a.desc}</td>
                  <td data-label="No Induk" className="num">{fmtPcs(a.no)}</td>
                  <td data-label="Pcs" className="num">{fmtPcs(a.pcs)}</td>
                  <td data-label="Volume (m³)" className="num">{fmtVol(a.volume)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr><td data-label="Umur">TOTAL</td><td data-label="Keterangan" /><td data-label="No Induk" className="num">{fmtPcs(ag.total.no)}</td>
                <td data-label="Pcs" className="num">{fmtPcs(ag.total.pcs)}</td><td data-label="Volume (m³)" className="num">{fmtVol(ag.total.volume)}</td></tr>
            </tfoot>
          </table>
        </div>
        <div className="content-card card-pad">
          <div className="pv-rekap-head">Stok per jenis kayu</div>
          <table className="stack-table u-table pv-rekap">
            <thead><tr><th>Jenis kayu</th><th className="num">No Induk</th><th className="num">Pcs</th><th className="num">Volume (m³)</th></tr></thead>
            <tbody>
              {ag.perJenis.length === 0 && <tr><td colSpan={4} className="u-muted">Tidak ada stok.</td></tr>}
              {ag.perJenis.map((j) => (
                <tr key={j.jenis}>
                  <td data-label="Jenis kayu"><b>{j.jenis}</b></td>
                  <td data-label="No Induk" className="num">{fmtPcs(j.no)}</td>
                  <td data-label="Pcs" className="num">{fmtPcs(j.pcs)}</td>
                  <td data-label="Volume (m³)" className="num">{fmtVol(j.volume)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr><td data-label="Jenis kayu">TOTAL</td><td data-label="No Induk" className="num">{fmtPcs(ag.total.no)}</td>
                <td data-label="Pcs" className="num">{fmtPcs(ag.total.pcs)}</td><td data-label="Volume (m³)" className="num">{fmtVol(ag.total.volume)}</td></tr>
            </tfoot>
          </table>
        </div>
      </div>
      <p className="pv-period-note">Daftar lengkap No Induk per umur ada di Export Stok Log (sheet Stok &amp; Aging). Saldo awal Januari tidak punya No Induk, jadi tidak ikut dihitung umurnya.</p>
    </>
  );
}
