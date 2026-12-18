import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, Loader2, Building2, CalendarDays, Users, UserCheck, HeartPulse, UserX, Clock, Wallet, Coins, BookOpen } from 'lucide-react';
import { apiJson } from '../lib/api';
import { downloadFile, fmtTanggal } from '../lib/gudang';
import { toast } from '../lib/toast';
import { DaftarBuku, KartuBuku, PeriodeHrdFilter, usePeriodeHrd } from '../components/HrdBuku';
import RekapTable, { CatatanUpah } from '../components/HrdRekap';
import { STATUS, deptOf, fmtN, fmtJam, fmtRp, sic, namaHari, isMinggu } from '../lib/hrd';

const SECTIONS = [['dept', 'Per Departemen', Building2], ['karyawan', 'Per Karyawan', Users], ['harian', 'Per Hari', CalendarDays], ['buku', 'Daftar Buku', BookOpen]];

// Laporan HRD = sheet "Ringkasan Payroll" + rekap semua karyawan + kehadiran per hari
export default function LaporanHrdPage() {
  const navigate = useNavigate();
  const periode = usePeriodeHrd();
  const { buku, qs, setPilih } = periode;
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [section, setSection] = useState('dept');
  const [exporting, setExporting] = useState(false);

  const [muat, setMuat] = useState(0);
  useEffect(() => {
    if (!qs) return undefined;
    let alive = true;
    setErr('');
    apiJson(`/api/hrd/laporan?${qs}`).then((d) => { if (alive) setData({ ...d, qs }); }).catch((e) => { if (alive) { setData(null); setErr(e.message); } });
    return () => { alive = false; };
  }, [qs, muat]);
  const load = () => setMuat((n) => n + 1);
  const bukuBerubah = () => { setPilih(''); buku.load(); load(); };

  const doExport = async () => {
    setExporting(true);
    try {
      await downloadFile(`/api/hrd/export?${qs}`, `Laporan-HRD-${data.from}_${data.to}.xlsx`);
    } catch (e) {
      toast.error('Export gagal', e.message);
    } finally {
      setExporting(false);
    }
  };
  const bukaTanggal = (d, tanggal, cari) => navigate(deptOf(d).path, { state: { hrd: { tab: 'harian', tanggal, cari } } });
  const t = data?.total;
  const harian = data?.harian || [];

  return (
    <div className="page-scroll users-page pv-page lg-page hr-page">
      <div className="welcome-section">
        <div>
          <h1>Laporan HRD</h1>
          <p>Ringkasan kehadiran, lembur, dan upah semua departemen. Tab Per Karyawan dan file Excel-nya satu daftar urut NIK.</p>
        </div>
      </div>

      <KartuBuku buku={buku} onBerubah={bukuBerubah} />

      <div className="content-card gd-filter">
        <div className="gd-filter-top">
          <div className="gd-seg" role="tablist" aria-label="Tampilan laporan">
            {SECTIONS.map(([id, label, Icon]) => (
              <button key={id} type="button" role="tab" aria-selected={section === id} className={section === id ? 'on' : ''} onClick={() => setSection(id)}><Icon size={15} /> {label}</button>
            ))}
          </div>
          {section !== 'buku' && <button type="button" className="btn btn-primary" onClick={doExport} disabled={exporting || !qs || data?.qs !== qs}>{exporting ? <Loader2 size={15} className="spin" /> : <Download size={15} />} Export Excel</button>}
        </div>
        {section !== 'buku' && <PeriodeHrdFilter periode={periode} />}
      </div>

      {err && <div className="alert alert-error" role="alert"><span>{err}</span><button type="button" className="link-btn" style={{ marginLeft: 'auto' }} onClick={load}>Coba lagi</button></div>}
      {section === 'buku' && <div className="content-card card-pad"><DaftarBuku buku={buku} onBerubah={bukuBerubah} onLihat={(b) => { setPilih(String(b.id)); setSection('dept'); }} /></div>}
      {!data && !err && !buku.err && <div className="u-skel">{[0, 1].map((i) => <div key={i} className="skeleton" style={{ height: 110 }} />)}</div>}

      {data && section !== 'buku' && (
        <>
          <div className="u-stats hr-stats">
            <div><span className="u-stat-icon ok"><Users size={18} /></span><b>{fmtN(t.karyawan)}</b><small>Karyawan</small></div>
            <div><span className="u-stat-icon ok"><UserCheck size={18} /></span><b>{fmtN(t.n.H)}</b><small>Total hari hadir</small></div>
            <div><span className="u-stat-icon"><HeartPulse size={18} /></span><b>{fmtN(sic(t.n))}</b><small>Hari sakit / izin / cuti</small></div>
            <div><span className={`u-stat-icon ${t.n.A ? 'off' : ''}`}><UserX size={18} /></span><b>{fmtN(t.n.A)}</b><small>Hari alpa</small></div>
            <div><span className="u-stat-icon"><Clock size={18} /></span><b>{fmtJam(t.lembur)}</b><small>Jam lembur · {fmtRp(t.upahLembur)}</small></div>
            <div className="hr-stat-big"><span className="u-stat-icon ok"><Wallet size={18} /></span><b>{fmtRp(t.total)}</b><small>Total upah dibayarkan</small></div>
          </div>

          <div className="content-card card-pad">
            {section !== 'harian' && <CatatanUpah cfg={data.cfg} berubah={data.cfgBerubah} />}
            {section === 'dept' && (
              <div className="u-table-wrap pv-table-wrap">
                <table className="stack-table u-table pv-table lg-table">
                  <thead>
                    <tr><th>Departemen</th><th className="num">Karyawan</th><th className="num">Hadir (hari)</th><th className="num">Sakit / Izin / Cuti</th><th className="num">Kecelakaan Kerja</th><th className="num">Alpa (hari)</th><th className="num">Jam Normatif</th>
                      <th className="num">Jam Lembur</th><th className="num">Upah Pokok</th><th className="num">Potongan Alpa</th><th className="num">Upah Lembur</th><th className="num">Upah Borongan</th><th className="num">Total Payroll</th></tr>
                  </thead>
                  <tbody>{data.perDept.map((d) => <tr key={d.id}><td data-label="Departemen"><b>{d.nama}</b></td><AngkaDept d={d} /></tr>)}</tbody>
                  <tfoot className="pv-rekap"><tr><td data-label="Departemen">GRAND TOTAL</td><AngkaDept d={t} /></tr></tfoot>
                </table>
              </div>
            )}
            {section === 'dept' && data.borongan?.some((b) => b.karyawan > 0) && (
              <>
                <div className="card-title hr-sub-title"><Coins size={17} /> Borongan per bagian <span className="pv-title-sub">sudah termasuk di total departemen di atas</span></div>
                <div className="u-table-wrap pv-table-wrap">
                  <table className="stack-table u-table pv-table lg-table">
                    <thead><tr><th>Bagian Borongan</th><th className="num">Karyawan</th><th className="num">Hadir (hari)</th><th className="num">Total Pcs</th><th className="num">Upah Borongan</th><th className="num">Total Dibayarkan</th></tr></thead>
                    <tbody>
                      {data.borongan.map((b) => (
                        <tr key={b.id}>
                          <td data-label="Bagian Borongan"><b>{b.nama}</b></td>
                          <td data-label="Karyawan" className="num">{fmtN(b.karyawan)}</td>
                          <td data-label="Hadir (hari)" className="num">{fmtN(b.n.H)}</td>
                          <td data-label="Total Pcs" className="num">{fmtJam(b.pcs)}</td>
                          <td data-label="Upah Borongan" className="num">{fmtN(b.upahBorongan)}</td>
                          <td data-label="Total Dibayarkan" className="num"><b>{fmtN(b.total)}</b></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            {section === 'karyawan' && <RekapTable rows={data.rows} showDept range={data} onBukaTanggal={bukaTanggal} />}
            {section === 'harian' && (harian.length === 0 ? (
              <div className="empty-state" style={{ minHeight: 150 }}><CalendarDays size={30} /><h3>Belum ada kehadiran di periode ini</h3><p>Coba ganti periode di atas.</p></div>
            ) : (
              <div className="u-table-wrap pv-table-wrap">
                <table className="stack-table u-table pv-table lg-table">
                  <thead><tr><th>Tanggal</th><th className="num">Tercatat</th>{STATUS.map((s) => <th key={s.id} className="num" title={s.nama}>{s.pendek}</th>)}<th className="num">Kehadiran</th><th className="num">Jam Lembur</th><th className="num">Upah Lembur</th></tr></thead>
                  <tbody>
                    {harian.map((h) => {
                      const masuk = h.jumlah - h.n.L; // yang seharusnya bekerja hari itu
                      return (
                        <tr key={h.tanggal}>
                          <td data-label="Tanggal"><span><b>{fmtTanggal(h.tanggal)}</b> <span className={isMinggu(h.tanggal) ? 'lg-red' : 'u-muted'}>{namaHari(h.tanggal)}</span></span></td>
                          <td data-label="Tercatat" className="num">{fmtN(h.jumlah)}</td>
                          {STATUS.map((s) => <td key={s.id} data-label={s.pendek} className="num">{h.n[s.id] ? fmtN(h.n[s.id]) : '-'}</td>)}
                          <td data-label="Kehadiran" className="num">{masuk > 0 ? `${fmtJam(Math.round((h.n.H / masuk) * 1000) / 10)}%` : '-'}</td>
                          <td data-label="Jam Lembur" className="num">{fmtJam(h.lembur)}</td>
                          <td data-label="Upah Lembur" className="num">{fmtN(h.upahLembur)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <p className="pv-period-note">Kehadiran = Hadir dibagi karyawan yang seharusnya bekerja (di luar yang Libur).</p>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function AngkaDept({ d }) {
  return (
    <>
      <td data-label="Karyawan" className="num">{fmtN(d.karyawan)}</td>
      <td data-label="Hadir (hari)" className="num">{fmtN(d.n.H)}</td>
      <td data-label="Sakit / Izin / Cuti" className="num">{fmtN(sic(d.n))}</td>
      <td data-label="Kecelakaan Kerja" className="num">{d.n.K ? fmtN(d.n.K) : '-'}</td>
      <td data-label="Alpa (hari)" className="num">{fmtN(d.n.A)}</td>
      <td data-label="Jam Normatif" className="num">{fmtJam(d.normatif)}</td>
      <td data-label="Jam Lembur" className="num">{fmtJam(d.lembur)}</td>
      <td data-label="Upah Pokok" className="num">{fmtN(d.pokok)}</td>
      <td data-label="Potongan Alpa" className="num">{d.potongan ? fmtN(d.potongan) : '-'}</td>
      <td data-label="Upah Lembur" className="num">{fmtN(d.upahLembur)}</td>
      <td data-label="Upah Borongan" className="num">{d.upahBorongan ? fmtN(d.upahBorongan) : '-'}</td>
      <td data-label="Total Payroll" className="num"><b>{fmtN(d.total)}</b></td>
    </>
  );
}
