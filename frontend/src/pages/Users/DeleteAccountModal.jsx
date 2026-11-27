// Borrar una cuenta por completo (solo admin, solo cuentas desactivadas o
// registros pendientes). Para evitar borrar por error, hay que escribir el
// usuario o número de control exacto.
import { useState } from 'react';
import { Trash2, AlertTriangle } from 'lucide-react';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import { usersAPI } from '../../api/users';
import { studentsAPI } from '../../api/students';

export default function DeleteAccountModal({ target, onClose, onDone }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!target) return null;
  const { user, isStudent } = target;
  const key = isStudent ? user.control_number : user.username;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await (isStudent ? studentsAPI.remove(user.id, text.trim()) : usersAPI.remove(user.id, text.trim()));
      onDone();
    } catch (err) {
      setError(err?.error || 'No se pudo borrar la cuenta.');
    } finally { setBusy(false); }
  };

  return (
    <Modal open onClose={onClose} title="Borrar cuenta por completo" size="sm"
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button variant="danger" icon={<Trash2 size={15} />} loading={busy} disabled={text.trim() !== key}
          onClick={submit}>Borrar para siempre</Button>
      </>}>
      <form className="delete-account" onSubmit={submit}>
        <div className="delete-account-warn">
          <AlertTriangle size={18} />
          <p>Vas a borrar la cuenta de <strong>{user.full_name}</strong> ({key}). <strong>No se puede deshacer.</strong></p>
        </div>
        <ul>
          {isStudent ? (
            <>
              <li>Se borran su cuenta, sus pedidos, sus avisos y sus sesiones.</li>
              <li>Sus préstamos ya devueltos se conservan para el conteo de material, pero sin su nombre ni número de control.</li>
              <li>Si tiene material sin devolver, no se podrá borrar.</li>
            </>
          ) : (
            <>
              <li>Ya no podrá entrar con esa cuenta y no se puede recuperar.</li>
              <li>Lo que registró (préstamos, devoluciones) se conserva; en el historial aparecerá como «cuenta eliminada».</li>
            </>
          )}
        </ul>
        <label className="form-label" htmlFor="del-confirm">
          Para confirmar, escribe {isStudent ? 'su número de control' : 'su nombre de usuario'}: <code>{key}</code>
        </label>
        <input id="del-confirm" className="form-input" value={text} onChange={(e) => setText(e.target.value)}
          autoComplete="off" autoFocus />
        {error && <div className="error-text">{error}</div>}
      </form>
    </Modal>
  );
}
