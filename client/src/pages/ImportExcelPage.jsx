import { useMemo, useRef, useState } from 'react';
import { FileUp, RefreshCw, Save, AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Info } from 'lucide-react';
import { API_BASE, friendlyError } from '../lib/api';
import { toast } from '../lib/toast';
import { confirmDialog } from '../lib/confirm';

// ---------------------------------------------------------------------------
// Import Laporan Excel (file "Laporan Produksi" bulanan: sheet bulan + WIP FB / WIP CORE / WIP PLYWOOD).
// Alur: pilih file -> pilih tanggal (satu hari / rentang) -> pratinjau perubahan (database vs Excel)
// -> centang yang mau disimpan -> Simpan. Server yang membaca file & menghitung ulang semua angka otomatis
// dengan rumus yang sama dengan halaman Input Produksi / Stok WIP (lihat src/utils/laporanImport.js).
// ---------------------------------------------------------------------------
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const fmtTanggal = (iso) => {
  const d = new Date(`${iso}T00:00:00`);
  return `${HARI[d.getDay()]}, ${d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}`;
};
const fmtVal = (v) => {
  if (v === '' || v === null || v === undefined) return '—';
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n.toLocaleString('id-ID', { maximumFractionDigits: 6 }) : String(v);
};

const KIND = {
  ubah: { label: 'Ubah', bg: 'var(--bg-blue-soft, #e8f0fe)', fg: 'var(--tx-blue, #1d4ed8)' },
  isi: { label: 'Isi', bg: 'var(--bg-brand, #e7f6ec)', fg: 'var(--tx-green, #15803d)' },
  hapus: { label: 'Kosongkan', bg: 'var(--bg-red-soft, #fdeceb)', fg: 'var(--tx-red, #b42318)' },
  ikut: { label: 'Ikut', bg: 'var(--bg-mute, #f1f5f9)', fg: 'var(--tx-2, #475569)' },
  pindah: { label: 'Pindah baris', bg: 'var(--bg-amber-soft, #fff4e0)', fg: 'var(--tx-amber, #b45309)' },
};

const targetTitle = (t) => (t.type === 'wip' ? 'Stok WIP (F/B, Core, Plywood)' : `Produksi Harian — ${t.shift === 'SHIFT A' ? 'Shift A' : 'Shift B'}`);

export default function ImportExcelPage() {
  const fileRef = useRef(null);
  const [file, setFile] = useState(null);
  const [mode, setMode] = useState('single'); // single | range
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const [selTargets, setSelTargets] = useState({}); // targetKey -> bool
  const [excluded, setExcluded] = useState({}); // changeId -> true
  const [open, setOpen] = useState({}); // targetKey -> bool
  const [lastResult, setLastResult] = useState(null);

  const runPreview = async (f = file, opts = {}) => {
    if (!f) return;
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({ name: f.name });
      const a = opts.from ?? from;
      const b = opts.to ?? (mode === 'single' ? a : to);
      if (a) qs.set('from', a);
      if (b) qs.set('to', b);
      const res = await fetch(`${API_BASE}/api/import/laporan/preview?${qs}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: f,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || `Gagal membaca file (kode ${res.status}).`);
      setPreview(data);
      setFrom(data.range.from);
      setTo(data.range.to);
      if (data.range.from !== data.range.to) setMode('range');
      // default: semua data yang punya perubahan dicentang; perubahan "pindah baris" tidak dicentang
      const st = {};
      const ex = {};
      const op = {};
      data.days.forEach((d) => d.targets.forEach((t) => {
        st[t.key] = t.changes.length > 0;
        op[t.key] = t.changes.length > 0 && t.changes.length <= 40;
        t.changes.forEach((c) => { if (c.defaultOff) ex[c.id] = true; });
      }));
      setSelTargets(st);
      setExcluded(ex);
      setOpen(op);
    } catch (e) {
      setPreview(null);
      setError(friendlyError(e));
    } finally {
      setLoading(false);
    }
  };

  const onPickFile = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!/\.xlsx$/i.test(f.name)) {
      toast.error('Format file', 'Pilih file Excel .xlsx (bukan .xls / .csv).');
      return;
    }
    setFile(f);
    setLastResult(null);
    setFrom('');
    setTo('');
    setMode('single');
    runPreview(f, { from: '', to: '' }); // tanpa tanggal -> server memilih tanggal terakhir yang terisi
  };

  const allTargets = useMemo(() => (preview ? preview.days.flatMap((d) => d.targets) : []), [preview]);
  const chosenCount = useMemo(
    () => allTargets.filter((t) => selTargets[t.key]).reduce((s, t) => s + t.changes.filter((c) => !excluded[c.id]).length, 0),
    [allTargets, selTargets, excluded]
  );
  const chosenTargets = allTargets.filter((t) => selTargets[t.key] && t.changes.some((c) => !excluded[c.id]));

  const toggleChange = (id) => setExcluded((p) => ({ ...p, [id]: !p[id] }));
  const setAllInTarget = (t, on) => setExcluded((p) => {
    const n = { ...p };
    t.changes.forEach((c) => { n[c.id] = !on; });
    return n;
  });

  const handleSave = async () => {
    if (!preview || !chosenTargets.length) return;
    const newOnes = chosenTargets.filter((t) => !t.exists).length;
    const ok = await confirmDialog({
      title: 'Simpan hasil import?',
      message: `${chosenCount} perubahan pada ${chosenTargets.length} data akan disimpan${newOnes ? ` (${newOnes} data baru)` : ''}. Angka otomatis (total, M³, rendemen, dll.) dihitung ulang seperti saat disimpan dari halaman input.`,
      confirmText: 'Simpan',
    });
    if (!ok) return;
    setSaving(true);
    try {
      const expect = {};
      chosenTargets.forEach((t) => { expect[t.key] = t.baseUpdatedAt; });
      const res = await fetch(`${API_BASE}/api/import/laporan/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          importId: preview.importId,
          targets: chosenTargets.map((t) => t.key),
          exclude: Object.keys(excluded).filter((k) => excluded[k]),
          expect,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || `Gagal menyimpan (kode ${res.status}).`);
      setLastResult(data);
      const conflicts = (data.results || []).filter((r) => r.status === 'conflict');
      if (conflicts.length) toast.warning('Sebagian tidak disimpan', `${conflicts.length} data berubah sejak pratinjau — lihat keterangan.`);
      else toast.success('Import tersimpan', data.message);
      await runPreview(file, { from: preview.range.from, to: preview.range.to });
    } catch (e) {
      toast.error('Import gagal', friendlyError(e));
    } finally {
      setSaving(false);
    }
  };

  const available = preview?.availableDates || [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 1180 }}>
      <div className="content-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
          <FileUp size={20} color="var(--brand-600)" />
          <h2 style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>Import Laporan Produksi dari Excel</h2>
        </div>
        <p style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.55, margin: '0 0 14px' }}>
          Pakai file <b>Laporan Produksi</b> bulanan (sheet bulan, WIP FB, WIP CORE, WIP PLYWOOD). Yang diambil hanya kolom <b>input</b>;
          total, M³, rendemen, ratio, dan ringkasan WIP dihitung ulang dengan rumus aplikasi. Kolom yang memang tidak ada di Excel
          (mis. Repair Back Kampung, Stok Awal Log, Output Press Dryer Core) tidak diubah. Data baru tersimpan atas nama Anda.
        </p>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
          <div>
            <input ref={fileRef} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={onPickFile} style={{ display: 'none' }} />
            <button type="button" className="btn btn-primary" onClick={() => { if (fileRef.current) { fileRef.current.value = ''; fileRef.current.click(); } }} disabled={loading || saving}>
              <FileUp size={16} /> {file ? 'Ganti file' : 'Pilih file Excel'}
            </button>
          </div>
          {file && (
            <div style={{ fontSize: 13, color: 'var(--text-2)', paddingBottom: 9 }}>
              <b>{file.name}</b> <span style={{ color: 'var(--muted)' }}>({(file.size / 1024).toFixed(0)} KB)</span>
            </div>
          )}
        </div>

        {preview && (
          <div style={{ marginTop: 16, display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label>Pilih tanggal</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className={`btn btn-sm ${mode === 'single' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => { setMode('single'); setTo(from); }}>Satu tanggal</button>
                <button type="button" className={`btn btn-sm ${mode === 'range' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setMode('range')}>Rentang</button>
              </div>
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label>{mode === 'single' ? 'Tanggal' : 'Dari'}</label>
              <select className="input" value={from} onChange={(e) => { setFrom(e.target.value); if (mode === 'single' || e.target.value > to) setTo(e.target.value); }} style={{ minWidth: 210 }}>
                {available.map((d) => <option key={d} value={d}>{fmtTanggal(d)}</option>)}
              </select>
            </div>
            {mode === 'range' && (
              <div className="form-field" style={{ marginBottom: 0 }}>
                <label>Sampai</label>
                <select className="input" value={to} onChange={(e) => setTo(e.target.value)} style={{ minWidth: 210 }}>
                  {available.filter((d) => d >= from).map((d) => <option key={d} value={d}>{fmtTanggal(d)}</option>)}
                </select>
              </div>
            )}
            <button type="button" className="btn btn-secondary" onClick={() => runPreview(file, { from, to: mode === 'single' ? from : to })} disabled={loading || saving}>
              <RefreshCw size={15} /> Tampilkan pratinjau
            </button>
          </div>
        )}
        {preview && (
          <div style={{ marginTop: 10, fontSize: 12, color: 'var(--muted)' }}>
            Sheet dibaca: {preview.sheets.monthly}{preview.sheets.fb ? `, ${preview.sheets.fb.trim()}` : ''}{preview.sheets.core ? `, ${preview.sheets.core}` : ''}{preview.sheets.plywood ? `, ${preview.sheets.plywood}` : ''} ·
            Tanggal terisi di file: {available.length ? `${fmtTanggal(available[0])} s/d ${fmtTanggal(available[available.length - 1])}` : '-'}
          </div>
        )}
        {loading && <div style={{ marginTop: 12, fontSize: 13, color: 'var(--muted)' }}>Membaca file & membandingkan dengan database…</div>}
        {error && (
          <div style={{ marginTop: 12, padding: '10px 12px', borderRadius: 10, background: 'var(--bg-red-soft, #fdeceb)', color: 'var(--tx-red, #b42318)', fontSize: 13, display: 'flex', gap: 8 }}>
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} /> {error}
          </div>
        )}
      </div>

      {lastResult && (
        <div className="content-card" style={{ borderLeft: '4px solid var(--brand-600)' }}>
          <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 6 }}>Hasil simpan terakhir</div>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: 1.7 }}>
            {(lastResult.results || []).map((r) => (
              <li key={r.key}>
                {r.key.replace('|', ' — ')}:{' '}
                {r.status === 'updated' && <span style={{ color: 'var(--tx-green, #15803d)' }}>diperbarui ({r.changes} kolom)</span>}
                {r.status === 'created' && <span style={{ color: 'var(--tx-green, #15803d)' }}>dibuat baru ({r.changes} kolom)</span>}
                {r.status === 'conflict' && <span style={{ color: 'var(--tx-red, #b42318)' }}>{r.message}</span>}
                {r.status === 'skip' && <span style={{ color: 'var(--muted)' }}>{r.message}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {preview && preview.days.map((day) => (
        <div key={day.tanggal} className="content-card">
          <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 10 }}>{fmtTanggal(day.tanggal)}</div>
          {day.warnings.length > 0 && <WarnBox items={day.warnings} />}
          {day.targets.length === 0 && <div style={{ fontSize: 13, color: 'var(--muted)' }}>Tidak ada data di Excel maupun database untuk tanggal ini.</div>}
          {day.targets.map((t) => {
            const active = t.changes.filter((c) => !excluded[c.id]).length;
            const isOpen = open[t.key];
            return (
              <div key={t.key} style={{ border: '1px solid var(--border)', borderRadius: 12, marginTop: 10, overflow: 'hidden' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', background: 'var(--surface-2, #f8fafc)', flexWrap: 'wrap' }}>
                  <input
                    type="checkbox"
                    checked={!!selTargets[t.key] && t.changes.length > 0}
                    disabled={!t.changes.length}
                    onChange={(e) => setSelTargets((p) => ({ ...p, [t.key]: e.target.checked }))}
                    aria-label={`Simpan ${targetTitle(t)}`}
                  />
                  <button type="button" onClick={() => setOpen((p) => ({ ...p, [t.key]: !p[t.key] }))} style={{ background: 'none', border: 'none', padding: 0, display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 14, cursor: 'pointer', color: 'var(--text)' }}>
                    {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />} {targetTitle(t)}
                  </button>
                  <span style={{ fontSize: 12, padding: '2px 8px', borderRadius: 999, background: t.exists ? 'var(--bg-mute, #eef2f7)' : 'var(--bg-brand, #e7f6ec)', color: t.exists ? 'var(--tx-2, #475569)' : 'var(--tx-green, #15803d)' }}>
                    {t.exists ? `Sudah ada${t.updatedBy ? ` · terakhir oleh ${t.updatedBy}` : ''}` : 'Belum ada — dibuat baru'}
                  </span>
                  <span style={{ marginLeft: 'auto', fontSize: 13, color: t.changes.length ? 'var(--text-2)' : 'var(--tx-green, #15803d)', display: 'flex', alignItems: 'center', gap: 6 }}>
                    {t.changes.length ? `${active} / ${t.changes.length} perubahan dipilih` : (<><CheckCircle2 size={15} /> Sudah sama dengan Excel</>)}
                  </span>
                </div>
                {isOpen && (
                  <div style={{ padding: '6px 12px 12px' }}>
                    {t.warnings.length > 0 && <WarnBox items={t.warnings} />}
                    {t.changes.length > 0 && (
                      <>
                        <div style={{ display: 'flex', gap: 8, margin: '6px 0' }}>
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAllInTarget(t, true)}>Centang semua</button>
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAllInTarget(t, false)}>Hapus centang</button>
                        </div>
                        <ChangeTable changes={t.changes} excluded={excluded} onToggle={toggleChange} />
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ))}

      {preview && allTargets.some((t) => t.changes.length) && (
        <div className="content-card" style={{ position: 'sticky', bottom: 12, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', boxShadow: 'var(--shadow-md, 0 6px 20px rgba(0,0,0,.08))' }}>
          <Info size={16} color="var(--muted)" />
          <span style={{ fontSize: 13, color: 'var(--text-2)' }}>
            {chosenCount} perubahan dipilih pada {chosenTargets.length} data. Baris berwarna oranye = perlu dicek (perubahan besar / pindah baris).
          </span>
          <button type="button" className="btn btn-primary" style={{ marginLeft: 'auto' }} onClick={handleSave} disabled={saving || loading || !chosenTargets.length}>
            <Save size={16} /> {saving ? 'Menyimpan…' : 'Simpan yang dipilih'}
          </button>
        </div>
      )}
    </div>
  );
}

function WarnBox({ items }) {
  return (
    <div style={{ margin: '6px 0', padding: '8px 12px', borderRadius: 10, background: 'var(--bg-amber-soft, #fff8e6)', color: 'var(--tx-amber, #8a5a00)', fontSize: 12.5, lineHeight: 1.55 }}>
      {items.map((w, i) => (
        <div key={i} style={{ display: 'flex', gap: 6 }}><AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 2 }} /> <span>{w}</span></div>
      ))}
    </div>
  );
}

function ChangeTable({ changes, excluded, onToggle }) {
  let lastSection = null;
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
        <thead>
          <tr style={{ textAlign: 'left', color: 'var(--muted)', borderBottom: '1px solid var(--border)' }}>
            <th style={{ padding: '6px 4px', width: 28 }} />
            <th style={{ padding: '6px 4px' }}>Kolom</th>
            <th style={{ padding: '6px 4px', textAlign: 'right' }}>Database</th>
            <th style={{ padding: '6px 4px', textAlign: 'right' }}>Excel → disimpan</th>
            <th style={{ padding: '6px 4px' }}>Jenis</th>
            <th style={{ padding: '6px 4px' }}>Sel</th>
          </tr>
        </thead>
        <tbody>
          {changes.map((c) => {
            const k = KIND[c.kind] || KIND.ubah;
            const head = c.section !== lastSection ? c.section : null;
            lastSection = c.section;
            const warn = c.flag === 'besar' || c.kind === 'pindah';
            return [
              head && (
                <tr key={`${c.id}-h`}>
                  <td colSpan={6} style={{ padding: '10px 4px 4px', fontWeight: 700, color: 'var(--text-2)' }}>{head}</td>
                </tr>
              ),
              <tr key={c.id} style={{ borderBottom: '1px solid var(--border)', background: warn ? 'var(--bg-amber-soft, #fffaf0)' : undefined, opacity: excluded[c.id] ? 0.5 : 1 }}>
                <td style={{ padding: '5px 4px' }}>
                  <input type="checkbox" checked={!excluded[c.id]} onChange={() => onToggle(c.id)} aria-label={`Pakai ${c.label}`} />
                </td>
                <td style={{ padding: '5px 4px' }}>
                  {c.label}
                  {c.flag === 'besar' && <span style={{ marginLeft: 6, color: 'var(--tx-amber, #b45309)', fontWeight: 600 }}>⚠ beda jauh, cek Excel</span>}
                  {c.note && <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>{c.note}</div>}
                </td>
                <td style={{ padding: '5px 4px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: 'var(--muted)' }}>{fmtVal(c.old)}</td>
                <td style={{ padding: '5px 4px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>{fmtVal(c.new)}</td>
                <td style={{ padding: '5px 4px' }}>
                  <span style={{ fontSize: 11.5, padding: '2px 7px', borderRadius: 999, background: k.bg, color: k.fg, whiteSpace: 'nowrap' }}>{k.label}</span>
                </td>
                <td style={{ padding: '5px 4px', color: 'var(--muted)', whiteSpace: 'nowrap' }} title={c.formula ? `=${c.formula}` : undefined}>{c.cell || '—'}</td>
              </tr>,
            ];
          })}
        </tbody>
      </table>
    </div>
  );
}
