import { useEffect, useMemo, useRef, useState } from 'react';
import ExportButtons from './ExportButtons';

const lastDayOf = (y, m) => new Date(y, m, 0).getDate(); // m = 1-12
import { ChevronLeft, ChevronRight, AlertCircle } from 'lucide-react';

const API_BASE =
  import.meta.env.VITE_API_URL || `http://${window.location.hostname}:5000`;

const BULAN = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];
const BULAN_PENDEK = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

// ---------------------------------------------------------------------------
// Definisi baris laporan
//   sum   : dijumlahkan (akumulasi = total)
//   ratio : rasio dua baris (akumulasi = total num / total den, BUKAN jumlah persen)
//   stock : stok WIP (snapshot akhir hari, 1x per hari tanpa shift) -> akumulasi = nilai terakhir, tidak dijumlah
// ---------------------------------------------------------------------------
const PRODUKSI_ROWS = [
  { id: 'rotary', label: 'Input Rotary (M³)', src: 'p', key: 'inputRotaryM3', kind: 'sum', dec: 3 },
  { id: 'reeling', label: 'Reeling (M³)', src: 'p', key: 'reelingM3', kind: 'sum', dec: 3 },
  { id: 'spindless', label: 'Spindless (M³)', src: 'p', key: 'spindlessM3', kind: 'sum', dec: 3 },
  { id: 'packingFb', label: 'Packing F/B (M³)', src: 'p', key: 'packingFbM3', kind: 'sum', dec: 3 },
  { id: 'rendReeling', label: 'Rend. Reeling (%)', kind: 'ratio', num: 'reeling', den: 'rotary', dec: 2 },
  { id: 'rendRoundUp', label: 'Rend. Round Up (%)', kind: 'ratio', num: 'spindless', den: 'rotary', dec: 2 },
  { id: 'rendVeneer', label: 'Rend. Jadi Veneer (%)', kind: 'ratio', num: 'packingFb', den: 'rotary', dec: 2 },
  { id: 'lem', label: 'Total Lem (Kg)', src: 'p', key: 'totalLemKg', kind: 'sum', dec: 2 },
  { id: 'gs', label: 'GS (M³)', src: 'p', key: 'gsM3', kind: 'sum', dec: 3 },
  { id: 'stbjPcs', label: 'STBJ (Pcs)', src: 'p', key: 'totalStbjPcs', kind: 'sum', dec: 0 },
  { id: 'stbjM3', label: 'STBJ (M³)', src: 'p', key: 'totalStbjM3', kind: 'sum', dec: 3, bold: true },
];

const WIP_ROWS = [
  { id: 'wipFb', label: 'Stok WIP F/B (M³)', src: 'w', key: 'fbM3', kind: 'stock', dec: 3 },
  { id: 'wipCore', label: 'Stok WIP Core (M³)', src: 'w', key: 'coreM3', kind: 'stock', dec: 3 },
  { id: 'wipPly', label: 'Stok WIP Plywood (M³)', src: 'w', key: 'plywoodM3', kind: 'stock', dec: 3 },
  { id: 'wipTotal', label: 'Total Stok WIP (M³)', src: 'w', key: 'totalM3', kind: 'stock', dec: 3, bold: true },
];


// ---------------------------------------------------------------------------
// Helper
// ---------------------------------------------------------------------------
function pad2(n) {
  return String(n).padStart(2, '0');
}

function ymd(y, m, d) {
  return `${y}-${pad2(m)}-${pad2(d)}`; // m: 1-12
}

function daysInMonth(y, m) {
  return new Date(y, m, 0).getDate(); // m: 1-12
}

function fmt(val, dec) {
  return Number(val).toLocaleString('id-ID', {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec,
  });
}

function getToken() {
  try {
    return JSON.parse(localStorage.getItem('ssmerp_user') || 'null')?.token || null;
  } catch {
    return null;
  }
}

async function fetchRekap(from, to) {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/laporan/rekap?from=${from}&to=${to}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error('fail');
  return res.json();
}

// Produksi punya data "nyata" kalau ada angka produksi (bukan record kosong)
function produksiHasOutput(r) {
  return (
    r.inputRotaryM3 > 0 || r.reelingM3 > 0 || r.spindlessM3 > 0 || r.packingFbM3 > 0 ||
    r.totalLemKg > 0 || r.gsM3 > 0 || r.totalStbjPcs > 0 || r.totalStbjM3 > 0
  );
}

/**
 * Satu "bucket" = kumpulan record (produksi/WIP) dalam satu sel (1 shift, 1 hari, atau 1 bulan).
 * Mengembalikan nilai semua baris untuk bucket tersebut.
 *   p: array record produksi, w: array record WIP (berurutan tanggal, shift)
 * Return: { [rowId]: number | null }  (null = belum ada data)
 */
function computeBucket(p, w) {
  const out = {};
  PRODUKSI_ROWS.filter((r) => r.kind === 'sum').forEach((r) => {
    out[r.id] = p.length ? p.reduce((s, rec) => s + (rec[r.key] || 0), 0) : null;
  });
  PRODUKSI_ROWS.filter((r) => r.kind === 'ratio').forEach((r) => {
    const den = out[r.den];
    out[r.id] = p.length && den > 0 ? (out[r.num] / den) * 100 : p.length ? 0 : null;
  });
  // Stok WIP = snapshot -> ambil record terakhir di bucket
  const lastW = w.length ? w[w.length - 1] : null;
  WIP_ROWS.forEach((r) => {
    out[r.id] = lastW ? lastW[r.key] || 0 : null;
  });
  return out;
}

// ---------------------------------------------------------------------------
// Style
// ---------------------------------------------------------------------------
const cardTitle = {
  fontSize: '15px',
  fontWeight: '700',
  marginBottom: '12px',
  paddingBottom: '8px',
  borderBottom: '1px solid var(--bd, #e5e7eb)',
  color: 'var(--tx-ink, #11251b)',
};
const navBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  padding: '7px 9px',
  borderRadius: '8px',
  border: '1px solid var(--bd-strong, #d1d5db)',
  background: 'var(--surface, white)',
  cursor: 'pointer',
};
const selectStyle = {
  padding: '7px 10px',
  border: '1px solid var(--bd-strong, #d1d5db)',
  borderRadius: '8px',
  fontSize: '13px',
  background: 'var(--surface, white)',
};
const stickyLabel = {
  position: 'sticky',
  left: 0,
  zIndex: 2,
  background: 'var(--surface, white)',
  minWidth: '190px',
  maxWidth: '190px',
  textAlign: 'left',
  padding: '6px 10px',
  whiteSpace: 'nowrap',
  borderRight: '2px solid var(--bd-strong, #d1d5db)',
};
const cellBase = {
  padding: '5px 8px',
  textAlign: 'right',
  fontVariantNumeric: 'tabular-nums',
  whiteSpace: 'nowrap',
  borderRight: '1px solid var(--bd-soft, #f1f5f9)',
};
const headCell = {
  padding: '6px 8px',
  fontSize: '11px',
  fontWeight: '700',
  textAlign: 'center',
  color: 'var(--tx-2, #374151)',
  background: 'var(--bg-mute, #f3f4f6)',
  borderRight: '1px solid var(--bd, #e5e7eb)',
  whiteSpace: 'nowrap',
};
const akumBg = 'var(--brand-50, #ecf7f0)';

function SectionRow({ label, colSpan }) {
  return (
    <tr>
      <td
        colSpan={colSpan}
        style={{
          position: 'sticky',
          left: 0,
          background: 'var(--bg-track, #e5efe9)',
          padding: '5px 10px',
          fontSize: '11px',
          fontWeight: '800',
          letterSpacing: '0.04em',
          textTransform: 'uppercase',
          color: 'var(--tx-brand-ink, #14532d)',
        }}
      >
        {label}
      </td>
    </tr>
  );
}

function Notice({ error, onRetry }) {
  return (
    <div
      style={{
        display: 'flex', alignItems: 'center', gap: '8px', padding: '12px 14px', borderRadius: '8px',
        marginBottom: '16px', fontSize: '13px', background: 'var(--bg-red, #fee2e2)', color: 'var(--tx-red, #b91c1c)',
      }}
    >
      <AlertCircle size={16} />
      <span style={{ flex: 1 }}>{error}</span>
      <button type="button" onClick={onRetry} style={{ ...navBtn, fontSize: '12px' }}>
        Coba lagi
      </button>
    </div>
  );
}

function KpiStrip({ items }) {
  return (
    <div className="stats-grid" style={{ marginBottom: '18px' }}>
      {items.map((it) => (
        <div key={it.title} className="stat-card">
          <div className="stat-title">{it.title}</div>
          <div className="stat-value">{it.value}</div>
          <div className="stat-sub">{it.sub}</div>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// REKAP BULANAN
// ---------------------------------------------------------------------------
export function RekapBulanan() {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1); // 1-12
  const [mode, setMode] = useState('shift'); // 'shift' | 'hari'
  const [data, setData] = useState({ produksi: [], wip: [] });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const tableRef = useRef(null);

  const nDays = daysInMonth(year, month);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const d = await fetchRekap(ymd(year, month, 1), ymd(year, month, nDays));
      setData({ produksi: d.produksi || [], wip: d.wip || [] });
    } catch {
      setData({ produksi: [], wip: [] });
      setError('Gagal memuat rekap dari server. Pastikan backend berjalan.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [year, month]);

  const shiftMonth = (delta) => {
    let m = month + delta;
    let y = year;
    if (m < 1) { m = 12; y -= 1; }
    if (m > 12) { m = 1; y += 1; }
    setMonth(m);
    setYear(y);
  };

  // Susun: byDay[d] = { A: {p}, B: {p}, w } — produksi per shift, Stok WIP 1 data per hari (tanpa shift)
  const model = useMemo(() => {
    const byDay = {};
    for (let d = 1; d <= nDays; d += 1) byDay[d] = { 'SHIFT A': { p: [] }, 'SHIFT B': { p: [] }, w: [] };
    data.produksi.forEach((r) => {
      const d = Number(r.tanggal.slice(8, 10));
      if (byDay[d]?.[r.shift]) byDay[d][r.shift].p.push(r);
    });
    data.wip.forEach((r) => {
      const d = Number(r.tanggal.slice(8, 10));
      if (byDay[d]) byDay[d].w.push(r);
    });

    const days = [];
    for (let d = 1; d <= nDays; d += 1) {
      const a = byDay[d]['SHIFT A'];
      const b = byDay[d]['SHIFT B'];
      const dow = new Date(year, month - 1, d).getDay();
      const allP = [...a.p, ...b.p];
      days.push({
        d,
        isSunday: dow === 0,
        a: computeBucket(a.p, []),
        b: computeBucket(b.p, []),
        day: computeBucket(allP, byDay[d].w), // WIP: satu data per hari
        hasWork: allP.some(produksiHasOutput),
      });
    }

    const monthBucket = computeBucket(data.produksi, data.wip);
    const hariKerja = days.filter((x) => x.hasWork).length;
    return { days, monthBucket, hariKerja };
  }, [data, nDays, year, month]);

  const colSpanTotal = 1 + (mode === 'shift' ? nDays * 2 : nDays) + 1;

  const renderRows = (rows) =>
    rows.map((r) => {
      const akum = model.monthBucket[r.id];
      const cell = (v, extra = {}, colSpan = 1) => (
        <td colSpan={colSpan} style={{ ...cellBase, fontWeight: r.bold ? 700 : 400, color: v === null ? 'var(--tx-off, #d1d5db)' : 'var(--tx-ink, #111827)', ...extra }}>
          {v === null ? '' : fmt(v, r.dec)}
        </td>
      );
      return (
        <tr key={r.id} style={{ borderBottom: '1px solid var(--bd-soft, #f1f5f9)' }}>
          <td style={{ ...stickyLabel, fontWeight: r.bold ? 700 : 500, fontSize: '12.5px' }}>{r.label}</td>
          {model.days.map((x) =>
            mode === 'shift' && r.kind === 'stock' ? (
              // Stok WIP per hari (tanpa shift): satu nilai, sel melintasi kolom A + B
              <FragmentCells key={x.d}>
                {cell(x.day[r.id], { background: x.isSunday ? 'var(--bg-soft, #fafafa)' : undefined, textAlign: 'center' }, 2)}
              </FragmentCells>
            ) : mode === 'shift' ? (
              <FragmentCells key={x.d}>
                {cell(x.a[r.id], { background: x.isSunday ? 'var(--bg-soft, #fafafa)' : undefined })}
                {cell(x.b[r.id], { background: x.isSunday ? 'var(--bg-soft, #fafafa)' : undefined })}
              </FragmentCells>
            ) : (
              <FragmentCells key={x.d}>{cell(x.day[r.id], { background: x.isSunday ? 'var(--bg-soft, #fafafa)' : undefined })}</FragmentCells>
            )
          )}
          <td
            style={{
              ...cellBase, background: akumBg, fontWeight: 700, position: 'sticky', right: 0,
              borderLeft: '2px solid var(--bd-brand, #86cfa0)', minWidth: '110px',
            }}
          >
            {akum === null ? '' : fmt(akum, r.dec)}
          </td>
        </tr>
      );
    });

  const m = model.monthBucket;
  const hasData = data.produksi.length > 0 || data.wip.length > 0;

  return (
    <>
      <div className="content-card" style={{ marginBottom: '18px' }}>
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" aria-label="Bulan sebelumnya" onClick={() => shiftMonth(-1)} style={navBtn}>
              <ChevronLeft size={16} />
            </button>
            <select value={month} onChange={(e) => setMonth(Number(e.target.value))} style={selectStyle}>
              {BULAN.map((b, i) => (
                <option key={b} value={i + 1}>{b}</option>
              ))}
            </select>
            <input
              type="number"
              value={year}
              min="2000"
              max="2100"
              onChange={(e) => setYear(Number(e.target.value) || year)}
              style={{ ...selectStyle, width: '90px' }}
            />
            <button type="button" aria-label="Bulan berikutnya" onClick={() => shiftMonth(1)} style={navBtn}>
              <ChevronRight size={16} />
            </button>
          </div>

          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ display: 'inline-flex', border: '1px solid var(--bd-strong, #d1d5db)', borderRadius: '8px', overflow: 'hidden' }}>
              {[
                { id: 'shift', label: 'Per Shift (A / B)' },
                { id: 'hari', label: 'Total per Hari' },
              ].map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => setMode(o.id)}
                  style={{
                    padding: '7px 12px', fontSize: '12.5px', fontWeight: 600, border: 'none', cursor: 'pointer',
                    background: mode === o.id ? 'var(--brand-600, #178a43)' : 'var(--surface, white)', color: mode === o.id ? 'var(--on-brand, white)' : 'var(--tx-2, #374151)',
                  }}
                >
                  {o.label}
                </button>
              ))}
            </div>
            <ExportButtons
              disabled={!(data.produksi.length || data.wip.length)}
              excelParams={{ type: 'bulanan', month: `${year}-${pad2(month)}` }}
              excelLabel="Excel Rekap"
              detailParams={{
                from: `${year}-${pad2(month)}-01`,
                to: `${year}-${pad2(month)}-${pad2(lastDayOf(year, month))}`,
                shift: 'ALL',
                scope: 'semua',
              }}
              getTable={() => tableRef.current}
              printOptions={{
                title: `Rekap Produksi Bulanan — ${BULAN[month - 1]} ${year}`,
                subtitle: mode === 'shift' ? 'Per hari, per shift (A / B)' : 'Total per hari (Shift A + B)',
                extra: `Hari Kerja: ${model.hariKerja}  |  Hari Kalender: ${nDays}`,
                fontPx: mode === 'shift' ? 6 : 8,
              }}
            />
          </div>
        </div>
      </div>

      {error && <Notice error={error} onRetry={load} />}

      <KpiStrip
        items={[
          { title: 'Hari Kerja', value: `${model.hariKerja} hari`, sub: `dari ${nDays} hari kalender` },
          { title: 'Akumulasi Input Rotary (M³)', value: fmt(m.rotary ?? 0, 3), sub: `Rend. jadi veneer ${fmt(m.rendVeneer ?? 0, 2)}%` },
          { title: 'Akumulasi STBJ (M³)', value: fmt(m.stbjM3 ?? 0, 3), sub: `${fmt(m.stbjPcs ?? 0, 0)} Pcs` },
          { title: 'Stok WIP Akhir Bulan (M³)', value: fmt(m.wipTotal ?? 0, 3), sub: 'Nilai terakhir, bukan jumlah' },
        ]}
      />

      <div className="content-card">
        <div style={cardTitle}>
          Rekap Produksi Bulanan — {BULAN[month - 1]} {year}
          <span style={{ marginLeft: '12px', fontSize: '12px', fontWeight: 600, color: 'var(--tx-brand, #178a43)' }}>
            Hari Kerja: {model.hariKerja}
          </span>
        </div>

        {!hasData && !loading ? (
          <div className="empty-state">
            <h3>Belum ada data di bulan ini</h3>
            <p>Pilih bulan lain atau input data produksi / WIP terlebih dahulu.</p>
          </div>
        ) : (
          <>
            <div style={{ overflow: 'auto', maxHeight: 'calc(100vh - 360px)', border: '1px solid var(--bd, #e5e7eb)', borderRadius: '8px' }}>
              <table ref={tableRef} style={{ borderCollapse: 'separate', borderSpacing: 0, fontSize: '12px', minWidth: '100%' }}>
                <thead style={{ position: 'sticky', top: 0, zIndex: 3 }}>
                  <tr>
                    <th rowSpan={mode === 'shift' ? 2 : 1} style={{ ...headCell, ...stickyLabel, background: 'var(--bg-mute, #f3f4f6)', textAlign: 'left', zIndex: 4 }}>
                      Uraian
                    </th>
                    {model.days.map((x) => (
                      <th
                        key={x.d}
                        colSpan={mode === 'shift' ? 2 : 1}
                        style={{ ...headCell, color: x.isSunday ? 'var(--tx-red, #b91c1c)' : 'var(--tx-2, #374151)' }}
                      >
                        {x.d}
                      </th>
                    ))}
                    <th
                      rowSpan={mode === 'shift' ? 2 : 1}
                      style={{ ...headCell, background: 'var(--bg-brand, #d6efe0)', color: 'var(--tx-brand-ink, #14532d)', position: 'sticky', right: 0, borderLeft: '2px solid var(--bd-brand, #86cfa0)' }}
                    >
                      AKUMULASI
                    </th>
                  </tr>
                  {mode === 'shift' && (
                    <tr>
                      {model.days.map((x) => (
                        <FragmentCells key={x.d}>
                          <th style={{ ...headCell, fontWeight: 600, background: 'var(--bg-soft, #f9fafb)' }}>A</th>
                          <th style={{ ...headCell, fontWeight: 600, background: 'var(--bg-amber-soft, #fffbeb)' }}>B</th>
                        </FragmentCells>
                      ))}
                    </tr>
                  )}
                </thead>
                <tbody>
                  <SectionRow label="Produksi" colSpan={colSpanTotal} />
                  {renderRows(PRODUKSI_ROWS)}
                  <SectionRow label="Stok WIP akhir hari (1x per hari, tanpa shift — akumulasi = nilai terakhir)" colSpan={colSpanTotal} />
                  {renderRows(WIP_ROWS)}
                </tbody>
              </table>
            </div>
            <p style={{ marginTop: '10px', fontSize: '12px', color: 'var(--tx-mute, #6b7280)' }}>
              Kolom merah = hari Minggu. Rendemen pada kolom AKUMULASI dihitung dari total pembilang ÷ total Input Rotary
              (bukan penjumlahan persen). Hari Kerja = jumlah tanggal yang punya data produksi.
            </p>
          </>
        )}
      </div>
    </>
  );
}

// Fragment ringan agar key bisa dipakai di dalam <tr>
function FragmentCells({ children }) {
  return <>{children}</>;
}

// ---------------------------------------------------------------------------
// REKAP TAHUNAN (perbandingan per bulan)
// ---------------------------------------------------------------------------
export function RekapTahunan() {
  const [year, setYear] = useState(new Date().getFullYear());
  const [valueMode, setValueMode] = useState('total'); // 'total' | 'perHari'
  const [showDelta, setShowDelta] = useState(true);
  const [data, setData] = useState({ produksi: [], wip: [] });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const tableRef = useRef(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const d = await fetchRekap(ymd(year, 1, 1), ymd(year, 12, 31));
      setData({ produksi: d.produksi || [], wip: d.wip || [] });
    } catch {
      setData({ produksi: [], wip: [] });
      setError('Gagal memuat rekap tahunan dari server. Pastikan backend berjalan.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [year]);

  const model = useMemo(() => {
    const months = Array.from({ length: 12 }, () => ({ p: [], w: [] }));
    data.produksi.forEach((r) => months[Number(r.tanggal.slice(5, 7)) - 1].p.push(r));
    data.wip.forEach((r) => months[Number(r.tanggal.slice(5, 7)) - 1].w.push(r));

    const cols = months.map((mo) => {
      const hariKerja = new Set(mo.p.filter(produksiHasOutput).map((r) => r.tanggal)).size;
      return { bucket: computeBucket(mo.p, mo.w), hariKerja, has: mo.p.length > 0 || mo.w.length > 0 };
    });
    const yearBucket = computeBucket(data.produksi, data.wip);
    const yearHariKerja = cols.reduce((s, c) => s + c.hariKerja, 0);
    return { cols, yearBucket, yearHariKerja };
  }, [data]);

  // Nilai yang ditampilkan (total bulan, atau rata-rata per hari kerja untuk baris 'sum')
  const shown = (row, bucket, hariKerja) => {
    const v = bucket[row.id];
    if (v === null || v === undefined) return null;
    if (valueMode === 'perHari' && row.kind === 'sum') return hariKerja > 0 ? v / hariKerja : null;
    return v;
  };

  const renderDelta = (row, idx) => {
    if (!showDelta || idx === 0 || row.kind === 'ratio') return null;
    const cur = shown(row, model.cols[idx].bucket, model.cols[idx].hariKerja);
    const prev = shown(row, model.cols[idx - 1].bucket, model.cols[idx - 1].hariKerja);
    if (cur === null || prev === null || prev === 0) return null;
    const pct = ((cur - prev) / Math.abs(prev)) * 100;
    const up = pct >= 0;
    return (
      <div style={{ fontSize: '10.5px', fontWeight: 600, color: up ? 'var(--tx-green, #15803d)' : 'var(--tx-red, #b91c1c)' }}>
        {up ? '▲' : '▼'} {fmt(Math.abs(pct), 1)}%
      </div>
    );
  };

  const renderRows = (rows) =>
    rows.map((r) => {
      const yearV = shown(r, model.yearBucket, model.yearHariKerja);
      const perHariRow = valueMode === 'perHari' && r.kind === 'sum';
      return (
        <tr key={r.id} style={{ borderBottom: '1px solid var(--bd-soft, #f1f5f9)' }}>
          <td style={{ ...stickyLabel, fontWeight: r.bold ? 700 : 500, fontSize: '12.5px' }}>
            {r.label}
            {perHariRow && <span style={{ color: 'var(--tx-faint, #9ca3af)', fontWeight: 500 }}> / hari kerja</span>}
          </td>
          {model.cols.map((c, i) => {
            const v = shown(r, c.bucket, c.hariKerja);
            return (
              <td key={BULAN_PENDEK[i]} style={{ ...cellBase, fontWeight: r.bold ? 700 : 400, color: v === null ? 'var(--tx-off, #d1d5db)' : 'var(--tx-ink, #111827)', minWidth: '84px' }}>
                {v === null ? (c.has ? '-' : '') : fmt(v, r.dec)}
                {renderDelta(r, i)}
              </td>
            );
          })}
          <td style={{ ...cellBase, background: akumBg, fontWeight: 700, borderLeft: '2px solid var(--bd-brand, #86cfa0)', minWidth: '110px' }}>
            {yearV === null ? '' : fmt(yearV, r.dec)}
          </td>
        </tr>
      );
    });

  const y = model.yearBucket;
  const hasData = data.produksi.length > 0 || data.wip.length > 0;

  return (
    <>
      <div className="content-card" style={{ marginBottom: '18px' }}>
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <button type="button" aria-label="Tahun sebelumnya" onClick={() => setYear((v) => v - 1)} style={navBtn}>
              <ChevronLeft size={16} />
            </button>
            <input
              type="number"
              value={year}
              min="2000"
              max="2100"
              onChange={(e) => setYear(Number(e.target.value) || year)}
              style={{ ...selectStyle, width: '90px' }}
            />
            <button type="button" aria-label="Tahun berikutnya" onClick={() => setYear((v) => v + 1)} style={navBtn}>
              <ChevronRight size={16} />
            </button>
          </div>

          <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
            <select value={valueMode} onChange={(e) => setValueMode(e.target.value)} style={selectStyle}>
              <option value="total">Nilai: Total per bulan</option>
              <option value="perHari">Nilai: Rata-rata per hari kerja</option>
            </select>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', cursor: 'pointer' }}>
              <input type="checkbox" checked={showDelta} onChange={(e) => setShowDelta(e.target.checked)} />
              Tampilkan % vs bulan sebelumnya
            </label>
            <ExportButtons
              disabled={!(data.produksi.length || data.wip.length)}
              excelParams={{ type: 'tahunan', year: String(year) }}
              excelLabel="Excel Rekap"
              detailParams={{ from: `${year}-01-01`, to: `${year}-12-31`, shift: 'ALL', scope: 'semua' }}
              getTable={() => tableRef.current}
              printOptions={{
                title: `Rekap Produksi Tahunan — ${year}`,
                subtitle: valueMode === 'perHari' ? 'Rata-rata per hari kerja' : 'Total per bulan',
                extra: `Total Hari Kerja: ${model.yearHariKerja}`,
                fontPx: 9,
              }}
            />
          </div>
        </div>
      </div>

      {error && <Notice error={error} onRetry={load} />}

      <KpiStrip
        items={[
          { title: `Hari Kerja ${year}`, value: `${model.yearHariKerja} hari`, sub: 'Jumlah semua bulan' },
          { title: 'Total Input Rotary (M³)', value: fmt(y.rotary ?? 0, 3), sub: `Rend. jadi veneer ${fmt(y.rendVeneer ?? 0, 2)}%` },
          { title: 'Total STBJ (M³)', value: fmt(y.stbjM3 ?? 0, 3), sub: `${fmt(y.stbjPcs ?? 0, 0)} Pcs` },
          { title: 'Stok WIP Terakhir (M³)', value: fmt(y.wipTotal ?? 0, 3), sub: 'Data WIP terbaru di tahun ini' },
        ]}
      />

      <div className="content-card">
        <div style={cardTitle}>Rekap Produksi Tahunan per Bulan — {year}</div>

        {!hasData && !loading ? (
          <div className="empty-state">
            <h3>Belum ada data di tahun {year}</h3>
            <p>Pilih tahun lain atau input data terlebih dahulu.</p>
          </div>
        ) : (
          <>
            <div style={{ overflow: 'auto', border: '1px solid var(--bd, #e5e7eb)', borderRadius: '8px' }}>
              <table ref={tableRef} style={{ borderCollapse: 'separate', borderSpacing: 0, fontSize: '12px', minWidth: '100%' }}>
                <thead>
                  <tr>
                    <th style={{ ...headCell, ...stickyLabel, background: 'var(--bg-mute, #f3f4f6)', textAlign: 'left', zIndex: 4 }}>Uraian</th>
                    {BULAN_PENDEK.map((b) => (
                      <th key={b} style={headCell}>{b}</th>
                    ))}
                    <th style={{ ...headCell, background: 'var(--bg-brand, #d6efe0)', color: 'var(--tx-brand-ink, #14532d)', borderLeft: '2px solid var(--bd-brand, #86cfa0)' }}>
                      {valueMode === 'perHari' ? 'RATA-RATA' : 'AKUMULASI'}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr style={{ background: 'var(--bg-soft, #f9fafb)', borderBottom: '1px solid var(--bd, #e5e7eb)' }}>
                    <td style={{ ...stickyLabel, fontWeight: 700, fontSize: '12.5px' }}>Hari Kerja</td>
                    {model.cols.map((c, i) => (
                      <td key={BULAN_PENDEK[i]} style={{ ...cellBase, fontWeight: 700 }}>
                        {c.has ? c.hariKerja : ''}
                      </td>
                    ))}
                    <td style={{ ...cellBase, background: akumBg, fontWeight: 700, borderLeft: '2px solid var(--bd-brand, #86cfa0)' }}>
                      {model.yearHariKerja}
                    </td>
                  </tr>
                  <SectionRow label="Produksi" colSpan={14} />
                  {renderRows(PRODUKSI_ROWS)}
                  <SectionRow label="Stok WIP (nilai terakhir di bulan tsb)" colSpan={14} />
                  {renderRows(WIP_ROWS)}
                </tbody>
              </table>
            </div>
            <p style={{ marginTop: '10px', fontSize: '12px', color: 'var(--tx-mute, #6b7280)' }}>
              Bandingkan bulan dengan jumlah hari kerja berbeda memakai mode “Rata-rata per hari kerja”. Rendemen dihitung
              dari total pembilang ÷ total Input Rotary. Stok WIP bukan dijumlahkan — yang tampil adalah nilai terakhir.
            </p>
          </>
        )}
      </div>
    </>
  );
}

