import { useEffect, useRef, useState } from 'react';
import { ShieldCheck, Eye, EyeOff } from 'lucide-react';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import { authAPI } from '../../api/auth';
import { saveConfirmToken } from '../../utils/confirm';
import { useAuth } from '../../context/AuthContext';
import './Security.css';

/**
 * Ventana "Confirma tu contraseña": la abre utils/confirm.js cuando el
 * servidor pide confirmar una acción delicada. Va una sola vez en el panel.
 */
export default function ConfirmPasswordHost() {
  const { user } = useAuth();
  const [req, setReq] = useState(null); // { resolve, reject }
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const queue = useRef([]);

  useEffect(() => {
    const onRequest = (e) => {
      // Si ya hay una ventana abierta, las demás esperan la misma respuesta
      setReq((cur) => {
        if (cur) { queue.current.push(e.detail); return cur; }
        return e.detail;
      });
      setPassword(''); setError(''); setShow(false);
    };
    window.addEventListener('lab:confirm-request', onRequest);
    return () => window.removeEventListener('lab:confirm-request', onRequest);
  }, []);

  const finish = (ok, token) => {
    const all = [req, ...queue.current];
    queue.current = [];
    setReq(null);
    setPassword('');
    all.forEach((r) => (ok ? r?.resolve(token) : r?.reject(new Error('cancelado'))));
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!password) { setError('Escribe tu contraseña.'); return; }
    setBusy(true);
    setError('');
    try {
      const r = await authAPI.confirm(password);
      saveConfirmToken(r.confirm_token, r.expires_in);
      finish(true, r.confirm_token);
    } catch (err) {
      setError(err?.error || 'No se pudo confirmar.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={!!req} onClose={() => !busy && finish(false)} title="Confirma que eres tú" size="sm"
      footer={<>
        <Button variant="secondary" onClick={() => finish(false)} disabled={busy}>Cancelar</Button>
        <Button type="submit" form="confirm-pwd-form" loading={busy} icon={<ShieldCheck size={16} />}>Confirmar</Button>
      </>}>
      <form id="confirm-pwd-form" onSubmit={submit}>
        <p style={{ marginTop: 0, fontSize: '.9rem', lineHeight: 1.5 }}>
          Esta es una acción delicada. Escribe la contraseña de <strong>{user?.username}</strong> para
          continuar. Durante los siguientes 5 minutos no te la volveremos a pedir.
        </p>
        <div className="sec-pwd-wrap">
          <input className="form-input" type={show ? 'text' : 'password'} autoFocus autoComplete="current-password"
            value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Tu contraseña" />
          <button type="button" className="sec-pwd-toggle" onClick={() => setShow((s) => !s)}
            aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
            {show ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
        {error && <div className="error-text" style={{ marginTop: 8 }}>{error}</div>}
        <p className="form-hint" style={{ marginTop: 10 }}>
          Así, si alguien encuentra tu sesión abierta en una computadora del laboratorio, no puede hacer estos cambios.
        </p>
      </form>
    </Modal>
  );
}
