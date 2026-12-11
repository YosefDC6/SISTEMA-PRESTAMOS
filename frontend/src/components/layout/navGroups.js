// Secciones del panel, agrupadas como en el menú lateral. Las usan el menú y
// la guía de Ponchito (para elegir sobre qué sección quieres ayuda).
import {
  LayoutDashboard, Package, ArrowLeftRight, RotateCcw, Users, History, Tag, Database, ScanLine, QrCode, FileSpreadsheet, ClipboardList, ShieldAlert, ScanBarcode, BookOpen, ClipboardCheck, CalendarClock, Wrench, BarChart3,
} from 'lucide-react';

// Menú agrupado por tipo de tarea. La descripción de cada sección (lo que sale
// al pasar el mouse) está en utils/sectionHelp.js junto con su ayuda.
export const navGroups = [
  { title: null, items: [
    { to: '/', icon: LayoutDashboard, label: 'Inicio' },
  ] },
  { title: 'Día a día', items: [
    { to: '/orders', icon: ClipboardList, label: 'Pedidos' },
    { to: '/loans', icon: ArrowLeftRight, label: 'Préstamos' },
    { to: '/paper', icon: ScanLine, label: 'Solicitudes en papel' },
    { to: '/returns', icon: RotateCcw, label: 'Devoluciones' },
    { to: '/reservations', icon: CalendarClock, label: 'Reservas' },
  ] },
  { title: 'Inventario', items: [
    { to: '/inventory', icon: Package, label: 'Inventario' },
    { to: '/counts', icon: ClipboardCheck, label: 'Conteo' },
    { to: '/maintenance', icon: Wrench, label: 'Mantenimiento' },
    { to: '/categories', icon: Tag, label: 'Categorías', adminOnly: true },
  ] },
  { title: 'Consultas', items: [
    { to: '/reports', icon: FileSpreadsheet, label: 'Reportes' },
    { to: '/usage', icon: BarChart3, label: 'Uso' },
    { to: '/history', icon: History, label: 'Historial', adminOnly: true },
    { to: '/manual', icon: BookOpen, label: 'Manual' },
  ] },
  { title: 'Administración', items: [
    { to: '/users', icon: Users, label: 'Usuarios', adminOnly: true },
    { to: '/qr', icon: QrCode, label: 'Códigos QR', adminOnly: true },
    { to: '/security', icon: ShieldAlert, label: 'Seguridad', adminOnly: true },
    { to: '/backup', icon: Database, label: 'Copia de seguridad', adminOnly: true },
  ] },
];
