import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { CalendarCheck, Table2, Users, Download, Loader2, Lock } from 'lucide-react';
import { apiJson, getSessionUser } from '../lib/api';
import { accessOf } from '../lib/roles';
import { downloadFile, toYmd } from '../lib/gudang';
import { toast } from '../lib/toast';
import { deptOf, namaDept } from '../lib/hrd';
import { PeriodeHrdFilter, usePeriodeHrd } from '../components/HrdBuku';
import HrdHarian from '../components/HrdHarian';
import HrdKaryawan from '../components/HrdKaryawan';
import RekapTable, { CatatanUpah } from '../components/HrdRekap';

const TABS = [['harian', 'Input Harian', CalendarCheck], ['rekap', 'Rekap & Upah', Table2], ['karyawan', 'Data Karyawan', Users]];

// Halaman HRD per departemen (satu sheet departemen di Excel Monitoring Kehadiran dan Upah):
// Input Harian = tabel log bawah, Rekap & Upah = tabel atas, Data Karyawan = daftar NIK / nama / jabatan.
export default function HrdDepartemenPage({ dept }) {
  const user = getSessionUser();
  const access = accessOf(user);
  const location = useLocation();
  const navigate = useNavigate();
  const [buka, setBuka] = useState(() => location.state?.hrd || {});
  const [tab, setTab] = useState(buka.tab || (access.hrdEdit ? 'harian' : 'rekap'));
  const [tanggal, setTanggal] = useState(buka.tanggal || toYmd(new Date()));

  // Dibuka dari lonceng / Rincian di Laporan HRD -> langsung ke tanggal & karyawannya
  useEffect(() => {
    const st = location.state?.hrd;
    if (!st) return;
    setBuka(st);
    setTab(st.tab || 'harian');
    if (st.tanggal) setTanggal(st.tanggal);
    navigate(location.pathname, { replace: true, state: null });
  }, [location.state, location.pathname, navigate]);

  const bukaTanggal = (d, tgl, nik) => {
    if (d !== dept) { navigate(deptOf(d).path, { state: { hrd: { tab: 'harian', tanggal: tgl, cari: nik } } }); return; }
    setBuka({ cari: nik, n: Date.now() });
    setTanggal(tgl);
    setTab('harian');
  };

  return (
    <div className="page-scroll users-page pv-page lg-page hr-page">
      <div className="welcome-section">
        <div>
          <h1>Kehadiran &amp; Upah {namaDept(dept)}</h1>
          <p>Isi kehadiran harian karyawan {namaDept(dept)}. Jam normatif, lembur, dan upah dihitung otomatis.</p>
          {!access.hrdEdit && <p className="mg-note"><Lock size={13} /> Role Anda hanya bisa melihat dan export.</p>}
          {access.hrdEdit && !access.hrdCreate && <p className="mg-note"><Lock size={13} /> Role Anda bisa mengoreksi kehadiran yang sudah diisi, tetapi tidak mengisi yang baru.</p>}
        </div>
      </div>
      <div className="gd-seg hr-tabs" role="tablist" aria-label="Bagian halaman">
        {TABS.map(([id, label, Icon]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => { setTab(id); setBuka({}); }}><Icon size={15} /> {label}</button>
        ))}
      </div>
      {tab === 'harian' && (
        <HrdHarian key={`${buka.cari || ''}${buka.n || ''}`} dept={dept} userId={user?.id} tanggal={tanggal} onTanggal={(t) => { setTanggal(t); }} cari={buka.cari} canEdit={access.hrdEdit} canCreate={access.hrdCreate} />
      )}
      {tab === 'rekap' && <RekapDept dept={dept} tanggal={tanggal} onBukaTanggal={bukaTanggal} />}
      {tab === 'karyawan' && <HrdKaryawan dept={dept} canEdit={access.hrdEdit} />}
    </div>
  );
}

function RekapDept({ dept, tanggal, onBukaTanggal }) {
  const periode = usePeriodeHrd(tanggal);
  const { qs } = periode;
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [exporting, setExporting] = useState(false);
  const [muat, setMuat] = useState(0);
  useEffect(() => {
    if (!qs) return undefined;
    let alive = true;
    setErr('');
    apiJson(`/api/hrd/rekap?dept=${dept}&${qs}`).then((d) => { if (alive) setData({ ...d, qs }); }).catch((e) => { if (alive) { setData(null); setErr(e.message); } });
    return () => { alive = false; };
  }, [dept, qs, muat]);
  const load = () => setMuat((n) => n + 1);

  const doExport = async () => {
    setExporting(true);
    try {
      await downloadFile(`/api/hrd/export?dept=${dept}&${qs}`, `Kehadiran-Upah-${dept}-${data.from}_${data.to}.xlsx`);
    } catch (e) {
      toast.error('Export gagal', e.message);
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <div className="content-card gd-filter">
        <div className="hr-filter-top">
          <PeriodeHrdFilter periode={periode} />
          <button type="button" className="btn btn-primary" onClick={doExport} disabled={exporting || !qs || data?.qs !== qs}>{exporting ? <Loader2 size={15} className="spin" /> : <Download size={15} />} Export Excel</button>
        </div>
      </div>
      {err && <div className="alert alert-error" role="alert"><span>{err}</span><button type="button" className="link-btn" style={{ marginLeft: 'auto' }} onClick={load}>Coba lagi</button></div>}
      {!data && !err && !periode.buku.err && <div className="u-skel"><div className="skeleton" style={{ height: 220 }} /></div>}
      {data && (
        <div className="content-card card-pad">
          <div className="card-title"><Table2 size={18} /> Rekap kehadiran &amp; upah per karyawan</div>
          <CatatanUpah cfg={data.cfg} />
          <RekapTable rows={data.rows} range={data} onBukaTanggal={onBukaTanggal} />
        </div>
      )}
    </>
  );
}
