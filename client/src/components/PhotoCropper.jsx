import { useEffect, useRef, useState } from 'react';
import { ZoomIn, ZoomOut, Loader2, Move } from 'lucide-react';

const P = 260;   // ukuran pratinjau (px CSS)
const OUT = 320; // ukuran hasil yang disimpan (px)

// Jendela potong foto profil: geser untuk mengatur posisi, slider untuk zoom.
// Hasil: JPEG persegi 320×320 (±20–60 KB) dalam bentuk data URL.
export default function PhotoCropper({ file, onCancel, onSave, onError }) {
  const canvasRef = useRef(null);
  const [img, setImg] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [off, setOff] = useState({ x: 0, y: 0 });
  const [saving, setSaving] = useState(false);
  const drag = useRef(null);

  // Muat file gambar
  useEffect(() => {
    let cancelled = false;
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => { if (!cancelled) setImg(im); };
    im.onerror = () => { if (!cancelled) onError?.('Foto tidak bisa dibaca. Gunakan file JPG atau PNG.'); };
    im.src = url;
    return () => {
      cancelled = true;
      URL.revokeObjectURL(url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);

  const geom = (size, z, o) => {
    const cover = Math.max(size / img.width, size / img.height) * z;
    const w = img.width * cover;
    const h = img.height * cover;
    const k = size / P;
    const maxX = (w - size) / 2;
    const maxY = (h - size) / 2;
    const x = Math.max(-maxX, Math.min(maxX, o.x * k));
    const y = Math.max(-maxY, Math.min(maxY, o.y * k));
    return { w, h, dx: (size - w) / 2 + x, dy: (size - h) / 2 + y, x: x / k, y: y / k };
  };

  // Gambar pratinjau
  useEffect(() => {
    if (!img || !canvasRef.current) return;
    const dpr = window.devicePixelRatio || 1;
    const c = canvasRef.current;
    c.width = P * dpr;
    c.height = P * dpr;
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, P, P);
    const g = geom(P, zoom, off);
    ctx.drawImage(img, g.dx, g.dy, g.w, g.h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [img, zoom, off]);

  const clampOff = (o, z = zoom) => {
    const g = geom(P, z, o);
    return { x: g.x, y: g.y };
  };

  const onPointerDown = (e) => {
    if (!img) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { sx: e.clientX, sy: e.clientY, ox: off.x, oy: off.y };
  };
  const onPointerMove = (e) => {
    if (!drag.current) return;
    const d = drag.current;
    setOff(clampOff({ x: d.ox + (e.clientX - d.sx), y: d.oy + (e.clientY - d.sy) }));
  };
  const onPointerUp = () => { drag.current = null; };

  const setZoomSafe = (z) => {
    const nz = Math.min(3, Math.max(1, z));
    setZoom(nz);
    if (img) setOff((o) => clampOff(o, nz));
  };

  const save = async () => {
    if (!img) return;
    setSaving(true);
    try {
      const c = document.createElement('canvas');
      c.width = OUT;
      c.height = OUT;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, OUT, OUT);
      ctx.imageSmoothingQuality = 'high';
      const g = geom(OUT, zoom, off);
      ctx.drawImage(img, g.dx, g.dy, g.w, g.h);
      let data = c.toDataURL('image/jpeg', 0.86);
      if (data.length > 350 * 1024) data = c.toDataURL('image/jpeg', 0.7);
      await onSave(data);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={() => !saving && onCancel()}>
      <div className="modal-card cropper" role="dialog" aria-modal="true" aria-labelledby="crop-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-title" id="crop-title">Atur foto profil</div>
        <p className="modal-desc"><Move size={13} /> Geser foto untuk mengatur posisi, lalu atur zoom.</p>
        <div className="crop-stage">
          {!img ? (
            <div className="crop-loading"><Loader2 size={22} className="spin" /></div>
          ) : (
            <canvas
              ref={canvasRef}
              style={{ width: P, height: P }}
              className="crop-canvas"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onWheel={(e) => setZoomSafe(zoom - e.deltaY * 0.0015)}
              aria-label="Pratinjau foto profil"
            />
          )}
        </div>
        <div className="crop-zoom">
          <button type="button" className="icon-btn" onClick={() => setZoomSafe(zoom - 0.2)} aria-label="Perkecil"><ZoomOut size={18} /></button>
          <input type="range" min="1" max="3" step="0.01" value={zoom} onChange={(e) => setZoomSafe(Number(e.target.value))} aria-label="Zoom foto" />
          <button type="button" className="icon-btn" onClick={() => setZoomSafe(zoom + 0.2)} aria-label="Perbesar"><ZoomIn size={18} /></button>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={saving}>Batal</button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={!img || saving}>
            {saving && <Loader2 size={16} className="spin" />} Simpan foto
          </button>
        </div>
      </div>
    </div>
  );
}
