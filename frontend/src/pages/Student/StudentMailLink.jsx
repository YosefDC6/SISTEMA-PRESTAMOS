// Páginas a las que llevan los enlaces de los correos:
//   /student/verificar?t=…    confirma el correo de la escuela (y activa la cuenta)
//   /student/restablecer?t=…  el alumno pone una contraseña nueva
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle, AlertTriangle, KeyRound, Eye, EyeOff } from 'lucide-react';
import { studentsAPI } from '../../api/students';
import './StudentAuth.css';

function Shell({ children }) {
  return (
    <div className="sauth-page">
      <div className="sauth-bg" aria-hidden="true">
        <div className="sauth-blob sauth-blob-1" /><div className="sauth-blob sauth-blob-2" /><div className="sauth-blob sauth-blob-3" />
      </div>
      <div className="sauth-card sauth-success-card">{children}</div>
    </div>
  );
}

export function StudentVerify() {
  const [params] = useSearchParams();
  const [state, setState] = useState({ loading: true });
  const once = useRef(false);
  useEffect(() => {
    if (once.current) return;   // el enlace es de un solo uso: no se manda dos veces
    once.current = true;
    studentsAPI.verifyEmail(params.get('t') || '')
      .then((r) => setState({ ok: true, ...r }))
      .catch((e) => setState({ error: e?.error || 'No se pudo confirmar.' }));
  }, [params]);
  if (state.loading) return <Shell><span className="sauth-spinner" /><p className="sauth-success-msg">Confirmando…</p></Shell>;
  if (state.error) {
    return (
      <Shell>
        <AlertTriangle size={52} className="sauth-success-icon" style={{ color: '#d97706' }} />
        <h2 className="sauth-success-title">No se pudo confirmar</h2>
        <p className="sauth-success-msg">{state.error}</p>
        <Link to="/student/login" className="sauth-link">Ir al inicio de sesión</Link>
      </Shell>
    );
  }
  return (
    <Shell>
      <CheckCircle size={56} className="sauth-success-icon" />
      <h2 className="sauth-success-title">{state.activated ? '¡Tu cuenta está activa!' : 'Correo confirmado'}</h2>
      <p className="sauth-success-msg">
        {state.activated
          ? 'Ya puedes entrar con tu número de control y la contraseña que elegiste.'
          : 'Gracias. El personal del laboratorio activará tu cuenta sin que tengas que ir; te llegará un correo cuando esté lista.'}
      </p>
      <Link to="/student/login" className="sauth-btn" style={{ textDecoration: 'none', textAlign: 'center' }}>Iniciar sesión</Link>
    </Shell>
  );
}

export function StudentResetPassword() {
  const [params] = useSearchParams();
  const [pwd, setPwd] = useState('');
  const [pwd2, setPwd2] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (pwd !== pwd2) return setError('Las dos contraseñas no coinciden.');
    setBusy(true); setError('');
    try { await studentsAPI.resetWithToken(params.get('t') || '', pwd); setDone(true); }
    catch (err) { setError(err?.error || 'No se pudo cambiar.'); }
    finally { setBusy(false); }
  };
  if (done) {
    return (
      <Shell>
        <CheckCircle size={56} className="sauth-success-icon" />
        <h2 className="sauth-success-title">Contraseña nueva lista</h2>
        <p className="sauth-success-msg">Ya puedes entrar con ella. Por seguridad se cerró tu sesión en los demás dispositivos.</p>
        <Link to="/student/login" className="sauth-btn" style={{ textDecoration: 'none', textAlign: 'center' }}>Iniciar sesión</Link>
      </Shell>
    );
  }
  return (
    <Shell>
      <KeyRound size={44} className="sauth-success-icon" />
      <h2 className="sauth-success-title">Pon una contraseña nueva</h2>
      <form className="sauth-form" onSubmit={submit} style={{ textAlign: 'left', width: '100%' }}>
        <div className="sauth-form-group">
          <label className="sauth-label">Contraseña nueva</label>
          <div className="sauth-pwd-wrap">
            <input className="sauth-input" type={show ? 'text' : 'password'} value={pwd} onChange={(e) => setPwd(e.target.value)} autoComplete="new-password" required autoFocus />
            <button type="button" className="sauth-pwd-toggle" onClick={() => setShow((s) => !s)}>{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>
          </div>
        </div>
        <div className="sauth-form-group">
          <label className="sauth-label">Escríbela otra vez</label>
          <input className="sauth-input" type={show ? 'text' : 'password'} value={pwd2} onChange={(e) => setPwd2(e.target.value)} autoComplete="new-password" required />
        </div>
        {error && <div className="sauth-error">{error}</div>}
        <button type="submit" className="sauth-btn" disabled={busy}>{busy ? <span className="sauth-spinner" /> : 'Guardar contraseña'}</button>
      </form>
    </Shell>
  );
}
