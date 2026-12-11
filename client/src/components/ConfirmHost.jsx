import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, HelpCircle } from 'lucide-react';
import { registerConfirmHost } from '../lib/confirm';

// Satu dialog konfirmasi untuk seluruh aplikasi (dipanggil lewat confirmDialog()).
export default function ConfirmHost() {
  const [req, setReq] = useState(null);
  const cancelRef = useRef(null);
  const okRef = useRef(null);

  useEffect(() => registerConfirmHost((r) => setReq(r)), []);

  const close = (val) => {
    req?.resolve(val);
    setReq(null);
  };

  useEffect(() => {
    if (!req) return undefined;
    // Aksi berbahaya: fokus di "Batal" supaya Enter tidak langsung menghapus
    (req.danger ? cancelRef : okRef).current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') close(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [req]);

  if (!req) return null;
  const Icon = req.danger ? AlertTriangle : HelpCircle;
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={() => close(false)}>
      <div
        className="modal-card confirm-card"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-msg"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className={`confirm-icon ${req.danger ? 'danger' : ''}`}><Icon size={22} /></div>
        <div className="confirm-text">
          <h3 id="confirm-title">{req.title || 'Konfirmasi'}</h3>
          {req.message && <p id="confirm-msg">{req.message}</p>}
        </div>
        <div className="modal-actions">
          <button ref={cancelRef} type="button" className="btn btn-secondary" onClick={() => close(false)}>
            {req.cancelText || 'Batal'}
          </button>
          <button
            ref={okRef}
            type="button"
            className={`btn ${req.danger ? 'btn-danger' : 'btn-primary'}`}
            onClick={() => close(true)}
          >
            {req.confirmText || 'Ya, lanjutkan'}
          </button>
        </div>
      </div>
    </div>
  );
}
