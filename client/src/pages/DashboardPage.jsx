import { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  RefreshCw, CheckCircle2, Circle, TrendingUp, TrendingDown, Minus, Factory, Flame, Combine, Wrench,
  Layers, TreePine, Table2, ChevronDown, ArrowRight, Boxes,
} from 'lucide-react';
import PieChart, { THICKNESS_COLORS } from './PieChart';

const API_BASE =
  import.meta.env.VITE_API_URL || `http://${window.location.hostname}:5000`;

// ---------------------------------------------------------------------------
// Helper
// ---------------------------------------------------------------------------
function toYmd(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDays(d, n) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

function getPresets() {
  const today = new Date();
  const firstThis = new Date(today.getFullYear(), today.getMonth(), 1);
  const firstPrev = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const lastPrev = new Date(today.getFullYear(), today.getMonth(), 0);
  return [
    { id: 'today', label: 'Hari ini', from: toYmd(today), to: toYmd(today) },
    { id: '7d', label: '7 hari', from: toYmd(addDays(today, -6)), to: toYmd(today) },
    { id: 'month', label: 'Bulan ini', from: toYmd(firstThis), to: toYmd(today) },
    { id: 'prev', label: 'Bulan lalu', from: toYmd(firstPrev), to: toYmd(lastPrev) },
    { id: 'year', label: 'Tahun ini', from: toYmd(new Date(today.getFullYear(), 0, 1)), to: toYmd(today) },
  ];
}

const fmt = (v, d = 2) =>
  Number(v || 0).toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });

function shortDate(ymd) {
  if (!ymd) return '';
  const [, m, d] = ymd.split('-');
  return `${d}/${m}`;
}

function longDate(ymd) {
  if (!ymd) return '';
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
}

function getCurrentUser() {
  try {
    return JSON.parse(localStorage.getItem('ssmerp_user') || 'null');
  } catch {
    return null;
  }
}

const C = {
  brand: '#178a43',
  brandDark: '#11251b',
  brandSoft: '#dff3e6',
  green: '#16a34a',
  red: '#dc2626',
  amber: '#d97706',
  blue: '#2563eb',
  gray: '#8a9a90',
  grid: '#eef0f4',
};

// ---------------------------------------------------------------------------
// Komponen kecil
// ---------------------------------------------------------------------------

// Angka yang "berhitung naik" saat muncul / berubah
function AnimatedNumber({ value, decimals = 2, duration = 800 }) {
  const [shown, setShown] = useState(0);
  const prev = useRef(0);

  useEffect(() => {
    const target = Number(value) || 0;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce) {
      setShown(target);
      prev.current = target;
      return undefined;
    }
    const from = prev.current;
    const start = performance.now();
    let raf;
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(from + (target - from) * eased);
      if (t < 1) raf = requestAnimationFrame(tick);
      else prev.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);

  return <>{fmt(shown, decimals)}</>;
}

function SkeletonCards() {
  return (
    <>
      <div className="skeleton" style={{ height: 110, marginBottom: 16 }} />
      <div className="kpi-grid">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton" style={{ height: 130 }} />
        ))}
      </div>
      <div className="skeleton" style={{ height: 260, marginBottom: 20 }} />
    </>
  );
}

// Selisih vs periode sebelumnya, tampil sebagai "pill" kecil. goodWhenUp=false -> naik itu buruk (mis. Reject)
function DeltaPill({ now, prev, unit = '%', goodWhenUp = true, relative = false, compact = false }) {
  if (!prev) return <span className="delta-pill neutral">Belum ada pembanding</span>;
  const diff = relative ? ((now - prev) / prev) * 100 : now - prev;
  if (Math.abs(diff) < 0.005) {
    return <span className="delta-pill neutral"><Minus size={12} /> Sama</span>;
  }
  const up = diff > 0;
  const good = up === goodWhenUp;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <span className={`delta-pill ${good ? 'good' : 'bad'}`}>
      <Icon size={12} />
      {up ? '+' : ''}
      {fmt(diff, 1)}
      {relative ? '%' : unit === '%' ? ' poin' : ` ${unit}`}
      {!compact && <em> vs periode lalu</em>}
    </span>
  );
}

// Layar sempit (HP): grafik dibuat lebih "sempit" supaya tulisan sumbu tidak mengecil jadi tak terbaca
function useNarrow() {
  const [n, setN] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 768px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 768px)');
    const on = () => setN(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return n;
}

// Garis mini di dalam kartu KPI
function Sparkline({ values, color, height = 34 }) {
  const W = 120;
  if (!values || values.length < 2) return <div style={{ height }} />;
  const max = Math.max(...values, 0.0001);
  const min = Math.min(...values, 0);
  const span = max - min || 1;
  const x = (i) => (i * (W - 4)) / (values.length - 1) + 2;
  const y = (v) => height - 3 - ((v - min) / span) * (height - 8);
  const line = values.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(v)}`).join(' ');
  const area = `${line} L${x(values.length - 1)},${height} L${x(0)},${height} Z`;
  const gid = `sp-${color.replace('#', '')}`;
  return (
    <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" style={{ width: '100%', height, display: 'block' }} aria-hidden="true">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${gid})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

// Lingkaran persentase (gauge). pct boleh > 100, lingkaran dipenuhi maksimal 100%.
function Ring({ pct, color = C.brand, size = 74, stroke = 8 }) {
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, pct || 0));
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${fmt(pct, 1)} persen`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#e8efe9" strokeWidth={stroke} />
      <circle
        cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
        strokeDasharray={`${(p / 100) * circ} ${circ}`} transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: 'stroke-dasharray 0.8s ease' }}
      />
      <text x="50%" y="50%" textAnchor="middle" dominantBaseline="central" fontSize={size * 0.22} fontWeight="700" fill={C.brandDark}>
        {pct > 0 ? `${fmt(pct, 1)}%` : '–'}
      </text>
    </svg>
  );
}

function KpiCard({ icon: Icon, label, value, unit, decimals = 2, color = C.brand, delta, spark, danger }) {
  return (
    <div className="kpi-card" style={{ '--accent': color }}>
      <div className="kpi-head">
        <span className="kpi-icon"><Icon size={17} /></span>
        <span className="kpi-label">{label}</span>
      </div>
      <div className="kpi-value" style={danger ? { color: C.red } : undefined}>
        <AnimatedNumber value={value} decimals={decimals} />
        <small>{unit}</small>
      </div>
      <div className="kpi-delta">{delta}</div>
      <div className="kpi-spark"><Sparkline values={spark} color={color} /></div>
    </div>
  );
}

// Satu tahap alur proses (mengikuti sheet "Control Produksi")
function FlowCard({ step, icon: Icon, title, color, main, mainLabel, rows, rend, rendPrev, rendLabel, last }) {
  return (
    <div className="flow-card" style={{ '--accent': color }}>
      <div className="flow-top">
        <span className="flow-step">{step}</span>
        <span className="flow-icon"><Icon size={18} /></span>
        <h4>{title}</h4>
      </div>
      <div className="flow-body">
        <div className="flow-main">
          <div className="flow-big">{fmt(main, 2)} <small>M³</small></div>
          <div className="flow-sub">{mainLabel}</div>
        </div>
        {rend !== undefined && (
          <div className="flow-ring">
            <Ring pct={rend} color={color} />
            <div className="flow-ring-label">{rendLabel || 'Rendemen'}</div>
          </div>
        )}
      </div>
      <dl className="flow-rows">
        {rows.map((r) => (
          <div key={r.label}>
            <dt>{r.label}</dt>
            <dd>{fmt(r.value, 2)} M³</dd>
          </div>
        ))}
      </dl>
      {rend !== undefined && (
        <div className="flow-delta"><DeltaPill now={rend} prev={rendPrev} goodWhenUp compact /></div>
      )}
      {!last && <ArrowRight className="flow-arrow" size={18} />}
    </div>
  );
}

// Grafik area dengan gradien + titik tiap hari
function AreaChart({ data, valueKey, color, unit = '', height = 190 }) {
  const narrow = useNarrow();
  const W = narrow ? 340 : 600;
  const H = narrow ? 170 : height;
  const pad = { l: 42, r: 14, t: 14, b: 26 };
  if (!data.length) return <p style={{ color: C.gray, fontSize: 13 }}>Belum ada data.</p>;

  const vals = data.map((d) => d[valueKey]);
  const maxV = Math.max(...vals, 0.0001);
  const span = maxV || 1;
  const x = (i) => pad.l + (data.length === 1 ? (W - pad.l - pad.r) / 2 : (i * (W - pad.l - pad.r)) / (data.length - 1));
  const y = (v) => pad.t + (1 - v / span) * (H - pad.t - pad.b);
  const path = data.map((d, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(d[valueKey])}`).join(' ');
  const area = `${path} L${x(data.length - 1)},${H - pad.b} L${x(0)},${H - pad.b} Z`;
  const ticks = [0, 0.5, 1].map((t) => span * t);
  const labelEvery = Math.max(1, Math.ceil(data.length / (narrow ? 5 : 7)));
  const gid = `ar-${valueKey}`;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto' }}>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.30" />
          <stop offset="100%" stopColor={color} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      {ticks.map((t, i) => (
        <g key={i}>
          <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke={C.grid} />
          <text x={pad.l - 6} y={y(t) + 4} fontSize="11" textAnchor="end" fill={C.gray}>{fmt(t, t >= 100 ? 0 : 1)}</text>
        </g>
      ))}
      <path d={area} fill={`url(#${gid})`} />
      <path d={path} pathLength="1" className="draw-line" fill="none" stroke={color} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
      {data.map((d, i) => (
        <g key={d.tanggal}>
          <circle cx={x(i)} cy={y(d[valueKey])} r="4" fill="#fff" stroke={color} strokeWidth="2" className="chart-dot" style={{ animationDelay: `${0.35 + i * 0.05}s` }}>
            <title>{`${shortDate(d.tanggal)}: ${fmt(d[valueKey])}${unit}`}</title>
          </circle>
          {i % labelEvery === 0 && (
            <text x={x(i)} y={H - 7} fontSize="11" textAnchor="middle" fill={C.gray}>{shortDate(d.tanggal)}</text>
          )}
        </g>
      ))}
    </svg>
  );
}

// Batang berpasangan: Pemakaian Log (Input Rotary) vs Output STBJ per hari
function PairBars({ data }) {
  const narrow = useNarrow();
  const W = narrow ? 340 : 600;
  const H = narrow ? 200 : 210;
  const pad = { l: 42, r: 12, t: 12, b: 26 };
  if (!data.length) return <p style={{ color: C.gray, fontSize: 13 }}>Belum ada data.</p>;
  const maxV = Math.max(...data.flatMap((d) => [d.flow.kupas.rotary, d.stbjM3]), 0.0001);
  const innerW = W - pad.l - pad.r;
  const slot = innerW / data.length;
  const bw = Math.min(26, slot * 0.34);
  const y = (v) => pad.t + (1 - v / maxV) * (H - pad.t - pad.b);
  const labelEvery = Math.max(1, Math.ceil(data.length / (narrow ? 5 : 7)));
  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto' }}>
        {[0, 0.5, 1].map((t, i) => (
          <g key={i}>
            <line x1={pad.l} x2={W - pad.r} y1={y(maxV * t)} y2={y(maxV * t)} stroke={C.grid} />
            <text x={pad.l - 6} y={y(maxV * t) + 4} fontSize="11" textAnchor="end" fill={C.gray}>{fmt(maxV * t, maxV * t >= 100 ? 0 : 1)}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const cx = pad.l + slot * i + slot / 2;
          const a = d.flow.kupas.rotary;
          const b = d.stbjM3;
          return (
            <g key={d.tanggal}>
              <rect x={cx - bw - 1} y={y(a)} width={bw} height={H - pad.b - y(a)} rx="3" fill={C.amber} className="grow-bar-v">
                <title>{`${shortDate(d.tanggal)} Input Rotary: ${fmt(a)} M³`}</title>
              </rect>
              <rect x={cx + 1} y={y(b)} width={bw} height={H - pad.b - y(b)} rx="3" fill={C.brand} className="grow-bar-v">
                <title>{`${shortDate(d.tanggal)} STBJ: ${fmt(b)} M³`}</title>
              </rect>
              {i % labelEvery === 0 && (
                <text x={cx} y={H - 7} fontSize="11" textAnchor="middle" fill={C.gray}>{shortDate(d.tanggal)}</text>
              )}
            </g>
          );
        })}
      </svg>
      <div className="legend-row">
        <span><i style={{ background: C.amber }} /> Pemakaian log (Input Rotary)</span>
        <span><i style={{ background: C.brand }} /> Output STBJ</span>
      </div>
    </>
  );
}

function WipBars({ wip }) {
  const items = [
    { label: 'Veneer F/B', value: wip.fbM3, color: '#14532d' },
    { label: 'Core', value: wip.coreM3, color: C.amber },
    { label: 'Plywood', value: wip.plywoodM3, color: C.brand },
  ];
  const max = Math.max(...items.map((i) => i.value), 0.0001);
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      {items.map((it) => (
        <div key={it.label}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 5 }}>
            <span>{it.label}</span>
            <strong>{fmt(it.value)} M³</strong>
          </div>
          <div style={{ background: '#f3f4f6', borderRadius: 6, height: 12 }}>
            <div className="grow-bar" style={{ width: `${(it.value / max) * 100}%`, background: it.color, height: '100%', borderRadius: 6 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function StatusDot({ done, label }) {
  const Icon = done ? CheckCircle2 : Circle;
  return (
    <span className={`status-dot ${done ? 'done' : ''}`}>
      <Icon size={15} /> {label}
    </span>
  );
}

// Tabel "Control Produksi" per hari + kolom Akumulasi (mengikuti sheet Excel)
const CONTROL_ROWS = [
  { group: 'Kupas Log', rows: [
    { label: 'Penerimaan Log', get: (f) => f.kupas.logIn },
    { label: 'Pemakaian (Input Rotary)', get: (f) => f.kupas.rotary },
    { label: 'WIP Log (stok akhir)', get: (f) => f.kupas.wipLog, snapshot: true },
  ] },
  { group: 'Press Dryer Core', rows: [
    { label: 'Input', get: (f) => f.dryer.in },
    { label: 'Output', get: (f) => f.dryer.out },
    { label: 'Rendemen', get: (f) => f.dryer.rendPct, pct: true },
  ] },
  { group: 'Core Builder', rows: [
    { label: 'Input', get: (f) => f.cb.in },
    { label: 'Output', get: (f) => f.cb.out },
    { label: 'Rendemen', get: (f) => f.cb.rendPct, pct: true },
  ] },
  { group: 'Repair Core', rows: [
    { label: 'Supply dari CB', get: (f) => f.repair.inCb },
    { label: 'Supply dari Supplier', get: (f) => f.repair.inSup },
    { label: 'Total Input Repair', get: (f) => f.repair.in },
    { label: 'Output Repair', get: (f) => f.repair.out },
    { label: 'Rendemen', get: (f) => f.repair.rendPct, pct: true },
  ] },
  { group: 'Veneer F/B', rows: [
    { label: 'Packing F/B', get: (f) => f.fb.packing },
    { label: 'Stok F/B (akhir)', get: (f) => f.fb.stok, snapshot: true },
    { label: 'Rendemen F/B', get: (f) => f.fb.rendPct, pct: true },
  ] },
  { group: 'Plywood', rows: [
    { label: 'Packing / STBJ', get: (f) => f.plywood.stbjM3 },
    { label: 'Hasil Glue Spreader', get: (f) => f.plywood.gsM3 },
    { label: 'Rendemen Plywood', get: (f) => f.plywood.rendPct, pct: true },
  ] },
];

function ControlTable({ daily, process }) {
  const cell = (v, pct) => (v > 0 ? `${fmt(v, pct ? 1 : 2)}${pct ? '%' : ''}` : '–');
  return (
    <div className="ctl-wrap">
      <table className="ctl-table">
        <thead>
          <tr>
            <th className="sticky-col">Parameter (M³)</th>
            <th className="acc-col">Akumulasi</th>
            {daily.map((d) => <th key={d.tanggal}>{shortDate(d.tanggal)}</th>)}
          </tr>
        </thead>
        <tbody>
          {CONTROL_ROWS.map((g) => (
            <GroupRows key={g.group} g={g} daily={daily} process={process} cell={cell} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function GroupRows({ g, daily, process, cell }) {
  return (
    <>
      <tr className="group-row"><td className="sticky-col" colSpan={2 + daily.length}>{g.group}</td></tr>
      {g.rows.map((r) => (
        <tr key={`${g.group}-${r.label}`} className={r.pct ? 'pct-row' : ''}>
          <td className="sticky-col">{r.label}</td>
          <td className="acc-col">{cell(r.get(process), r.pct)}</td>
          {daily.map((d) => <td key={d.tanggal}>{cell(r.get(d.flow), r.pct)}</td>)}
        </tr>
      ))}
    </>
  );
}

// ---------------------------------------------------------------------------
// Tampilan (murni dari data) — dipisah supaya mudah diuji
// ---------------------------------------------------------------------------
export function DashboardView({ data, presetId, periodText }) {
  const [showTable, setShowTable] = useState(false);
  const cur = data.current;
  const prev = data.previous;
  const pr = data.process;
  const pp = data.processPrev;
  const sparkOf = (fn) => data.daily.map(fn);

  return (
    <>
      {/* Kartu utama */}
      <div className="kpi-grid">
        <KpiCard
          icon={Factory} label="Output Plywood (STBJ)" value={cur.stbjM3} unit="M³" color={C.brand}
          delta={<DeltaPill now={cur.stbjM3} prev={prev.stbjM3} goodWhenUp relative compact />}
          spark={sparkOf((d) => d.stbjM3)}
        />
        <KpiCard
          icon={TreePine} label="Pemakaian Log" value={pr.kupas.rotary} unit="M³" color={C.amber}
          delta={<DeltaPill now={pr.kupas.rotary} prev={pp.kupas.rotary} goodWhenUp relative compact />}
          spark={sparkOf((d) => d.flow.kupas.rotary)}
        />
        <KpiCard
          icon={Layers} label="Rendemen Veneer → Plywood" value={cur.rendemenPct} unit="%" color={C.blue}
          delta={<DeltaPill now={cur.rendemenPct} prev={prev.rendemenPct} goodWhenUp compact />}
          spark={sparkOf((d) => d.rendemenPct)}
        />
        <KpiCard
          icon={TrendingDown} label="Ratio Reject" value={cur.ratios.reject.pct} unit="%" color={C.red}
          danger={cur.ratios.reject.pct > 0}
          delta={<DeltaPill now={cur.ratios.reject.pct} prev={prev.ratios.reject.pct} goodWhenUp={false} compact />}
          spark={sparkOf((d) => d.rejectPct)}
        />
      </div>

      {/* Alur proses */}
      <section className="dash-section">
        <div className="section-head">
          <div>
            <h3>Alur Produksi</h3>
            <p>Dari log sampai plywood — {periodText}. Angka dalam M³, persen = rendemen tahap itu.</p>
          </div>
        </div>
        <div className="flow-grid">
          <FlowCard
            step={1} icon={TreePine} title="Kupas Log" color="#92400e"
            main={pr.kupas.rotary} mainLabel="Pemakaian log (Input Rotary)"
            rows={[
              { label: 'Penerimaan log', value: pr.kupas.logIn },
              { label: 'WIP log (stok akhir)', value: pr.kupas.wipLog },
            ]}
          />
          <FlowCard
            step={2} icon={Flame} title="Press Dryer Core" color="#d97706"
            main={pr.dryer.out} mainLabel="Output dryer" rend={pr.dryer.rendPct} rendPrev={pp.dryer.rendPct}
            rows={[{ label: 'Input', value: pr.dryer.in }, { label: 'Output', value: pr.dryer.out }]}
          />
          <FlowCard
            step={3} icon={Combine} title="Core Builder" color="#0f766e"
            main={pr.cb.out} mainLabel="Output core builder" rend={pr.cb.rendPct} rendPrev={pp.cb.rendPct}
            rows={[{ label: 'Input', value: pr.cb.in }, { label: 'Output', value: pr.cb.out }]}
          />
          <FlowCard
            step={4} icon={Wrench} title="Repair Core" color="#7c3aed"
            main={pr.repair.out} mainLabel="Output repair" rend={pr.repair.rendPct} rendPrev={pp.repair.rendPct}
            rows={[
              { label: 'Dari Core Builder', value: pr.repair.inCb },
              { label: 'Dari Supplier', value: pr.repair.inSup },
              { label: 'Total input', value: pr.repair.in },
            ]}
          />
          <FlowCard
            step={5} icon={Layers} title="Veneer F/B" color="#2563eb"
            main={pr.fb.packing} mainLabel="Hasil packing F/B" rend={pr.fb.rendPct} rendPrev={pp.fb.rendPct}
            rows={[{ label: 'Stok F/B (akhir)', value: pr.fb.stok }]}
          />
          <FlowCard
            step={6} icon={Factory} title="Plywood" color={C.brand} last
            main={pr.plywood.stbjM3} mainLabel="Output STBJ" rend={pr.plywood.rendPct} rendPrev={pp.plywood.rendPct}
            rendLabel="Rendemen"
            rows={[{ label: 'Hasil Glue Spreader', value: pr.plywood.gsM3 }]}
          />
        </div>
      </section>

      {/* Grafik */}
      {!data.hasData ? (
        <div className="content-card" style={{ marginBottom: 24 }}>
          <div className="empty-state">
            <h3>Belum ada data produksi pada periode ini</h3>
            <p>Pilih periode lain atau mulai input hasil Shift A / Shift B.</p>
          </div>
        </div>
      ) : (
        <div className="chart-grid">
          <div className="content-card chart-wide">
            <div className="card-heading" style={{ marginBottom: 6 }}>
              <h3>Pemakaian Log vs Output STBJ per Hari (M³)</h3>
            </div>
            <PairBars key={`pair-${presetId}`} data={data.daily} />
          </div>
          <div className="content-card">
            <div className="card-heading" style={{ marginBottom: 10 }}>
              <h3>Output STBJ per Hari (M³)</h3>
            </div>
            <AreaChart key={`stbj-${presetId}`} data={data.daily} valueKey="stbjM3" color={C.brand} unit=" M³" />
          </div>
          <div className="content-card">
            <div className="card-heading" style={{ marginBottom: 10 }}>
              <h3>Ratio Reject per Hari (%)</h3>
            </div>
            <AreaChart key={`rej-${presetId}`} data={data.daily} valueKey="rejectPct" color={C.red} unit="%" />
          </div>
        </div>
      )}

      {/* Passing ratio */}
      <div className="content-card dash-block">
        <div className="card-heading" style={{ marginBottom: 14 }}>
          <h3>Kualitas — Passing Ratio Plywood</h3>
          <NavLink to="/laporan" style={{ color: C.brand, fontSize: 13 }}>Lihat Laporan</NavLink>
        </div>
        <div className="ratio-grid">
          {[
            { key: 'export', label: 'Export', color: C.brand, bg: '#ecf7f0', goodWhenUp: true },
            { key: 'local', label: 'Local', color: C.blue, bg: '#eff6ff', goodWhenUp: true },
            { key: 'reject', label: 'Reject', color: C.red, bg: '#fef2f2', goodWhenUp: false },
          ].map((r) => (
            <div key={r.key} className="ratio-card" style={{ background: r.bg }}>
              <div className="ratio-name" style={{ color: r.color }}>Ratio {r.label}</div>
              <div className="ratio-val" style={{ color: r.color }}><AnimatedNumber value={cur.ratios[r.key].pct} />%</div>
              <div className="ratio-bar"><div className="grow-bar" style={{ width: `${Math.min(100, cur.ratios[r.key].pct)}%`, background: r.color }} /></div>
              <div className="ratio-sub">{fmt(cur.ratios[r.key].goodM3, 2)} dari {fmt(cur.ratios[r.key].baseM3, 2)} M³</div>
              <DeltaPill now={cur.ratios[r.key].pct} prev={prev.ratios[r.key].pct} goodWhenUp={r.goodWhenUp} compact />
            </div>
          ))}
          <div className="ratio-card" style={{ background: '#f8fafc' }}>
            <div className="ratio-name" style={{ color: '#475569' }}>Berat Labur</div>
            <div className="ratio-val" style={{ color: '#334155' }}><AnimatedNumber value={cur.beratLaburGrSft} /><small> Gr/Sft</small></div>
            <div className="ratio-sub">Pemakaian lem ÷ jumlah core</div>
            <DeltaPill now={cur.beratLaburGrSft} prev={prev.beratLaburGrSft} goodWhenUp={false} unit="Gr/Sft" compact />
          </div>
        </div>
        <p className="foot-note">Dihitung dari total M³ seluruh periode (bukan rata-rata persen harian).</p>
      </div>

      {/* Stok */}
      <div className="two-col">
        <div className="content-card">
          <div className="card-heading" style={{ marginBottom: 14 }}>
            <h3>Komposisi Stok Plywood</h3>
            {data.stokPlywood && <small style={{ color: C.gray }}>{shortDate(data.stokPlywood.tanggal)} · {data.stokPlywood.shift}</small>}
          </div>
          {data.stokPlywood ? (
            <>
              <PieChart
                data={data.stokPlywood.items.map((it) => ({
                  key: it.key, label: it.label, pcs: it.pcs, value: it.m3, color: THICKNESS_COLORS[it.key] || C.gray,
                }))}
                totalLabel="Total Stok"
              />
              <p className="foot-note">Stok plywood terakhir yang diinput sampai akhir periode (snapshot, bukan jumlah periode).</p>
            </>
          ) : (
            <p style={{ color: C.gray, fontSize: 13 }}>Belum ada data Stok Plywood.</p>
          )}
        </div>

        <div className="content-card">
          <div className="card-heading" style={{ marginBottom: 14 }}>
            <h3><Boxes size={16} style={{ verticalAlign: '-2px', marginRight: 6 }} />Stok WIP Terakhir</h3>
            {data.wip && <small style={{ color: C.gray }}>{shortDate(data.wip.tanggal)}</small>}
          </div>
          {data.wip ? (
            <>
              <WipBars wip={data.wip} />
              <p style={{ fontSize: 14, marginTop: 16 }}>
                Total WIP: <strong><AnimatedNumber value={data.wip.totalM3} /> M³</strong>
              </p>
            </>
          ) : (
            <p style={{ color: C.gray, fontSize: 13 }}>Belum ada data Stok WIP.</p>
          )}
        </div>
      </div>

      {/* Shift + status */}
      <div className="two-col">
        <div className="content-card">
          <div className="card-heading" style={{ marginBottom: 14 }}>
            <h3>Perbandingan Shift</h3>
          </div>
          <div className="shift-grid">
            {['SHIFT A', 'SHIFT B'].map((s) => (
              <div key={s} className="shift-card">
                <div className="shift-name">{s}</div>
                <div className="shift-row"><span>Output STBJ</span><strong>{fmt(data.shifts[s].stbjM3)} M³</strong></div>
                <div className="shift-row"><span>Rendemen</span><strong>{fmt(data.shifts[s].rendemenPct)}%</strong></div>
                <div className="shift-row"><span>Reject</span><strong style={{ color: data.shifts[s].rejectPct > 0 ? C.red : undefined }}>{fmt(data.shifts[s].rejectPct)}%</strong></div>
              </div>
            ))}
          </div>
        </div>

        <div className="content-card">
          <div className="card-heading" style={{ marginBottom: 14 }}>
            <h3>Status Input Hari Ini</h3>
            <small style={{ color: C.gray }}>{shortDate(data.todayStatus.tanggal)}</small>
          </div>
          <div className="status-list">
            <StatusDot done={data.todayStatus.produksi['SHIFT A']} label="Produksi Shift A" />
            <StatusDot done={data.todayStatus.produksi['SHIFT B']} label="Produksi Shift B" />
            <StatusDot done={!!data.todayStatus.wip} label="Stok WIP (1x per hari)" />
          </div>
        </div>
      </div>

      {/* Tabel Control Produksi */}
      {data.hasData && (
        <div className="content-card dash-block">
          <button type="button" className="ctl-toggle" onClick={() => setShowTable((v) => !v)} aria-expanded={showTable}>
            <span><Table2 size={17} /> Tabel Control Produksi (per hari)</span>
            <ChevronDown size={18} style={{ transform: showTable ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }} />
          </button>
          {showTable && (
            <>
              <ControlTable daily={data.daily} process={pr} />
              <p className="foot-note">Seperti sheet Control Produksi di Excel. “–” = belum ada data. Geser ke samping untuk melihat tanggal lain.</p>
            </>
          )}
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Halaman
// ---------------------------------------------------------------------------
export default function DashboardPage() {
  const presets = useMemo(() => getPresets(), []);
  const [presetId, setPresetId] = useState('month');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [updatedAt, setUpdatedAt] = useState(null);

  useEffect(() => {
    let active = true;
    const preset = presets.find((p) => p.id === presetId) || presets[2];
    const user = getCurrentUser();

    async function load() {
      setLoading(true);
      setError('');
      try {
        const res = await fetch(
          `${API_BASE}/api/dashboard?from=${preset.from}&to=${preset.to}`,
          { headers: user?.token ? { Authorization: `Bearer ${user.token}` } : {} }
        );
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.message || `HTTP ${res.status}`);
        if (active) { setData(json); setUpdatedAt(new Date()); }
      } catch (e) {
        if (active) setError(e.message || 'Gagal memuat dashboard.');
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [presetId, presets, reloadKey]);

  const periodText = data
    ? data.period.from === data.period.to
      ? longDate(data.period.from)
      : `${longDate(data.period.from)} – ${longDate(data.period.to)}`
    : '';

  return (
    <div className="dash-scroll dash-anim">
      {/* Banner */}
      <div className="dash-hero">
        <div className="dash-hero-text">
          <span className="dash-hero-eyebrow">CV Sinar Sengon Mas</span>
          <h1>Dashboard Produksi</h1>
          <p>{periodText || 'Memuat…'}{data ? ` · ${data.entryCount} data shift` : ''}</p>
        </div>
        <NavLink to="/input-produksi" className="dash-hero-btn">+ Input Hasil Produksi</NavLink>
      </div>

      {/* Filter periode */}
      <div className="chip-row">
        {presets.map((p) => (
          <button key={p.id} type="button" className={`chip ${p.id === presetId ? 'active' : ''}`} onClick={() => setPresetId(p.id)}>
            {p.label}
          </button>
        ))}
        <button type="button" className="chip refresh" onClick={() => setReloadKey((k) => k + 1)} title="Muat ulang">
          <RefreshCw size={13} className={loading ? 'spin' : ''} /> Refresh
        </button>
        {updatedAt && (
          <span className="updated-at">Diperbarui {updatedAt.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</span>
        )}
      </div>

      {error && <div className="dash-error">{error}</div>}

      {loading && !data ? <SkeletonCards /> : data ? <DashboardView data={data} presetId={presetId} periodText={periodText} /> : null}
    </div>
  );
}
