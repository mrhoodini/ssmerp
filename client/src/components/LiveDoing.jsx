import { PencilLine, Eye, AlertCircle } from 'lucide-react';
import { describeLive } from '../lib/liveActivity';

// Baris "sedang apa" di bawah status Online / Idle (Manajemen User & profil pengguna).
// u = baris user dari server (current_path, current_doing, current_dirty, current_since, current_ref, presence)
export function liveOf(u) {
  const online = u?.presence === 'online' || u?.presence === 'idle';
  return online ? describeLive(u) : null;
}

export default function LiveDoing({ live }) {
  if (!live || !live.doing) return null;
  const viewing = /^Melihat/.test(live.doing);
  const Icon = viewing ? Eye : PencilLine;
  return (
    <span className={`live-doing ${viewing ? 'view' : ''}`}>
      <Icon size={12} />
      <span>{live.doing}{live.since ? ` · ${live.since}` : ''}</span>
      {live.dirty && <em title="Ada isian yang belum disimpan"><AlertCircle size={11} /> belum disimpan</em>}
    </span>
  );
}
