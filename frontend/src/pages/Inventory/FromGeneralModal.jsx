import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Search, ArrowRight, ClipboardList } from 'lucide-react';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import { assetsAPI } from '../../api/assets';
import ToLoanModal from '../LabInventory/ToLoanModal';
import './FromGeneralModal.css';

/**
 * "Agregar desde inventario general": el inventario de préstamos ya no crea
 * artículos sueltos. Se busca el registro en el general y se eligen cuántas
 * piezas se prestan; así cada cosa existe una sola vez.
 */
export default function FromGeneralModal({ open, categories = [], onClose, onDone }) {
  const [search, setSearch] = useState('');
  const [assets, setAssets] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [chosen, setChosen] = useState(null);
  const [changed, setChanged] = useState(0);

  useEffect(() => {
    if (!open) return undefined;
    setLoading(true);
    const t = setTimeout(() => {
      assetsAPI.list(search.trim() ? { search: search.trim() } : {})
        .then((a) => { setAssets(a); setError(''); })
        .catch((e) => setError(e?.error || 'No se pudo cargar el inventario general.'))
        .finally(() => setLoading(false));
    }, 250);
    return () => clearTimeout(t);
  }, [open, search, changed]);

  useEffect(() => { if (open) { setSearch(''); setChosen(null); setChanged(0); } }, [open]);

  const free = (a) => Math.max(0, (a.quantity || 0) - (a.loan_item_code ? (a.loan_item_qty || 0) : 0));
  const close = () => { if (changed) onDone?.(); onClose(); };

  return (
    <>
      <Modal open={open && !chosen} onClose={close} size="lg" title="Agregar desde el inventario general"
        footer={<Button variant="secondary" onClick={close}>Cerrar</Button>}>
        <div className="fg-intro">
          <ClipboardList size={18} />
          <p>
            Todo lo del laboratorio se registra <strong>una sola vez</strong> en el Inventario general.
            Aquí solo eliges qué parte de eso se presta a los alumnos, para que nada quede duplicado.
          </p>
        </div>
        <div className="inv-search-wrap" style={{ marginBottom: 12 }}>
          <Search size={16} className="inv-search-icon" />
          <input className="form-input inv-search" autoFocus placeholder="Busca por nombre, código, marca o serie..."
            value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {error && <div className="error-text">{error}</div>}
        <div className="fg-list">
          {loading && !assets.length && <p className="fg-empty">Buscando…</p>}
          {!loading && !assets.length && (
            <p className="fg-empty">
              No hay registros{search ? ' con esa búsqueda' : ''}. Primero regístralo en el{' '}
              <Link to="/lab-inventory" onClick={onClose}>Inventario general</Link>.
            </p>
          )}
          {assets.map((a) => {
            const libres = free(a);
            const retired = a.condition === 'retired';
            return (
              <div key={a.id} className={`fg-row ${(!libres || retired) ? 'is-off' : ''}`}>
                <div className="fg-main">
                  <strong>{a.name}</strong>
                  <span className="fg-meta">
                    <code className="inv-code">{a.code}</code>
                    {a.category_name && <> · {a.category_name}</>}
                    {a.brand && <> · {a.brand}</>}
                    {a.location && <> · {a.location}</>}
                  </span>
                </div>
                <div className="fg-qty">
                  <span><b>{a.quantity}</b> en total</span>
                  {retired ? <span className="fg-tag fg-tag--off">Dado de baja</span> : a.loan_item_code
                    ? <span className="fg-tag">{a.loan_item_qty} ya en préstamos ({a.loan_item_code})</span>
                    : <span className="fg-tag fg-tag--new">Aún no se presta</span>}
                </div>
                <Button size="sm" variant={libres && !retired ? 'primary' : 'secondary'} disabled={!libres || retired}
                  icon={<ArrowRight size={14} />} onClick={() => setChosen(a)}
                  title={retired ? 'Está dado de baja' : !libres ? 'Todas sus piezas ya están en préstamos' : ''}>
                  {a.loan_item_code ? 'Sumar piezas' : 'Elegir'}
                </Button>
              </div>
            );
          })}
        </div>
        <p className="form-hint" style={{ marginTop: 10 }}>
          ¿No aparece? Regístralo (o impórtalo desde Excel) en el <Link to="/lab-inventory" onClick={onClose}>Inventario general</Link>;
          ahí mismo puedes poner cuántas piezas van a préstamo.
        </p>
      </Modal>
      <ToLoanModal asset={chosen} categories={categories}
        onClose={() => setChosen(null)} onDone={() => setChanged((c) => c + 1)} />
    </>
  );
}
