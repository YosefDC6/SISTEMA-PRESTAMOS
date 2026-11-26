import { useState, useEffect, useCallback } from 'react';
import { auditAPI } from '../../api/audit';
import { usersAPI } from '../../api/users';
import { History } from 'lucide-react';
import { ACTION_LABELS } from '../../utils/auditLabels';
import './HistoryPage.css';


export default function HistoryPage() {
  const [logs, setLogs] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({ user_id: '', entity_type: '', from: '', to: '' });

  const load = useCallback(() => {
    setLoading(true);
    const params = { limit: 200 };
    Object.entries(filters).forEach(([k, v]) => { if (v) params[k] = v; });
    auditAPI.list(params)
      .then(setLogs).catch(console.error).finally(() => setLoading(false));
  }, [filters]);

  useEffect(() => { usersAPI.list().then(setUsers).catch(() => {}); }, []);
  useEffect(() => { load(); }, [load]);

  const set = (k, v) => setFilters(f => ({ ...f, [k]: v }));
  const formatDate = (d) => new Date(d).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });

  const ENTITY_TYPES = ['user', 'student', 'item', 'loan', 'order', 'category', 'report', 'database'];

  return (
    <div className="animate-fade-in">
      <div style={{ marginBottom: 24 }}>
        <h1 className="page-title">Historial de auditoría</h1>
        <p className="page-subtitle">{logs.length} registro(s)</p>
      </div>

      <div className="inv-filters" style={{ flexWrap: 'wrap' }}>
        <select className="form-input form-select inv-filter-sel" value={filters.user_id} onChange={e => set('user_id', e.target.value)}>
          <option value="">Todos los usuarios</option>
          {users.map(u => <option key={u.id} value={u.id}>{u.full_name}</option>)}
        </select>
        <select className="form-input form-select inv-filter-sel" value={filters.entity_type} onChange={e => set('entity_type', e.target.value)}>
          <option value="">Todo tipo</option>
          {ENTITY_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
        <input type="date" className="form-input" style={{ width: 'auto' }} value={filters.from} onChange={e => set('from', e.target.value)} />
        <input type="date" className="form-input" style={{ width: 'auto' }} value={filters.to} onChange={e => set('to', e.target.value)} />
        <button className="btn btn-secondary btn-sm" onClick={() => setFilters({ user_id: '', entity_type: '', from: '', to: '' })}>Limpiar</button>
      </div>

      {loading ? (
        <div className="flex-center" style={{ padding: 60 }}><span className="spinner spinner-lg" /></div>
      ) : logs.length === 0 ? (
        <div className="empty-state"><History size={48} /><p>No se encontraron registros</p></div>
      ) : (
        <div className="inv-table-wrap">
          <table className="inv-table">
            <thead><tr><th>Fecha</th><th>Usuario</th><th>Acción</th><th>Entidad</th><th>ID</th><th>Detalle</th></tr></thead>
            <tbody>
              {logs.map(log => (
                <tr key={log.id}>
                  <td style={{ whiteSpace: 'nowrap', fontSize: '0.8125rem' }}>{formatDate(log.created_at)}</td>
                  <td>{log.user_name || 'Estudiante / sistema'}<br /><code style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>{log.username}</code></td>
                  <td><span className="audit-action">{ACTION_LABELS[log.action] || log.action}</span></td>
                  <td><span className={`audit-entity audit-entity--${log.entity_type}`}>{log.entity_type || '—'}</span></td>
                  <td>{log.entity_id || '—'}</td>
                  <td><code className="audit-detail">{log.detail ? JSON.stringify(log.detail) : '—'}</code></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
