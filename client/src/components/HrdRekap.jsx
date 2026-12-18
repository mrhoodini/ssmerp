import { useEffect, useMemo, useState } from 'react';
import { Search, ListTree, Pencil, Users, Calculator } from 'lucide-react';
import { apiJson } from '../lib/api';
import { fmtTanggal } from '../lib/gudang';
import { ModalShell } from './PlyVeneerModals';
import { Pager } from './HrdHarian';
import { STATUS_NAMA, KELOMPOK, namaBorongan, fmtN, fmtJam, fmtRp, sic, namaHari, namaDept, jumlahkan, deptOf } from '../lib/hrd';

const URUT = {
  nik: ['Urut NIK', null],
  nama: ['Urut nama', (a, b) => a.nama.localeCompare(b.nama)],
  total: ['Total upah terbesar', (a, b) => b.total - a.total],
  lembur: ['Lembur terbanyak', (a, b) => b.lembur - a.lembur],
  alpa: ['Alpa terbanyak', (a, b) => b.n.A - a.n.A],
  sic: ['Sakit / izin / cuti terbanyak', (a, b) => sic(b.n) - sic(a.n)],
};

// Penjelasan singkat upah pokok (di Excel kolom ini selalu 1 UMK penuh)
export function CatatanUpah({ cfg, berubah }) {
  if (!cfg) return null;
  return (
    <p className="hr-rumus">
      <Calculator size={15} />
      <span>
        Upah basis UMK = {fmtRp(cfg.umk)} ÷ {fmtJam(cfg.hari_pembagi)} hari = <b>{fmtRp(cfg.upah_harian)} per hari</b> × hari dibayar
        (Hadir{cfg.dibayar.map((s) => ` + ${STATUS_NAMA[s]}`).join('')}). Training: {fmtRp(cfg.upah_harian_training)} per hari. Lembur {fmtRp(cfg.tarif_lembur)} per jam.
        Karyawan borongan: hari Hadir dibayar dari pcs × harga ({fmtRp(cfg.h_boiler)} Boiler, {fmtRp(cfg.h_press_core)} Press Core, {fmtRp(cfg.h_repair_fb)} Repair F/B, {fmtRp(cfg.h_repair_core)} Repair Core per pcs), bukan UMK dan lembur.
        {berubah && ' Pengaturan berbeda antar bulan di periode ini: tiap bulan dihitung dengan pengaturannya sendiri.'}
      </span>
    </p>
  );
}

// Tabel rekap per karyawan = tabel atas di tiap sheet departemen Excel. range = { from, to, qs } (qs = buku atau tanggal yang dipilih)
export default function RekapTable({ rows, showDept = false, range, onBukaTanggal }) {
  const [q, setQ] = useState('');
  const [jabatan, setJabatan] = useState('');
  const [dept, setDept] = useState('');
  const [kelompok, setKelompok] = useState('');
  const [urut, setUrut] = useState('nik');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [detail, setDetail] = useState(null);

  const sumber = useMemo(() => (dept ? rows.filter((r) => r.departemen === dept) : rows), [rows, dept]);
  const daftarJabatan = useMemo(() => [...new Set(sumber.map((r) => r.jabatan))].sort((a, b) => a.localeCompare(b)), [sumber]);
  const kunci = q.trim().toLowerCase();
  const list = useMemo(() => {
    const l = sumber.filter((r) => (!jabatan || r.jabatan === jabatan) && (!kelompok || (kelompok === '-' ? !r.kelompok : r.kelompok === kelompok)) && (!kunci || r.nama.toLowerCase().includes(kunci) || r.nik.toLowerCase().includes(kunci)));
    const f = URUT[urut][1];
    return f ? [...l].sort(f) : l;
  }, [sumber, jabatan, kelompok, kunci, urut]);
  const t = useMemo(() => jumlahkan(list), [list]);
  useEffect(() => { setPage(1); }, [kunci, jabatan, kelompok, dept, urut, pageSize]);
  const pageCount = Math.max(1, Math.ceil(list.length / pageSize));
  const hal = Math.min(page, pageCount);
  const slice = list.slice((hal - 1) * pageSize, hal * pageSize);
  const saring = list.length !== rows.length;

  if (!rows.length) {
    return <div className="empty-state" style={{ minHeight: 150 }}><Users size={30} /><h3>Belum ada data</h3><p>Belum ada karyawan atau kehadiran di periode ini.</p></div>;
  }
  return (
    <>
      <div className="pv-filter-row hr-rekap-filter">
        <label className="hr-search"><Search size={15} /><input className="input" value={q} placeholder="Cari nama atau NIK" aria-label="Cari nama atau NIK" onChange={(e) => setQ(e.target.value)} /></label>
        {showDept && (
          <select className="input" value={dept} aria-label="Departemen" onChange={(e) => { setDept(e.target.value); setJabatan(''); }}>
            <option value="">Semua departemen</option>
            {[...new Set(rows.map((r) => r.departemen))].map((d) => <option key={d} value={d}>{namaDept(d)}</option>)}
          </select>
        )}
        <select className="input" value={jabatan} aria-label="Jabatan / line" onChange={(e) => setJabatan(e.target.value)}>
          <option value="">Semua jabatan / line</option>
          {daftarJabatan.map((j) => <option key={j} value={j}>{j}</option>)}
        </select>
        <select className="input" value={kelompok} aria-label="Kelompok" onChange={(e) => setKelompok(e.target.value)}>
          <option value="">Semua kelompok</option>
          {KELOMPOK.map((k) => <option key={k} value={k}>Kelompok {k}</option>)}
          <option value="-">Tanpa kelompok</option>
        </select>
        <select className="input" value={urut} aria-label="Urutan" onChange={(e) => setUrut(e.target.value)}>
          {Object.entries(URUT).map(([k, [label]]) => <option key={k} value={k}>{label}</option>)}
        </select>
      </div>

      <div className="u-table-wrap pv-table-wrap">
        <table className="stack-table u-table pv-table lg-table hr-rekap">
          <thead>
            <tr>
              <th className="num">No</th><th>Karyawan</th><th>JK</th><th>Kelompok</th><th className="num">Hadir</th><th className="num">Sakit / Izin / Cuti</th><th className="num">Kecelakaan Kerja</th><th className="num">Alpa</th>
              <th className="num">Jam Normatif</th><th className="num">Jam Lembur</th><th className="num">Hari Dibayar</th><th className="num">Upah Basis UMK</th>
              <th className="num">Potongan Alpa</th><th className="num">Upah Lembur</th><th className="num">Upah Borongan</th><th className="num">Total Upah</th><th className="u-act-col">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {slice.map((r, i) => (
              <tr key={`${r.id}-${r.departemen}`}>
                <td data-label="No" className="num">{(hal - 1) * pageSize + i + 1}</td>
                <td data-label="Karyawan" className="hr-nama">
                  <div><b>{r.nama}</b><small>{r.nik} · {r.jabatan}{showDept ? ` · ${namaDept(r.departemen)}` : ''}{r.borongan ? ` · Borongan ${namaBorongan(r.borongan)}` : ''}{r.masa === 'training' ? ' · Training' : ''}</small>{r.pindah && <small className="gd-warn">sudah pindah departemen</small>}{r.pernahPindah && <small className="gd-warn">pernah pindah departemen</small>}</div>
                </td>
                <td data-label="JK">{r.jk || <span className="u-muted">-</span>}</td>
                <td data-label="Kelompok">{r.kelompok || <span className="u-muted">-</span>}</td>
                <td data-label="Hadir" className="num">{fmtN(r.n.H)}</td>
                <td data-label="Sakit / Izin / Cuti" className="num">{fmtN(sic(r.n))}</td>
                <td data-label="Kecelakaan Kerja" className="num">{r.n.K ? fmtN(r.n.K) : '-'}</td>
                <td data-label="Alpa" className="num">{r.n.A ? <b className="lg-red">{fmtN(r.n.A)}</b> : 0}</td>
                <td data-label="Jam Normatif" className="num">{fmtJam(r.normatif)}</td>
                <td data-label="Jam Lembur" className="num">{fmtJam(r.lembur)}</td>
                <td data-label="Hari Dibayar" className="num">{fmtN(r.dibayar)}</td>
                <td data-label="Upah Basis UMK" className="num">{fmtN(r.pokok)}</td>
                <td data-label="Potongan Alpa" className="num">{r.potongan ? fmtN(r.potongan) : '-'}</td>
                <td data-label="Upah Lembur" className="num">{fmtN(r.upahLembur)}</td>
                <td data-label="Upah Borongan" className="num">{r.borongan ? fmtN(r.upahBorongan) : '-'}</td>
                <td data-label="Total Upah" className="num"><b>{fmtN(r.total)}</b></td>
                <td className="u-act-col"><button type="button" className="btn btn-secondary btn-sm" onClick={() => setDetail(r)}><ListTree size={14} /> Rincian</button></td>
              </tr>
            ))}
            {slice.length === 0 && <tr><td colSpan={17} className="u-muted">Tidak ada karyawan yang cocok dengan saringan.</td></tr>}
          </tbody>
          <tfoot className="pv-rekap">
            <tr>
              <td data-label="" className="hr-foot-hide" /><td data-label="TOTAL">{saring ? 'TOTAL TERSARING' : 'TOTAL'} · {fmtN(t.karyawan)} karyawan</td><td className="hr-foot-hide" /><td className="hr-foot-hide" />
              <td data-label="Hadir" className="num">{fmtN(t.n.H)}</td><td data-label="Sakit / Izin / Cuti" className="num">{fmtN(sic(t.n))}</td><td data-label="Kecelakaan Kerja" className="num">{t.n.K ? fmtN(t.n.K) : '-'}</td><td data-label="Alpa" className="num">{fmtN(t.n.A)}</td>
              <td data-label="Jam Normatif" className="num">{fmtJam(t.normatif)}</td><td data-label="Jam Lembur" className="num">{fmtJam(t.lembur)}</td><td data-label="Hari Dibayar" className="num">{fmtN(t.dibayar)}</td>
              <td data-label="Upah Basis UMK" className="num">{fmtN(t.pokok)}</td><td data-label="Potongan Alpa" className="num">{t.potongan ? fmtN(t.potongan) : '-'}</td>
              <td data-label="Upah Lembur" className="num">{fmtN(t.upahLembur)}</td><td data-label="Upah Borongan" className="num">{t.upahBorongan ? fmtN(t.upahBorongan) : '-'}</td><td data-label="Total Upah" className="num">{fmtN(t.total)}</td><td className="hr-foot-hide u-act-col" />
            </tr>
          </tfoot>
        </table>
      </div>
      <Pager page={hal} pageCount={pageCount} pageSize={pageSize} total={list.length} satuan="karyawan" onPage={setPage} onSize={setPageSize} />
      {detail && <RincianModal r={detail} range={range} onClose={() => setDetail(null)} onBukaTanggal={onBukaTanggal} />}
    </>
  );
}

// Catatan harian satu karyawan (di Excel harus disaring dari tabel log)
function RincianModal({ r, range, onClose, onBukaTanggal }) {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    apiJson(`/api/hrd/karyawan/${r.id}/rincian?${range.qs}`)
      .then((d) => { if (alive) setRows(d.rows); })
      .catch((e) => { if (alive) setErr(e.message); });
    return () => { alive = false; };
  }, [r.id, range.qs]);
  const pindah = rows?.some((x) => x.departemen !== r.departemen);
  return (
    <ModalShell title={r.nama} desc={`NIK ${r.nik} · ${r.jabatan} · ${namaDept(r.departemen)} · ${fmtTanggal(range.from)} – ${fmtTanggal(range.to)}`} onClose={onClose} className="pv-keluar-modal hr-rincian">
      <dl className="gd-dl hr-dl">
        <div><dt>Hadir</dt><dd>{fmtN(r.n.H)} hari</dd></div>
        <div><dt>Sakit / Izin / Cuti</dt><dd>{r.n.S} / {r.n.I} / {r.n.C}</dd></div>
        {r.n.K > 0 && <div><dt>Kecelakaan kerja</dt><dd>{fmtN(r.n.K)} hari</dd></div>}
        <div><dt>Alpa</dt><dd>{fmtN(r.n.A)} hari</dd></div>
        <div><dt>Jam lembur</dt><dd>{fmtJam(r.lembur)} jam</dd></div>
        <div><dt>Upah basis UMK ({fmtN(r.dibayar - (r.borongan ? r.n.H : 0))} hari)</dt><dd>{fmtRp(r.pokok)}</dd></div>
        {r.borongan && <div><dt>Upah borongan {namaBorongan(r.borongan)} ({fmtJam(r.pcs)} pcs)</dt><dd>{fmtRp(r.upahBorongan)}</dd></div>}
        <div><dt>Potongan alpa</dt><dd>{fmtRp(r.potongan)}</dd></div>
        <div><dt>Upah lembur</dt><dd>{fmtRp(r.upahLembur)}</dd></div>
        <div><dt>Total upah</dt><dd>{fmtRp(r.total)}</dd></div>
      </dl>
      {pindah && <p className="pv-period-note">{r.pernahPindah ? 'Karyawan ini pernah pindah departemen. Upah di atas gabungan hari kerja di semua departemen.' : `Karyawan ini pernah pindah departemen. Upah di atas hanya untuk hari kerja di ${namaDept(r.departemen)}.`}</p>}
      {err && <div className="alert alert-error" role="alert">{err}</div>}
      {!rows && !err && <div className="u-skel"><div className="skeleton" style={{ height: 120 }} /></div>}
      {rows && rows.length === 0 && <p className="u-muted">Belum ada catatan kehadiran di periode ini.</p>}
      {rows && rows.length > 0 && (
        <div className="u-table-wrap">
          <table className="stack-table u-table lg-table hr-rincian-table">
            <thead><tr><th>Tanggal</th><th>Status</th><th>Jam kerja</th><th className="num">Normatif</th><th className="num">Lembur</th><th className="num">{r.borongan ? 'Pcs · Upah Borongan' : 'Upah Lembur'}</th>{onBukaTanggal && <th className="u-act-col">Aksi</th>}</tr></thead>
            <tbody>
              {rows.map((x) => (
                <tr key={x.tanggal}>
                  <td data-label="Tanggal"><b>{fmtTanggal(x.tanggal)}</b> <span className="u-muted">{namaHari(x.tanggal)}{pindah ? ` · ${x.nama_dept}` : ''}</span></td>
                  <td data-label="Status"><span className={`hr-pill s-${x.status}`}>{STATUS_NAMA[x.status]}</span></td>
                  <td data-label="Jam kerja">{x.status === 'H' && !x.line ? `${x.masuk} – ${x.pulang} (${fmtJam(x.durasi)} jam)` : x.line ? (x.meja ? `Meja ${x.meja}` : x.line === 'repair_fb' || x.line === 'repair_core' ? 'Belum ditempatkan' : '-') : '-'}</td>
                  <td data-label="Normatif" className="num">{x.status === 'H' ? fmtJam(x.normatif) : '-'}</td>
                  <td data-label="Lembur" className="num">{x.lembur ? fmtJam(x.lembur) : '-'}</td>
                  <td data-label="Upah Lembur" className="num">{x.line ? `${fmtJam(x.pcs)} pcs · ${fmtN(x.upahBorongan)}` : x.upahLembur ? fmtN(x.upahLembur) : '-'}</td>
                  {onBukaTanggal && <td className="u-act-col">{deptOf(x.departemen) && <button type="button" className="btn btn-secondary btn-sm" onClick={() => onBukaTanggal(x.departemen, x.tanggal, r.nik)}><Pencil size={14} /> Buka tanggal</button>}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </ModalShell>
  );
}
