import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { studentsAPI } from '../../api/students';
import { GraduationCap, Eye, EyeOff, CheckCircle } from 'lucide-react';
import './StudentAuth.css';
import PasswordRules from '../../components/ui/PasswordRules';
import { passwordProblem } from '../../utils/passwordRules';

// El navegador a veces rellena el nombre con el número de control guardado
const isPersonName = (v) => /\p{L}{2,}/u.test(v) && !/\d/.test(v);

export default function StudentRegister() {
  const [form, setForm] = useState({
    control_number: '', full_name: '', password: '', confirmPassword: '',
    career: ''
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(null); // { message, requiresApproval }
  const [showPwd, setShowPwd] = useState(false);
  const navigate = useNavigate();

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (form.control_number.trim().length < 3)
      return setError('El número de control debe tener al menos 3 caracteres.');
    if (form.full_name.trim().length < 3)
      return setError('Ingresa tu nombre completo.');
    if (!isPersonName(form.full_name))
      return setError('En "Nombre completo" escribe tu nombre, no tu número de control.');
    const problem = passwordProblem(form.password, { username: form.control_number, name: form.full_name });
    if (problem) return setError(problem);
    if (form.password !== form.confirmPassword)
      return setError('Las contraseñas no coinciden.');

    setLoading(true);
    try {
      const res = await studentsAPI.register({
        control_number: form.control_number.trim(),
        full_name: form.full_name.trim(),
        password: form.password,
        career: form.career || undefined,
      });
      setSuccess({ message: res?.message, requiresApproval: !!res?.requires_approval });
      // Si la cuenta necesita activación, se deja el mensaje a la vista más tiempo
      setTimeout(() => navigate('/student/login'), res?.requires_approval ? 7000 : 2500);
    } catch (err) {
      setError(err?.response?.data?.error || err?.error || 'Error al registrarse.');
    } finally {
      setLoading(false);
    }
  };

  if (success) {
    return (
      <div className="sauth-page">
        <div className="sauth-bg" aria-hidden="true">
          <div className="sauth-blob sauth-blob-1" />
          <div className="sauth-blob sauth-blob-2" />
          <div className="sauth-blob sauth-blob-3" />
        </div>
        <div className="sauth-card sauth-success-card">
          <CheckCircle size={56} className="sauth-success-icon" />
          <h2 className="sauth-success-title">{success.sentTo ? 'Revisa tu correo' : success.requiresApproval ? '¡Registro recibido!' : '¡Registro exitoso!'}</h2>
          <p className="sauth-success-msg">
            {success.sentTo
              ? <>Te enviamos un correo a <strong>{success.sentTo}</strong>. Ábrelo y dale al botón para {success.requiresApproval ? 'activar tu cuenta' : 'confirmar tu correo'}. Si no aparece en unos minutos, revisa la carpeta «No deseado».</>
              : success.requiresApproval
                ? 'Tu cuenta debe ser activada por el personal del laboratorio. Acude con ellos y después podrás iniciar sesión.'
                : 'Tu cuenta ha sido creada. Redirigiendo al inicio de sesión...'}
          </p>
          {success.requiresApproval && (
            <Link to="/student/login" className="sauth-link" style={{ marginTop: 12, display: 'inline-block' }}>Ir al inicio de sesión</Link>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="sauth-page">
      <div className="sauth-bg" aria-hidden="true">
        <div className="sauth-blob sauth-blob-1" />
        <div className="sauth-blob sauth-blob-2" />
        <div className="sauth-blob sauth-blob-3" />
      </div>

      <div className="sauth-card sauth-card-wide">
        <div className="sauth-logo">
          <div className="sauth-logo-icon">
            <GraduationCap size={28} />
          </div>
          <div>
            <h1 className="sauth-title">Crear cuenta</h1>
            <p className="sauth-subtitle">Regístrate para solicitar materiales</p>
          </div>
        </div>

        <form className="sauth-form" onSubmit={handleSubmit}>
          <div className="sauth-grid-2">
            <div className="sauth-form-group">
              <label className="sauth-label">Número de Control *</label>
              <input
                className="sauth-input"
                type="text"
                placeholder="Ej. 20400123"
                id="control_number"
                name="username"
                autoComplete="username"
                value={form.control_number}
                onChange={e => set('control_number', e.target.value)}
                required
                autoFocus
              />
            </div>
            <div className="sauth-form-group">
              <label className="sauth-label">Nombre completo *</label>
              <input
                className="sauth-input"
                type="text"
                placeholder="Tu nombre completo"
                id="full_name"
                name="name"
                autoComplete="name"
                value={form.full_name}
                onChange={e => set('full_name', e.target.value)}
                required
              />
            </div>
          </div>

          <div className="sauth-grid-2">
            <div className="sauth-form-group">
              <label className="sauth-label">Contraseña *</label>
              <div className="sauth-pwd-wrap">
                <input
                  className="sauth-input"
                  type={showPwd ? 'text' : 'password'}
                  placeholder="••••••••"
                  name="new-password"
                  autoComplete="new-password"
                  value={form.password}
                  onChange={e => set('password', e.target.value)}
                  required
                />
                <button type="button" className="sauth-pwd-toggle" onClick={() => setShowPwd(s => !s)}>
                  {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              <PasswordRules value={form.password} />
            </div>
            <div className="sauth-form-group">
              <label className="sauth-label">Confirmar contraseña *</label>
              <input
                className="sauth-input"
                type={showPwd ? 'text' : 'password'}
                placeholder="••••••••"
                name="confirm-password"
                autoComplete="new-password"
                value={form.confirmPassword}
                onChange={e => set('confirmPassword', e.target.value)}
                required
              />
            </div>
          </div>

          <div className="sauth-form-group">
            <label className="sauth-label">Carrera</label>
            <select
              className="sauth-input"
              value={form.career}
              onChange={e => set('career', e.target.value)}
              required
            >
              <option value="" disabled>Selecciona una carrera</option>
              <option value="Ingeniería en Tecnologías de la información y Comunicaciones">Ingeniería en Tecnologías de la información y Comunicaciones</option>
              <option value="Ingeniería en Ciberseguridad">Ingeniería en Ciberseguridad</option>
              <option value="Ingenieria en Desarrollo de Aplicaciones">Ingenieria en Desarrollo de Aplicaciones</option>
            </select>
          </div>

          {error && <div className="sauth-error">{error}</div>}

          <button type="submit" className="sauth-btn" disabled={loading}>
            {loading ? <span className="sauth-spinner" /> : 'Crear cuenta'}
          </button>
        </form>

        <p className="sauth-footer">
          ¿Ya tienes cuenta?{' '}
          <Link to="/student/login" className="sauth-link">Inicia sesión</Link>
        </p>
      </div>
    </div>
  );
}
