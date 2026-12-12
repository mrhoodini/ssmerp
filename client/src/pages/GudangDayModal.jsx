import { useEffect, useMemo, useState } from 'react';
import { X, Trash2, Save, Loader2 } from 'lucide-react';
import { apiJson } from '../lib/api';
import { fmtTanggal, fmtNum, fmtRp, fmtWaktu, makeItemIndex } from '../lib/gudang';
import { toast } from '../lib/toast';
import { confirmDialog } from '../lib/confirm';
import { useLiveDoing } from '../lib/liveActivity';

// Detail / Edit satu hari untuk satu jenis transaksi (daftar barang pada tanggal itu)
export default function GudangDayModal({ mode, kind, tanggal, rows: initial, perms, onClose, onChanged }) {
  const isMasuk = kind === 'masuk';
  const canData = perms.canEdit;
  // Harga transaksi masuk diisi manual (Gudang Finance / Manager / Admin / Owner)
  const canHarga = isMasuk && !!perms.editHarga;
  const editing = mode === 'edit';
  useLiveDoing(`${editing ? (canData ? 'Mengedit' : 'Mengisi harga') : 'Melihat detail'} Transaksi ${isMasuk ? 'Masuk' : 'Keluar'} ${fmtTanggal(tanggal)}`);
  const [rows, setRows] = useState(initial);
  const [draft, setDraft] = useState({}); // id -> nilai yang diubah
  const [lookup, setLookup] = useState(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [changed, setChanged] = useState(false);

  useEffect(() => {
    if (editing && canData) apiJson('/api/gudang/lookup').then(setLookup).catch(() => {});
  }, [editing, canData]);

  const index = useMemo(() => makeItemIndex(lookup?.items || []), [lookup]);
  const byKode = index.byKode;
  const val = (r, k) => (draft[r.id] && k in draft[r.id] ? draft[r.id][k] : (r[k] ?? ''));
  const setVal = (r, k, v) => setDraft((d) => ({ ...d, [r.id]: { ...(d[r.id] || {}), [k]: v } }));
  const realKeys = (id) => Object.keys(draft[id] || {}).filter((k) => !k.startsWith('_'));
  const dirtyIds = Object.keys(draft).filter((id) => realKeys(id).length > 0);
  // Ketik KODE -> nama terisi otomatis; ketik NAMA -> kode terisi otomatis
  const onKode = (r, v) => { const kode = v.toUpperCase(); const it = index.byKodeOf(kode); setDraft((d) => ({ ...d, [r.id]: { ...(d[r.id] || {}), kode_barang: kode, _nama: it ? it.nama_barang : '' } })); };
  const onNama = (r, v) => { const { item } = index.byNamaOf(v); setDraft((d) => ({ ...d, [r.id]: { ...(d[r.id] || {}), _nama: v, kode_barang: item ? item.kode_barang : '' } })); };
  const namaOf = (r) => (draft[r.id] && '_nama' in draft[r.id] ? draft[r.id]._nama : r.nama_barang);

  // Harga: isi harga satuan -> total = qty x harga; isi total -> harga satuan = total / qty
  const toNum = (v) => Number(String(v).replace(',', '.'));
  const round = (n, d) => Math.round(n * 10 ** d) / 10 ** d;
  const dr = (r) => draft[r.id] || {};
  const hargaVal = (r) => ('harga_satuan' in dr(r) ? dr(r).harga_satuan : (r.harga_satuan ?? ''));
  const totalVal = (r) => {
    if (dr(r)._last === 't') return dr(r).total_harga;
    const h = hargaVal(r);
    if (h === '' || h === null) return '';
    const q = toNum(val(r, 'qty'));
    return Number.isFinite(q) ? round(q * toNum(h), 2) : '';
  };
  const onHarga = (r, v) => setDraft((d) => ({ ...d, [r.id]: { ...(d[r.id] || {}), harga_satuan: v, _last: 'h' } }));
  const onTotal = (r, v) => setDraft((d) => {
    const cur = d[r.id] || {};
    const q = toNum('qty' in cur ? cur.qty : r.qty);
    const h = v === '' ? '' : q > 0 ? round(toNum(v) / q, 6) : '';
    return { ...d, [r.id]: { ...cur, total_harga: v, harga_satuan: h, _last: 't' } };
  });
  const unpriced = isMasuk && perms.viewHarga ? rows.filter((r) => r.harga_satuan === null || r.harga_satuan === undefined).length : 0;
  const totalHari = isMasuk && perms.viewHarga ? rows.reduce((a, r) => a + (r.total_harga || 0), 0) : 0;

  const close = () => { onClose(); if (changed) onChanged(); };

  const save = async () => {
    setErr('');
    setSaving(true);
    let done = 0;
    try {
      for (const id of dirtyIds) {
        const r = rows.find((x) => String(x.id) === id);
        const body = {};
        const dd = draft[id];
        Object.entries(dd).forEach(([k, v]) => {
          if (k.startsWith('_') || k === 'harga_satuan' || k === 'total_harga') return;
          if (String(v) === String(r[k] ?? '')) return;
          if (canData) body[k] = v;
        });
        if (canHarga && ('harga_satuan' in dd || 'total_harga' in dd)) {
          if (dd._last === 't') {
            if (String(dd.total_harga) !== String(r.total_harga ?? '')) body.total_harga = dd.total_harga === '' ? null : dd.total_harga;
          } else if (String(dd.harga_satuan) !== String(r.harga_satuan ?? '')) {
            body.harga_satuan = dd.harga_satuan === '' ? null : dd.harga_satuan;
          }
        }
        if (Object.keys(body).length === 0) continue;
        if ('qty' in body && !(Number(String(body.qty).replace(',', '.')) > 0)) throw new Error(`${r.kode_barang}: qty harus lebih dari 0.`);
        if ('kode_barang' in body && lookup && !byKode.has(String(body.kode_barang).toUpperCase())) throw new Error(`Kode ${body.kode_barang} tidak ada di Master Gudang.`);
        const res = await apiJson(`/api/gudang/${kind}/${id}`, { method: 'PUT', body });
        setRows((rs) => rs.map((x) => (x.id === res.row.id ? res.row : x)));
        setDraft((d) => { const n = { ...d }; delete n[id]; return n; });
        done += 1;
      }
      if (done) { setChanged(true); toast.success('Perubahan disimpan', `${done} baris diperbarui.`); }
      else toast.info('Tidak ada perubahan', 'Belum ada kolom yang diubah.');
    } catch (e) {
      setErr(e.message);
      if (done) setChanged(true);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (r) => {
    const ok = await confirmDialog({
      title: 'Hapus baris ini?',
      message: `${r.kode_barang} — ${r.nama_barang}\nQty ${fmtNum(r.qty)} ${r.satuan}`,
      confirmText: 'Hapus',
      danger: true,
    });
    if (!ok) return;
    try {
      await apiJson(`/api/gudang/${kind}/${r.id}`, { method: 'DELETE' });
      setRows((rs) => rs.filter((x) => x.id !== r.id));
      setChanged(true);
      toast.success('Baris dihapus', r.kode_barang);
    } catch (e) {
      toast.error('Gagal menghapus', e.message);
    }
  };

  const input = (r, k, props = {}) => (
    <input className="input" value={val(r, k)} onChange={(e) => setVal(r, k, e.target.value)} disabled={!canData} {...props} />
  );

  // Kolom harga transaksi masuk: isian (dengan awalan Rp) atau tampilan saja
  const hargaInputs = (r) => (
    <>
      <td className="num">
        <span className="rp-field">
          <span className="rp-pre">Rp</span>
          <input className={`input gd-harga-input ${hargaVal(r) === '' || hargaVal(r) === null ? 'gd-need' : ''}`} type="number" min="0" step="any" value={hargaVal(r) ?? ''} placeholder="per unit" aria-label={`Harga satuan ${r.kode_barang}`} onChange={(e) => onHarga(r, e.target.value)} />
        </span>
      </td>
      <td className="num">
        <span className="rp-field">
          <span className="rp-pre">Rp</span>
          <input className="input gd-harga-input" type="number" min="0" step="any" value={totalVal(r)} placeholder="total" aria-label={`Total harga ${r.kode_barang}`} onChange={(e) => onTotal(r, e.target.value)} />
        </span>
      </td>
    </>
  );
  const hargaCells = (r) => (
    <>
      <td className="num">{r.harga_satuan != null ? fmtRp(r.harga_satuan) : <span className="gd-nopice">belum diisi</span>}</td>
      <td className="num">{r.total_harga != null ? fmtRp(r.total_harga) : '-'}</td>
    </>
  );
  const totalNilaiKeluar = !isMasuk && perms.viewConsumption ? rows.reduce((a, r) => a + (r.consumption || 0), 0) : 0;

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={() => !saving && close()}>
      <div className="modal-card gd-day-modal" role="dialog" aria-modal="true" aria-labelledby="gdd-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="mg-modal-head">
          <div className="modal-title" id="gdd-title">
            {editing ? (canData ? 'Edit' : 'Isi Harga') : 'Detail'} {isMasuk ? 'Transaksi Masuk' : 'Transaksi Keluar'} — {fmtTanggal(tanggal)}
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={close}><X size={14} /> Tutup</button>
        </div>
        {(editing && canHarga && !canData) && (
          <p className="gd-modal-note">Anda mengisi <b>harga</b>: ketik <b>harga satuan</b> (total terisi otomatis = qty × harga) atau ketik <b>total harga</b> (harga satuan terisi otomatis = total ÷ qty). Kolom lain hanya untuk dilihat.</p>
        )}
        {isMasuk && perms.viewHarga && (
          <div className="gd-modal-stats">
            <span>Total harga hari ini: <b>{fmtRp(Math.round(totalHari))}</b></span>
            {unpriced > 0 ? <span className="warn">{unpriced} barang belum ada harga</span> : <span className="ok">Semua barang sudah ada harga</span>}
          </div>
        )}
        {!isMasuk && perms.viewConsumption && !editing && (
          <div className="gd-modal-stats">
            <span>Total nilai keluar hari ini: <b>{fmtRp(Math.round(totalNilaiKeluar))}</b></span>
          </div>
        )}
        {err && <div className="alert alert-error" role="alert">{err}</div>}

        <div className="u-table-wrap gd-day-scroll">
          <table className="gd-grid gd-day-table">
            <thead>
              <tr>
                <th className="gd-n">#</th>
                {isMasuk ? (
                  <><th>No SJ</th><th>Kode</th><th>Nama Barang</th><th>UoM</th><th className="num">Qty</th><th>Supplier</th><th>PIC</th><th>Catatan</th>
                    {perms.viewHarga && <><th className="num">Harga Satuan</th><th className="num">Total Harga</th></>}</>
                ) : (
                  <><th>No PB</th><th>Kode</th><th>Nama Barang</th><th className="num">Qty</th><th>UoM</th><th>Departemen</th><th>Area</th><th>Shift</th><th>Kategori</th>
                    {perms.viewConsumption && !editing && <th className="num">Total Nilai Keluar</th>}</>
                )}
                {editing && canData && <th className="gd-act" />}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const dirty = realKeys(r.id).length > 0;
                const info = editing ? index.byKodeOf(val(r, 'kode_barang')) : null;
                return (
                  <tr key={r.id} className={dirty ? 'gd-dirty' : ''} title={r.created_by_name ? `Diinput ${r.created_by_name} · ${fmtWaktu(r.created_at)}${r.updated_by_name && r.updated_at !== r.created_at ? ` — diubah ${r.updated_by_name} · ${fmtWaktu(r.updated_at)}` : ''}` : undefined}>
                    <td className="gd-n">{i + 1}</td>
                    {editing && canData ? (
                      isMasuk ? (
                        <>
                          <td>{input(r, 'no_sj', { className: 'input gd-w-md' })}</td>
                          <td className="gd-kode-col">{input(r, 'kode_barang', { list: 'gdd-items', onChange: (e) => onKode(r, e.target.value) })}</td>
                          <td className="gd-nama"><input className="input gd-w-nama" list="gdd-names" value={namaOf(r)} disabled={!canData} onChange={(e) => onNama(r, e.target.value)} /></td>
                          <td>{info ? info.satuan : r.satuan}</td>
                          <td className="gd-qty-col">{input(r, 'qty', { type: 'number', min: '0', step: 'any' })}</td>
                          <td>{input(r, 'nama_supplier', { list: 'gdd-sup', className: 'input gd-w-lg' })}</td>
                          <td>{input(r, 'nama_pic', { className: 'input gd-w-md' })}</td>
                          <td>{input(r, 'catatan', { className: 'input gd-w-lg' })}</td>
                          {perms.viewHarga && (canHarga ? (
                            hargaInputs(r)
                          ) : hargaCells(r))}
                        </>
                      ) : (
                        <>
                          <td>{input(r, 'no_pb', { className: 'input gd-w-md' })}</td>
                          <td className="gd-kode-col">{input(r, 'kode_barang', { list: 'gdd-items', onChange: (e) => onKode(r, e.target.value) })}</td>
                          <td className="gd-nama"><input className="input gd-w-nama" list="gdd-names" value={namaOf(r)} disabled={!canData} onChange={(e) => onNama(r, e.target.value)} /></td>
                          <td className="gd-qty-col">{input(r, 'qty', { type: 'number', min: '0', step: 'any' })}</td>
                          <td>{info ? info.satuan : r.satuan}</td>
                          <td>
                            <select className="input" value={val(r, 'departemen')} disabled={!canData} onChange={(e) => setVal(r, 'departemen', e.target.value)}>
                              <option value="">—</option>
                              {[...new Set([...(lookup?.departemen || []), val(r, 'departemen')].filter(Boolean))].map((d) => <option key={d} value={d}>{d}</option>)}
                            </select>
                          </td>
                          <td>{input(r, 'area', { list: 'gdd-area', className: 'input gd-w-md' })}</td>
                          <td>
                            <select className="input" value={val(r, 'shift')} disabled={!canData} onChange={(e) => setVal(r, 'shift', e.target.value)}>
                              <option value="">—</option><option value="A">A</option><option value="B">B</option><option value="NS">NS</option>
                            </select>
                          </td>
                          <td>{r.kategori || '-'}</td>
                        </>
                      )
                    ) : isMasuk ? (
                      <>
                        <td>{r.no_sj || '-'}</td><td><b className="mg-kode">{r.kode_barang}</b></td><td className="gd-nama">{r.nama_barang}</td><td>{r.satuan}</td>
                        <td className="num">{fmtNum(r.qty)}</td><td>{r.nama_supplier || '-'}</td><td>{r.nama_pic || '-'}</td><td className="gd-nama">{r.catatan || '-'}</td>
                        {perms.viewHarga && (editing && canHarga ? (
                          hargaInputs(r)
                        ) : hargaCells(r))}
                      </>
                    ) : (
                      <>
                        <td>{r.no_pb || '-'}</td><td><b className="mg-kode">{r.kode_barang}</b></td><td className="gd-nama">{r.nama_barang}</td>
                        <td className="num">{fmtNum(r.qty)}</td><td>{r.satuan}</td><td>{r.departemen || '-'}</td><td>{r.area || '-'}</td><td>{r.shift || '-'}</td><td>{r.kategori || '-'}</td>
                        {perms.viewConsumption && <td className="num">{fmtRp(Math.round(r.consumption || 0))}</td>}
                      </>
                    )}
                    {editing && canData && (
                      <td className="gd-act"><button type="button" className="btn btn-sm u-del" title="Hapus baris ini" onClick={() => remove(r)}><Trash2 size={14} /> Hapus</button></td>
                    )}
                  </tr>
                );
              })}
              {rows.length === 0 && <tr><td colSpan={12} className="u-muted" style={{ padding: 18, textAlign: 'center' }}>Semua baris pada tanggal ini sudah dihapus.</td></tr>}
            </tbody>
          </table>
        </div>
        {editing && (
          <>
            <datalist id="gdd-items">{(lookup?.items || []).map((i) => <option key={i.kode_barang} value={i.kode_barang} label={`${i.nama_barang} (${i.satuan})`} />)}</datalist>
            <datalist id="gdd-names">{(lookup?.items || []).map((i) => <option key={i.kode_barang} value={i.nama_barang} label={i.kode_barang} />)}</datalist>
            <datalist id="gdd-sup">{(lookup?.supplier || []).map((v) => <option key={v} value={v} />)}</datalist>
            <datalist id="gdd-area">{(lookup?.area || []).map((v) => <option key={v} value={v} />)}</datalist>
          </>
        )}
        <div className="modal-actions">
          <span className="gd-count" style={{ marginRight: 'auto' }}>{fmtNum(rows.length)} baris{editing && dirtyIds.length ? ` · ${dirtyIds.length} diubah` : ''}</span>
          {editing && (
            <button type="button" className="btn btn-primary" onClick={save} disabled={saving || dirtyIds.length === 0}>
              {saving ? <Loader2 size={16} className="spin" /> : <Save size={16} />} Simpan perubahan
            </button>
          )}
          <button type="button" className="btn btn-secondary" onClick={close} disabled={saving}>Tutup</button>
        </div>
      </div>
    </div>
  );
}

