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
        className="btn btn-primary gd-export"
      >
        <FileText size={15} />
        {busy ? 'Menyiapkan detail...' : label}
      </button>
      {msg && <span style={{ fontSize: '12px', color: 'var(--tx-red, #b91c1c)' }}>{msg}</span>}
    </>
  );
}
