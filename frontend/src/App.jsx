import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import Layout from './components/layout/Layout';
import StudentLayout from './components/layout/StudentLayout';
import Login from './pages/Login/Login';
import Dashboard from './pages/Dashboard/Dashboard';
import Inventory from './pages/Inventory/Inventory';
import LabInventory from './pages/LabInventory/LabInventory';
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

// ── Ruta privada para staff (admin / aux) ────────────────────────────
function PrivateRoute({ children, adminOnly = false }) {
  const { user, loading, isStudent } = useAuth();
  if (loading) return <div className="flex-center" style={{ height: '100vh' }}><span className="spinner spinner-lg" /></div>;
  if (!user) return <Navigate to="/login" replace />;
  // Si es estudiante, redirigir a su portal
  if (isStudent) return <Navigate to="/student/dashboard" replace />;
  if (adminOnly && user.role !== 'admin') return <Navigate to="/" replace />;
  return children;
}

// ── Ruta privada exclusiva para estudiantes ──────────────────────────
function StudentRoute({ children }) {
  const { user, loading, isStudent } = useAuth();
  if (loading) return <div className="flex-center" style={{ height: '100vh' }}><span className="spinner spinner-lg" /></div>;
  if (!user) return <Navigate to="/student/login" replace />;
  if (!isStudent) return <Navigate to="/student/login" replace />;
  return children;
}

function AppRoutes() {
  const { user, isStudent } = useAuth();
  return (
    <Routes>
      {/* ── Auth ──────────────────────────────────────────────────────── */}
      {/* Personal y estudiantes comparten dirección (y sesión): cada login solo
          redirige si ya hay una sesión de SU tipo; si hay una del otro tipo,
          se muestra el formulario y al entrar se reemplaza la sesión. */}
      <Route path="/login" element={
        user && !isStudent ? <Navigate to="/" replace /> : <Login />
      } />

      {/* ── Portal Estudiantil ──────────────────────────────────────── */}
      <Route path="/student/login" element={
        user && isStudent ? <Navigate to="/student/dashboard" replace /> : <StudentLogin />
      } />
      <Route path="/student/register" element={
        user && isStudent ? <Navigate to="/student/dashboard" replace /> : <StudentRegister />
      } />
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
      <Route path="/lab-inventory" element={<PrivateRoute><Layout><LabInventory /></Layout></PrivateRoute>} />
      <Route path="/loans" element={<PrivateRoute><Layout><Loans /></Layout></PrivateRoute>} />
      <Route path="/returns" element={<PrivateRoute><Layout><Returns /></Layout></PrivateRoute>} />
      <Route path="/orders" element={<PrivateRoute><Layout><OrdersPage /></Layout></PrivateRoute>} />
      <Route path="/users" element={<PrivateRoute adminOnly><Layout><UsersPage /></Layout></PrivateRoute>} />
      <Route path="/categories" element={<PrivateRoute adminOnly><Layout><Categories /></Layout></PrivateRoute>} />
      <Route path="/history" element={<PrivateRoute adminOnly><Layout><HistoryPage /></Layout></PrivateRoute>} />
      <Route path="/backup" element={<PrivateRoute adminOnly><Layout><Backup /></Layout></PrivateRoute>} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AuthProvider>
  );
}
