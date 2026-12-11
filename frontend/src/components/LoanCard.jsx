// Tarjeta digital de un préstamo, como un boleto: arriba quién y para cuándo,
// abajo (tras la línea perforada) el material. La barra muestra cuánto del
// tiempo del préstamo ya pasó.
import { MapPin, AlertTriangle, CheckCircle2, Clock, FileText, ClipboardList } from 'lucide-react';
import { formatDateTime, dueLabel } from '../utils/dates';
import './LoanCard.css';

const SOON_MS = 24 * 3600 * 1000;
const MAX_ITEMS = 3; // la tarjeta muestra pocos renglones; el detalle tiene todo

export function loanTone(l) {
  if (l.status === 'returned') return { key: 'returned', label: 'Devuelto', Icon: CheckCircle2 };
  if (l.is_overdue) return { key: 'overdue', label: 'Vencido', Icon: AlertTriangle };
  if (l.due_date && new Date(l.due_date).getTime() - Date.now() < SOON_MS) return { key: 'soon', label: 'Vence pronto', Icon: Clock };
  if (l.status === 'partial') return { key: 'partial', label: 'Devolución parcial', Icon: Clock };
  return { key: 'active', label: 'Prestado', Icon: ClipboardList };
}

const classroomText = (l) => (l.classroom === 'other' ? (l.classroom_description || 'Otro lugar') : l.classroom ? `Aula ${l.classroom}` : '');
const initials = (name) => (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

// Parte del plazo que ya pasó (0 a 1), o null si no aplica
function elapsed(l) {
  if (l.status === 'returned' || !l.due_date || !l.created_at) return null;
  const a = new Date(l.created_at).getTime(); const b = new Date(l.due_date).getTime();
  if (!(b > a)) return 1;
  return Math.min(1, Math.max(0, (Date.now() - a) / (b - a)));
}

/**
 * loan: { id, status, is_overdue, due_date, created_at, classroom, classroom_description,
 *         student_name, student_id, career, source, items: [{ name, quantity, pending }] }
 * showStudent: false en el portal del alumno (ya sabe quién es).
 */
export default function LoanCard({ loan: l, showStudent = true, onOpen }) {
  const tone = loanTone(l);
  const items = l.items || [];
  const pct = elapsed(l);
  const Tag = onOpen ? 'button' : 'div';
  const control = l.student_id && l.student_id !== 'S/N' ? `No. ${l.student_id}` : 'Sin número de control';
  return (
    <Tag type={onOpen ? 'button' : undefined} className={`loan-card loan-card--${tone.key}`}
      onClick={onOpen ? () => onOpen(l.id) : undefined}
      aria-label={onOpen ? `Ver préstamo ${l.id}` : undefined}>
      <div className="lc-top">
        <div className="lc-head">
          {showStudent ? (
            <div className="lc-who">
              <span className="lc-avatar" aria-hidden="true">{initials(l.student_name)}</span>
              <div className="lc-who-text">
                <strong>{l.student_name || 'Sin nombre'}</strong>
                <small title={l.career || undefined}>{control}{l.career ? ` · ${l.career}` : ''}</small>
              </div>
            </div>
          ) : (
            <span className="lc-status"><tone.Icon size={13} /> {tone.label}</span>
          )}
          <span className="lc-folio" title="Folio del préstamo">#{l.id}</span>
        </div>

        <div className="lc-due">
          <span className="lc-due-main">
            {l.status === 'returned' ? 'Devuelto' : dueLabel(l.due_date, l.status)}
          </span>
          {showStudent && tone.key === 'partial' && <span className="lc-status"><tone.Icon size={12} /> {tone.label}</span>}
        </div>
        {pct !== null && pct < 1 && (
          <div className="lc-bar" role="presentation" title={`Prestado ${formatDateTime(l.created_at)} · límite ${formatDateTime(l.due_date)}`}>
            <span style={{ width: `${Math.round(pct * 100)}%` }} />
          </div>
        )}
      </div>

      <div className="lc-perf" aria-hidden="true" />

      <div className="lc-bottom">
        <ul className="lc-items">
          {items.length === 0 && <li className="lc-muted">Sin material</li>}
          {items.slice(0, MAX_ITEMS).map((it, i) => (
            <li key={i} className={it.pending === 0 ? 'done' : ''}>
              <span className="lc-item-name">{it.name}</span>
              {it.pending > 0 && it.pending < it.quantity && <small className="lc-missing">faltan {it.pending}</small>}
              {it.pending === 0 ? <CheckCircle2 size={14} className="lc-ok" /> : <span className="lc-qty">×{it.quantity}</span>}
            </li>
          ))}
          {items.length > MAX_ITEMS && <li className="lc-muted">y {items.length - MAX_ITEMS} más…</li>}
        </ul>
        <div className="lc-foot">
          {classroomText(l) && <span><MapPin size={12} /> {classroomText(l)}</span>}
          {l.source === 'paper' && <span><FileText size={12} /> En papel</span>}
          {l.status === 'returned' && l.created_at && <span>Prestado {formatDateTime(l.created_at)}</span>}
        </div>
      </div>
    </Tag>
  );
}

export function LoanCardGrid({ children }) {
  return <div className="loan-card-grid">{children}</div>;
}
