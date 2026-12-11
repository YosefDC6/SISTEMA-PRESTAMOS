import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import Layout from './components/layout/Layout';
import StudentLayout from './components/layout/StudentLayout';
import Login from './pages/Login/Login';
import Dashboard from './pages/Dashboard/Dashboard';
import Inventory from './pages/Inventory/Inventory';
import Counts from './pages/Counts/Counts';
import Manual from './pages/Manual/Manual';
import Maintenance from './pages/Maintenance/Maintenance';
import Reservations from './pages/Reservations/Reservations';
import Usage from './pages/Usage/Usage';
import { StudentVerify, StudentResetPassword } from './pages/Student/StudentMailLink';
import PaperRequests from './pages/Paper/PaperRequests';
import Loans from './pages/Loans/Loans';
import Returns from './pages/Returns/Returns';
import UsersPage from './pages/Users/Users';
import HistoryPage from './pages/History/HistoryPage';
import Categories from './pages/Categories/Categories';
import OrdersPage from './pages/Orders/Orders';
import Backup from './pages/Backup/Backup';

// Student pages
import StudentLogin from './pages/Student/StudentLogin';
import StudentRegister from './pages/Student/StudentRegister';
import StudentDashboard from './pages/Student/StudentDashboard';
import Catalog from './pages/Student/Catalog';
import NewOrder from './pages/Student/NewOrder';
import MyOrders from './pages/Student/MyOrders';
import StudentEntry from './pages/Student/StudentEntry';
import QrPosters from './pages/QrPosters/QrPosters';
import Reports from './pages/Reports/Reports';
import SecureConnection from './pages/SecureConnection/SecureConnection';
import SecurityPage from './pages/Security/SecurityPage';

const Loading = () => <div className="flex-center" style={{ height: '100vh' }}><span className="spinner spinner-lg" /></div>;

// ── Ruta privada para staff (admin / aux) ────────────────────────────
function PrivateRoute({ children, adminOnly = false }) {
  const { user, loading, studentUser } = useAuth();
  const location = useLocation();
  if (loading) return <Loading />;
  if (!user) {
    // Solo hay sesión de estudiante en este navegador → a su portal
    if (studentUser) return <Navigate to="/student/dashboard" replace />;
    // Al iniciar sesión se regresa a la página que se estaba viendo
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  if (adminOnly && user.role !== 'admin') return <Navigate to="/" replace />;
  return children;
}

// ── Ruta privada exclusiva para estudiantes ──────────────────────────
function StudentRoute({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Loading />;
  if (!user) return <Navigate to="/student/login" replace state={{ from: location.pathname + location.search }} />;
  return children;
}

function AppRoutes() {
  const { user, loading } = useAuth();
  if (loading) return <Loading />;
  return (
    <Routes>
      {/* ── Auth ──────────────────────────────────────────────────────── */}
      {/* Personal y estudiantes tienen sesiones separadas: cada login redirige
          solo si ya hay una sesión abierta de su tipo. */}
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <Login />} />
      {/* Cómo instalar el certificado del laboratorio (https del personal). Pública. */}
      <Route path="/conexion-segura" element={<SecureConnection />} />

      {/* ── Portal Estudiantil ──────────────────────────────────────── */}
      <Route path="/student/login" element={
        user ? <Navigate to="/student/dashboard" replace /> : <StudentLogin />
      } />
      <Route path="/student/register" element={
        user ? <Navigate to="/student/dashboard" replace /> : <StudentRegister />
      } />
      {/* Enlaces de los correos (activar cuenta, contraseña nueva) */}
      <Route path="/student/verificar" element={<StudentVerify />} />
      <Route path="/student/restablecer" element={<StudentResetPassword />} />
      {/* Entrada desde el QR de los salones */}
      <Route path="/student/qr" element={<StudentEntry />} />
      <Route path="/student/dashboard" element={
        <StudentRoute><StudentLayout><StudentDashboard /></StudentLayout></StudentRoute>
      } />
      <Route path="/student/catalog" element={
        <StudentRoute><StudentLayout><Catalog /></StudentLayout></StudentRoute>
      } />
      <Route path="/student/orders/new" element={
        <StudentRoute><StudentLayout><NewOrder /></StudentLayout></StudentRoute>
      } />
      <Route path="/student/orders" element={
        <StudentRoute><StudentLayout><MyOrders /></StudentLayout></StudentRoute>
      } />

      {/* ── Panel administrativo ───────────────────────────────────── */}
      <Route path="/" element={<PrivateRoute><Layout><Dashboard /></Layout></PrivateRoute>} />
      <Route path="/inventory" element={<PrivateRoute><Layout><Inventory /></Layout></PrivateRoute>} />
      <Route path="/counts" element={<PrivateRoute><Layout><Counts /></Layout></PrivateRoute>} />
      <Route path="/manual" element={<PrivateRoute><Layout><Manual /></Layout></PrivateRoute>} />
      <Route path="/maintenance" element={<PrivateRoute><Layout><Maintenance /></Layout></PrivateRoute>} />
      <Route path="/reservations" element={<PrivateRoute><Layout><Reservations /></Layout></PrivateRoute>} />
      <Route path="/usage" element={<PrivateRoute><Layout><Usage /></Layout></PrivateRoute>} />
      <Route path="/paper" element={<PrivateRoute><Layout><PaperRequests /></Layout></PrivateRoute>} />
      <Route path="/lab-inventory" element={<Navigate to="/inventory" replace />} />
      <Route path="/loans" element={<PrivateRoute><Layout><Loans /></Layout></PrivateRoute>} />
      <Route path="/returns" element={<PrivateRoute><Layout><Returns /></Layout></PrivateRoute>} />
      <Route path="/orders" element={<PrivateRoute><Layout><OrdersPage /></Layout></PrivateRoute>} />
      <Route path="/users" element={<PrivateRoute adminOnly><Layout><UsersPage /></Layout></PrivateRoute>} />
      <Route path="/categories" element={<PrivateRoute adminOnly><Layout><Categories /></Layout></PrivateRoute>} />
      <Route path="/history" element={<PrivateRoute adminOnly><Layout><HistoryPage /></Layout></PrivateRoute>} />
      <Route path="/backup" element={<PrivateRoute adminOnly><Layout><Backup /></Layout></PrivateRoute>} />
      <Route path="/security" element={<PrivateRoute adminOnly><Layout><SecurityPage /></Layout></PrivateRoute>} />
      <Route path="/reports" element={<PrivateRoute><Layout><Reports /></Layout></PrivateRoute>} />
      <Route path="/qr" element={<PrivateRoute adminOnly><Layout><QrPosters /></Layout></PrivateRoute>} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}
