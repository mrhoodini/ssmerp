import { useState } from 'react';
import { FileSpreadsheet, Printer } from 'lucide-react';
import { downloadExcel, printTable, canExport } from '../lib/exportReport';

import { friendlyError } from '../lib/api';
const btn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '6px',
  padding: '7px 12px',
  borderRadius: '8px',
  fontSize: '13px',
  fontWeight: 600,
  cursor: 'pointer',
};

/**
 * Tombol "Export Excel" + "Cetak / PDF".
 * props:
 *   excelParams  : query ke /api/laporan/export (mis. { type:'bulanan', month:'2026-11' })
 *   getTable     : () => elemen <table> yang akan dicetak
 *   printOptions : { title, subtitle, extra, fontPx, dropLastColumn }
 *   disabled     : true bila belum ada data
 *   hideExcel    : true untuk menyembunyikan tombol Excel (hanya Cetak / PDF)
 */
export default function ExportButtons({ excelParams, getTable, printOptions, disabled, hideExcel = false }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const onExcel = async () => {
    setBusy(true);
    setMsg('');
    try {
      await downloadExcel(excelParams);
    } catch (e) {
      setMsg(friendlyError(e, 'Gagal membuat file Excel.'));
    } finally {
      setBusy(false);
    }
  };

  const onPrint = () => {
    setMsg('');
    const ok = printTable(getTable?.(), printOptions);
    if (!ok) setMsg('Jendela cetak diblokir browser — izinkan pop-up untuk situs ini lalu coba lagi.');
  };

  // Viewer hanya boleh melihat: tombol Export Excel & Cetak/PDF tidak ditampilkan
  if (!canExport()) return null;

  return (
    <>
      {!hideExcel && (
      <button
        type="button"
        onClick={onExcel}
        disabled={disabled || busy}
        style={{ ...btn, border: '1px solid #178a43', background: '#178a43', color: 'white', opacity: disabled ? 0.5 : 1 }}
      >
        <FileSpreadsheet size={14} />
        {busy ? 'Menyiapkan...' : 'Export Excel'}
      </button>
      )}
      <button
        type="button"
        onClick={onPrint}
        disabled={disabled}
        style={{ ...btn, border: '1px solid #d1d5db', background: 'white', color: '#374151', opacity: disabled ? 0.5 : 1 }}
      >
        <Printer size={14} />
        Cetak / PDF
      </button>
      {msg && <span style={{ fontSize: '12px', color: '#b91c1c' }}>{msg}</span>}
    </>
  );
}
