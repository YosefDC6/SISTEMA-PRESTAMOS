import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { authAPI } from '../api/auth';
import { studentsAPI } from '../api/students';
import {
  AREAS, areaFromPath, markSession, clearSessionMark,
  migrateLegacySession, rememberAccount, isSessionStorageKey,
} from '../utils/session';

const AuthContext = createContext(null);

const api = {
  staff: { me: authAPI.getMe, logout: authAPI.logout },
  student: { me: studentsAPI.getMe, logout: studentsAPI.logout },
};
const withRole = (area, data) => (area === 'student' ? { ...data, role: 'student' } : data);

/**
 * Dos sesiones a la vez (personal y estudiante), cada una en su cookie HttpOnly.
 * El navegador no ve las cookies: para saber si hay sesión se le pregunta al
 * servidor (/me). El servidor renueva la cookie solo mientras se usa la app.
 * `user` es la sesión del área en la que se está navegando.
 * Debe ir dentro de <BrowserRouter>.
 */
export const AuthProvider = ({ children }) => {
  const location = useLocation();
  const area = areaFromPath(location.pathname);
  const [sessions, setSessions] = useState({ staff: null, student: null });
  const [loading, setLoading] = useState(true);
  const [endedReason, setEndedReason] = useState({ staff: '', student: '' });
  const sessionsRef = useRef(sessions);
  sessionsRef.current = sessions;

  const setArea = useCallback((a, value) => setSessions((s) => ({ ...s, [a]: value })), []);

  // Pregunta al servidor si hay sesión en esta área (la cookie va sola)
  const restore = useCallback(async (a) => {
    try {
      const data = await api[a].me();
      setArea(a, { user: withRole(a, data) });
    } catch (err) {
      // Sin conexión: se deja como estaba para reintentar al recargar
      if (err?.error === 'No hay conexión con el servidor.') return;
      setArea(a, null);
    }
  }, [setArea]);

  // Arranque: borrar los tokens del formato viejo y preguntar por ambas sesiones
  useEffect(() => {
    migrateLegacySession();
    Promise.all(AREAS.map(restore)).finally(() => setLoading(false));
  }, [restore]);

  // Otra pestaña inició o cerró sesión → reflejarlo aquí
  useEffect(() => {
    const onStorage = (e) => {
      if (!isSessionStorageKey(e.key)) return;
      const a = e.key.split('.').pop();
      if (AREAS.includes(a)) restore(a);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [restore]);

  // El servidor rechazó el token (vencido, cuenta desactivada, contraseña cambiada)
  useEffect(() => {
    const onEnded = (e) => {
      const { area: a, reason } = e.detail || {};
      if (!AREAS.includes(a) || !sessionsRef.current[a]) return;
      setArea(a, null);
      setEndedReason((r) => ({ ...r, [a]: reason || '' }));
    };
    window.addEventListener('lab:session-ended', onEnded);
    return () => window.removeEventListener('lab:session-ended', onEnded);
  }, [setArea]);

  const startSession = useCallback((a, data, remember) => {
    const user = withRole(a, data.user);
    markSession(a, remember);            // la cookie ya la puso el servidor
    rememberAccount(a, user, !!remember);
    setArea(a, { user });
    setEndedReason((r) => ({ ...r, [a]: '' }));
    return data;
  }, [setArea]);

  // Login para admin / aux
  const login = useCallback(async (username, password, remember = false) =>
    startSession('staff', await authAPI.login(username, password, remember), remember), [startSession]);

  // Login para estudiantes
  const loginStudent = useCallback(async (control_number, password, remember = false) =>
    startSession('student', await studentsAPI.login(control_number, password, remember), remember), [startSession]);

  /** Cierra la sesión del área actual (o la indicada). La cuenta sigue en la lista de recordadas. */
  const logout = useCallback((which) => {
    const a = AREAS.includes(which) ? which : areaFromPath();
    // El servidor cierra la sesión y borra la cookie (aquí solo se quita la marca)
    api[a].logout().catch(() => {});
    clearSessionMark(a);
    setArea(a, null);
  }, [setArea]);

  // Actualiza los datos del usuario del área actual (perfil, foto)
  const updateUser = useCallback((updatedFields) => {
    const a = areaFromPath();
    setSessions((s) => {
      if (!s[a]) return s;
      const user = { ...s[a].user, ...updatedFields };
      rememberAccount(a, user);
      return { ...s, [a]: { ...s[a], user } };
    });
  }, []);

  /** Antes guardaba el token nuevo; ahora el servidor renueva la cookie solo. */
  const updateToken = useCallback(() => {}, []);

  /** "Mantener la sesión" cambió (perfil del alumno) */
  const setRememberMark = useCallback((which, remember) => markSession(which, remember), []);

  const user = sessions[area]?.user || null;
  const isAdmin = user?.role === 'admin';
  const isAux = user?.role === 'aux';
  const isStudent = user?.role === 'student';
  const isStaff = isAdmin || isAux;

  return (
    <AuthContext.Provider value={{
      user, loading, area,
      staffUser: sessions.staff?.user || null,
      studentUser: sessions.student?.user || null,
      sessionEndedReason: endedReason[area],
      login, loginStudent, logout,
      isAdmin, isAux, isStudent, isStaff,
      updateUser, updateToken, setRememberMark,
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
};
