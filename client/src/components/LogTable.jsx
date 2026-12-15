import { useEffect, useState } from 'react';
import { Search, Trash2, Truck, Undo2, X } from 'lucide-react';
import { fmtTanggal } from '../lib/gudang';
import { fmtPcs, fmtVol, fmtRp, STATUS_CLASS } from '../lib/stokLog';
import { AGING_CATS, agingClass } from '../lib/plyVeneer';
import { useJenisKayu } from '../lib/logJenis';
import DayGroups, { usePilihan } from './DayGroups';

// No Induk per tanggal (halaman Input Stok Log): tombol Edit untuk satu tanggal sekaligus, tombol Keluar / Jual,
// Batal keluar, dan Hapus tetap per No Induk. Yang sudah keluar / jual dikelompokkan per tanggal keluar / jual terakhir.
export default function LogTable({ reloadKey = 0, initial = {}, canEdit = false, onEditDay, onDelete, onPindah, onBatal }) {
  const [status, setStatus] = useState(initial.status || 'stok');
  const [qInput, setQInput] = useState(initial.cari || '');
  const [q, setQ] = useState(initial.cari || '');
  const [tgl, setTgl] = useState(initial.tanggal || '');
  const [sort, setSort] = useState(initial.sort || 'baru');
  const [umur, setUmur] = useState(initial.umur || '');
  const [jenis, setJenis] = useState('');
  const { list: jenisList } = useJenisKayu();
  const [total, setTotal] = useState(null);
  const pilih = usePilihan(reloadKey);

  useEffect(() => {
    const t = setTimeout(() => setQ(qInput.trim()), 350);
    return () => clearTimeout(t);
  }, [qInput]);

  const saring = { q, tgl, umur, jenis };
  const filtered = Object.values(saring).some(Boolean);
  const query = new URLSearchParams([...Object.entries({ status, ...saring }).filter(([, v]) => v), ['sort', sort]]).toString();
  const clearFilters = () => { setQInput(''); setQ(''); setTgl(''); setUmur(''); setJenis(''); };

  const isOpen = (r) => r.sisa_pcs > 0.005 || r.sisa_vol > 0.0005;
  const hasOut = (r) => r.keluar_pcs + r.jual_pcs > 0 || !isOpen(r);
  const selOpen = pilih.rows.filter(isOpen);
  const selOut = pilih.rows.filter(hasOut);
  const perKeluar = status === 'out';
  const apa = perKeluar ? 'tanggal keluar / jual' : 'tanggal masuk';

  const tabel = (rows, semua) => (
    <div className="u-table-wrap pv-table-wrap">
      <table className="stack-table u-table pv-table lg-table">
        <thead>
          <tr>
            {canEdit && (
              <th className="pv-check">
                <input type="checkbox" checked={semua.length > 0 && semua.every((r) => pilih.selected.has(r.id))} onChange={() => pilih.toggleMany(semua)}
                  aria-label={`Pilih semua ${semua.length} No Induk tanggal ini`} title={`Pilih semua ${semua.length} No Induk tanggal ini`} />
              </th>
            )}
            <th>No Induk</th>
            <th>{perKeluar ? 'Tgl Masuk / Umur' : 'Umur'}</th>
            <th>Jenis Kayu</th>
            <th>Supplier / No Pol</th>
            <th className="num">Pcs (Btg)</th>
            <th className="num">Volume (m³)</th>
            <th className="num">Net Payment (Rp)</th>
            <th>Status</th>
            {canEdit && <th className="u-act-col">Aksi</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className={pilih.selected.has(r.id) ? 'pv-row-sel' : ''}>
              {canEdit && (
                <td className="pv-check" data-label="Pilih">
                  <input type="checkbox" checked={pilih.selected.has(r.id)} onChange={() => pilih.toggle(r)} aria-label={`Pilih No Induk ${r.no_induk}`} />
                </td>
              )}
              <td data-label="No Induk">
                <b className="pv-crate">{r.no_induk || '-'}</b>
                {r.keterangan && <div className="pv-ket" title={r.keterangan}>{r.keterangan}</div>}
              </td>
              <td data-label={perKeluar ? 'Tgl Masuk / Umur' : 'Umur'}>
                <div className="lg-cell">
                  {perKeluar && fmtTanggal(r.tgl)}
                  {r.umur !== null && r.umur !== undefined && (
                    <span className={`pv-aging ${agingClass(r.kategori)}`} title={r.status === 'Stok' || r.status === 'Sebagian' ? 'Umur sejak tgl masuk sampai hari ini' : 'Umur sejak tgl masuk sampai keluar / jual terakhir'}>{fmtPcs(r.umur)} hari</span>
                  )}
                </div>
              </td>
              <td data-label="Jenis Kayu">
                <div className="lg-cell">
                  {r.jenis_kayu ? <b>{r.jenis_kayu}</b> : <span className="u-muted">—</span>}
                  <div className="pv-ket">panjang {fmtPcs(r.panjang)} cm</div>
                </div>
              </td>
              <td data-label="Supplier / No Pol">
                {r.supplier || r.no_pol ? (<div className="lg-cell"><b>{r.supplier || '-'}</b><div className="pv-ket">{[r.no_pol, r.alamat].filter(Boolean).join(' · ')}</div></div>) : <span className="u-muted">—</span>}
              </td>
              <td data-label="Pcs" className="num">{fmtPcs(r.pcs)}</td>
              <td data-label="Volume (m³)" className="num">{fmtVol(r.volume)}</td>
              <td data-label="Net Payment" className="num">{r.rincian?.length ? fmtRp(r.harga.net) : '-'}</td>
              <td data-label="Status">
                <div className="lg-cell lg-st">
                  <span className={`lg-status ${STATUS_CLASS[r.status] || ''}`}>{r.status}</span>
                  {r.keluar_pcs > 0 && <div className="pv-ket">keluar {fmtPcs(r.keluar_pcs)} pcs{r.tgl_keluar ? <><br />{fmtTanggal(r.tgl_keluar)}</> : null}</div>}
                  {r.jual_pcs > 0 && <div className="pv-ket">jual {fmtPcs(r.jual_pcs)} pcs{r.tgl_jual ? <><br />{fmtTanggal(r.tgl_jual)}</> : null}</div>}
                  {r.status === 'Sebagian' && <div className="pv-ket">sisa {fmtPcs(r.sisa_pcs)} pcs</div>}
                </div>
              </td>
              {canEdit && (
                <td data-label="Aksi" className="u-act-col">
                  <div className="u-actions gd-day-actions">
                    {isOpen(r) && (
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => onPindah([r])} title={`Keluar / jual No Induk ${r.no_induk}`}><Truck size={14} /> Keluar / Jual</button>
                    )}
                    {hasOut(r) && (
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => onBatal([r])} title={`Kembalikan No Induk ${r.no_induk} ke stok`}><Undo2 size={14} /> Batal keluar</button>
                    )}
                    <button type="button" className="btn btn-sm u-del" onClick={() => onDelete(r)} aria-label={`Hapus No Induk ${r.no_induk}`}><Trash2 size={14} /> Hapus</button>
                  </div>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="pv-table-card">
      <div className="pv-filters">
        <div className="chip-row pv-status" role="group" aria-label="Status No Induk">
          {[['stok', 'Belum keluar (Stok)'], ['out', 'Sudah keluar / jual'], ['semua', 'Semua']].map(([v, label]) => (
            <button key={v} type="button" className={`chip ${status === v ? 'active' : ''}`} onClick={() => setStatus(v)}>{label}</button>
          ))}
        </div>
        <div className="pv-filter-row">
          <div className="field-wrap u-search pv-search">
            <Search size={15} className="field-icon" />
            <input value={qInput} onChange={(e) => setQInput(e.target.value)} placeholder="Cari No Induk / supplier / jenis kayu / keterangan (beberapa nomor: pisahkan spasi)" aria-label="Cari No Induk" />
          </div>
          <label className="dg-date">{perKeluar ? 'Tgl keluar / jual' : 'Tgl masuk'}
            <input type="date" className="input" value={tgl} onChange={(e) => setTgl(e.target.value)} />
          </label>
          <select className="input" value={jenis} onChange={(e) => setJenis(e.target.value)} aria-label="Jenis kayu">
            <option value="">Semua jenis kayu</option>
            {jenisList.map((j) => <option key={j.id} value={j.nama}>{j.nama}</option>)}
            <option value="Kosong">Jenis kayu belum diisi</option>
          </select>
          <select className="input" value={umur} onChange={(e) => setUmur(e.target.value)} aria-label="Umur sejak tgl masuk">
            <option value="">Semua umur</option>
            {AGING_CATS.map((c) => <option key={c.filter} value={c.filter}>Umur {c.key.toLowerCase()}</option>)}
            <option value="60+">Umur lebih dari 60 hari</option>
          </select>
          <select className="input" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Urutkan tanggal">
            <option value="baru">Urut: tanggal terbaru</option>
            <option value="lama">Urut: tanggal terlama</option>
            <option value="input">Urut: terakhir diinput</option>
          </select>
          {filtered && <button type="button" className="btn btn-secondary btn-sm" onClick={clearFilters}><X size={14} /> Hapus filter</button>}
        </div>
      </div>

      <div className="pv-sum-line" aria-live="polite">
        <span><b>{fmtPcs(total?.total || 0)}</b> No Induk</span>
        <span><b>{fmtPcs(total?.totalPcs || 0)}</b> pcs</span>
        <span><b>{fmtVol(total?.totalVolume || 0)}</b> m³</span>
        {status !== 'out' && <span className="u-muted">sisa stok <b>{fmtPcs(total?.sisaPcs || 0)}</b> pcs · <b>{fmtVol(total?.sisaVol || 0)}</b> m³</span>}
        <span className="u-muted">dikelompokkan per {apa}</span>
      </div>

      {canEdit && pilih.rows.length > 0 && (
        <div className="pv-selbar" role="region" aria-label="No Induk dipilih">
          <b>{fmtPcs(pilih.rows.length)} No Induk dipilih</b>
          {selOpen.length > 0 && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => onPindah(selOpen)}><Truck size={14} /> Keluar / Jual {selOpen.length} No Induk</button>
          )}
          {selOut.length > 0 && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onBatal(selOut)}><Undo2 size={14} /> Batal keluar {selOut.length} No Induk</button>
          )}
          <button type="button" className="btn btn-secondary btn-sm" onClick={pilih.clear}><X size={14} /> Batal pilih</button>
        </div>
      )}

      <DayGroups
        hariUrl="/api/log/hari"
        rowsUrl="/api/log/masuk"
        rowSort="input"
        query={query}
        reloadKey={reloadKey}
        openAll={Boolean(q)}
        unit="No Induk"
        editTitle={(t) => `Edit semua No Induk ${apa} ${t}`}
        canEditDay={() => canEdit}
        onEditDay={(d, qs) => onEditDay({ tanggal: d.tanggal, perKeluar, disaring: Boolean(q || umur || jenis), qs })}
        onTotals={setTotal}
        summary={(d) => (
          <>
            <span><b>{fmtPcs(d.n)}</b> No Induk</span>
            <span><b>{fmtPcs(d.pcs)}</b> pcs</span>
            <span><b>{fmtVol(d.volume)}</b> m³</span>
            {status === 'semua' && d.n > d.stok && <span className="dg-out">{fmtPcs(d.n - d.stok)} sudah keluar</span>}
          </>
        )}
        empty={(
          <>
            <h3>{filtered ? 'Tidak ada No Induk yang cocok' : status === 'stok' ? 'Semua No Induk sudah keluar' : 'Belum ada data'}</h3>
            <p>{filtered ? 'Coba kata kunci, tanggal, atau filter lain.' : 'No Induk yang diinput akan tampil di sini.'}</p>
          </>
        )}
      >
        {tabel}
      </DayGroups>
    </div>
  );
}
