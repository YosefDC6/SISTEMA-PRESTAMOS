import { useEffect, useRef, useState } from 'react';
import { FileImage, Upload, Trash2 } from 'lucide-react';
import { paperAPI } from '../api/paper';
import { loadImage, toJpeg } from '../utils/imageTools';
import '../pages/Paper/PaperRequests.css';

/** Foto de la solicitud en papel de un préstamo: verla o adjuntarla. */
export default function RequestPhoto({ loan, onChanged }) {
  const [url, setUrl] = useState(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef(null);

  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  const show = async () => {
    if (open) return setOpen(false);
    setError('');
    if (!url) {
      setBusy(true);
      try { setUrl(await paperAPI.imageUrl(loan.id)); } catch { setError('No se pudo cargar la foto.'); setBusy(false); return; }
      setBusy(false);
    }
    setOpen(true);
  };

  const attach = async (file) => {
    if (!file) return;
    setBusy(true); setError('');
    try {
      const canvas = await loadImage(file, 1800);
      await paperAPI.attachImage(loan.id, toJpeg(canvas, 1_000_000));
      if (url) URL.revokeObjectURL(url);
      setUrl(null); setOpen(false);
      onChanged?.();
    } catch (e) {
      setError(e?.error || e?.message || 'No se pudo guardar la foto.');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const remove = async () => {
    if (!window.confirm('¿Quitar la foto de la solicitud de este préstamo? El préstamo no cambia.')) return;
    setBusy(true); setError('');
    try {
      await paperAPI.removeImage(loan.id);
      if (url) URL.revokeObjectURL(url);
      setUrl(null); setOpen(false);
      onChanged?.();
    } catch (e) {
      setError(e?.error || 'No se pudo quitar la foto.');
    } finally { setBusy(false); }
  };

  return (
    <div style={{ gridColumn: '1/-1' }}>
      <span className="detail-label">Solicitud en papel</span>
      <div className="request-photo">
        {loan.request_image && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={show} disabled={busy}>
            <FileImage size={14} /> {open ? 'Ocultar foto' : 'Ver foto'}
          </button>
        )}
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => fileRef.current?.click()} disabled={busy}>
          <Upload size={14} /> {loan.request_image ? 'Reemplazar foto' : 'Adjuntar foto'}
        </button>
        {loan.request_image && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={remove} disabled={busy}>
            <Trash2 size={14} /> Quitar foto
          </button>
        )}
        {busy && <span className="spinner" />}
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => attach(e.target.files?.[0])} />
      </div>
      {error && <div className="error-text">{error}</div>}
      {open && url && <img src={url} alt="Solicitud en papel" style={{ marginTop: 8, maxWidth: '100%', borderRadius: 6 }} />}
    </div>
  );
}
