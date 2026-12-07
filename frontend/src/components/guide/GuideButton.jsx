// Botón "Guía" (con Ponchito chiquito). Mientras no se haya abierto nunca,
// lleva un puntito para que se note.
import { useGuide, GUIDE_ENABLED } from './GuideContext';
import Mascota from './Mascota';
import './Guide.css';
import '../ui/Button.css';

export default function GuideButton() {
  const { openPanel, unseen } = useGuide();
  if (!GUIDE_ENABLED) return null; // guía apagada por ahora
  return (
    <button type="button" className="btn btn-secondary btn-sm guide-btn" data-guide="guide-btn" onClick={openPanel}
      title="¿Necesitas recordar algo? Ponchito te enseña cada sección paso a paso">
      <Mascota size={22} pose="normal" title="" />
      Guía
      {unseen && <span className="guide-btn-dot" aria-label="Nuevo" />}
    </button>
  );
}
