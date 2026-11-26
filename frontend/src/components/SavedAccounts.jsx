import { useState } from 'react';
import { X, UserRound } from 'lucide-react';
import { listAccounts, forgetAccount, initialsOf } from '../utils/session';
import './SavedAccounts.css';

/**
 * Cuentas usadas antes en este navegador (sin contraseñas).
 * Al elegir una se llena el usuario / número de control y solo falta la contraseña.
 */
export default function SavedAccounts({ area, selected, onPick, theme = 'staff' }) {
  const [accounts, setAccounts] = useState(() => listAccounts(area));
  if (!accounts.length) return null;

  const forget = (e, login) => {
    e.stopPropagation();
    forgetAccount(area, login);
    setAccounts(listAccounts(area));
    if (selected === login) onPick('');
  };

  return (
    <div className={`saved-accounts saved-accounts--${theme}`}>
      <span className="saved-accounts-title"><UserRound size={14} /> Cuentas en este equipo</span>
      <div className="saved-accounts-list">
        {accounts.map((a) => (
          <div key={a.login} role="button" tabIndex={0}
            className={`saved-account${selected === a.login ? ' saved-account--active' : ''}`}
            onClick={() => onPick(a.login)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(a.login); } }}
            title={`Entrar como ${a.full_name || a.login}`}>
            <span className="saved-account-avatar">
              {a.avatar_url ? <img src={a.avatar_url} alt="" /> : initialsOf(a.full_name || a.login)}
            </span>
            <span className="saved-account-text">
              <span className="saved-account-name">{a.full_name || a.login}</span>
              <span className="saved-account-login">{a.login}</span>
            </span>
            <button type="button" className="saved-account-forget" onClick={(e) => forget(e, a.login)}
              title="Quitar de este equipo" aria-label={`Quitar ${a.login} de este equipo`}>
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
