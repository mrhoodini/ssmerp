import { useEffect, useState } from 'react';
import { Search, Trash2, Truck, Undo2, X, AlertTriangle } from 'lucide-react';
import { fmtTanggal } from '../lib/gudang';
import { AGING_CATS, agingClass, fmtInt, fmtM3, fmtTebal } from '../lib/plyVeneer';
import { CORE_INFO, GRADE_JADI, ukuranTeks } from '../lib/veneerCore';
import DayGroups, { usePilihan } from './DayGroups';

// Crate Veneer Core per tanggal (halaman Input Stok Veneer Core & tab Data Stok di Laporan). Cara kerjanya sama dengan
// CrateDays (Plywood / Veneer F/B): Edit untuk satu tanggal sekaligus, centang crate untuk mengeluarkan.
// gabung (Laporan): tanpa pilihan Stok / Out dan tanpa tombol aksi.
export default function CoreDays({
  jenis, suppliers = [], tebalList = [], reloadKey = 0, initial = {}, canEdit = false, canEditOut = false, gabung = false, onEditDay, onDelete, onKeluar, onBatal,
}) {
  const jadi = jenis === 'jadi';
  const [status, setStatus] = useState(gabung ? 'semua' : initial.status || 'stok');
  const [qInput, setQInput] = useState(initial.cari || '');
  const [q, setQ] = useState(initial.cari || '');
  const [tgl, setTgl] = useState(initial.tanggal || '');
  const [supplier, setSupplier] = useState('');
  const [ukuran, setUkuran] = useState('');
  const [grade, setGrade] = useState('');
  const [tebal, setTebal] = useState('');
  const [kategori, setKategori] = useState('');
  const [dup, setDup] = useState(Boolean(initial.dup));
  const [sort, setSort] = useState('baru');
  const [total, setTotal] = useState(null);
  const pilih = usePilihan(reloadKey);

  useEffect(() => {
    const t = setTimeout(() => setQ(qInput.trim()), 350);
    return () => clearTimeout(t);
  }, [qInput]);

  const saringStok = status === 'stok' || gabung; // filter umur & nomor dobel hanya mengenai crate yang masih di gudang
  const saring = { q, tgl, supplier, ukuran, grade, tebal, kategori: saringStok ? kategori : '', dup: saringStok && dup ? '1' : '' };
  const filtered = Object.values(saring).some(Boolean);
  const query = new URLSearchParams([...Object.entries({ status, ...saring }).filter(([, v]) => v), ['sort', sort]]).toString();
  const resetFilters = () => { setQInput(''); setQ(''); setTgl(''); setSupplier(''); setUkuran(''); setGrade(''); setTebal(''); setKategori(''); setDup(false); };

  // Crate Stok diubah oleh canEdit; crate yang sudah keluar (Out) hanya oleh canEditOut (Manager / Owner / Admin)
  const canRow = (r) => (r.status === 'Out' ? canEditOut : canEdit);
  const selStok = pilih.rows.filter((r) => r.status === 'Stok');
  const selOut = pilih.rows.filter((r) => r.status === 'Out');
  const perKeluar = status === 'out';
  const apa = perKeluar ? 'tanggal keluar' : 'tanggal masuk';

  const tabel = (rows, semua) => {
    const bisa = semua.filter(canRow);
    const showActions = bisa.length > 0;
    return (
      <div className="u-table-wrap pv-table-wrap">
        <table className="stack-table u-table pv-table">
          <thead>
            <tr>
              {showActions && (
                <th className="pv-check">
                  <input type="checkbox" checked={bisa.every((r) => pilih.selected.has(r.id))} onChange={() => pilih.toggleMany(bisa)}
                    aria-label={`Pilih semua ${bisa.length} crate tanggal ini`} title={`Pilih semua ${bisa.length} crate tanggal ini`} />
                </th>
              )}
              <th>Nomor Crate</th>
              {perKeluar && <th>Tgl Masuk</th>}
              <th>Supplier</th>
              {jadi && <th>Grade</th>}
              <th>Ukuran</th>
              <th className="num">Tebal (mm)</th>
              {!jadi && <th className="num">Isi Invoice</th>}
              <th className="num">{jadi ? 'Isi (pcs)' : 'Isi Aktual'}</th>
              <th className="num">m³</th>
              <th>Status / Umur</th>
              {showActions && <th className="u-act-col">Aksi</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={pilih.selected.has(r.id) ? 'pv-row-sel' : ''}>
                {showActions && (
                  <td className="pv-check" data-label="Pilih">
                    {canRow(r) && <input type="checkbox" checked={pilih.selected.has(r.id)} onChange={() => pilih.toggle(r)} aria-label={`Pilih crate ${r.no_crate}`} />}
                  </td>
                )}
                <td data-label="Nomor Crate">
                  <b className="pv-crate">{r.no_crate}</b>
                  {r.keterangan && <div className="pv-ket" title={r.keterangan}>{r.keterangan}</div>}
                </td>
                {perKeluar && <td data-label="Tgl Masuk">{fmtTanggal(r.tgl_masuk)}</td>}
                <td data-label="Supplier">{r.nama ? <div><b>{r.nama}</b><div className="pv-ket">{r.kode}</div></div> : <span className="u-muted">-</span>}</td>
                {jadi && <td data-label="Grade"><span className="mg-pill">{r.grade}</span></td>}
                <td data-label="Ukuran">{ukuranTeks(r.ukuran)}</td>
                <td data-label="Tebal (mm)" className="num">{fmtTebal(r.tebal)}</td>
                {!jadi && <td data-label="Isi Invoice" className="num">{fmtInt(r.isi_invoice)}</td>}
                <td data-label={jadi ? 'Isi (pcs)' : 'Isi Aktual'} className="num"><b>{fmtInt(r.isi)}</b></td>
                <td data-label="m³" className="num">{fmtM3(r.kubikasi)}</td>
                <td data-label="Status / Umur">
                  <span className={`pv-status-pill ${r.status === 'Stok' ? 'stok' : 'out'}`}>{r.status}</span>
                  <span className={`pv-aging ${agingClass(r.kategori)}`} title={r.kategori}>{fmtInt(r.aging)} hari</span>
                  {r.tgl_keluar && !perKeluar && <div className="pv-ket">keluar {fmtTanggal(r.tgl_keluar)}</div>}
                </td>
                {showActions && (
                  <td data-label="Aksi" className="u-act-col">
                    {canRow(r) ? (
                      <div className="u-actions gd-day-actions">
                        {r.status === 'Out' && (
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onBatal([r])} title={`Kembalikan crate ${r.no_crate} ke stok`}>
                            <Undo2 size={14} /> Batal keluar
                          </button>
                        )}
                        <button type="button" className="btn btn-sm u-del" onClick={() => onDelete(r)} aria-label={`Hapus crate ${r.no_crate}`}>
                          <Trash2 size={14} /> Hapus
                        </button>
                      </div>
                    ) : <span className="u-muted">-</span>}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="pv-table-card">
      <div className="pv-filters">
        {!gabung && (
          <div className="chip-row pv-status" role="group" aria-label="Status crate">
            {[['stok', 'Masih di gudang (Stok)'], ['out', 'Sudah keluar (Out)'], ['semua', 'Semua']].map(([v, label]) => (
              <button key={v} type="button" className={`chip ${status === v ? 'active' : ''}`} onClick={() => setStatus(v)}>{label}</button>
            ))}
          </div>
        )}
        <div className="pv-filter-row">
          <div className="field-wrap u-search pv-search">
            <Search size={15} className="field-icon" />
            <input value={qInput} onChange={(e) => setQInput(e.target.value)} placeholder={`Cari nomor crate (mis. ${CORE_INFO[jenis].contoh}), supplier, atau keterangan`} aria-label="Cari crate" />
          </div>
          <label className="dg-date">{perKeluar ? 'Tgl keluar' : 'Tgl masuk'}
            <input type="date" className="input" value={tgl} onChange={(e) => setTgl(e.target.value)} />
          </label>
          <select className="input vc-sup" value={supplier} onChange={(e) => setSupplier(e.target.value)} aria-label="Filter supplier">
            <option value="">Semua supplier</option>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.kode} - {s.nama}</option>)}
          </select>
          {jadi ? (
            <select className="input" value={grade} onChange={(e) => setGrade(e.target.value)} aria-label="Filter grade">
              <option value="">Semua grade</option>
              {GRADE_JADI.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          ) : (
            <select className="input" value={ukuran} onChange={(e) => setUkuran(e.target.value)} aria-label="Filter ukuran">
              <option value="">Semua ukuran</option>
              {CORE_INFO[jenis].ukuran.map((u) => <option key={u} value={u}>{ukuranTeks(u)}</option>)}
            </select>
          )}
          <select className="input" value={tebal} onChange={(e) => setTebal(e.target.value)} aria-label="Filter tebal">
            <option value="">Semua tebal</option>
            {tebalList.map((t) => <option key={t} value={t}>{fmtTebal(t)} mm</option>)}
          </select>
          {saringStok && (
            <select className="input" value={kategori} onChange={(e) => setKategori(e.target.value)} aria-label="Filter umur stok">
              <option value="">Semua umur</option>
              {AGING_CATS.map((c) => <option key={c.filter} value={c.filter}>{c.key}</option>)}
            </select>
          )}
          <select className="input" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Urutkan tanggal">
            <option value="baru">Urut: tanggal terbaru</option>
            <option value="lama">Urut: tanggal terlama</option>
            <option value="input">Urut: terakhir diinput</option>
          </select>
          {filtered && <button type="button" className="btn btn-secondary btn-sm" onClick={resetFilters}><X size={14} /> Hapus filter</button>}
        </div>
        {saring.dup && (
          <div className="pv-dup-note"><AlertTriangle size={14} /> Menampilkan nomor crate yang tercatat lebih dari sekali di stok.
            <button type="button" className="link-btn" onClick={() => setDup(false)}>Tampilkan semua</button>
          </div>
        )}
      </div>

      <div className="pv-sum-line" aria-live="polite">
        <span><b>{fmtInt(total?.total || 0)}</b> crate</span>
        <span><b>{fmtInt(total?.totalPcs || 0)}</b> pcs</span>
        <span><b>{fmtM3(total?.totalM3 || 0)}</b> m³</span>
        <span className="u-muted">dikelompokkan per {apa}</span>
        {canEdit && status !== 'out' && pilih.rows.length === 0 && <span className="pv-hint"><Truck size={14} /> Untuk mengeluarkan: centang dulu nomor crate-nya.</span>}
      </div>

      <DayGroups
        hariUrl={`/api/veneer-core/${jenis}/hari`}
        rowsUrl={`/api/veneer-core/${jenis}/crates`}
        rowSort="no"
        query={query}
        reloadKey={reloadKey}
        openAll={Boolean(q)}
        unit="crate"
        editTitle={(t) => `Edit semua crate ${apa} ${t}`}
        canEditDay={(d) => (canEdit && d.stok > 0) || (canEditOut && d.n > d.stok)}
        onEditDay={(d, qs) => onEditDay({ tanggal: d.tanggal, perKeluar, disaring: Object.entries(saring).some(([f, v]) => v && f !== 'tgl'), qs })}
        onTotals={setTotal}
        summary={(d) => (
          <>
            <span><b>{fmtInt(d.n)}</b> crate</span>
            <span><b>{fmtInt(d.pcs)}</b> pcs</span>
            <span><b>{fmtM3(d.m3)}</b> m³</span>
            {status === 'semua' && d.n > d.stok && <span className="dg-out">{fmtInt(d.n - d.stok)} sudah keluar</span>}
          </>
        )}
        empty={(
          <>
            <h3>{filtered ? 'Tidak ada crate yang cocok' : status === 'stok' ? `Tidak ada ${CORE_INFO[jenis].label} di gudang` : 'Belum ada data'}</h3>
            <p>{filtered ? 'Coba kata kunci, tanggal, atau filter lain.' : 'Crate yang diinput akan tampil di sini.'}</p>
          </>
        )}
      >
        {tabel}
      </DayGroups>

      {pilih.rows.length > 0 && (
        <>
          <div className="pv-floatbar-space" />
          <div className="pv-floatbar" role="region" aria-label="Crate dipilih">
            <span><b>{fmtInt(pilih.rows.length)}</b> crate dipilih</span>
            <button type="button" className="btn btn-secondary" onClick={pilih.clear}><X size={16} /> Batal pilih</button>
            {selOut.length > 0 && (
              <button type="button" className="btn btn-secondary" onClick={() => onBatal(selOut)}><Undo2 size={16} /> Batal keluar {selOut.length} crate</button>
            )}
            {selStok.length > 0 && (
              <button type="button" className="btn btn-primary pv-floatbar-go" onClick={() => onKeluar(selStok)}><Truck size={20} /> Keluarkan {fmtInt(selStok.length)} crate</button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
