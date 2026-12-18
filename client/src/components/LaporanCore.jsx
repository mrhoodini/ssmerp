import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Contact, Pencil, Table2 } from 'lucide-react';
import { apiJson } from '../lib/api';
import { fmtTanggal } from '../lib/gudang';
import { agingClass, fmtInt, fmtM3, fmtTebal } from '../lib/plyVeneer';
import { ukuranTeks } from '../lib/veneerCore';
import CoreDays from './CoreDays';
import MutasiStok from './MutasiStok';

const GERAK = [['awal', 'Stok Awal'], ['masuk', 'Penerimaan'], ['keluar', 'Pengeluaran'], ['akhir', 'Stok Akhir']];

// Stok awal, penerimaan, pengeluaran & stok akhir: satu tabel, dikelompokkan per jenis dengan total tiap jenis
function TabelMutasi({ judul, kolom, parts, barisOf, kiriOf, total }) {
  const angka = (v, k, label) => [
    <td key={`${k}c`} className="num vc-batas" data-label={`${label} (crate)`}>{fmtInt(v[k].crate)}</td>,
    <td key={`${k}p`} className="num" data-label={`${label} (pcs)`}>{fmtInt(v[k].pcs)}</td>,
    <td key={`${k}m`} className="num" data-label={`${label} (m³)`}>{fmtM3(v[k].m3)}</td>,
  ];
  return (
    <div className="content-card card-pad">
      <div className="pv-rekap-head">{judul}</div>
      <div className="u-table-wrap">
        <table className="u-table pv-rekap vc-mutasi">
          <thead>
            <tr>{kolom.map((k) => <th key={k} rowSpan={2}>{k}</th>)}{GERAK.map(([k, l]) => <th key={k} colSpan={3} className={`vc-batas vc-${k}`}>{l}</th>)}</tr>
            <tr>{GERAK.flatMap(([k]) => [<th key={`${k}c`} className={`num vc-batas vc-${k}`}>Crate</th>, <th key={`${k}p`} className={`num vc-${k}`}>Pcs</th>, <th key={`${k}m`} className={`num vc-${k}`}>m³</th>])}</tr>
          </thead>
          <tbody>
            {parts.flatMap((p) => [
              ...barisOf(p).map((b) => {
                const kiri = kiriOf(p, b);
                return (
                  <tr key={`${p.jenis}-${kiri.join('|')}`}>
                    {kiri.map((v, i) => <td key={kolom[i]} data-label={kolom[i]}>{i === 1 ? <b>{v}</b> : v}</td>)}
                    {GERAK.flatMap(([k, l]) => angka(b, k, l))}
                  </tr>
                );
              }),
              <tr key={p.jenis} className="vc-subtotal"><td colSpan={kolom.length} data-label="">Total {p.label}</td>{GERAK.flatMap(([k, l]) => angka(p.mutasi, k, l))}</tr>,
            ])}
          </tbody>
          <tfoot><tr><td colSpan={kolom.length}>TOTAL VENEER CORE</td>{GERAK.flatMap(([k, l]) => angka(total, k, l))}</tr></tfoot>
        </table>
      </div>
    </div>
  );
}

function Ringkasan({ data }) {
  const { parts } = data;
  const hari = (v) => (v === null ? '-' : `${fmtInt(v)} hari`);
  return (
    <div className="vc-laporan">
      <MutasiStok m={data.mutasi} />
      <TabelMutasi judul="Stok awal & stok akhir per ukuran" kolom={['Jenis', 'Ukuran', 'Tebal (mm)', 'Grade']} parts={parts} total={data.mutasi}
        barisOf={(p) => p.perUkuran} kiriOf={(p, b) => [p.label, ukuranTeks(b.ukuran), fmtTebal(b.tebal), b.grade || '-']} />
      <TabelMutasi judul="Stok awal & stok akhir per supplier" kolom={['Kode', 'Nama Supplier', 'Ukuran', 'Tebal (mm)']} parts={parts} total={data.mutasi}
        barisOf={(p) => p.perSupplier} kiriOf={(p, b) => [b.kode || '-', b.nama, ukuranTeks(b.ukuran), fmtTebal(b.tebal)]} />
      <div className="content-card card-pad">
        <div className="pv-rekap-head">Aging stok aktif</div>
        <div className="u-table-wrap">
          <table className="stack-table u-table pv-rekap">
            <thead><tr><th>Kategori Aging</th>{parts.flatMap((p) => [<th key={p.jenis} className="num vc-batas">{p.label} (crate)</th>, <th key={`${p.jenis}p`} className="num">Pcs</th>, <th key={`${p.jenis}m`} className="num">m³</th>])}</tr></thead>
            <tbody>
              {parts[0].summary.perAging.map((a, i) => (
                <tr key={a.kategori}>
                  <td data-label="Kategori Aging"><span className={`pv-aging ${agingClass(a.kategori)}`}>{a.kategori}</span></td>
                  {parts.flatMap((p) => {
                    const v = p.summary.perAging[i];
                    return [
                      <td key={p.jenis} className="num vc-batas" data-label={`${p.label} (crate)`}>{fmtInt(v.crate)}</td>,
                      <td key={`${p.jenis}p`} className="num" data-label={`${p.label} (pcs)`}>{fmtInt(v.pcs)}</td>,
                      <td key={`${p.jenis}m`} className="num" data-label={`${p.label} (m³)`}>{fmtM3(v.m3)}</td>,
                    ];
                  })}
                </tr>
              ))}
              <tr><td data-label="">Rata-rata umur</td>{parts.map((p) => <td key={p.jenis} colSpan={3} className="num vc-batas" data-label={p.label}><b>{hari(p.summary.rataUmur)}</b></td>)}</tr>
              <tr><td data-label="">Umur tertua</td>{parts.map((p) => <td key={p.jenis} colSpan={3} className="num vc-batas" data-label={p.label}><b>{hari(p.summary.umurTertua)}</b></td>)}</tr>
              <tr>
                <td data-label="">Nomor crate dobel di stok</td>
                {parts.map((p) => (
                  <td key={p.jenis} colSpan={3} className="num vc-batas" data-label={p.label}>
                    {p.summary.duplikat.length ? <span className="pv-dup">{p.summary.duplikat.slice(0, 4).map((d) => `${d.no} (${d.jumlah}×)`).join(', ')}{p.summary.duplikat.length > 4 ? '…' : ''}</span> : <span className="pv-ok">Tidak ada</span>}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// Data Stok per jenis: daftar crate per tanggal, hanya melihat
function DataStok({ data, bisaBuka }) {
  const [jenis, setJenis] = useState('basah');
  const [meta, setMeta] = useState({});
  useEffect(() => {
    if (meta[jenis]) return;
    apiJson(`/api/veneer-core/${jenis}/meta`).then((m) => setMeta((p) => ({ ...p, [jenis]: m }))).catch(() => {});
  }, [jenis, meta]);
  return (
    <div className="content-card card-pad">
      <div className="card-title" style={{ marginBottom: 10 }}>
        <Table2 size={18} /> Data Stok Veneer Core
        {bisaBuka && <Link to="/stok-veneer-core" className="btn btn-secondary btn-sm pv-title-btn"><Pencil size={14} /> Buka Input Stok Veneer Core</Link>}
      </div>
      <div className="gd-seg vc-tabs" role="tablist" aria-label="Jenis core">
        {data.parts.map((p) => <button key={p.jenis} type="button" role="tab" aria-selected={jenis === p.jenis} className={jenis === p.jenis ? 'on' : ''} onClick={() => setJenis(p.jenis)}>{p.label}</button>)}
      </div>
      {data.asOf !== data.today && <p className="pv-asof-note"><CalendarDays size={14} /> Tabel ini selalu menampilkan kondisi <b>hari ini</b>. Export Excel memakai posisi per {fmtTanggal(data.asOf)}.</p>}
      {meta[jenis]
        ? <CoreDays key={jenis} gabung jenis={jenis} suppliers={meta[jenis].suppliers} tebalList={meta[jenis].tebalList} />
        : <div className="u-skel"><div className="skeleton" style={{ height: 120 }} /></div>}
    </div>
  );
}

function DaftarSupplier({ data, bisaBuka }) {
  return (
    <div className="content-card card-pad">
      <div className="card-title" style={{ marginBottom: 10 }}>
        <Contact size={18} /> Daftar Supplier Veneer Core
        {bisaBuka && <Link to="/stok-veneer-core" className="btn btn-secondary btn-sm pv-title-btn"><Pencil size={14} /> Kelola di Input Stok Veneer Core</Link>}
      </div>
      <div className="u-table-wrap">
        <table className="stack-table u-table pv-rekap pv-grade-table">
          <thead><tr><th>Kode</th><th>Nama Supplier</th><th>Ukuran</th><th>Jenis</th></tr></thead>
          <tbody>
            {data.parts.flatMap((p) => p.suppliers.map((s) => (
              <tr key={s.id}><td data-label="Kode"><b>{s.kode}</b></td><td data-label="Nama Supplier">{s.nama}</td><td data-label="Ukuran">{ukuranTeks(s.ukuran)}</td><td data-label="Jenis">{p.label}</td></tr>
            )))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// Bagian Veneer Core di Laporan Stok Ply & Veneer (data dari /api/veneer-core/laporan)
export default function LaporanCore({ data, section, bisaBuka }) {
  if (section === 'data') return <DataStok data={data} bisaBuka={bisaBuka} />;
  if (section === 'grade') return <DaftarSupplier data={data} bisaBuka={bisaBuka} />;
  return <Ringkasan data={data} />;
}
