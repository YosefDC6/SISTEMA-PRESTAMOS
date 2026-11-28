import { Check, Circle } from 'lucide-react';
import { passwordChecks } from '../../utils/passwordRules';
import './PasswordRules.css';

/** Lista en vivo de las reglas de la contraseña (se van palomeando al escribir). */
export default function PasswordRules({ value = '' }) {
  return (
    <ul className="pwd-rules" aria-label="Requisitos de la contraseña">
      {passwordChecks(value).map((r) => (
        <li key={r.label} className={r.ok ? 'ok' : ''}>
          {r.ok ? <Check size={13} /> : <Circle size={9} />} {r.label}
        </li>
      ))}
    </ul>
  );
}
