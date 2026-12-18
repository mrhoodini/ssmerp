import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Download, Loader2, Layers, SquareStack, Boxes, PackageCheck, Truck, LayoutDashboard, Table2, Tags,
  CalendarDays, AlertTriangle, CheckCircle2, Pencil, Grid2x2, Contact,
} from 'lucide-react';
import { apiJson, getSessionUser } from '../lib/api';
import { accessOf } from '../lib/roles';
import { downloadFile, fmtTanggal } from '../lib/gudang';
import { toast } from '../lib/toast';
import { AGING_CATS, JENIS_INFO, agingClass, fmtInt, fmtM3 } from '../lib/plyVeneer';
import PeriodFilter, { usePeriod } from '../components/PeriodFilter';
import CrateDays from '../components/CrateDays';
import MutasiStok from '../components/MutasiStok';
import LaporanCore from '../components/LaporanCore';

const SECTIONS = [
  { id: 'ringkasan', label: 'Ringkasan Stok & Aging', icon: LayoutDashboard },
  { id: 'data', label: 'Data Stok', icon: Table2 },
  { id: 'grade', label: 'Master Grade', icon: Tags },
];

function Ringkasan({ s, jenis, isToday, onShowDup, onShowKategori }) {
  const info = JENIS_INFO[jenis];
  const kritisPct = `${(s.kritisPct * 100).toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
  return (
    <>
      <MutasiStok m={s.mutasi} />
      <div className="u-stats pv-stats">
        <div><span className="u-stat-icon"><Boxes size={18} /></span><b>{fmtInt(s.totalCrateStok)}</b><small>Total crate stok<br /><span className="u-muted">Crate aktif di gudang</span></small></div>
        <div><span className="u-stat-icon ok"><Layers size={18} /></span><b>{fmtInt(s.totalPcsStok)}</b><small>Total pcs stok<br /><span className="u-muted">Pcs {info.label} {jenis === 'plywood' ? 'siap jual' : 'siap pakai & jual'}</span></small></div>
        <div><span className="u-stat-icon"><PackageCheck size={18} /></span><b>{fmtM3(s.totalM3Stok)}</b><small>Total kubikasi stok<br /><span className="u-muted">m³ total volume stok</span></small></div>
        <div><span className="u-stat-icon off"><Truck size={18} /></span><b>{fmtInt(s.totalCrateOut)}</b><small>Total crate out<br /><span className="u-muted">Crate selesai / {info.keluarWord}</span></small></div>
      </div>

      <div className="pv-rekap-grid">
        <div className="content-card card-pad">
          <div className="pv-rekap-head">Rekapitulasi stok aktif per grade</div>
          <div className="u-table-wrap">
            <table className="stack-table u-table pv-rekap">
              <thead><tr><th>Grade</th><th className="num">Jumlah Crate</th><th className="num">Total Isi (pcs)</th><th className="num">Total Kubikasi (m³)</th></tr></thead>
              <tbody>
                {s.perGrade.map((g) => (
                  <tr key={g.grade} className={g.crate ? '' : 'pv-zero'}>
                    <td data-label="Grade"><b>{g.grade}</b></td>
                    <td data-label="Jumlah Crate" className="num">{fmtInt(g.crate)}</td>
                    <td data-label="Total Isi (pcs)" className="num">{fmtInt(g.pcs)}</td>
                    <td data-label="Total Kubikasi (m³)" className="num">{fmtM3(g.m3)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr><td>TOTAL</td><td className="num">{fmtInt(s.totalCrateStok)}</td><td className="num">{fmtInt(s.totalPcsStok)}</td><td className="num">{fmtM3(s.totalM3Stok)}</td></tr>
              </tfoot>
            </table>
          </div>
        </div>

        <div className="pv-rekap-side">
          {s.perKayu?.length > 0 && (
            <div className="content-card card-pad">
              <div className="pv-rekap-head">Rekapitulasi stok aktif per jenis kayu</div>
              <div className="u-table-wrap">
                <table className="stack-table u-table pv-rekap">
                  <thead><tr><th>Jenis Kayu</th><th className="num">Jumlah Crate</th><th className="num">Total Isi (pcs)</th><th className="num">Total Kubikasi (m³)</th></tr></thead>
                  <tbody>
                    {s.perKayu.map((k) => (
                      <tr key={k.kayu} className={k.crate ? '' : 'pv-zero'}>
                        <td data-label="Jenis Kayu"><span className={`pv-kayu k-${k.kayu.toLowerCase()}`}>{k.kayu}</span></td>
                        <td data-label="Jumlah Crate" className="num">{fmtInt(k.crate)}</td>
                        <td data-label="Total Isi (pcs)" className="num">{fmtInt(k.pcs)}</td>
                        <td data-label="Total Kubikasi (m³)" className="num">{fmtM3(k.m3)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr><td>TOTAL</td><td className="num">{fmtInt(s.totalCrateStok)}</td><td className="num">{fmtInt(s.totalPcsStok)}</td><td className="num">{fmtM3(s.totalM3Stok)}</td></tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}
          <div className="content-card card-pad">
            <div className="pv-rekap-head">Rekapitulasi aging stok aktif</div>
            <div className="u-table-wrap">
              <table className="stack-table u-table pv-rekap">
                <thead><tr><th>Kategori Aging</th><th className="num">Jumlah Crate</th><th className="num">Total Isi (pcs)</th><th className="num">Total Kubikasi (m³)</th></tr></thead>
                <tbody>
                  {s.perAging.map((g) => {
                    const cat = AGING_CATS.find((c) => c.key === g.kategori);
                    const filter = cat ? cat.filter : 'kosong';
                    return (
                      <tr key={g.kategori}>
                        <td data-label="Kategori Aging">
                          {isToday && g.crate > 0 ? (
                            <button type="button" className={`pv-aging pv-aging-btn ${agingClass(g.kategori)}`} onClick={() => onShowKategori(filter)} title="Lihat crate-nya di Data Stok">{g.kategori}</button>
                          ) : <span className={`pv-aging ${agingClass(g.kategori)}`}>{g.kategori}</span>}
                        </td>
                        <td data-label="Jumlah Crate" className="num">{fmtInt(g.crate)}</td>
                        <td data-label="Total Isi (pcs)" className="num">{fmtInt(g.pcs)}</td>
                        <td data-label="Total Kubikasi (m³)" className="num">{fmtM3(g.m3)}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr><td>TOTAL</td><td className="num">{fmtInt(s.totalCrateStok)}</td><td className="num">{fmtInt(s.totalPcsStok)}</td><td className="num">{fmtM3(s.totalM3Stok)}</td></tr>
                </tfoot>
              </table>
            </div>
          </div>

          <div className="content-card card-pad">
            <div className="pv-rekap-head">Ringkasan status inventori</div>
            <dl className="pv-status-list">
              <div><dt>Rata-rata umur stok aktif</dt><dd>{s.rataUmur === null ? '-' : `${fmtInt(s.rataUmur)} Hari`}</dd></div>
              <div><dt>Umur stok tertua (maks)</dt><dd>{s.umurTertua === null ? '-' : `${fmtInt(s.umurTertua)} Hari`}</dd></div>
              <div><dt>Porsi stok kritis (&gt; 60 hari)</dt><dd>{kritisPct} <small className="u-muted">({fmtInt(s.kritisCrate)} crate)</small></dd></div>
              <div>
                <dt>Peringatan duplikasi crate</dt>
                <dd>
                  {s.duplikat.length === 0 ? (
                    <span className="pv-ok"><CheckCircle2 size={14} /> Tidak ada duplikat</span>
                  ) : (
                    <span className="pv-dup">
                      <AlertTriangle size={14} /> {s.duplikat.length} nomor dobel di stok:{' '}
                      {s.duplikat.slice(0, 6).map((d) => `${d.no} (${d.jumlah}×)`).join(', ')}{s.duplikat.length > 6 ? '…' : ''}
                      {isToday && <button type="button" className="link-btn" onClick={onShowDup}>Lihat crate-nya</button>}
                    </span>
                  )}
                </dd>
              </div>
              {s.tanpaTglStok > 0 && (
                <div><dt>Crate stok tanpa tgl produksi</dt><dd className="pv-dup">{fmtInt(s.tanpaTglStok)} crate <small className="u-muted">(umur tidak bisa dihitung)</small></dd></div>
              )}
            </dl>
          </div>

          <div className="content-card card-pad">
            <div className="pv-rekap-head">Panduan kategori aging</div>
            <ul className="pv-legend">
              {AGING_CATS.map((c) => <li key={c.key}><span className={`pv-aging ${c.cls}`}>{c.key}</span> {c.desc}</li>)}
            </ul>
          </div>
        </div>
      </div>
    </>
  );
}

export default function LaporanStokPlyVeneerPage() {
  const access = accessOf(getSessionUser());
  const location = useLocation();
  const navigate = useNavigate();
  const [jenis, setJenis] = useState(() => location.state?.plyVeneer?.jenis || (access.plywoodPage ? 'plywood' : access.veneerPage ? 'veneer' : access.corePage ? 'core' : 'plywood'));
  const [section, setSection] = useState('ringkasan');
  // Filter periode standar (sama dengan Laporan Gudang SPBP). Stok dihitung per AKHIR periode (maks. hari ini).
  const period = usePeriod(null);
  const tanggal = period.rangeTo && period.rangeTo < period.today ? period.rangeTo : period.today;
  const dari = period.rangeFrom || tanggal; // stok awal dihitung server dari tanggal 1 bulan ini
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [meta, setMeta] = useState({});
  const [tableInit, setTableInit] = useState({ key: 0, initial: {} });
  const [exportJenis, setExportJenis] = useState('');
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const st = location.state?.plyVeneer;
    if (st?.jenis) {
      setJenis(st.jenis);
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.state, location.pathname, navigate]);

  const load = async () => {
    setLoading(true);
    setErr('');
    try {
      const periode = `dari=${dari}&tanggal=${tanggal}`;
      const [d, core] = await Promise.all([apiJson(`/api/ply-veneer/laporan?${periode}`), apiJson(`/api/veneer-core/laporan?${periode}`)]);
      setData({ ...d, core });
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [tanggal, dari.slice(0, 7)]);

  // Data Stok butuh daftar tebal (meta) -> dimuat saat tab dibuka
  useEffect(() => {
    if (section !== 'data' || jenis === 'core' || meta[jenis]) return;
    apiJson(`/api/ply-veneer/${jenis}/meta`).then((m) => setMeta((p) => ({ ...p, [jenis]: m }))).catch(() => {});
  }, [section, jenis, meta]);

  const s = data?.[jenis];
  const isToday = data && data.asOf === data.today;
  const showData = (initial) => {
    setTableInit((p) => ({ key: p.key + 1, initial }));
    setSection('data');
  };

  const doExport = async () => {
    const pilih = exportJenis || jenis;
    setExporting(true);
    try {
      const periode = `dari=${data?.[jenis]?.mutasi.from || ''}&tanggal=${data?.asOf || ''}`;
      await downloadFile(pilih === 'core' ? `/api/veneer-core/export?${periode}` : `/api/ply-veneer/export?jenis=${pilih}&${periode}`, `Laporan-Stok-${pilih}.xlsx`);
    } catch (e) {
      toast.error('Export gagal', e.message);
    } finally {
      setExporting(false);
    }
  };

  const canEditJenis = jenis === 'plywood' ? access.plywoodPage : access.veneerPage;

  return (
    <div className="page-scroll users-page pv-page" data-mod="plap">
      <div className="welcome-section">
        <div>
          <h1>Laporan Stok Ply &amp; Veneer</h1>
          <p>Ringkasan stok &amp; umur (aging) crate Plywood, Veneer F/B, dan Veneer Core, data stok lengkap, dan master grade — sama dengan Excel Monitoring Aging &amp; Jumlah Stok Warehouse.</p>
        </div>
      </div>

      <div className="content-card gd-filter">
        <div className="gd-filter-top">
          <div className="gd-seg" role="tablist" aria-label="Jenis">
            {[['plywood', 'Plywood', Layers], ['veneer', 'Veneer F/B', SquareStack], ['core', 'Veneer Core', Grid2x2]].map(([j, label, I]) => (
              <button key={j} type="button" role="tab" aria-selected={jenis === j} className={jenis === j ? 'on' : ''}
                onClick={() => { setJenis(j); if (!exportJenis || exportJenis !== 'semua') setExportJenis(''); }}>
                <I size={15} /> {label}{data ? <small className="pv-seg-n">{fmtInt(data[j].mutasi.akhir.crate)} crate</small> : null}
              </button>
            ))}
          </div>
          <div className="gd-export-group">
            <select className="input" value={exportJenis || jenis} onChange={(e) => setExportJenis(e.target.value)} aria-label="Pilih yang diexport">
              <option value="plywood">Plywood (3 sheet)</option>
              <option value="veneer">Veneer F/B (3 sheet)</option>
              <option value="core">Veneer Core (5 sheet)</option>
              <option value="semua">Plywood + Veneer F/B (6 sheet)</option>
            </select>
            <button type="button" className="btn btn-primary gd-export" onClick={doExport} disabled={exporting || !data}>
              {exporting ? <Loader2 size={15} className="spin" /> : <Download size={15} />} Export Excel
            </button>
          </div>
        </div>
        <PeriodFilter period={period} />
        <p className="pv-period-note"><CalendarDays size={14} /> Posisi stok dihitung per <b>akhir periode</b> ({fmtTanggal(tanggal)}). Stok awal = stok akhir bulan sebelumnya.</p>
      </div>

      <div className="pv-sections" role="tablist" aria-label="Bagian laporan">
        {SECTIONS.map((x) => {
          const supplier = jenis === 'core' && x.id === 'grade'; // Veneer Core: daftar supplier, bukan grade
          const I = supplier ? Contact : x.icon;
          return (
            <button key={x.id} type="button" role="tab" aria-selected={section === x.id} className={`pv-section ${section === x.id ? 'active' : ''}`} onClick={() => setSection(x.id)}>
              <I size={15} /> {supplier ? 'Daftar Supplier' : x.label}
            </button>
          );
        })}
      </div>

      {err && <div className="alert alert-error" role="alert"><span>{err}</span><button type="button" className="link-btn" style={{ marginLeft: 'auto' }} onClick={load}>Coba lagi</button></div>}

      {!data && loading ? (
        <div className="u-skel">{[0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: 90 }} />)}</div>
      ) : s && jenis === 'core' ? (
        <>
          {section === 'ringkasan' && !isToday && <p className="pv-asof-note"><CalendarDays size={14} /> Posisi per <b>{fmtTanggal(data.asOf)}</b>: crate yang masuk setelah tanggal ini tidak dihitung, dan crate yang keluar setelah tanggal ini masih dihitung stok.</p>}
          <LaporanCore data={s} section={section} bisaBuka={access.corePage} />
        </>
      ) : s ? (
        <>
          {section === 'ringkasan' && (
            <>
              {!isToday && <p className="pv-asof-note"><CalendarDays size={14} /> Posisi per <b>{fmtTanggal(data.asOf)}</b>: crate yang diproduksi setelah tanggal ini tidak dihitung, dan crate yang keluar setelah tanggal ini masih dihitung stok.</p>}
              <Ringkasan s={s} jenis={jenis} isToday={isToday}
                onShowDup={() => showData({ dup: true })}
                onShowKategori={(k) => showData({ kategori: k })} />
            </>
          )}
          {section === 'data' && (
            <div className="content-card card-pad">
              <div className="card-title" style={{ marginBottom: 10 }}>
                <Table2 size={18} /> Data Stok {JENIS_INFO[jenis].label}
                {canEditJenis && <Link to={JENIS_INFO[jenis].page} className="btn btn-secondary btn-sm pv-title-btn"><Pencil size={14} /> Buka {JENIS_INFO[jenis].title}</Link>}
              </div>
              {!isToday && <p className="pv-asof-note"><CalendarDays size={14} /> Tabel ini selalu menampilkan kondisi <b>hari ini</b>. Export Excel memakai posisi per {fmtTanggal(data.asOf)}.</p>}
              {meta[jenis] ? (
                <CrateDays key={`${jenis}-${tableInit.key}`} gabung jenis={jenis} grades={s.grades.map((g) => g.nama)} kayuList={meta[jenis].jenisKayu || []} tebalList={meta[jenis].tebalList}
                  initial={tableInit.initial} />
              ) : <div className="u-skel"><div className="skeleton" style={{ height: 120 }} /></div>}
            </div>
          )}
          {section === 'grade' && (
            <div className="content-card card-pad">
              <div className="card-title" style={{ marginBottom: 10 }}>
                <Tags size={18} /> Master Grade {JENIS_INFO[jenis].label}
                {canEditJenis && <Link to={JENIS_INFO[jenis].page} className="btn btn-secondary btn-sm pv-title-btn"><Pencil size={14} /> Kelola di {JENIS_INFO[jenis].title}</Link>}
              </div>
              <div className="u-table-wrap">
                <table className="stack-table u-table pv-rekap pv-grade-table">
                  <thead><tr><th className="num">No</th><th>Daftar Grade</th><th className="num">Crate di stok</th><th className="num">Pcs stok</th></tr></thead>
                  <tbody>
                    {s.grades.map((g, i) => {
                      const r = s.perGrade.find((x) => x.grade.toLowerCase() === g.nama.toLowerCase());
                      return (
                        <tr key={g.id}>
                          <td data-label="No" className="num u-muted">{i + 1}</td>
                          <td data-label="Grade"><b>{g.nama}</b></td>
                          <td data-label="Crate di stok" className="num">{fmtInt(r?.crate || 0)}</td>
                          <td data-label="Pcs stok" className="num">{fmtInt(r?.pcs || 0)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
