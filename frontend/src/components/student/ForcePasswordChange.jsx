// Cuenta creada por el personal (o contraseña provisional): antes de usar el
// portal, el alumno pone una contraseña suya. No se puede cerrar.
import { useState } from 'react';
import { KeyRound } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { studentsAPI } from '../../api/students';
import { passwordProblem } from '../../utils/passwordRules';
import Button from '../ui/Button';

export default function ForcePasswordChange() {
  const { studentUser, updateUser, updateToken, logout } = useAuth();
  const [f, setF] = useState({ current: '', next: '', confirm: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!studentUser?.must_change_password) return null;

  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (f.next !== f.confirm) return setError('Las dos contraseñas nuevas no coinciden.');
    if (f.next === f.current) return setError('Pon una contraseña distinta a la provisional.');
    const problem = passwordProblem(f.next, { username: studentUser.control_number, name: studentUser.full_name });
    if (problem) return setError(problem);
    setBusy(true);
    try {
      const r = await studentsAPI.changePassword(f.current, f.next);
      if (r.token) updateToken(r.token, 'student');
      updateUser({ must_change_password: false });
    } catch (err) { setError(err?.error || 'No se pudo cambiar.'); }
    finally { setBusy(false); }
  };

  return (
    <div className="modal-overlay" style={{ zIndex: 2000 }}>
      <form className="modal modal-sm" onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="fpc-title">
        <div className="modal-header"><h2 id="fpc-title" className="modal-title" style={{ display: 'flex', gap: 8, alignItems: 'center' }}><KeyRound size={20} /> Pon tu propia contraseña</h2></div>
        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <p style={{ margin: 0, color: 'var(--color-text-muted)' }}>Entraste con una contraseña provisional. Cámbiala por una que solo tú sepas para seguir.</p>
          <div className="form-group"><label className="form-label">Contraseña provisional</label>
            <input className="form-input" type="password" value={f.current} onChange={set('current')} autoComplete="current-password" required autoFocus /></div>
          <div className="form-group"><label className="form-label">Contraseña nueva</label>
            <input className="form-input" type="password" value={f.next} onChange={set('next')} autoComplete="new-password" required /></div>
          <div className="form-group"><label className="form-label">Escríbela otra vez</label>
            <input className="form-input" type="password" value={f.confirm} onChange={set('confirm')} autoComplete="new-password" required /></div>
          {error && <div className="error-text">{error}</div>}
        </div>
        <div className="modal-footer">
          <Button type="button" variant="secondary" onClick={() => logout('student')}>Salir</Button>
          <Button type="submit" loading={busy}>Guardar y entrar</Button>
        </div>
      </form>
    </div>
  );
}
