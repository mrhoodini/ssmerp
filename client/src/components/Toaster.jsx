import { useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, AlertTriangle, X } from 'lucide-react';
import { subscribeToasts, dismissToast } from '../lib/toast';

const ICONS = { success: CheckCircle2, error: AlertCircle, info: Info, warning: AlertTriangle };

export default function Toaster() {
  const [items, setItems] = useState([]);
  useEffect(() => subscribeToasts(setItems), []);
  return (
    <div className="toast-stack" aria-live="polite" aria-atomic="false">
      {items.map((t) => {
        const Icon = ICONS[t.type] || Info;
        return (
          <div key={t.id} className={`toast toast-${t.type}`} role={t.type === 'error' ? 'alert' : 'status'}>
            <Icon size={18} className="toast-icon" />
            <div className="toast-body">
              {t.title && <strong>{t.title}</strong>}
              {t.message && <p>{t.message}</p>}
            </div>
            <button type="button" className="toast-close" aria-label="Tutup notifikasi" onClick={() => dismissToast(t.id)}>
              <X size={15} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
