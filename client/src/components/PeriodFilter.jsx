import { useMemo, useState } from 'react';
import { CalendarRange } from 'lucide-react';
import { toYmd, fmtTanggal } from '../lib/gudang';

// Filter periode STANDAR semua halaman Laporan (acuan: Laporan Gudang SPBP):
// Harian / Custom / Bulanan / Tahunan + pintasan tanggal + tulisan rentang yang ditampilkan.

export const lastDay = (y, m) => new Date(y, m, 0).getDate();

export function presetsFor(today) {
  const d = new Date(`${today}T00:00:00`);
  const ago = (n) => { const x = new Date(d); x.setDate(x.getDate() - n); return toYmd(x); };
  const ym = toYmd(d).slice(0, 7);
  const prev = new Date(d.getFullYear(), d.getMonth() - 1, 1);
  const pym = toYmd(prev).slice(0, 7);
  return [
    { id: 'today', label: 'Hari ini', from: toYmd(d), to: toYmd(d), mode: 'harian' },
    { id: 'yesterday', label: 'Kemarin', from: ago(1), to: ago(1), mode: 'harian' },
    { id: '7d', label: '7 hari terakhir', from: ago(6), to: toYmd(d), mode: 'custom' },
    { id: '30d', label: '30 hari terakhir', from: ago(29), to: toYmd(d), mode: 'custom' },
    { id: 'thismonth', label: 'Bulan ini', from: `${ym}-01`, to: toYmd(d), mode: 'custom' },
    { id: 'lastmonth', label: 'Bulan lalu', from: `${pym}-01`, to: `${pym}-${lastDay(prev.getFullYear(), prev.getMonth() + 1)}`, mode: 'custom' },
  ];
}

// State periode (dipakai halaman Laporan Produksi & WIP dan Laporan Stok Ply & Veneer)
export function usePeriod(initialDate, initialMode = 'harian') {
  const today = toYmd(new Date());
  const start = initialDate || today;
  const [mode, setMode] = useState(initialMode);
  // Bulanan / tahunan: tanggal awal-akhir dihitung otomatis dari tanggal awal
  const [dateFrom, setDateFrom] = useState(initialMode === 'bulanan' ? `${start.slice(0, 7)}-01` : initialMode === 'tahunan' ? `${start.slice(0, 4)}-01-01` : start);
  const [dateTo, setDateTo] = useState(
    initialMode === 'bulanan' ? `${start.slice(0, 7)}-${String(lastDay(Number(start.slice(0, 4)), Number(start.slice(5, 7)))).padStart(2, '0')}`
      : initialMode === 'tahunan' ? `${start.slice(0, 4)}-12-31` : start,
  );
  const [monthVal, setMonthVal] = useState(start.slice(0, 7));
  const [yearVal, setYearVal] = useState(Number(start.slice(0, 4)));
  const presets = useMemo(() => presetsFor(today), [today]);

  const rangeFrom = dateFrom && dateTo && dateFrom > dateTo ? dateTo : dateFrom;
  const rangeTo = dateFrom && dateTo && dateFrom > dateTo ? dateFrom : dateTo;
  const activePreset = presets.find((p) => p.from === dateFrom && p.to === dateTo)?.id;

  const applyMonth = (v) => {
    setMonthVal(v);
    if (!/^\d{4}-\d{2}$/.test(v)) return;
    const [y, m] = v.split('-').map(Number);
    setDateFrom(`${v}-01`);
    setDateTo(`${v}-${String(lastDay(y, m)).padStart(2, '0')}`);
  };
  const applyYear = (y) => {
    setYearVal(y);
    if (!Number.isInteger(y) || y < 2000 || y > 2100) return;
    setDateFrom(`${y}-01-01`);
    setDateTo(`${y}-12-31`);
  };
  const changeMode = (m) => {
    setMode(m);
    const base = rangeFrom || today;
    if (m === 'harian') { setDateFrom(base); setDateTo(base); }
    else if (m === 'bulanan') applyMonth(base.slice(0, 7));
    else if (m === 'tahunan') applyYear(Number(base.slice(0, 4)));
  };

  return {
    mode, setMode, setMonthVal, setYearVal, changeMode, dateFrom, setDateFrom, dateTo, setDateTo, monthVal, applyMonth, yearVal, applyYear,
    presets, activePreset, rangeFrom, rangeTo, today,
  };
}

export default function PeriodFilter({ period }) {
  const {
    mode, changeMode, dateFrom, setDateFrom, dateTo, setDateTo, monthVal, applyMonth, yearVal, applyYear,
    presets, activePreset, rangeFrom, rangeTo,
  } = period;
  const rangeLabel = !rangeFrom || !rangeTo ? '-' : rangeFrom === rangeTo ? fmtTanggal(rangeFrom) : `${fmtTanggal(rangeFrom)} – ${fmtTanggal(rangeTo)}`;
  return (
    <div className="gd-filter-row">
      <div className="gd-seg sm" role="tablist" aria-label="Periode">
        {[['harian', 'Harian'], ['custom', 'Custom'], ['bulanan', 'Bulanan'], ['tahunan', 'Tahunan']].map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={mode === id} className={mode === id ? 'on' : ''} onClick={() => changeMode(id)}>{label}</button>
        ))}
      </div>
      <div className="gd-dates">
        {mode === 'harian' && <input className="input" type="date" aria-label="Tanggal" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setDateTo(e.target.value); }} />}
        {mode === 'custom' && (
          <>
            <input className="input" type="date" aria-label="Dari tanggal" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
            <span className="gd-dash">–</span>
            <input className="input" type="date" aria-label="Sampai tanggal" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
          </>
        )}
        {mode === 'bulanan' && <input className="input" type="month" aria-label="Bulan" value={monthVal} onChange={(e) => applyMonth(e.target.value)} />}
        {mode === 'tahunan' && <input className="input gd-year" type="number" min="2000" max="2100" aria-label="Tahun" value={yearVal} onChange={(e) => applyYear(Number(e.target.value))} />}
      </div>
      {(mode === 'harian' || mode === 'custom') && (
        <div className="gd-presets">
          {presets.filter((p) => p.mode === mode).map((p) => (
            <button key={p.id} type="button" className={`chip ${activePreset === p.id ? 'active' : ''}`} onClick={() => { setDateFrom(p.from); setDateTo(p.to); }}>{p.label}</button>
          ))}
        </div>
      )}
      <span className="gd-range"><CalendarRange size={14} /> {rangeLabel}</span>
    </div>
  );
}
