import { useRef, useState, useEffect } from 'react';

const LABELS = ['Arriba izq.', 'Arriba der.', 'Abajo der.', 'Abajo izq.'];

/**
 * Muestra la foto con 4 esquinas que se pueden arrastrar (mouse o dedo).
 * corners: [[x,y] ×4] en pixeles de la imagen.
 */
export default function CornerEditor({ src, width, height, corners, onChange }) {
  const svgRef = useRef(null);
  const [drag, setDrag] = useState(null);
  const r = Math.max(width, height) / 45;

  const toImage = (e) => {
    const svg = svgRef.current;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM().inverse());
    return [Math.min(width - 1, Math.max(0, p.x)), Math.min(height - 1, Math.max(0, p.y))];
  };

  useEffect(() => {
    if (drag === null) return undefined;
    const move = (e) => {
      e.preventDefault();
      const p = toImage(e);
      onChange(corners.map((c, i) => (i === drag ? p : c)));
    };
    const up = () => setDrag(null);
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag, corners]);

  const poly = corners.map((c) => c.join(',')).join(' ');
  return (
    <div className="corner-editor">
      <img src={src} alt="Foto de la solicitud" draggable={false} />
      <svg ref={svgRef} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
        <polygon points={poly} className="corner-poly" strokeWidth={r / 4} />
        {/* Marca del lado de arriba para saber la orientación */}
        <line x1={corners[0][0]} y1={corners[0][1]} x2={corners[1][0]} y2={corners[1][1]} className="corner-top" strokeWidth={r / 2.2} />
        {corners.map(([x, y], i) => (
          <g key={i} className={`corner-handle${drag === i ? ' corner-handle--drag' : ''}`}
            onPointerDown={(e) => { e.preventDefault(); setDrag(i); }}>
            <circle cx={x} cy={y} r={r * 1.6} className="corner-hit" />
            <circle cx={x} cy={y} r={r} strokeWidth={r / 4} />
            <title>{LABELS[i]}</title>
          </g>
        ))}
      </svg>
    </div>
  );
}
