// "¿Para qué sirve esta sección?" — bloque de ayuda bajo el título de cada
// página del panel. El texto vive en utils/sectionHelp.js.
// Empieza cerrada (un botón pequeño); si la abres, queda abierta en ese navegador.
import { useState } from 'react';
import { HelpCircle, ChevronDown, Lightbulb } from 'lucide-react';
import { helpFor } from '../../utils/sectionHelp';
import { useFeatures } from '../../utils/features';
import { useGuide } from '../guide/GuideContext';
import Mascota from '../guide/Mascota';
import './SectionHelp.css';
import '../guide/Guide.css';

const KEY = 'lab.help.open';
const readOpen = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };

export default function SectionHelp({ section }) {
  const { scanner } = useFeatures();
  const help = helpFor(section, scanner);
  const { startTour, hasTour } = useGuide();
  const [open, setOpen] = useState(() => readOpen().includes(section));
  if (!help) return null;

  const toggle = () => {
    const next = !open;
    setOpen(next);
    try {
      const list = readOpen().filter((s) => s !== section);
      localStorage.setItem(KEY, JSON.stringify(next ? [...list, section] : list));
    } catch { /* sin almacenamiento */ }
  };

  return (
    <section className={`section-help${open ? ' open' : ''}`}>
      <button type="button" className="section-help-toggle" onClick={toggle} aria-expanded={open}>
        <HelpCircle size={16} />
        <span>{open ? help.what : '¿Cómo se usa?'}</span>
        <ChevronDown size={16} className="section-help-chevron" />
      </button>
      {open && (
        <div className="section-help-body">
          <ol>
            {help.steps.map((s) => <li key={s}>{s}</li>)}
          </ol>
          {hasTour(section) && (
            <button type="button" className="section-help-tour" onClick={() => startTour(section)}>
              <Mascota size={22} pose="normal" title="" /> Enséñame paso a paso
            </button>
          )}
          {help.tips?.length > 0 && (
            <ul className="section-help-tips">
              {help.tips.map((t) => <li key={t}><Lightbulb size={14} /> {t}</li>)}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
