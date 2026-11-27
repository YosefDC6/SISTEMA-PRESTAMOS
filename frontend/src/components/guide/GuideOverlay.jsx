// Recorrido guiado: oscurece la pantalla, ilumina el elemento del paso y
// Ponchito lo explica en una burbuja junto a él.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, ArrowLeft, ArrowRight } from 'lucide-react';
import Mascota from './Mascota';
import './Guide.css';
import '../ui/Button.css';

const PAD = 8;          // aire alrededor del elemento iluminado
const BUBBLE_W = 360;
const WAIT_MS = 2200;   // cuánto se espera a que aparezca el elemento (la página puede estar cargando)

// Primer elemento visible de una lista de selectores ("a, b, c")
function findTarget(selector) {
  if (!selector) return null;
  for (const sel of selector.split(',').map((x) => x.trim()).filter(Boolean)) {
    let nodes = [];
    try { nodes = [...document.querySelectorAll(sel)]; } catch { continue; }
    const el = nodes.find((n) => { const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
    if (el) return el;
  }
  return null;
}

export default function GuideOverlay({ tour, index, onIndex, onClose }) {
  const steps = tour.steps;
  const [rect, setRect] = useState(null);       // null = paso sin elemento (al centro)
  const [ready, setReady] = useState(false);
  const [bubble, setBubble] = useState({ top: 0, left: 0, arrow: 'none' });
  const bubbleRef = useRef(null);
  const elRef = useRef(null);
  const dirRef = useRef(1);                       // hacia dónde se movió (para saltar pasos opcionales)
  const step = steps[index];
  const last = index === steps.length - 1;

  const go = useCallback((i) => {
    dirRef.current = i >= index ? 1 : -1;
    if (i < 0) return;
    if (i >= steps.length) { onClose(true); return; }
    onIndex(i);
  }, [index, steps.length, onIndex, onClose]);

  // Buscar el elemento del paso (esperando un poco a que cargue la página)
  useEffect(() => {
    let cancelled = false;
    setReady(false);
    elRef.current = null;
    if (!step.target) { setRect(null); setReady(true); return undefined; }
    const t0 = Date.now();
    const tick = () => {
      if (cancelled) return;
      const el = findTarget(step.target);
      if (el) {
        elRef.current = el;
        el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
        setTimeout(() => { if (!cancelled) { setRect(el.getBoundingClientRect()); setReady(true); } }, 380);
        return;
      }
      if (Date.now() - t0 < (step.optional ? 900 : WAIT_MS)) { setTimeout(tick, 120); return; }
      if (step.optional) {
        // No está en pantalla: se salta en la dirección en que íbamos
        const n = index + dirRef.current;
        if (n < 0) go(index + 1); else go(n);
        return;
      }
      setRect(null); setReady(true);
    };
    tick();
    return () => { cancelled = true; };
  }, [index, step]); // eslint-disable-line react-hooks/exhaustive-deps

  // Seguir al elemento si la ventana cambia o se hace scroll
  useEffect(() => {
    const update = () => { if (elRef.current) setRect(elRef.current.getBoundingClientRect()); };
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => { window.removeEventListener('resize', update); window.removeEventListener('scroll', update, true); };
  }, []);

  // Teclado: Esc sale, flechas avanzan / regresan
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose(false);
      else if (e.key === 'ArrowRight' || e.key === 'Enter') go(index + 1);
      else if (e.key === 'ArrowLeft') go(index - 1);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [index, go, onClose]);

  // Colocar la burbuja junto al elemento (abajo, arriba o a un lado), dentro de la pantalla
  useLayoutEffect(() => {
    const W = window.innerWidth, H = window.innerHeight;
    const bw = Math.min(BUBBLE_W, W - 24);
    const bh = bubbleRef.current?.offsetHeight || 200;
    if (!rect) { setBubble({ top: Math.max(12, (H - bh) / 2), left: (W - bw) / 2, arrow: 'none', width: bw }); return; }
    const gap = 14;
    const r = { top: rect.top - PAD, left: rect.left - PAD, bottom: rect.bottom + PAD, right: rect.right + PAD };
    const clampX = (x) => Math.max(12, Math.min(x, W - bw - 12));
    const clampY = (y) => Math.max(12, Math.min(y, H - bh - 12));
    let pos;
    if (H - r.bottom >= bh + gap + 12) pos = { top: r.bottom + gap, left: clampX(rect.left), arrow: 'up' };
    else if (r.top >= bh + gap + 12) pos = { top: r.top - gap - bh, left: clampX(rect.left), arrow: 'down' };
    else if (W - r.right >= bw + gap + 12) pos = { top: clampY(rect.top), left: r.right + gap, arrow: 'left' };
    else if (r.left >= bw + gap + 12) pos = { top: clampY(rect.top), left: r.left - gap - bw, arrow: 'right' };
    else pos = { top: Math.max(12, H - bh - 12), left: (W - bw) / 2, arrow: 'none' };
    setBubble({ ...pos, width: bw });
  }, [rect, index, ready]);

  const spot = rect && {
    top: rect.top - PAD, left: rect.left - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2,
  };

  return createPortal(
    <div className="guide-layer" role="dialog" aria-modal="true" aria-label={`Recorrido: ${tour.title}`}>
      {/* Capa que bloquea clics fuera de la burbuja */}
      <div className="guide-block" onClick={(e) => e.stopPropagation()} />
      {spot
        ? <div className="guide-spot" style={spot} />
        : <div className="guide-dim" />}
      <div
        ref={bubbleRef}
        className={`guide-bubble arrow-${bubble.arrow}${ready ? ' show' : ''}`}
        style={{ top: bubble.top, left: bubble.left, width: bubble.width }}
      >
        <button type="button" className="guide-close" onClick={() => onClose(false)} aria-label="Salir del recorrido" title="Salir (Esc)">
          <X size={16} />
        </button>
        <div className="guide-bubble-body">
          <Mascota size={58} pose={rect ? 'senala' : 'saluda'} title="" className="guide-bubble-mascota" />
          <div>
            <span className="guide-kicker">{tour.title} · paso {index + 1} de {steps.length}</span>
            <strong className="guide-title">{step.title}</strong>
            <p className="guide-text">{(window.innerWidth <= 768 && step.mobileText) || step.text}</p>
          </div>
        </div>
        <div className="guide-foot">
          <div className="guide-dots" aria-hidden="true">
            {steps.map((_, i) => <span key={i} className={i === index ? 'on' : i < index ? 'done' : ''} />)}
          </div>
          <div className="guide-buttons">
            {index > 0 && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => go(index - 1)}>
                <ArrowLeft size={14} /> Atrás
              </button>
            )}
            <button type="button" className="btn btn-primary btn-sm" onClick={() => go(index + 1)} autoFocus>
              {last ? '¡Listo!' : <>Siguiente <ArrowRight size={14} /></>}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
