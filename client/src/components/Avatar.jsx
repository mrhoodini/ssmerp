import { useState } from 'react';
import { initialsOf } from '../lib/api';

// Foto profil bulat; kalau belum ada foto (atau gagal dimuat) tampil inisial nama.
export default function Avatar({ name, src, className = '' }) {
  const [brokenSrc, setBrokenSrc] = useState(null);
  const showImg = !!src && brokenSrc !== src;
  return (
    <div className={`avatar ${showImg ? 'has-img' : ''} ${className}`}>
      {showImg ? (
        <img src={src} alt="" draggable="false" onError={() => setBrokenSrc(src)} />
      ) : (
        initialsOf(name)
      )}
    </div>
  );
}
