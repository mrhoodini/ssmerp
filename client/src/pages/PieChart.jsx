// Diagram lingkaran (pie) SVG tanpa library tambahan.
// Dipakai di Detail Laporan (Komposisi Stok Plywood) dan Dashboard.
// data: [{ key, label, value, pcs?, color }] — value = M³ (dasar persentase)

// Warna tetap per ketebalan supaya sama di Laporan, Dashboard & Excel
// (Excel: lihat PIE_COLORS di src/utils/detailExport.js)
export const THICKNESS_COLORS = {
  '2.5': '#178a43',
  '2.7': '#d97706',
  '3.6': '#2563eb',
  '4.6': '#9333ea',
};

const nf = (v, d) =>
  Number(v || 0).toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });

function slicePath(cx, cy, r, a0, a1) {
  const pt = (a) => [cx + r * Math.sin(a), cy - r * Math.cos(a)];
  const [x0, y0] = pt(a0);
  const [x1, y1] = pt(a1);
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M${cx},${cy} L${x0},${y0} A${r},${r} 0 ${large} 1 ${x1},${y1} Z`;
}

export default function PieChart({
  data, size = 190, unit = 'M³', totalLabel = 'Total', pcsUnit = 'Pcs', showPcs = true,
  labelHeader = 'Ketebalan', decimals = 4, // decimals = jumlah desimal kolom nilai (4 untuk M³, 0 untuk Pcs)
}) {
  const total = data.reduce((s, d) => s + (d.value > 0 ? d.value : 0), 0);
  if (!(total > 0)) {
    return <div style={{ fontSize: 12, color: 'var(--tx-mute, #6b7280)' }}>Belum ada data untuk diagram.</div>;
  }

  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2 - 2;
  let angle = 0;
  const slices = data
    .filter((d) => d.value > 0)
    .map((d) => {
      const frac = d.value / total;
      const a0 = angle;
      angle += frac * Math.PI * 2;
      return { ...d, frac, a0, a1: angle };
    });

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, alignItems: 'center' }}>
      <svg
        viewBox={`0 0 ${size} ${size}`}
        width={size}
        height={size}
        role="img"
        aria-label="Diagram lingkaran komposisi"
        style={{ flex: '0 0 auto', maxWidth: '100%' }}
      >
        {slices.length === 1 ? (
          <circle cx={cx} cy={cy} r={r} fill={slices[0].color}>
            <title>{`${slices[0].label}: 100% (${nf(slices[0].value, decimals)} ${unit})`}</title>
          </circle>
        ) : (
          slices.map((s) => (
            <path key={s.key} d={slicePath(cx, cy, r, s.a0, s.a1)} fill={s.color} stroke="var(--surface, #fff)" strokeWidth="1.5">
              <title>{`${s.label}: ${nf(s.frac * 100, 2)}% (${nf(s.value, decimals)} ${unit})`}</title>
            </path>
          ))
        )}
        {slices.map((s) => {
          if (s.frac < 0.06 && slices.length > 1) return null;
          const mid = (s.a0 + s.a1) / 2;
          const lr = slices.length === 1 ? 0 : r * 0.62;
          return (
            <text
              key={`t-${s.key}`}
              x={cx + lr * Math.sin(mid)}
              y={cy - lr * Math.cos(mid) + 4}
              textAnchor="middle"
              fontSize="12"
              fontWeight="700"
              fill="#fff"
              style={{ pointerEvents: 'none' }}
            >
              {nf(s.frac * 100, 1)}%
            </text>
          );
        })}
      </svg>

      <div style={{ flex: '1 1 220px', minWidth: 200 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead>
            <tr style={{ background: 'var(--bg-mute, #f3f4f6)' }}>
              <th style={{ padding: '6px 8px', textAlign: 'left' }}>{labelHeader}</th>
              {showPcs && <th style={{ padding: '6px 8px', textAlign: 'right' }}>{pcsUnit}</th>}
              <th style={{ padding: '6px 8px', textAlign: 'right' }}>{unit}</th>
              <th style={{ padding: '6px 8px', textAlign: 'right' }}>%</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.key} style={{ borderBottom: '1px solid var(--bd-soft, #f3f4f6)' }}>
                <td style={{ padding: '5px 8px' }}>
                  <span
                    style={{
                      display: 'inline-block',
                      width: 10,
                      height: 10,
                      borderRadius: 2,
                      background: d.color,
                      marginRight: 7,
                      verticalAlign: 'baseline',
                    }}
                  />
                  {d.label}
                </td>
                {showPcs && (
                  <td style={{ padding: '5px 8px', textAlign: 'right' }}>{d.pcs ? nf(d.pcs, 0) : '-'}</td>
                )}
                <td style={{ padding: '5px 8px', textAlign: 'right' }}>{d.value ? nf(d.value, decimals) : '-'}</td>
                <td style={{ padding: '5px 8px', textAlign: 'right', fontWeight: 700 }}>
                  {nf((d.value / total) * 100, 2)}%
                </td>
              </tr>
            ))}
            <tr style={{ background: 'var(--bg-soft, #f9fafb)', fontWeight: 700 }}>
              <td style={{ padding: '6px 8px' }}>{totalLabel}</td>
              {showPcs && (
                <td style={{ padding: '6px 8px', textAlign: 'right' }}>
                  {nf(data.reduce((s, d) => s + (d.pcs || 0), 0), 0)}
                </td>
              )}
              <td style={{ padding: '6px 8px', textAlign: 'right' }}>{nf(total, decimals)}</td>
              <td style={{ padding: '6px 8px', textAlign: 'right' }}>100,00%</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
