import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { authAPI } from '../api/auth';
import { studentsAPI } from '../api/students';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(() => localStorage.getItem('token'));
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (token) {
      // Determinar qué /me llamar según el token almacenado
      const savedRole = localStorage.getItem('userRole');
      const fetchMe = savedRole === 'student'
        ? studentsAPI.getMe(token)
        : authAPI.getMe(token);

      fetchMe
        .then(data => {
          // Si es student, asegurar que el role esté presente
          if (savedRole === 'student') {
            setUser({ ...data, role: 'student' });
          } else {
            setUser(data);
          }
        })
        .catch(() => {
          localStorage.removeItem('token');
          localStorage.removeItem('userRole');
          setToken(null);
        })
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, [token]);

  // Login para admin / aux
  const login = useCallback(async (username, password) => {
    const data = await authAPI.login(username, password);
    localStorage.setItem('token', data.token);
    localStorage.setItem('userRole', data.user.role);
    setToken(data.token);
    setUser(data.user);
    return data;
  }, []);

  // Login para estudiantes
  const loginStudent = useCallback(async (control_number, password) => {
    const data = await studentsAPI.login(control_number, password);
    localStorage.setItem('token', data.token);
    localStorage.setItem('userRole', 'student');
    setToken(data.token);
    setUser({ ...data.user, role: 'student' });
    return data;
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem('token');
    localStorage.removeItem('userRole');
    setToken(null);
    setUser(null);
  }, []);

  // Actualiza los datos del usuario en el estado global
  const updateUser = useCallback((updatedFields) => {
    setUser(prev => prev ? { ...prev, ...updatedFields } : prev);
  }, []);

  const isAdmin = user?.role === 'admin';
  const isAux = user?.role === 'aux';
  const isStudent = user?.role === 'student';
  const isStaff = isAdmin || isAux;

  return (
    <AuthContext.Provider value={{
      user, token, loading,
      login, loginStudent, logout,
      isAdmin, isAux, isStudent, isStaff,
      updateUser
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
