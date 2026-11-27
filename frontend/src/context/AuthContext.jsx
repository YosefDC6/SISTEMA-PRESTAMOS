import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { authAPI } from '../api/auth';
import { studentsAPI } from '../api/students';
import {
  AREAS, areaFromPath, getToken, saveToken, clearToken, replaceToken, shouldRefresh,
  migrateLegacySession, rememberAccount, isSessionStorageKey,
} from '../utils/session';

const AuthContext = createContext(null);

const api = {
  staff: { me: authAPI.getMe, refresh: authAPI.refresh },
  student: { me: studentsAPI.getMe, refresh: studentsAPI.refresh },
};
const withRole = (area, data) => (area === 'student' ? { ...data, role: 'student' } : data);

const REFRESH_EVERY_MS = 10 * 60 * 1000;

/**
 * Dos sesiones a la vez (personal y estudiante), cada una con su token.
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

  // Carga (o recarga) la sesión guardada de un área
  const restore = useCallback(async (a) => {
    const token = getToken(a);
    if (!token) { setArea(a, null); return; }
    try {
      const data = await api[a].me(token);
      if (getToken(a) !== token) return; // cambió mientras tanto (otra pestaña)
      setArea(a, { token, user: withRole(a, data) });
    } catch (err) {
      // Sin conexión: se conserva el token guardado para reintentar al recargar
      if (err?.error === 'No hay conexión con el servidor.') return setArea(a, null);
      clearToken(a);
      setArea(a, null);
    }
  }, [setArea]);

  // Arranque: pasar el formato viejo y restaurar ambas sesiones
  useEffect(() => {
    migrateLegacySession();
    Promise.all(AREAS.map(restore)).finally(() => setLoading(false));
  }, [restore]);

  // Renovación automática mientras se usa la app (así no vence a media jornada)
  const refreshIfNeeded = useCallback(async () => {
    for (const a of AREAS) {
      const token = getToken(a);
      if (!token || !shouldRefresh(token)) continue;
      try {
        const data = await api[a].refresh(token);
        replaceToken(a, data.token);
        setSessions((s) => (s[a] ? { ...s, [a]: { token: data.token, user: withRole(a, { ...s[a].user, ...data.user }) } } : s));
      } catch { /* si falla, el próximo 401 manda al login */ }
    }
  }, []);

  useEffect(() => {
    if (loading) return undefined;
    refreshIfNeeded();
    const t = setInterval(refreshIfNeeded, REFRESH_EVERY_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') refreshIfNeeded(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVisible); };
  }, [loading, refreshIfNeeded]);

  // Otra pestaña inició o cerró sesión → reflejarlo aquí
  useEffect(() => {
    const onStorage = (e) => {
      if (!isSessionStorageKey(e.key)) return;
      const a = e.key.split('.').pop();
      if (!AREAS.includes(a)) return;
      const current = sessionsRef.current[a]?.token || null;
      if (getToken(a) !== current) restore(a);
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
    saveToken(a, data.token, remember);
    rememberAccount(a, user, !!remember);
    setArea(a, { token: data.token, user });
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
    // Alumno: avisa al servidor para que este dispositivo salga de su lista
    // de "Dispositivos" (si falla, el token igual se borra aquí).
    const token = sessionsRef.current?.[a]?.token;
    if (a === 'student' && token) studentsAPI.logout(token).catch(() => {});
    clearToken(a);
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

  /** El servidor mandó un token nuevo (p. ej. tras cambiar la contraseña) */
  const updateToken = useCallback((token, which) => {
    const a = AREAS.includes(which) ? which : areaFromPath();
    if (!token) return;
    replaceToken(a, token);
    setSessions((s) => (s[a] ? { ...s, [a]: { ...s[a], token } } : s));
  }, []);

  const user = sessions[area]?.user || null;
  const isAdmin = user?.role === 'admin';
  const isAux = user?.role === 'aux';
  const isStudent = user?.role === 'student';
  const isStaff = isAdmin || isAux;

  return (
    <AuthContext.Provider value={{
      user, token: sessions[area]?.token || null, loading, area,
      staffUser: sessions.staff?.user || null,
      studentUser: sessions.student?.user || null,
      sessionEndedReason: endedReason[area],
      login, loginStudent, logout,
      isAdmin, isAux, isStudent, isStaff,
      updateUser, updateToken,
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
