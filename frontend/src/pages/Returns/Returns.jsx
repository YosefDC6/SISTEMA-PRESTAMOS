import { useState, useEffect, useCallback } from 'react';
import { loansAPI } from '../../api/loans';
import { RotateCcw } from 'lucide-react';
import Badge from '../../components/ui/Badge';
import DueDate from '../../components/ui/DueDate';
import LoanDetail from '../Loans/LoanDetail';
import { formatDateTime } from '../../utils/dates';
import './Returns.css';

import SectionHelp from '../../components/ui/SectionHelp';
export default function Returns() {
  const [loans, setLoans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [detailId, setDetailId] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    // "open" = activos + parcialmente devueltos (antes los parciales no aparecían aquí)
    loansAPI.list({ status: 'open' })
      .then(setLoans).catch(console.error).finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const term = search.toLowerCase();
  const filtered = loans
    .filter(l =>
      l.student_id.toLowerCase().includes(term) ||
      (l.student_name || '').toLowerCase().includes(term) ||
      String(l.id).includes(term)
    )
    // Vencidos primero, luego los que vencen antes
    .sort((a, b) => (b.is_overdue - a.is_overdue) ||
      (new Date(a.due_date || 8.64e15) - new Date(b.due_date || 8.64e15)));

  return (
    <div className="animate-fade-in">
      <div style={{ marginBottom: 24 }}>
        <h1 className="page-title">Devoluciones</h1>
        <p className="page-subtitle">Selecciona un préstamo abierto para registrar la devolución</p>
      </div>
      <SectionHelp section="/returns" />

      <div className="inv-filters">
        <div className="inv-search-wrap">
          <input className="form-input" placeholder="Buscar por No. control, nombre o ID..."
            value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <button className="btn btn-secondary btn-sm" onClick={load}>Actualizar</button>
      </div>

      {loading ? (
        <div className="flex-center" style={{ padding: 60 }}><span className="spinner spinner-lg" /></div>
      ) : filtered.length === 0 ? (
        <div className="empty-state"><RotateCcw size={48} /><p>No hay préstamos abiertos</p></div>
      ) : (
        <div className="returns-grid">
          {filtered.map(l => (
            <div key={l.id} className="return-card" onClick={() => setDetailId(l.id)}
              style={l.is_overdue ? { borderColor: 'var(--color-out-of-service)' } : undefined}>
              <div className="return-card-header">
                <span className="return-card-id">Préstamo #{l.id}</span>
                {l.is_overdue ? <Badge value="overdue" /> : <Badge value={l.status} />}
              </div>
              <div className="return-card-student">
                No. Control: <strong>{l.student_id}</strong>
                {l.student_name && <div style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>{l.student_name}</div>}
              </div>
              <div className="return-card-meta">
                <span>Aula {l.classroom === 'other' ? l.classroom_description : l.classroom}</span>
                <span>{l.pending_items} de {l.total_items} {l.pending_items === 1 ? 'pendiente' : 'pendientes'}</span>
              </div>
              <div style={{ margin: '6px 0' }}>
                <DueDate due={l.due_date} status={l.status} overdue={l.is_overdue} />
              </div>
              <div className="return-card-footer">
                <span>{l.user_name}</span>
                <span>{formatDateTime(l.created_at)}</span>
              </div>
              <div className="return-card-cta">
                <RotateCcw size={14} /> Registrar devolución
              </div>
            </div>
          ))}
        </div>
      )}

      {detailId && (
        <LoanDetail loanId={detailId} onClose={() => { setDetailId(null); load(); }} />
      )}
    </div>
  );
}
