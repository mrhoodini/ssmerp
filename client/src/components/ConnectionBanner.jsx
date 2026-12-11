import { useEffect, useRef, useState } from 'react';
import { WifiOff, RotateCw } from 'lucide-react';
import { onNetChange, isServerOnline, reportNet } from '../lib/net';
import { toast } from '../lib/toast';
import { API_BASE } from '../lib/api';

// Banner tipis saat server tidak bisa dihubungi. Mencoba lagi otomatis tiap 10 detik,
// hilang sendiri setelah tersambung kembali.
export default function ConnectionBanner() {
  const [online, setOnline] = useState(isServerOnline());
  const [checking, setChecking] = useState(false);
  const wasOffline = useRef(false);

  useEffect(() => onNetChange((ok) => {
    setOnline(ok);
    if (!ok) wasOffline.current = true;
    else if (wasOffline.current) {
      wasOffline.current = false;
      toast.success('Terhubung kembali', 'Koneksi ke server sudah pulih.');
    }
  }), []);

  const ping = async () => {
    setChecking(true);
    try {
      await fetch(`${API_BASE}/`, { cache: 'no-store' });
      reportNet(true);
    } catch {
      /* masih terputus */
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    const onBrowserOffline = () => reportNet(false);
    const onBrowserOnline = () => ping();
    window.addEventListener('offline', onBrowserOffline);
    window.addEventListener('online', onBrowserOnline);
    return () => {
      window.removeEventListener('offline', onBrowserOffline);
      window.removeEventListener('online', onBrowserOnline);
    };
  }, []);

  useEffect(() => {
    if (online) return undefined;
    const t = setInterval(ping, 10000);
    return () => clearInterval(t);
  }, [online]);

  if (online) return null;
  return (
    <div className="conn-banner" role="status">
      <WifiOff size={16} />
      <span>
        <strong>Server tidak terhubung.</strong> Isian yang sedang dikerjakan tetap aman di browser ini.
      </span>
      <button type="button" onClick={ping} disabled={checking}>
        <RotateCw size={14} className={checking ? 'spin' : ''} /> {checking ? 'Mencoba…' : 'Coba lagi'}
      </button>
    </div>
  );
}
