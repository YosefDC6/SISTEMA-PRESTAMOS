// Panel de la guía: Ponchito pregunta sobre qué sección quieres ayuda.
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, CheckCircle2, Compass, ChevronRight } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { navGroups } from '../layout/navGroups';
import { SECTION_HELP } from '../../utils/sectionHelp';
import Mascota, { MASCOTA_NOMBRE } from './Mascota';
import { TOURS } from './tours';
import './Guide.css';

export default function GuidePanel({ open, onClose, onPick, done }) {
  const { user, isAdmin } = useAuth();

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  const firstName = String(user?.full_name || '').split(' ')[0];
  const groups = navGroups
    .map((g) => ({ ...g, items: g.items.filter((it) => (!it.adminOnly || isAdmin) && TOURS[it.to]) }))
    .filter((g) => g.items.length);
  const steps = (k) => TOURS[k].steps.length;

  return createPortal(
    <div className="guide-panel-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <aside className="guide-panel" role="dialog" aria-modal="true" aria-label="Guía del sistema">
        <button type="button" className="guide-close" onClick={onClose} aria-label="Cerrar guía"><X size={18} /></button>

        <div className="guide-hello">
          <Mascota size={96} pose="saluda" />
          <div className="guide-hello-bubble">
            <strong>¡Hola{firstName ? `, ${firstName}` : ''}! Soy {MASCOTA_NOMBRE}.</strong>
            <span>¿Con qué sección te ayudo? Te llevo ahí y te enseño paso a paso qué hace cada cosa y cómo se usa.</span>
          </div>
        </div>

        <div className="guide-list">
          <button type="button" className="guide-item guide-item--main" onClick={() => onPick('general')}>
            <span className="guide-item-icon"><Compass size={18} /></span>
            <span className="guide-item-text">
              <strong>Conoce el panel {done.includes('general') && <CheckCircle2 size={14} className="guide-done" />}</strong>
              <small>Si es tu primera vez, empieza aquí: dónde está cada cosa · {steps('general')} pasos</small>
            </span>
            <ChevronRight size={16} />
          </button>

          {groups.map((g) => (
            <div key={g.title || 'inicio'} className="guide-group">
              {g.title && <span className="guide-group-title">{g.title}</span>}
              {g.items.map(({ to, icon: Icon, label }) => (
                <button key={to} type="button" className="guide-item" onClick={() => onPick(to)}>
                  <span className="guide-item-icon"><Icon size={17} /></span>
                  <span className="guide-item-text">
                    <strong>{label} {done.includes(to) && <CheckCircle2 size={14} className="guide-done" title="Ya lo viste" />}</strong>
                    <small>{SECTION_HELP[to]?.menu} · {steps(to)} pasos</small>
                  </span>
                  <ChevronRight size={16} />
                </button>
              ))}
            </div>
          ))}
        </div>
        <p className="guide-foot-note">Durante el recorrido: <kbd>→</kbd> siguiente, <kbd>←</kbd> atrás, <kbd>Esc</kbd> salir.</p>
      </aside>
    </div>,
    document.body
  );
}
