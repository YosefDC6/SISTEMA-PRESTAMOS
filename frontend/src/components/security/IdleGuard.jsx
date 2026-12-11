import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import { serverAPI } from '../../api/server';
import { clearSessionMark } from '../../utils/session';
import { authAPI } from '../../api/auth';
import { clearConfirmToken } from '../../utils/confirm';
import './Security.css';

// Última actividad compartida entre pestañas: usar el panel en una mantiene las demás.
const KEY = 'lab.staff.activity';
const EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'];
const WARN_S = 60;

const readLast = () => Number(localStorage.getItem(KEY)) || 0;
const writeLast = (t) => { try { localStorage.setItem(KEY, String(t)); } catch { /* sin almacenamiento */ } };

/**
 * Cierra la sesión del personal tras STAFF_IDLE_MINUTES sin usar el panel
 * (20 por defecto). Un minuto antes avisa "¿Sigues ahí?". Pensado para las
 * computadoras compartidas del laboratorio. Las revisiones automáticas de
 * avisos no cuentan como actividad: solo mouse, teclado o pantalla táctil.
 */
export default function IdleGuard() {
  const [minutes, setMinutes] = useState(20);
  const [left, setLeft] = useState(null); // segundos restantes cuando se muestra el aviso

  useEffect(() => {
    serverAPI.secure().then((i) => setMinutes(Number(i.idle_minutes ?? 20))).catch(() => {});
  }, []);

  useEffect(() => {
    if (!minutes) return undefined;
    const limit = minutes * 60_000;
    let lastWrite = 0;
    const mark = () => {
      const now = Date.now();
      if (now - lastWrite < 5000) return;
      lastWrite = now;
      writeLast(now);
    };
    lastWrite = 0;
    mark();
    EVENTS.forEach((ev) => window.addEventListener(ev, mark, { passive: true }));

    const tick = setInterval(() => {
      const idle = Date.now() - (readLast() || Date.now());
      if (idle >= limit) {
        clearInterval(tick);
        authAPI.logout().catch(() => {});   // el servidor cierra la sesión y borra la cookie
        clearSessionMark('staff');
        clearConfirmToken();
        window.dispatchEvent(new CustomEvent('lab:session-ended', {
          detail: { area: 'staff', reason: `Se cerró tu sesión porque pasaron ${minutes} minutos sin usar el panel.` },
        }));
        return;
      }
      const rest = Math.ceil((limit - idle) / 1000);
      setLeft(rest <= WARN_S ? rest : null);
    }, 1000);

    return () => {
      clearInterval(tick);
      EVENTS.forEach((ev) => window.removeEventListener(ev, mark));
    };
  }, [minutes]);

  const stay = () => { writeLast(Date.now()); setLeft(null); };

  return (
    <Modal open={left !== null} onClose={stay} title="¿Sigues ahí?" size="sm"
      footer={<Button onClick={stay}>Sigo aquí</Button>}>
      <div className="sec-idle">
        <Clock size={28} />
        <p>
          Por seguridad, la sesión se cerrará en <strong>{left} segundo{left === 1 ? '' : 's'}</strong> porque
          no se ha usado el panel. Mueve el mouse o presiona "Sigo aquí" para continuar.
        </p>
      </div>
    </Modal>
  );
}
