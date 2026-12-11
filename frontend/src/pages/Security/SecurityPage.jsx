import { useCallback, useEffect, useState } from 'react';
import { ShieldAlert, ShieldCheck, RefreshCw } from 'lucide-react';
import Button from '../../components/ui/Button';
import SectionHelp from '../../components/ui/SectionHelp';
import { securityAPI } from '../../api/security';
import './SecurityPage.css';
import { pl } from '../../utils/plural';

const SEVERITY = { alta: 'Alta', media: 'Media', baja: 'Baja', info: 'Informativa' };
const formatDate = (d) => new Date(d).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });

/**
 * Bitácora de seguridad (como Cuenta → Seguridad en Kozmok): intentos de
 * inyección SQL, código en formularios, peticiones de otros sitios, cuentas
 * bloqueadas, exceso de peticiones y sesiones falsas.
 */
export default function SecurityPage() {
  const [filters, setFilters] = useState({ severity: '', type: '', days: '30' });
  const [data, setData] = useState({ rows: [], total: 0 });
  const [summary, setSummary] = useState({ types: [], counts: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    const params = { limit: 200 };
    Object.entries(filters).forEach(([k, v]) => { if (v) params[k] = v; });
    Promise.all([securityAPI.events(params), securityAPI.summary()])
      .then(([ev, sum]) => { setData(ev); setSummary(sum); })
      .catch((e) => setError(e?.error || 'No se pudo cargar la bitácora.'))
      .finally(() => setLoading(false));
  }, [filters]);

  useEffect(() => { load(); }, [load]);
  const set = (k) => (e) => setFilters((f) => ({ ...f, [k]: e.target.value }));
  const week = summary.counts.reduce((n, c) => n + c.week, 0);

  return (
    <div className="animate-fade-in">
      <div className="flex-between" style={{ marginBottom: 24 }}>
        <div>
          <h1 className="page-title">Seguridad</h1>
          <p className="page-subtitle">Intentos de ataque que el sistema detectó y bloqueó</p>
        </div>
        <Button variant="secondary" icon={<RefreshCw size={16} />} onClick={load} loading={loading}>Actualizar</Button>
      </div>
      <SectionHelp section="/security" />

      <div className="sec-cards">
        <div className={`sec-card ${week ? 'warn' : 'ok'}`}>
          {week ? <ShieldAlert size={26} /> : <ShieldCheck size={26} />}
          <div>
            <strong>{week ? `${pl(week, 'evento', 'eventos')} en los últimos 7 días` : 'Sin alertas en los últimos 7 días'}</strong>
            <span>{week ? 'Todos fueron bloqueados o registrados. Revisa abajo de dónde vinieron.' : 'No se detectó ningún intento de ataque.'}</span>
          </div>
        </div>
        {summary.counts.map((c) => (
          <button key={c.type} type="button" className={`sec-count ${filters.type === c.type ? 'active' : ''}`}
            onClick={() => setFilters((f) => ({ ...f, type: f.type === c.type ? '' : c.type }))}>
            <b>{c.month}</b>
            <span>{c.label}</span>
            <small>{c.week} esta semana · último {formatDate(c.last)}</small>
          </button>
        ))}
      </div>

      <div className="inv-filters" style={{ flexWrap: 'wrap' }}>
        <select className="form-input form-select inv-filter-sel" value={filters.type} onChange={set('type')}>
          <option value="">Todos los tipos</option>
          {summary.types.map((t) => <option key={t.type} value={t.type}>{t.label}</option>)}
        </select>
        <select className="form-input form-select inv-filter-sel" value={filters.severity} onChange={set('severity')}>
          <option value="">Toda severidad</option>
          {Object.entries(SEVERITY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select className="form-input form-select inv-filter-sel" value={filters.days} onChange={set('days')}>
          <option value="1">Último día</option>
          <option value="7">Últimos 7 días</option>
          <option value="30">Últimos 30 días</option>
          <option value="365">Último año</option>
        </select>
      </div>

      {error && <div className="error-text" style={{ marginBottom: 12 }}>{error}</div>}
      <div className="table-container">
        <table className="sec-table">
          <thead>
            <tr><th>Fecha</th><th>Qué pasó</th><th>Severidad</th><th>Desde</th><th>Detalle</th></tr>
          </thead>
          <tbody>
            {!loading && !data.rows.length && (
              <tr><td colSpan={5} className="sec-empty">No hay eventos con estos filtros.</td></tr>
            )}
            {data.rows.map((e) => (
              <tr key={e.id} onClick={() => setOpen(open === e.id ? null : e.id)} className={open === e.id ? 'open' : ''}>
                <td className="nowrap">{formatDate(e.created_at)}</td>
                <td><strong>{e.label}</strong></td>
                <td><span className={`sec-sev sev-${e.severity}`}>{SEVERITY[e.severity] || e.severity}</span></td>
                <td className="nowrap">
                  {e.ip || '—'}
                  <small>{e.data?.red}{e.data?.navegador ? ` · ${e.data.navegador}` : ''}</small>
                </td>
                <td className="sec-detail">
                  {e.detail}
                  {open === e.id && (
                    <small>{e.method} {e.path}{e.username ? ` · cuenta ${e.username}` : ''}{e.control_number ? ` · alumno ${e.control_number}` : ''}</small>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data.total > data.rows.length && <p className="form-hint">Se muestran {data.rows.length} de {data.total}. Usa los filtros para ver otros.</p>}
    </div>
  );
}
