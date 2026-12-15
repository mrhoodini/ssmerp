import { useEffect, useState } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import Avatar from './Avatar';

// Foto profil GIF (bergerak): dipakai apa adanya — tidak dipotong / dikecilkan, karena memotong lewat
// canvas akan menghentikan animasinya. Yang tampil di lingkaran adalah bagian tengah gambar.
export const GIF_MAX_BYTES = 1024 * 1024; // 1 MB

const isGifData = (dataUrl) => {
  try {
    const head = atob(dataUrl.split(',')[1].slice(0, 8));
    return head.startsWith('GIF87a') || head.startsWith('GIF89a');
  } catch {
    return false;
  }
};

export default function GifAvatarPreview({ file, name, onCancel, onSave, onError }) {
  const [dataUrl, setDataUrl] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const reader = new FileReader();
    reader.onload = () => {
      if (cancelled) return;
      const url = String(reader.result || '');
      if (!url.startsWith('data:image/gif;base64,') || !isGifData(url)) {
        onError?.('File ini bukan GIF yang valid.');
        return;
      }
      setDataUrl(url);
    };
    reader.onerror = () => { if (!cancelled) onError?.('GIF tidak bisa dibaca.'); };
    reader.readAsDataURL(file);
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);

  const save = async () => {
    setSaving(true);
    try {
      await onSave(dataUrl);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={() => !saving && onCancel()}>
      <div className="modal-card cropper" role="dialog" aria-modal="true" aria-labelledby="gif-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-title" id="gif-title">Foto profil GIF</div>
        <p className="modal-desc"><Sparkles size={13} /> GIF tetap bergerak. Yang tampil adalah bagian tengah gambar.</p>
        <div className="crop-stage gif-stage">
          {!dataUrl ? (
            <div className="crop-loading"><Loader2 size={22} className="spin" /></div>
          ) : (
            <img src={dataUrl} alt="Pratinjau foto profil GIF" className="gif-preview" draggable="false" />
          )}
        </div>
        {dataUrl && (
          <div className="gif-sizes">
            <span>Tampilan di menu & daftar user:</span>
            <Avatar name={name} src={dataUrl} className="avatar-sm" />
            <Avatar name={name} src={dataUrl} />
          </div>
        )}
        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={saving}>Batal</button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={!dataUrl || saving}>
            {saving && <Loader2 size={16} className="spin" />} Simpan GIF
          </button>
        </div>
      </div>
    </div>
  );
}
