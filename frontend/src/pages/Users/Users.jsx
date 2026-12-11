import { useState, useEffect, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { Plus, Edit2, Users, UserX, UserCheck, KeyRound, GraduationCap, ClipboardList, MonitorSmartphone, Trash2, Mail } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { usersAPI } from '../../api/users';
import { studentsAPI } from '../../api/students';
import MailTab from './MailTab';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Modal from '../../components/ui/Modal';
import DueDate from '../../components/ui/DueDate';
import DevicesTab from './DevicesTab';
import DeleteAccountModal from './DeleteAccountModal';
import { devicesAPI } from '../../api/devices';
import './Users.css';

import SectionHelp from '../../components/ui/SectionHelp';
import PasswordRules from '../../components/ui/PasswordRules';
import { pl } from '../../utils/plural';
const STUDENT_STATUS = {
  active: { badge: 'available', label: 'Activo' },
  inactive: { badge: 'out_of_service', label: 'Inactivo' },
  pending: { badge: 'partial', label: 'Pendiente de activar' },
};

// ── Staff Modals ───────────────────────────────────────────────────────
function UserModal({ open, onClose, onSaved, user }) {
  const [form, setForm] = useState({ full_name: '', username: '', password: '', role: 'aux' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setForm(user ? { full_name: user.full_name, username: user.username, role: user.role, password: '' } : { full_name: '', username: '', password: '', role: 'aux' });
      setError('');
    }
  }, [open, user]);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true); setError('');
    try {
      if (user) await usersAPI.update(user.id, { full_name: form.full_name, username: form.username, role: form.role });
      else await usersAPI.create(form);
      onSaved();
    } catch (e) { setError(e?.error || 'Error al guardar.'); }
    finally { setLoading(false); }
  };

  return (
    <Modal open={open} onClose={onClose} title={user ? 'Editar usuario' : 'Nuevo usuario'} size="lg"
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button form="user-form" type="submit" loading={loading}>{user ? 'Guardar' : 'Crear'}</Button>
      </>}>
      <form id="user-form" onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="grid-2">
        <div className="form-group"><label className="form-label">Nombre completo *</label>
          <input className="form-input" autoComplete="off" value={form.full_name} onChange={e => set('full_name', e.target.value)} required placeholder="Nombre Apellido" /></div>
        <div className="form-group"><label className="form-label">Usuario *</label>
          <input className="form-input" autoComplete="off" value={form.username} onChange={e => set('username', e.target.value)} required placeholder="nombre_usuario" />
          <span className="form-hint">Con esto inicia sesión, por ejemplo <code>juan.perez</code>. Mejor sin espacios ni acentos.</span></div>
        </div>
        {!user && (
          <div className="form-group"><label className="form-label">Contraseña *</label>
            <input className="form-input" type="password" autoComplete="new-password" value={form.password} onChange={e => set('password', e.target.value)} required placeholder="Contraseña" />
            <PasswordRules value={form.password} /></div>
        )}
        <div className="form-group"><span className="form-label">Rol *</span>
          <div className="item-lend-choice" role="radiogroup" aria-label="Rol">
            {[['aux', 'Auxiliar', 'Presta, recibe devoluciones, atiende pedidos y consulta inventario y reportes'],
              ['admin', 'Administrador', 'Además cambia el inventario y administra cuentas, categorías, QR y respaldos']].map(([v, t, d]) => (
              <button key={v} type="button" role="radio" aria-checked={form.role === v}
                className={`item-lend-opt${form.role === v ? ' on' : ''}`} onClick={() => set('role', v)}>
                <span><strong>{t}</strong><small>{d}</small></span>
              </button>
            ))}
          </div>
        </div>
        {error && <div className="error-text">{error}</div>}
      </form>
    </Modal>
  );
}

function ResetPwdModal({ open, onClose, user, isStudent }) {
  const [pwd, setPwd] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => { if (open) { setPwd(''); setError(''); setSuccess(''); } }, [open]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true); setError('');
    try {
      if (isStudent) {
        await studentsAPI.resetPassword(user.id, pwd);
      } else {
        await usersAPI.resetPassword(user.id, pwd);
      }
      setSuccess('Contraseña restablecida correctamente.');
    }
    catch (e) { setError(e?.error || 'Error.'); }
    finally { setLoading(false); }
  };

  return (
    <Modal open={open} onClose={onClose} title={`Restablecer contraseña — ${user?.full_name}`}
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cerrar</Button>
        {!success && <Button form="reset-form" type="submit" loading={loading}>Restablecer</Button>}
      </>}>
      {success ? <p style={{ color: 'var(--color-available)' }}>{success}</p>
        : <form id="reset-form" onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="form-group"><label className="form-label">Nueva contraseña *</label>
              <input className="form-input" type="password" autoComplete="new-password" value={pwd} onChange={e => setPwd(e.target.value)} required placeholder="Nueva contraseña" />
              <PasswordRules value={pwd} /></div>
            {error && <div className="error-text">{error}</div>}
          </form>
      }
    </Modal>
  );
}

// ── Student Detail Modal ───────────────────────────────────────────────
function StudentDetailModal({ open, onClose, student }) {
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(false);
  const [forgiving, setForgiving] = useState(false);
  const { isAdmin } = useAuth();
  const forgive = async () => {
    if (!window.confirm('Los retrasos que lleva ya no contarán (y se quita el bloqueo si lo tiene). ¿Continuar?')) return;
    setForgiving(true);
    try { const r = await studentsAPI.forgiveLate(detail.id); setDetail((d) => ({ ...d, late: r.late })); }
    catch { /* se queda igual */ } finally { setForgiving(false); }
  };

  useEffect(() => {
    if (open && student) {
      setLoading(true);
      studentsAPI.getStudent(student.id)
        .then(setDetail)
        .catch(console.error)
        .finally(() => setLoading(false));
    }
  }, [open, student]);

  const formatDate = (d) => d ? new Date(d).toLocaleDateString('es-MX') : '—';

  const orderStatusLabel = { pending: 'Pendiente', approved: 'Aprobado', cancelled: 'Cancelado' };
  const orderStatusColor = { pending: 'review', approved: 'available', cancelled: 'out_of_service' };

  return (
    <Modal open={open} onClose={onClose} title={`Historial — ${student?.full_name}`} size="lg"
      footer={<Button variant="secondary" onClick={onClose}>Cerrar</Button>}>
      {loading ? (
        <div className="flex-center" style={{ padding: 40 }}><span className="spinner" /></div>
      ) : detail ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="students-detail-header">
            <div><span className="students-detail-label">No. Control:</span> <code className="inv-code">{detail.control_number}</code></div>
            {detail.career && <div><span className="students-detail-label">Carrera:</span> {detail.career}</div>}
            {detail.group_name && <div><span className="students-detail-label">Grupo:</span> {detail.group_name}</div>}
            <div><span className="students-detail-label">Registrado:</span> {formatDate(detail.created_at)}</div>
          </div>

          {detail.late?.late_count > 0 && (
            <div className={`students-late${detail.late.blocked_until ? ' is-blocked' : ''}`}>
              <div>
                <strong>{detail.late.blocked_until
                  ? `Bloqueado en el portal hasta el ${new Date(detail.late.blocked_until).toLocaleDateString('es-MX', { day: 'numeric', month: 'long' })}`
                  : `${detail.late.late_count} de ${detail.late.limit} devoluciones tarde`}</strong>
                <span>En los últimos {detail.late.window_days} días. Con {detail.late.limit} retrasos no puede pedir desde el portal durante {detail.late.block_days} días (en ventanilla sí se le puede prestar).</span>
              </div>
              {isAdmin && <Button size="sm" variant="secondary" loading={forgiving} onClick={forgive}>Perdonar retrasos</Button>}
            </div>
          )}

          <div>
            <h4 style={{ margin: '0 0 10px', fontSize: 14, fontWeight: 700 }}>Préstamos ({detail.loans?.length || 0})</h4>
            {!detail.loans?.length ? (
              <p style={{ color: 'var(--color-text-muted)', fontSize: 13 }}>Sin préstamos registrados.</p>
            ) : (
              <div className="inv-table-wrap" style={{ maxHeight: 240, overflowY: 'auto' }}>
                <table className="inv-table">
                  <thead><tr><th>ID</th><th>Artículos</th><th>Fecha</th><th>Fecha límite</th><th>Estado</th></tr></thead>
                  <tbody>
                    {detail.loans.map(l => (
                      <tr key={l.id} className={l.is_overdue ? 'row-overdue' : ''}>
                        <td><code className="inv-code">#{l.id}</code></td>
                        <td>{l.total_items}{l.pending_items > 0 && l.status !== 'returned' ? ` (${l.pending_items} pend.)` : ''}</td>
                        <td style={{ fontSize: 12 }}>{formatDate(l.created_at)}</td>
                        <td><DueDate due={l.due_date} status={l.status} overdue={l.is_overdue} /></td>
                        <td>{l.is_overdue ? <Badge value="overdue" /> : <Badge value={l.status} />}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div>
            <h4 style={{ margin: '0 0 10px', fontSize: 14, fontWeight: 700 }}>
              <ClipboardList size={15} style={{ marginRight: 6, verticalAlign: 'middle' }} />
              Pedidos ({detail.orders?.length || 0})
            </h4>
            {!detail.orders?.length ? (
              <p style={{ color: 'var(--color-text-muted)', fontSize: 13 }}>Sin pedidos registrados.</p>
            ) : (
              <div className="inv-table-wrap" style={{ maxHeight: 320, overflowY: 'auto' }}>
                <table className="inv-table">
                  <thead><tr><th>ID</th><th>Materiales</th><th>Aula</th><th>Estado</th><th>Fecha</th></tr></thead>
                  <tbody>
                    {detail.orders.map(order => (
                      <tr key={order.id}>
                        <td><code className="inv-code">#{order.id}</code></td>
                        <td>{pl((order.items || []).filter(i => i.item_id).length, 'artículo', 'artículos')}</td>
                        <td>Aula {order.classroom}</td>
                        <td>
                          <Badge value={orderStatusColor[order.status] || 'review'}>{orderStatusLabel[order.status] || order.status}</Badge>
                          {order.cancel_reason && <div className="cancel-reason">{order.cancel_reason}</div>}
                        </td>
                        <td style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>{formatDate(order.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </Modal>
  );
}

// ── Main Component ─────────────────────────────────────────────────────
export default function UsersPage() {
  const location = useLocation();
  const { user: currentUser, isAdmin } = useAuth();

  const getInitialTab = () => {
    if (location.state && location.state.activeTab) {
      return location.state.activeTab;
    }
    const params = new URLSearchParams(location.search);
    return params.get('tab') || 'staff';
  };

  const [tab, setTab] = useState(getInitialTab());
  // Al llegar desde un aviso estando ya en esta página, se cambia de pestaña
  useEffect(() => { setTab(getInitialTab()); }, [location.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const [users, setUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [resetTarget, setResetTarget] = useState(null); // { user, isStudent }

  const [students, setStudents] = useState([]);
  const [studentsLoading, setStudentsLoading] = useState(true);
  const [studentSearch, setStudentSearch] = useState('');
  const [studentStatusFilter, setStudentStatusFilter] = useState('');
  const [detailStudent, setDetailStudent] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null); // { user, isStudent }

  const [devices, setDevices] = useState(null);
  const [devicesLoading, setDevicesLoading] = useState(false);
  const loadDevices = useCallback(async () => {
    if (!isAdmin) return;
    setDevicesLoading(true);
    try { setDevices(await devicesAPI.list()); } catch (e) { console.error(e); }
    finally { setDevicesLoading(false); }
  }, [isAdmin]);
  useEffect(() => { loadDevices(); }, [loadDevices]);
  // Si llega un aviso de equipo nuevo mientras estás aquí, se actualiza la lista
  useEffect(() => {
    const onNotif = (e) => { if (e.detail?.items?.some((n) => n.category === 'security')) loadDevices(); };
    window.addEventListener('lab:notifications', onNotif);
    return () => window.removeEventListener('lab:notifications', onNotif);
  }, [loadDevices]);
  const pendingDevices = devices?.devices?.filter((d) => d.status === 'pending').length || 0;

  const loadUsers = useCallback(() => {
    if (!isAdmin) { setUsersLoading(false); return; }
    setUsersLoading(true);
    usersAPI.list().then(setUsers).catch(console.error).finally(() => setUsersLoading(false));
  }, [isAdmin]);

  const loadStudents = useCallback(() => {
    setStudentsLoading(true);
    studentsAPI.list({ search: studentSearch || undefined, status: studentStatusFilter || undefined })
      .then(setStudents).catch(console.error).finally(() => setStudentsLoading(false));
  }, [studentSearch, studentStatusFilter]);

  useEffect(() => { loadUsers(); }, [loadUsers]);
  useEffect(() => {
    const t = setTimeout(loadStudents, 300);
    return () => clearTimeout(t);
  }, [loadStudents]);

  const handleToggleUser = async (user) => {
    try { await usersAPI.toggleStatus(user.id); loadUsers(); }
    catch (e) { alert(e?.error || 'Error'); }
  };

  const handleToggleStudent = async (student) => {
    try { await studentsAPI.toggleStatus(student.id); loadStudents(); }
    catch (e) { alert(e?.error || 'Error'); }
  };

  const formatDate = (d) => d ? new Date(d).toLocaleDateString('es-MX') : '—';
  const pendingCount = students.filter(s => s.status === 'pending').length;

  return (
    <div className="animate-fade-in">
      <div className="flex-between" style={{ marginBottom: 24 }}>
        <div>
          <h1 className="page-title">Usuarios</h1>
          <p className="page-subtitle">Gestión de personal y estudiantes</p>
        </div>
        {tab === 'staff' && isAdmin && (
          <Button data-guide="users-new" icon={<Plus size={16} />} onClick={() => { setEditing(null); setModalOpen(true); }}>
            Nuevo usuario
          </Button>
        )}
      </div>
      <SectionHelp section="/users" />

      <div className="users-tabs">
        {isAdmin && (
          <button
            className={`users-tab${tab === 'staff' ? ' active' : ''}`}
            onClick={() => setTab('staff')}
          >
            <Users size={15} />
            Administradores y Auxiliares
            <span className="users-tab-count">{users.length}</span>
          </button>
        )}
        <button
          className={`users-tab${tab === 'students' || !isAdmin ? ' active' : ''}`}
          onClick={() => setTab('students')}
        >
          <GraduationCap size={15} />
          Estudiantes
          <span className="users-tab-count">{students.length}</span>
          {pendingCount > 0 && <Badge value="pending" style={{ marginLeft: 6 }}>{pendingCount} por activar</Badge>}
        </button>
        {isAdmin && (
          <button
            className={`users-tab${tab === 'devices' ? ' active' : ''}`}
            onClick={() => { setTab('devices'); loadDevices(); }}
          >
            <MonitorSmartphone size={15} />
            Equipos del personal
            {pendingDevices > 0 && <Badge value="pending" style={{ marginLeft: 6 }}>{pendingDevices} por aprobar</Badge>}
          </button>
        )}
        {isAdmin && (
          <button className={`users-tab${tab === 'mail' ? ' active' : ''}`} onClick={() => setTab('mail')}>
            <Mail size={15} />
            Avisos por correo
          </button>
        )}
      </div>

      {tab === 'mail' && isAdmin && <MailTab />}

      {tab === 'devices' && isAdmin && (
        <DevicesTab data={devices} loading={devicesLoading} reload={loadDevices} />
      )}

      {tab === 'staff' && isAdmin && (
        usersLoading ? (
          <div className="flex-center" style={{ padding: 60 }}><span className="spinner spinner-lg" /></div>
        ) : (
          <div className="inv-table-wrap">
            <table className="inv-table">
              <thead><tr><th>Nombre</th><th>Usuario</th><th>Rol</th><th>Estado</th><th>Último acceso</th><th>Creado</th><th>Acciones</th></tr></thead>
              <tbody>
                {users.map(u => (
                  <tr key={u.id}>
                    <td><div className="inv-name">{u.full_name}</div></td>
                    <td><code className="inv-code">{u.username}</code></td>
                    <td><Badge value={u.role} /></td>
                    <td><Badge value={u.status === 'active' ? 'available' : 'out_of_service'}>{u.status === 'active' ? 'Activo' : 'Inactivo'}</Badge></td>
                    <td>{formatDate(u.last_login)}</td>
                    <td>{formatDate(u.created_at)}</td>
                    <td>
                      {u.role === 'admin' && u.id !== currentUser?.id ? (
                        <span style={{ color: 'var(--color-text-light)', fontSize: '0.85rem' }}>—</span>
                      ) : (
                        <div className="flex-gap">
                          <button className="inv-action-btn" title="Editar" onClick={() => { setEditing(u); setModalOpen(true); }}><Edit2 size={15} /></button>
                          <button className="inv-action-btn" title="Restablecer contraseña" onClick={() => setResetTarget({ user: u, isStudent: false })}><KeyRound size={15} /></button>
                          <button className={`inv-action-btn ${u.status === 'active' ? 'inv-action-btn--danger' : 'inv-action-btn--success'}`}
                            title={u.status === 'active' ? 'Desactivar' : 'Activar'} onClick={() => handleToggleUser(u)}>
                            {u.status === 'active' ? <UserX size={15} /> : <UserCheck size={15} />}
                          </button>
                          {u.status !== 'active' && u.id !== currentUser?.id && (
                            <button className="inv-action-btn inv-action-btn--danger" title="Borrar cuenta por completo"
                              onClick={() => setDeleteTarget({ user: u, isStudent: false })}>
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {(tab === 'students' || !isAdmin) && (
        <>
          <div className="users-students-filters">
            <input
              className="form-input"
              style={{ maxWidth: 320 }}
              placeholder="Buscar por nombre o número de control..."
              value={studentSearch}
              onChange={e => setStudentSearch(e.target.value)}
            />
            <select className="form-input form-select" style={{ maxWidth: 200 }}
              value={studentStatusFilter} onChange={e => setStudentStatusFilter(e.target.value)}>
              <option value="">Todos los estados</option>
              <option value="active">Activos</option>
              <option value="pending">Pendientes de activar</option>
              <option value="inactive">Inactivos</option>
            </select>
          </div>

          {studentsLoading ? (
            <div className="flex-center" style={{ padding: 60 }}><span className="spinner spinner-lg" /></div>
          ) : (
            <div className="inv-table-wrap">
              <table className="inv-table">
                <thead>
                  <tr>
                    <th>Nombre</th>
                    <th>No. Control</th>
                    <th>Carrera</th>
                    <th>Grupo</th>
                    <th>Estado</th>
                    <th>Pedidos</th>
                    <th>Último acceso</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {students.map(s => {
                    const st = STUDENT_STATUS[s.status] || STUDENT_STATUS.inactive;
                    return (
                      <tr key={s.id}>
                        <td>
                          <div className="inv-name" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            {s.full_name}
                            {s.reset_password_requested && (
                              <Badge value="review" className="animate-pulse" style={{ fontSize: '0.75rem', fontWeight: 600 }}>
                                Solicitud de restablecimiento
                              </Badge>
                            )}
                            {s.overdue_loans > 0 && <Badge value="overdue">{pl(s.overdue_loans, 'vencido', 'vencidos')}</Badge>}
                          </div>
                        </td>
                        <td><code className="inv-code">{s.control_number}</code></td>
                        <td>{s.career || <span style={{ color: 'var(--color-text-muted)' }}>—</span>}</td>
                        <td>{s.group_name || <span style={{ color: 'var(--color-text-muted)' }}>—</span>}</td>
                        <td><Badge value={st.badge}>{st.label}</Badge></td>
                        <td>
                          <span style={{ fontSize: 13 }}>
                            {s.total_orders || 0} total
                            {s.pending_orders > 0 && (
                              <Badge value="review" style={{ marginLeft: 6 }}>{s.pending_orders} pend.</Badge>
                            )}
                          </span>
                        </td>
                        <td>{formatDate(s.last_login)}</td>
                        <td>
                          <div className="flex-gap">
                            <button className="inv-action-btn" title="Ver historial" onClick={() => setDetailStudent(s)}>
                              <ClipboardList size={15} />
                            </button>
                            {isAdmin && (
                              <button
                                className={`inv-action-btn ${s.reset_password_requested ? 'inv-action-btn--warning pulse-warning' : ''}`}
                                title="Restablecer contraseña"
                                onClick={() => setResetTarget({ user: s, isStudent: true })}
                              >
                                <KeyRound size={15} />
                              </button>
                            )}
                            {s.status === 'active' ? (
                              <button className="inv-action-btn inv-action-btn--danger" title="Desactivar" onClick={() => handleToggleStudent(s)}>
                                <UserX size={15} />
                              </button>
                            ) : (
                              <button className="inv-action-btn inv-action-btn--success" title="Activar cuenta" onClick={() => handleToggleStudent(s)}>
                                <UserCheck size={15} />
                              </button>
                            )}
                            {isAdmin && s.status !== 'active' && (
                              <button className="inv-action-btn inv-action-btn--danger"
                                title={s.status === 'pending' ? 'Rechazar y borrar registro' : 'Borrar cuenta por completo'}
                                onClick={() => setDeleteTarget({ user: s, isStudent: true })}>
                                <Trash2 size={15} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {students.length === 0 && (
                <div className="flex-center" style={{ padding: 40, color: 'var(--color-text-muted)' }}>
                  No se encontraron estudiantes.
                </div>
              )}
            </div>
          )}
        </>
      )}

      <UserModal open={modalOpen} onClose={() => { setModalOpen(false); setEditing(null); }}
        onSaved={() => { setModalOpen(false); setEditing(null); loadUsers(); }} user={editing} />
      <DeleteAccountModal
        target={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onDone={() => { const t = deleteTarget; setDeleteTarget(null); if (t?.isStudent) loadStudents(); else loadUsers(); }}
      />

      {resetTarget && (
        <ResetPwdModal
          open={true}
          onClose={() => setResetTarget(null)}
          user={resetTarget.user}
          isStudent={resetTarget.isStudent}
        />
      )}
      {detailStudent && (
        <StudentDetailModal open={true} onClose={() => setDetailStudent(null)} student={detailStudent} />
      )}
    </div>
  );
}
