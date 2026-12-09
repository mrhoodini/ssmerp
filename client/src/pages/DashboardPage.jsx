import { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { RefreshCw, CheckCircle2, Circle, TrendingUp, TrendingDown } from 'lucide-react';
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
    { id: '7d', label: '7 hari terakhir', from: toYmd(addDays(today, -6)), to: toYmd(today) },
    { id: 'month', label: 'Bulan ini', from: toYmd(firstThis), to: toYmd(today) },
    { id: 'prev', label: 'Bulan lalu', from: toYmd(firstPrev), to: toYmd(lastPrev) },
  ];
}

const fmt = (v, d = 2) =>
  Number(v || 0).toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });

function shortDate(ymd) {
  if (!ymd) return '';
  const [, m, d] = ymd.split('-');
  return `${d}/${m}`;
}

function getCurrentUser() {
  try {
    return JSON.parse(localStorage.getItem('ssmerp_user') || 'null');
  } catch {
    return null;
  }
}

const COLORS = {
  blue: '#178a43',
  green: '#16a34a',
  red: '#dc2626',
  amber: '#d97706',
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
      <div className="stats-grid">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton" style={{ height: 130 }} />
        ))}
      </div>
      <div className="skeleton" style={{ height: 190, marginBottom: 24 }} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(340px, 100%), 1fr))', gap: 20 }}>
        <div className="skeleton" style={{ height: 250 }} />
        <div className="skeleton" style={{ height: 250 }} />
      </div>
    </>
  );
}

// Selisih vs periode sebelumnya. goodWhenUp=false -> naik itu buruk (mis. Reject)
function Delta({ now, prev, unit = '%', goodWhenUp = true, relative = false }) {
  if (!prev) return <small>Belum ada pembanding</small>;
  const diff = relative ? ((now - prev) / prev) * 100 : now - prev;
  if (Math.abs(diff) < 0.005) return <small>Sama dengan periode sebelumnya</small>;
  const up = diff > 0;
  const good = up === goodWhenUp;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <small style={{ color: good ? COLORS.green : COLORS.red, display: 'flex', alignItems: 'center', gap: 4 }}>
      <Icon size={13} />
      {up ? '+' : ''}
      {fmt(diff, 1)}
      {relative ? '%' : ` ${unit === '%' ? 'poin' : unit}`} vs periode sebelumnya
    </small>
  );
}

function LineChart({ data, valueKey, color, unit = '', height = 190, minZero = true }) {
  const W = 600;
  const H = height;
  const pad = { l: 42, r: 12, t: 12, b: 24 };
  if (!data.length) return <p style={{ color: COLORS.gray, fontSize: 13 }}>Belum ada data.</p>;

  const vals = data.map((d) => d[valueKey]);
  const maxV = Math.max(...vals, 0.0001);
  const minV = minZero ? 0 : Math.min(...vals);
  const span = maxV - minV || 1;
  const x = (i) => pad.l + (data.length === 1 ? (W - pad.l - pad.r) / 2 : (i * (W - pad.l - pad.r)) / (data.length - 1));
  const y = (v) => pad.t + (1 - (v - minV) / span) * (H - pad.t - pad.b);
  const path = data.map((d, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(d[valueKey])}`).join(' ');
  const ticks = [0, 0.5, 1].map((t) => minV + span * t);
  const labelEvery = Math.max(1, Math.ceil(data.length / 8));

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto' }}>
      {ticks.map((t, i) => (
        <g key={i}>
          <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke={COLORS.grid} />
          <text x={pad.l - 6} y={y(t) + 4} fontSize="10" textAnchor="end" fill={COLORS.gray}>
            {fmt(t, t >= 100 ? 0 : 1)}
          </text>
        </g>
      ))}
      <path d={path} pathLength="1" className="draw-line" fill="none" stroke={color} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
      {data.map((d, i) => (
        <g key={d.tanggal}>
          <circle cx={x(i)} cy={y(d[valueKey])} r="3.5" fill={color} className="chart-dot" style={{ animationDelay: `${0.35 + i * 0.05}s` }}>
            <title>{`${shortDate(d.tanggal)}: ${fmt(d[valueKey])}${unit}`}</title>
          </circle>
          {i % labelEvery === 0 && (
            <text x={x(i)} y={H - 6} fontSize="10" textAnchor="middle" fill={COLORS.gray}>
              {shortDate(d.tanggal)}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}

function WipBars({ wip }) {
  const items = [
    { label: 'Veneer F/B', value: wip.fbM3, color: '#14532d' },
    { label: 'Core', value: wip.coreM3, color: COLORS.amber },
    { label: 'Plywood', value: wip.plywoodM3, color: COLORS.blue },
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
            <div
              className="grow-bar"
              style={{
                width: `${(it.value / max) * 100}%`,
                background: it.color,
                height: '100%',
                borderRadius: 6,
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

function StatusDot({ done, label }) {
  const Icon = done ? CheckCircle2 : Circle;
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        fontSize: 13,
        color: done ? COLORS.green : COLORS.gray,
        marginRight: 16,
      }}
    >
      <Icon size={15} /> {label}
    </span>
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
        if (active) setData(json);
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

  const cur = data?.current;
  const prev = data?.previous;
  const periodText = data
    ? data.period.from === data.period.to
      ? shortDate(data.period.from)
      : `${shortDate(data.period.from)} – ${shortDate(data.period.to)}`
    : '';

  const chipStyle = (active) => ({
    padding: '7px 13px',
    borderRadius: 999,
    border: `1px solid ${active ? COLORS.blue : '#d1d5db'}`,
    background: active ? '#dff3e6' : 'white',
    color: active ? COLORS.blue : '#374151',
    fontSize: 13,
    fontWeight: active ? 700 : 500,
    cursor: 'pointer',
  });

  // Sama seperti halaman lain: area isi punya scroll sendiri, jadi topbar & menu kiri tetap diam
  const scrollContainerStyle = {
    maxHeight: 'calc(100vh - 145px)',
    overflowY: 'auto',
    paddingRight: '8px',
    paddingBottom: '28px',
  };

  return (
    <div style={scrollContainerStyle} className="dash-anim">
      <div className="welcome-section">
        <div>
          <h1>Dashboard Produksi — SSMERP</h1>
          <p>Ringkasan hasil produksi, kualitas (passing ratio) dan stok WIP{periodText && ` · ${periodText}`}</p>
        </div>
        <NavLink to="/input-produksi" className="primary-button">
          + Input Hasil Produksi
        </NavLink>
      </div>

      {/* Filter periode */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 22 }}>
        {presets.map((p) => (
          <button key={p.id} type="button" style={chipStyle(p.id === presetId)} onClick={() => setPresetId(p.id)}>
            {p.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setReloadKey((k) => k + 1)}
          title="Muat ulang"
          style={{ ...chipStyle(false), display: 'inline-flex', alignItems: 'center', gap: 5 }}
        >
          <RefreshCw size={13} /> Refresh
        </button>
      </div>

      {error && (
        <div style={{ background: '#fee2e2', color: '#b91c1c', padding: 12, borderRadius: 8, fontSize: 13, marginBottom: 18 }}>
          {error}
        </div>
      )}

      {loading && !data ? (
        <SkeletonCards />
      ) : data ? (
        <>
          {/* Kartu utama */}
          <div className="stats-grid">
            <div className="stat-card">
              <span>Output Plywood / STBJ</span>
              <h2><AnimatedNumber value={cur.stbjM3} /> M³</h2>
              <Delta now={cur.stbjM3} prev={prev.stbjM3} goodWhenUp relative />
            </div>
            <div className="stat-card">
              <span>Rendemen Veneer → Plywood</span>
              <h2><AnimatedNumber value={cur.rendemenPct} />%</h2>
              <Delta now={cur.rendemenPct} prev={prev.rendemenPct} goodWhenUp />
            </div>
            <div className="stat-card">
              <span>Ratio Reject</span>
              <h2 style={{ color: cur.ratios.reject.pct > 0 ? COLORS.red : undefined }}>
                <AnimatedNumber value={cur.ratios.reject.pct} />%
              </h2>
              <Delta now={cur.ratios.reject.pct} prev={prev.ratios.reject.pct} goodWhenUp={false} />
            </div>
            <div className="stat-card">
              <span>Berat Labur</span>
              <h2><AnimatedNumber value={cur.beratLaburGrSft} /> Gr/Sft</h2>
              <Delta now={cur.beratLaburGrSft} prev={prev.beratLaburGrSft} goodWhenUp={false} unit="Gr/Sft" />
            </div>
          </div>

          {/* Passing ratio */}
          <div className="content-card" style={{ marginBottom: 24 }}>
            <div className="card-heading" style={{ marginBottom: 14 }}>
              <h3>Passing Ratio Plywood</h3>
              <NavLink to="/laporan" style={{ color: COLORS.blue, fontSize: 13 }}>
                Lihat Laporan
              </NavLink>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: 14 }}>
              {[
                { key: 'export', label: 'Export', color: COLORS.blue, bg: '#ecf7f0', goodWhenUp: true },
                { key: 'local', label: 'Local', color: COLORS.blue, bg: '#ecf7f0', goodWhenUp: true },
                { key: 'reject', label: 'Reject', color: COLORS.red, bg: '#fef2f2', goodWhenUp: false },
              ].map((r) => (
                <div key={r.key} style={{ background: r.bg, borderRadius: 8, padding: '12px 14px' }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: r.color }}>Ratio {r.label}</div>
                  <div style={{ fontSize: 24, fontWeight: 700, color: r.color, margin: '4px 0' }}>
                    <AnimatedNumber value={cur.ratios[r.key].pct} />%
                  </div>
                  <div style={{ fontSize: 11, color: '#6b7280' }}>
                    {fmt(cur.ratios[r.key].goodM3, 2)} dari {fmt(cur.ratios[r.key].baseM3, 2)} M³
                  </div>
                  <Delta now={cur.ratios[r.key].pct} prev={prev.ratios[r.key].pct} goodWhenUp={r.goodWhenUp} />
                </div>
              ))}
            </div>
            <p style={{ fontSize: 11, color: COLORS.gray, marginTop: 10 }}>
              Dihitung dari total M³ seluruh periode (bukan rata-rata persen harian).
            </p>
          </div>

          {/* Grafik */}
          {!data.hasData ? (
            <div className="content-card" style={{ marginBottom: 24 }}>
              <div className="empty-state">
                <h3>Belum ada data produksi pada periode ini</h3>
                <p>Pilih periode lain atau mulai input hasil Shift A / Shift B.</p>
              </div>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(340px, 100%), 1fr))', gap: 20, marginBottom: 24 }}>
              <div className="content-card">
                <div className="card-heading" style={{ marginBottom: 10 }}>
                  <h3>Output STBJ per Hari (M³)</h3>
                </div>
                <LineChart key={`stbj-${presetId}`} data={data.daily} valueKey="stbjM3" color={COLORS.blue} unit=" M³" />
              </div>
              <div className="content-card">
                <div className="card-heading" style={{ marginBottom: 10 }}>
                  <h3>Tren Ratio Reject per Hari (%)</h3>
                </div>
                <LineChart key={`rej-${presetId}`} data={data.daily} valueKey="rejectPct" color={COLORS.red} unit="%" />
              </div>
            </div>
          )}

          {/* Komposisi stok plywood per ketebalan (No. 6 Stok Plywood) */}
          <div className="content-card" style={{ marginBottom: 24 }}>
            <div className="card-heading" style={{ marginBottom: 14 }}>
              <h3>Komposisi Stok Plywood per Ketebalan</h3>
              {data.stokPlywood && (
                <small style={{ color: COLORS.gray }}>
                  {shortDate(data.stokPlywood.tanggal)} · {data.stokPlywood.shift}
                </small>
              )}
            </div>
            {data.stokPlywood ? (
              <>
                <PieChart
                  data={data.stokPlywood.items.map((it) => ({
                    key: it.key,
                    label: it.label,
                    pcs: it.pcs,
                    value: it.m3,
                    color: THICKNESS_COLORS[it.key] || COLORS.gray,
                  }))}
                  totalLabel="Total Stok"
                />
                <p style={{ fontSize: 11, color: COLORS.gray, marginTop: 10 }}>
                  Persentase = M³ ketebalan (semua jenis kayu) ÷ total M³ stok. Memakai stok plywood terakhir yang diinput
                  sampai akhir periode (snapshot, bukan jumlah periode).
                </p>
              </>
            ) : (
              <p style={{ color: COLORS.gray, fontSize: 13 }}>Belum ada data Stok Plywood.</p>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(340px, 100%), 1fr))', gap: 20, marginBottom: 24 }}>
            {/* WIP */}
            <div className="content-card">
              <div className="card-heading" style={{ marginBottom: 14 }}>
                <h3>Stok WIP Terakhir</h3>
                {data.wip && (
                  <small style={{ color: COLORS.gray }}>
                    {shortDate(data.wip.tanggal)}
                  </small>
                )}
              </div>
              {data.wip ? (
                <>
                  <WipBars wip={data.wip} />
                  <p style={{ fontSize: 13, marginTop: 14 }}>
                    Total WIP: <strong><AnimatedNumber value={data.wip.totalM3} /> M³</strong>
                  </p>
                </>
              ) : (
                <p style={{ color: COLORS.gray, fontSize: 13 }}>Belum ada data Stok WIP.</p>
              )}
            </div>

            {/* Shift + status */}
            <div className="content-card">
              <div className="card-heading" style={{ marginBottom: 14 }}>
                <h3>Perbandingan Shift</h3>
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ textAlign: 'left', borderBottom: '1px solid #e5e7eb' }}>
                    <th style={{ padding: '8px 6px' }}>Shift</th>
                    <th style={{ padding: '8px 6px', textAlign: 'right' }}>STBJ (M³)</th>
                    <th style={{ padding: '8px 6px', textAlign: 'right' }}>Rendemen</th>
                    <th style={{ padding: '8px 6px', textAlign: 'right' }}>Reject</th>
                  </tr>
                </thead>
                <tbody>
                  {['SHIFT A', 'SHIFT B'].map((s) => (
                    <tr key={s} style={{ borderBottom: '1px solid #f3f4f6' }}>
                      <td style={{ padding: '8px 6px' }}>{s}</td>
                      <td style={{ padding: '8px 6px', textAlign: 'right' }}>{fmt(data.shifts[s].stbjM3)}</td>
                      <td style={{ padding: '8px 6px', textAlign: 'right' }}>{fmt(data.shifts[s].rendemenPct)}%</td>
                      <td style={{ padding: '8px 6px', textAlign: 'right' }}>{fmt(data.shifts[s].rejectPct)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid #e5e7eb' }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 8 }}>
                  Status input hari ini ({shortDate(data.todayStatus.tanggal)})
                </div>
                <div style={{ marginBottom: 4 }}>
                  <StatusDot done={data.todayStatus.produksi['SHIFT A']} label="Produksi A" />
                  <StatusDot done={data.todayStatus.produksi['SHIFT B']} label="Produksi B" />
                </div>
                <div>
                  <StatusDot done={!!data.todayStatus.wip} label="Stok WIP (1x per hari)" />
                </div>
              </div>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
