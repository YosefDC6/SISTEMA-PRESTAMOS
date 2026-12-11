import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, ZoomIn, ZoomOut } from 'lucide-react';
import './FileViewer.css';

const MAX_VIEW_ROWS = 500;
const MAX_VIEW_COLS = 30;

/** A, B, … Z, AA, AB… como en Excel */
export const colLetter = (i) => {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};

const KIND = {
  above:   { label: 'Arriba de los títulos', note: 'Se ignora' },
  header:  { label: 'Títulos de las columnas', note: '' },
  section: { label: 'Título de sección', note: 'Se usa como categoría' },
  ignored: { label: 'Total o títulos repetidos', note: 'Se ignora' },
  empty:   { label: 'Vacía', note: '' },
  ok:      { label: 'Se importa', note: '' },
  skip:    { label: 'Se salta', note: '' },
  error:   { label: 'Tiene un problema', note: '' },
};

/**
 * Visor del archivo "tal como viene": filas y columnas como en Excel, con
 * colores que dicen qué hará el sistema con cada renglón.
 *   roles: por índice de fila → 'above' | 'header' | 'section' | 'ignored' | 'empty' | 'data'
 *   status: Map(filaExcel → { status: 'ok'|'skip'|'error', reason })
 *   columns: Map(índiceColumna → dato del sistema que sale de ahí)
 */
export default function FileViewer({ rows = [], roles = [], status, columns, headerIdx, onPickHeader, sheetName, zoom = 1 }) {
  const shown = rows.slice(0, MAX_VIEW_ROWS);
  const nCols = useMemo(() => Math.min(MAX_VIEW_COLS,
    rows.slice(0, MAX_VIEW_ROWS).reduce((m, r) => Math.max(m, r.length), 0)), [rows]);

  const kindOf = (i) => {
    const r = roles[i];
    if (r !== 'data') return r || 'empty';
    return status?.get(i + 1)?.status || 'ok';
  };
  const present = new Set(shown.map((_, i) => kindOf(i)));
  const legend = ['header', 'ok', 'section', 'skip', 'error', 'ignored', 'above'].filter((k) => present.has(k));

  return (
    <div className="fv" style={{ '--fv-zoom': zoom }}>
      <div className="fv-legend">
        {sheetName && <span className="fv-sheet">Hoja «{sheetName}»</span>}
        {legend.map((k) => (
          <span key={k} className={`fv-chip fv-k-${k}`}><i />{KIND[k].label}{KIND[k].note && <em> · {KIND[k].note}</em>}</span>
        ))}
      </div>
      <div className="fv-scroll">
        <table className="fv-grid">
          <thead>
            <tr>
              <th className="fv-corner" />
              {Array.from({ length: nCols }, (_, c) => (
                <th key={c} className={columns?.has(c) ? 'is-used' : ''}>
                  <span className="fv-letter">{colLetter(c)}</span>
                  {columns?.has(c) && <span className="fv-field">→ {columns.get(c)}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => {
              const k = kindOf(i);
              const st = status?.get(i + 1);
              const canPick = onPickHeader && i < 25 && i !== headerIdx && r.some((c) => String(c ?? '').trim());
              return (
                <tr key={i} className={`fv-k-${k}`} title={(k === 'error' || k === 'skip') ? st?.reason : KIND[k]?.label}>
                  <th className="fv-num">
                    {canPick
                      ? <button type="button" onClick={() => onPickHeader(i)} title="Usar esta fila como títulos de las columnas">{i + 1}</button>
                      : <span>{i + 1}</span>}
                  </th>
                  {Array.from({ length: nCols }, (_, c) => {
                    const v = String(r[c] ?? '');
                    return <td key={c} className={columns?.has(c) && k !== 'above' ? 'is-used' : ''}>{v.length > 60 ? `${v.slice(0, 60)}…` : v}</td>;
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="fv-foot">
        {rows.length > MAX_VIEW_ROWS && `Se muestran las primeras ${MAX_VIEW_ROWS} de ${rows.length} filas. `}
        Pasa el mouse sobre una fila en amarillo o rojo para ver el motivo. Si los títulos no están en la fila correcta, da clic en el número de la fila donde sí están.
      </p>
    </div>
  );
}

/**
 * El mismo visor a pantalla completa, con zoom, para ver bien el Excel.
 * Se cierra con la X, con Esc o tocando fuera.
 */
export function FileViewerFull({ open, onClose, fileName, ...props }) {
  const [zoom, setZoom] = useState(() => { try { return Number(localStorage.getItem('lab.fv.zoom')) || 1.15; } catch { return 1.15; } });
  useEffect(() => { try { localStorage.setItem('lab.fv.zoom', String(zoom)); } catch { /* nada */ } }, [zoom]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);
  if (!open) return null;
  const step = (d) => setZoom((z) => Math.min(1.8, Math.max(0.8, Math.round((z + d) * 100) / 100)));
  return createPortal(
    <div className="fv-full-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="fv-full" role="dialog" aria-modal="true" aria-label={`Tu archivo: ${fileName || ''}`}>
        <div className="fv-full-bar">
          <strong className="fv-full-title">{fileName || 'Tu archivo'}</strong>
          <div className="fv-full-zoom" role="group" aria-label="Tamaño">
            <button type="button" onClick={() => step(-0.1)} aria-label="Más chico"><ZoomOut size={16} /></button>
            <span>{Math.round(zoom * 100)}%</span>
            <button type="button" onClick={() => step(0.1)} aria-label="Más grande"><ZoomIn size={16} /></button>
          </div>
          <button type="button" className="fv-full-close" onClick={onClose} aria-label="Cerrar"><X size={18} /></button>
        </div>
        <FileViewer {...props} zoom={zoom} />
      </div>
    </div>,
    document.body
  );
}
