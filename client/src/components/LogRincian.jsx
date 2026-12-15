import { useState } from 'react';
import {
  AlertTriangle, Trash2, Truck, Ruler, Wallet, ChevronDown, ChevronUp, Plus, Minus, Tags, Undo2,
} from 'lucide-react';
import AlamatPicker from './AlamatPicker';
import JenisKayuPicker from './JenisKayuPicker';
import { HargaLogTable } from './HargaLog';
import { fmtTanggal } from '../lib/gudang';
import { BANDS, hitungBands, setBandValue, fmtPcs, fmtVol, fmtRp, toNum } from '../lib/stokLog';

// Diameter yang dipakai sepanjang 2026 (SSM Rekap Volume). 19 dan 50 Up tidak pernah terisi, jadi disembunyikan
// sampai diminta (atau otomatis tampil kalau sudah ada isinya). Diameter 20 sudah digabung ke 20–24.
const MAIN_BANDS = ['20 - 24', '25 - 29', '30 - 39', '40 Up'];
const EXTRA_BANDS = BANDS.filter((b) => !MAIN_BANDS.includes(b));
const digits = (s) => String(s ?? '').replace(/\D/g, '');
const decimal = (s) => String(s ?? '').replace(/[^\d.,]/g, '');
const rupiah = (s) => (digits(s) ? Number(digits(s)).toLocaleString('id-ID') : '');
const bandLabel = (b) => b.replace(' - ', '–');

// Satu No Induk = satu baris SSM Rekap Volume: data pengiriman, rincian per diameter (Btg, Qty, Price <-> Total),
// lalu Total, PPh 22 (0,25%), Net Payment, dan pembayaran. Pcs dan volume dihitung dari rincian.
// harian (edit per tanggal): data pengiriman langsung bisa diisi walau kartu diringkas; "Rincian & harga" membuka sisanya.
// diubah + onUndo: tanda kartu ini berbeda dari data tersimpan, dan tombol untuk mengembalikannya.
export default function LogEntry({
  v, onChange, today, index = null, warn = '', autoFocus = false, onRemove = null,
  open = true, onToggle = null, onAddAlamat, error = false, harga = null, jenisWajib = true, harian = false, diubah = false, onUndo = null,
}) {
  const h = hitungBands(v.bands);
  const set = (f, val) => onChange({ ...v, [f]: val });
  // Price dan Total saling mengisi otomatis (lihat setBandValue); dua-duanya tetap bisa diketik
  const setBand = (b, f, val) => onChange({ ...v, bands: { ...v.bands, [b]: setBandValue(v.bands[b], f, val) } });
  const [showHarga, setShowHarga] = useState(false);
  const extraUsed = EXTRA_BANDS.some((b) => v.bands[b]?.btg || v.bands[b]?.qty || v.bands[b]?.price);
  const [showExtra, setShowExtra] = useState(extraUsed);
  const bands = showExtra || extraUsed ? BANDS : MAIN_BANDS;
  const bayar = toNum(digits(v.bayar_total));
  const outstanding = h.net - bayar;
  const id = `lg-${index ?? 'e'}`;
  const sub = [v.tgl && fmtTanggal(v.tgl), v.jenis_kayu, v.panjang && `${v.panjang} cm`, v.supplier, v.alamat].filter(Boolean).join(' · ');
  const empty = h.btg === 0 && h.qty === 0;

  return (
    <section className={`lg-card ${open ? 'open' : ''} ${error ? 'has-err' : ''} ${diubah ? 'is-changed' : ''}`} aria-label={`No Induk ${v.no_induk || 'baru'}`}>
      <header className="lg-card-head">
        {index !== null && <span className="lg-card-badge">{index + 1}</span>}
        <div className="lg-card-title">
          <b>{v.no_induk ? `No Induk ${v.no_induk}` : 'No Induk baru'}</b>
          <small>{harian ? [v.grouping, v.keterangan].filter(Boolean).join(' · ') : sub || 'Belum diisi'}</small>
        </div>
        {!empty && (
          <div className="lg-card-pills" aria-label="Ringkasan">
            <span><b>{fmtPcs(h.btg)}</b> btg</span>
            <span><b>{fmtVol(h.qty)}</b> m³</span>
            <span className="net">Rp <b>{fmtRp(h.net)}</b></span>
          </div>
        )}
        <div className="lg-card-actions">
          {diubah && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onUndo} title="Kembalikan No Induk ini seperti semula"><Undo2 size={14} /> Urungkan</button>
          )}
          {onToggle && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onToggle} aria-expanded={open}>
              {open ? <><ChevronUp size={14} /> Ringkas</> : <><ChevronDown size={14} /> {harian ? 'Rincian & harga' : 'Buka'}</>}
            </button>
          )}
          {onRemove && (
            <button type="button" className="btn btn-sm u-del" onClick={onRemove}><Trash2 size={14} /> Hapus</button>
          )}
        </div>
      </header>
      {warn && <div className="lg-card-warn"><AlertTriangle size={14} /> {warn}</div>}

      {harian && !open && (
        <div className="lg-quick">
          <label>No Induk<input className="input lg-strong" value={v.no_induk} maxLength={40} onChange={(e) => set('no_induk', e.target.value.toUpperCase())} /></label>
          <label>Tanggal masuk<input type="date" className="input" max={today} value={v.tgl} onChange={(e) => set('tgl', e.target.value)} /></label>
          <label htmlFor={`${id}-qjk`}>Jenis kayu<JenisKayuPicker id={`${id}-qjk`} ringkas value={v.jenis_kayu} onChange={(x) => set('jenis_kayu', x)} /></label>
          <label>Panjang (cm)<input className="input" inputMode="decimal" value={v.panjang} maxLength={6} onChange={(e) => set('panjang', decimal(e.target.value))} /></label>
          <label>No Pol<input className="input" value={v.no_pol} maxLength={30} onChange={(e) => set('no_pol', e.target.value.toUpperCase())} /></label>
          <label>Supplier<input className="input" value={v.supplier} maxLength={80} onChange={(e) => set('supplier', e.target.value.toUpperCase())} /></label>
          <div className="lg-quick-alamat"><label htmlFor={`${id}-qal`}>Alamat</label>
            <AlamatPicker id={`${id}-qal`} value={v.alamat} onChange={(x) => set('alamat', x)} onAdd={(q) => onAddAlamat?.(q, (x) => set('alamat', x))} /></div>
        </div>
      )}

      {open && (
        <div className="lg-card-body">
          <div className="lg-sec">
            <h4><Truck size={15} /> Data pengiriman</h4>
            <div className="lg-fields">
              <div className="form-field"><label htmlFor={`${id}-tgl`}>Tanggal masuk</label>
                <input id={`${id}-tgl`} type="date" className="input" max={today} value={v.tgl} onChange={(e) => set('tgl', e.target.value)} /></div>
              <div className="form-field"><label htmlFor={`${id}-no`}>No Induk</label>
                <input id={`${id}-no`} className="input lg-strong" value={v.no_induk} maxLength={40} autoFocus={autoFocus} placeholder="mis. 6237"
                  onChange={(e) => set('no_induk', e.target.value.toUpperCase())} /></div>
              <div className="form-field"><label htmlFor={`${id}-jk`}>Jenis kayu {!jenisWajib && <em>opsional</em>}</label>
                <JenisKayuPicker id={`${id}-jk`} value={v.jenis_kayu} onChange={(x) => set('jenis_kayu', x)} /></div>
              <div className="form-field"><label htmlFor={`${id}-pjg`}>Panjang log (cm)</label>
                <input id={`${id}-pjg`} className="input" inputMode="decimal" value={v.panjang} maxLength={6} placeholder="260"
                  onChange={(e) => set('panjang', String(e.target.value).replace(/[^\d.,]/g, ''))} /></div>
              <div className="form-field"><label htmlFor={`${id}-pol`}>No Pol</label>
                <input id={`${id}-pol`} className="input" value={v.no_pol} maxLength={30} placeholder="mis. R 1382 NL" onChange={(e) => set('no_pol', e.target.value.toUpperCase())} /></div>
              <div className="form-field"><label htmlFor={`${id}-sup`}>Supplier</label>
                <input id={`${id}-sup`} className="input" value={v.supplier} maxLength={80} placeholder="Nama pemasok" onChange={(e) => set('supplier', e.target.value.toUpperCase())} /></div>
              <div className="form-field lg-span"><label htmlFor={`${id}-alm`}>Alamat</label>
                <AlamatPicker id={`${id}-alm`} value={v.alamat} onChange={(x) => set('alamat', x)} onAdd={(q) => onAddAlamat?.(q, (x) => set('alamat', x))} /></div>
            </div>
          </div>

          <div className="lg-sec">
            <div className="lg-sec-head">
              <h4><Ruler size={15} /> Rincian per diameter <small>Isi Price atau Total — yang satunya terhitung otomatis</small></h4>
              {harga && (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowHarga((x) => !x)} aria-expanded={showHarga}>
                  <Tags size={14} /> {showHarga ? 'Tutup daftar harga' : 'Lihat daftar harga'}
                </button>
              )}
            </div>
            {harga && showHarga && <HargaLogTable harga={harga} compact />}
            <div className="lg-dtab">
              <div className="lg-dia-row lg-dia-head" aria-hidden="true">
                <span>Diameter</span><span>Btg</span><span>Qty (m³)</span><span>Price (Rp/m³)</span><span>Total (Rp)</span>
              </div>
              {bands.map((b) => {
                const x = v.bands[b] || {};
                const p = h.per[b];
                const used = p.btg > 0 || p.qty > 0;
                const half = (p.btg > 0) !== (p.qty > 0);
                return (
                  <div key={b} className={`lg-dia-row ${used ? 'on' : ''} ${half ? 'half' : ''}`}>
                    <span className="lg-dia-name">Ø {bandLabel(b)}</span>
                    <label className="lg-dia-cell"><small>Btg</small>
                      <input className={`input ${half && !(p.btg > 0) ? 'need' : ''}`} inputMode="numeric" value={x.btg || ''} maxLength={5} placeholder="0"
                        onChange={(e) => setBand(b, 'btg', digits(e.target.value))} aria-label={`Btg diameter ${b}`} /></label>
                    <label className="lg-dia-cell"><small>Qty (m³)</small>
                      <input className={`input ${half && !(p.qty > 0) ? 'need' : ''}`} inputMode="decimal" value={x.qty || ''} maxLength={9} placeholder="0,000"
                        onChange={(e) => setBand(b, 'qty', decimal(e.target.value))} aria-label={`Qty diameter ${b}`} /></label>
                    <label className="lg-dia-cell"><small>Price (Rp/m³)</small>
                      <input className={`input ${x.src === 'total' && p.price ? 'lg-auto' : ''}`} inputMode="numeric" value={rupiah(x.price)} maxLength={13} placeholder="0"
                        onChange={(e) => setBand(b, 'price', digits(e.target.value))} aria-label={`Price diameter ${b}`}
                        title={x.src === 'total' ? 'Terhitung otomatis dari Total ÷ Qty — boleh diubah' : undefined} /></label>
                    <label className="lg-dia-cell"><small>Total (Rp)</small>
                      <input className={`input ${x.src !== 'total' && p.total ? 'lg-auto' : ''}`} inputMode="numeric" value={rupiah(x.total)} maxLength={17}
                        placeholder={p.auto ? fmtRp(p.auto) : '0'}
                        onChange={(e) => setBand(b, 'total', digits(e.target.value))} aria-label={`Total harga diameter ${b}`}
                        title={x.src !== 'total' ? 'Terhitung otomatis dari Qty × Price — boleh diubah' : undefined} /></label>
                  </div>
                );
              })}
              <div className="lg-dia-row lg-dia-sum">
                <span>Total</span>
                <span data-label="Btg">{fmtPcs(h.btg)}</span>
                <span data-label="Qty">{fmtVol(h.qty)}</span>
                <span>{h.qty > 0 ? `rata-rata ${fmtRp(h.total / h.qty)}` : ''}</span>
                <span className="lg-dia-total" data-label="Rp">{fmtRp(h.total)}</span>
              </div>
            </div>
            {!extraUsed && (
              <button type="button" className="btn btn-secondary btn-sm lg-dia-more" onClick={() => setShowExtra((s) => !s)}>
                {showExtra ? <><Minus size={14} /> Sembunyikan Ø 19, 50 Up</> : <><Plus size={14} /> Tampilkan Ø 19, 50 Up</>}
              </button>
            )}
          </div>

          <div className="lg-sec lg-sec-pay">
            <h4><Wallet size={15} /> Pembayaran</h4>
            <div className="lg-money">
              <div><small>Total</small><b>Rp {fmtRp(h.total)}</b></div>
              <div><small>PPh 22 (0,25%)</small><b>− Rp {fmtRp(h.pph)}</b></div>
              <div className="net"><small>Net Payment</small><b>Rp {fmtRp(h.net)}</b></div>
              <div className={outstanding > 0 ? 'due' : 'paid'}><small>Outstanding</small><b>Rp {fmtRp(outstanding)}</b></div>
            </div>
            <div className="lg-fields lg-fields-pay">
              <div className="form-field"><label htmlFor={`${id}-bt`}>Tgl bayar <em>opsional</em></label>
                <input id={`${id}-bt`} type="date" className="input" value={v.bayar_tgl} onChange={(e) => set('bayar_tgl', e.target.value)} /></div>
              <div className="form-field"><label htmlFor={`${id}-bj`}>Jumlah bayar (Rp) <em>opsional</em></label>
                <input id={`${id}-bj`} className="input" inputMode="numeric" value={rupiah(v.bayar_total)} maxLength={16} placeholder="0" onChange={(e) => set('bayar_total', digits(e.target.value))} /></div>
              <div className="form-field lg-span"><label htmlFor={`${id}-ket`}>Keterangan <em>opsional</em></label>
                <input id={`${id}-ket`} className="input" value={v.keterangan} maxLength={200} onChange={(e) => set('keterangan', e.target.value)} /></div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
