import { useEffect, useRef } from 'react';
import { API_BASE } from './api';

// "Detak" status online: selama website terbuka, browser memberi tahu server tiap ±45 detik.
// active=false kalau tab disembunyikan atau tidak ada gerakan mouse/keyboard/sentuhan ±5 menit
// (tampil "Idle" di Manajemen User). Tidak ada detak > 2 menit -> "Offline".
// Detak juga membawa aktivitas saat ini: halaman yang dibuka, sedang mengerjakan apa (lib/liveActivity),
// dan ada isian yang belum disimpan. Saat aktivitas berubah, detak langsung dikirim (±1 detik kemudian).
const BEAT_MS = 45 * 1000;
const IDLE_MS = 5 * 60 * 1000;
const CHANGE_DELAY_MS = 1000;

export function usePresenceHeartbeat(enabled, info = {}) {
  const infoRef = useRef(info);
  infoRef.current = info;
  const kickRef = useRef(null);

  useEffect(() => {
    if (!enabled) return undefined;
    let lastInteract = Date.now();
    let lastBeat = 0;
    let lastSentActive = true;

    const isActive = () => document.visibilityState === 'visible' && Date.now() - lastInteract < IDLE_MS;

    const beat = () => {
      lastBeat = Date.now();
      lastSentActive = isActive();
      // Tab tersembunyi tidak mengirim halaman -> tidak menimpa halaman dari tab yang sedang dipakai
      const visible = document.visibilityState === 'visible';
      const { path, doing, dirty } = infoRef.current || {};
      fetch(`${API_BASE}/api/auth/me/heartbeat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(visible && path ? { active: lastSentActive, page: path, doing: doing || null, dirty: !!dirty } : { active: lastSentActive }),
      }).catch(() => { /* banner koneksi yang menangani */ });
    };
    let changeTimer = null;
    kickRef.current = () => {
      clearTimeout(changeTimer);
      changeTimer = setTimeout(beat, CHANGE_DELAY_MS);
    };

    // Kembali dari idle -> langsung kabari server (tidak menunggu detak berikutnya)
    const onInteract = () => {
      lastInteract = Date.now();
      if (!lastSentActive && Date.now() - lastBeat > 3000) beat();
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') onInteract();
    };

    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'];
    events.forEach((e) => window.addEventListener(e, onInteract, { passive: true }));
    document.addEventListener('visibilitychange', onVisible);
    beat();
    const timer = setInterval(beat, BEAT_MS);

    return () => {
      clearInterval(timer);
      clearTimeout(changeTimer);
      kickRef.current = null;
      events.forEach((e) => window.removeEventListener(e, onInteract));
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled]);

  // Pindah halaman / mulai mengedit / mulai mengetik -> kabari server tanpa menunggu detak berikutnya
  const { path, doing, dirty } = info;
  const firstRef = useRef(true);
  useEffect(() => {
    if (firstRef.current) { firstRef.current = false; return; }
    kickRef.current?.();
  }, [path, doing, dirty]);
}

// Dipanggil saat klik Keluar (sebelum sesi dihapus) supaya langsung tampil Offline.
export function notifyLogout() {
  try {
    fetch(`${API_BASE}/api/auth/logout`, { method: 'POST', keepalive: true }).catch(() => {});
  } catch {
    /* abaikan */
  }
}
