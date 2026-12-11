import { useState } from 'react';
import { FileText } from 'lucide-react';
import { downloadExcel, canExport } from '../lib/exportReport';

import { friendlyError } from '../lib/api';
/**
 * Tombol "Export Excel Detail" — isi sama dengan layar Detail Produksi Harian / Detail Stok WIP,
 * dalam layout matriks (baris = item, kolom = tanggal & shift + akumulasi).
 * params: { from:'YYYY-MM-DD', to:'YYYY-MM-DD', shift:'ALL|SHIFT A|SHIFT B', scope:'produksi|wip|semua' }
 */
export default function DetailExportButton({ params, disabled, label = 'Export Excel Detail' }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const onClick = async () => {
    setBusy(true);
    setMsg('');
    try {
      await downloadExcel({ type: 'detail', ...params }, 'laporan-detail.xlsx');
    } catch (e) {
      setMsg(friendlyError(e, 'Gagal membuat file Excel detail.'));
    } finally {
      setBusy(false);
    }
  };

  // Viewer hanya boleh melihat: tombol export tidak ditampilkan
  if (!canExport()) return null;

  return (
    <>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled || busy}
        title="Unduh Excel detail (semua item per tanggal & shift) untuk periode yang dipilih"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          padding: '8px 14px',
          borderRadius: '8px',
          fontSize: '13px',
          fontWeight: 600,
          cursor: disabled || busy ? 'not-allowed' : 'pointer',
          border: '1px solid #178a43',
          background: '#178a43',
          color: 'white',
          opacity: disabled ? 0.5 : 1,
        }}
      >
        <FileText size={14} />
        {busy ? 'Menyiapkan detail...' : label}
      </button>
      {msg && <span style={{ fontSize: '12px', color: '#b91c1c' }}>{msg}</span>}
    </>
  );
}
