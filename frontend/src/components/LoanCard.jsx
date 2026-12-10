// Tarjeta digital de un préstamo: se parece a la hoja "Solicitud de material"
// para que alumnos y personal la reconozcan de un vistazo.
import { ClipboardList, User, MapPin, CalendarClock, AlertTriangle, CheckCircle2, Clock, FileText } from 'lucide-react';
import { formatDateTime, dueLabel } from '../utils/dates';
import './LoanCard.css';

const SOON_MS = 24 * 3600 * 1000;

export function loanTone(l) {
  if (l.status === 'returned') return { key: 'returned', label: 'Devuelto', Icon: CheckCircle2 };
  if (l.is_overdue) return { key: 'overdue', label: 'Vencido', Icon: AlertTriangle };
  if (l.due_date && new Date(l.due_date).getTime() - Date.now() < SOON_MS) return { key: 'soon', label: 'Vence pronto', Icon: Clock };
  if (l.status === 'partial') return { key: 'partial', label: 'Devolución parcial', Icon: Clock };
  return { key: 'active', label: 'Prestado', Icon: ClipboardList };
}

const classroomText = (l) => (l.classroom === 'other' ? (l.classroom_description || 'Otro lugar') : l.classroom ? `Aula ${l.classroom}` : '');

/**
 * loan: { id, status, is_overdue, due_date, created_at, classroom, classroom_description,
 *         student_name, student_id, career, user_name, source, items: [{ name, quantity, pending }] }
 * showStudent: false en el portal del alumno (ya sabe quién es).
 */
export default function LoanCard({ loan: l, showStudent = true, onOpen }) {
  const tone = loanTone(l);
  const items = l.items || [];
  const Tag = onOpen ? 'button' : 'div';
  return (
    <Tag type={onOpen ? 'button' : undefined} className={`loan-card loan-card--${tone.key}`}
      onClick={onOpen ? () => onOpen(l.id) : undefined}
      aria-label={onOpen ? `Ver préstamo ${l.id}` : undefined}>
      <div className="loan-card-head">
        <span className="loan-card-title"><ClipboardList size={15} /> Solicitud de material</span>
        <span className="loan-card-folio">#{l.id}</span>
      </div>

      <div className={`loan-card-status loan-card-status--${tone.key}`}>
        <tone.Icon size={14} /> {tone.label}
        {l.source === 'paper' && <span className="loan-card-paper"><FileText size={12} /> en papel</span>}
      </div>

      {showStudent && (
        <div className="loan-card-student">
          <User size={16} />
          <div>
            <strong>{l.student_name || 'Sin nombre'}</strong>
            <small>{[l.student_id && l.student_id !== 'S/N' ? `No. ${l.student_id}` : null, l.career].filter(Boolean).join(' · ')}</small>
          </div>
        </div>
      )}

      <ul className="loan-card-items">
        {items.length === 0 && <li className="loan-card-empty">Sin material</li>}
        {items.slice(0, 6).map((it, i) => {
          const back = it.quantity - (it.pending ?? it.quantity);
          return (
            <li key={i} className={it.pending === 0 ? 'done' : ''}>
              <span className="loan-card-qty">{it.quantity}</span>
              <span className="loan-card-name">{it.name}</span>
              {back > 0 && it.pending > 0 && <small>faltan {it.pending}</small>}
              {it.pending === 0 && <CheckCircle2 size={14} />}
            </li>
          );
        })}
        {items.length > 6 && <li className="loan-card-more">y {items.length - 6} más…</li>}
      </ul>

      <div className="loan-card-foot">
        {classroomText(l) && <span><MapPin size={13} /> {classroomText(l)}</span>}
        <span title={l.created_at ? `Prestado ${formatDateTime(l.created_at)}` : undefined}>
          <CalendarClock size={13} /> {l.status === 'returned' ? `Prestado ${formatDateTime(l.created_at)}` : dueLabel(l.due_date, l.status)}
        </span>
        {l.user_name && <span className="loan-card-by">Prestó: {l.user_name}</span>}
      </div>
    </Tag>
  );
}

export function LoanCardGrid({ children }) {
  return <div className="loan-card-grid">{children}</div>;
}
