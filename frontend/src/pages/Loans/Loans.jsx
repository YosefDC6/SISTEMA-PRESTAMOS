import { useState, useEffect, useCallback, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { Plus, Search, ShoppingCart, Trash2, Eye, ScanLine, FileText, LayoutGrid, List } from 'lucide-react';
import LoanCard, { LoanCardGrid, loanTone } from '../../components/LoanCard';
import { ChevronDown } from 'lucide-react';
import { loansAPI } from '../../api/loans';
import { inventoryAPI } from '../../api/inventory';
import { studentsAPI } from '../../api/students';
import { cleanScan, codeMatches } from '../../utils/scanCode';
import { useFeatures } from '../../utils/features';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Modal from '../../components/ui/Modal';
import DueDate from '../../components/ui/DueDate';
import LoanDetail from './LoanDetail';
import { defaultDueInput, fromLocalInput, formatDateTime, toLocalInput } from '../../utils/dates';
import './Loans.css';

import SectionHelp from '../../components/ui/SectionHelp';
import { pl } from '../../utils/plural';
// En tarjetas, primero lo vencido y lo que vence antes; lo devuelto al final
const byUrgency = (a, b) => {
  const rank = (l) => (l.status === 'returned' ? 2 : l.is_overdue ? 0 : 1);
  const due = (l) => (l.due_date ? new Date(l.due_date).getTime() : Infinity);
  return rank(a) - rank(b) || (rank(a) === 2 ? new Date(b.created_at) - new Date(a.created_at) : due(a) - due(b));
};

// Tarjetas agrupadas por urgencia. Cada grupo enseña pocas tarjetas y se abre
// de a poco ("Mostrar más"), así la página no se llena aunque haya muchos préstamos.
const GROUPS = [
  { key: 'overdue', label: 'Vencidos', open: true, page: 8 },
  { key: 'soon', label: 'Vencen en menos de 24 h', open: true, page: 8 },
  { key: 'current', label: 'Al corriente', open: true, page: 4 },
  { key: 'returned', label: 'Devueltos', open: false, page: 4 },
];
const PAGE = 8;
const PAGE_SIZE = 100;

function LoanGroups({ loans, onOpen, onTable }) {
  const [shown, setShown] = useState({});
  const [closed, setClosed] = useState(() => Object.fromEntries(GROUPS.map(g => [g.key, !g.open])));
  const groupOf = (l) => { const k = loanTone(l).key; return k === 'active' || k === 'partial' ? 'current' : k; };
  const sorted = [...loans].sort(byUrgency);
  return (
    <div className="loan-groups">
      {GROUPS.map(g => {
        const list = sorted.filter(l => groupOf(l) === g.key);
        if (!list.length) return null;
        const n = shown[g.key] || g.page;
        const isClosed = closed[g.key];
        return (
          <section key={g.key} className={`loan-group loan-group--${g.key}`}>
            <button type="button" className={`loan-group-head${isClosed ? ' closed' : ''}`} aria-expanded={!isClosed}
              onClick={() => setClosed(c => ({ ...c, [g.key]: !c[g.key] }))}>
              <ChevronDown size={16} /> {g.label} <span className="loan-group-count">{list.length}</span>
            </button>
            {!isClosed && (
              <div className="loan-group-body">
                <LoanCardGrid>
                  {list.slice(0, n).map(l => <LoanCard key={l.id} loan={l} onOpen={onOpen} />)}
                </LoanCardGrid>
                {list.length > n && (
                  <div className="loan-group-more">
                    <Button variant="secondary" size="sm" onClick={() => setShown(s => ({ ...s, [g.key]: n + PAGE }))}>
                      Mostrar {Math.min(PAGE, list.length - n)} más (quedan {list.length - n})
                    </Button>
                    <Button variant="secondary" size="sm" onClick={onTable}>Ver todo en tabla</Button>
                  </div>
                )}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

export default function Loans() {
  const [loans, setLoans] = useState([]);
  const [loading, setLoading] = useState(true);
  const location = useLocation();
  const [filterStatus, setFilterStatus] = useState(location.state?.filter || 'open');
  // Al llegar desde un aviso (p. ej. "préstamo vencido") estando ya en esta página
  useEffect(() => { if (location.state?.filter) setFilterStatus(location.state.filter); }, [location.state]);
  const [search, setSearch] = useState('');
  const [cartOpen, setCartOpen] = useState(false);
  const [detailLoan, setDetailLoan] = useState(null);
  const [view, setView] = useState(() => { try { return localStorage.getItem('lab.loans.view') || 'cards'; } catch { return 'cards'; } });
  const pickView = (v) => { setView(v); try { localStorage.setItem('lab.loans.view', v); } catch { /* nada */ } };

  // Se cargan de 100 en 100: con años de historial "Todos" no se vuelve lento
  const [total, setTotal] = useState(0);
  const [moreBusy, setMoreBusy] = useState(false);
  const params = useCallback((offset) => {
    const p = { student_id: search || undefined, limit: PAGE_SIZE, offset };
    if (filterStatus === 'overdue') p.overdue = 'true';
    else if (filterStatus) p.status = filterStatus;
    return p;
  }, [filterStatus, search]);
  const load = useCallback(() => {
    setLoading(true);
    loansAPI.page(params(0))
      .then(({ rows, total: t }) => { setLoans(rows); setTotal(t); })
      .catch(console.error).finally(() => setLoading(false));
  }, [params]);
  const loadMore = () => {
    setMoreBusy(true);
    loansAPI.page(params(loans.length))
      .then(({ rows, total: t }) => { setLoans((l) => [...l, ...rows.filter((x) => !l.some((y) => y.id === x.id))]); setTotal(t); })
      .catch(console.error).finally(() => setMoreBusy(false));
  };

  useEffect(() => {
    const t = setTimeout(load, 300);
    return () => clearTimeout(t);
  }, [load]);

  const overdueCount = loans.filter(l => l.is_overdue).length;

  return (
    <div className="animate-fade-in">
      <div className="flex-between" style={{ marginBottom: 24 }}>
        <div>
          <h1 className="page-title">Préstamos</h1>
          <p className="page-subtitle">
            {total > loans.length ? `${loans.length} de ${pl(total, 'préstamo', 'préstamos')}` : pl(loans.length, 'préstamo', 'préstamos')}
            {overdueCount > 0 && filterStatus !== 'overdue' && <> · <span style={{ color: 'var(--color-out-of-service)', fontWeight: 600 }}>{pl(overdueCount, 'vencido', 'vencidos')}</span></>}
          </p>
        </div>
        <Button data-guide="loans-new" icon={<Plus size={16} />} onClick={() => setCartOpen(true)}>Nuevo préstamo</Button>
      </div>
      <SectionHelp section="/loans" />

      <div className="inv-filters">
        <div className="inv-search-wrap">
          <Search size={16} className="inv-search-icon" />
          <input className="form-input inv-search" placeholder="Buscar por número de control o nombre..."
            value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <select className="form-input form-select inv-filter-sel" value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
          <option value="open">Abiertos (activos y parciales)</option>
          <option value="overdue">Vencidos</option>
          <option value="active">Activos</option>
          <option value="partial">Parcial</option>
          <option value="returned">Devueltos</option>
          <option value="">Todos</option>
        </select>
        <div className="view-switch" role="group" aria-label="Vista">
          <button type="button" className={view === 'cards' ? 'on' : ''} aria-pressed={view === 'cards'} onClick={() => pickView('cards')}><LayoutGrid size={14} /> Tarjetas</button>
          <button type="button" className={view === 'table' ? 'on' : ''} aria-pressed={view === 'table'} onClick={() => pickView('table')}><List size={14} /> Tabla</button>
        </div>
      </div>

      {loading ? (
        <div className="flex-center" style={{ padding: 60 }}><span className="spinner spinner-lg" /></div>
      ) : loans.length === 0 ? (
        <div className="empty-state"><ShoppingCart size={48} /><p>No se encontraron préstamos</p></div>
      ) : view === 'cards' ? (
        <LoanGroups loans={loans} onOpen={setDetailLoan} onTable={() => pickView('table')} />
      ) : (
        <div className="inv-table-wrap">
          <table className="inv-table">
            <thead>
              <tr>
                <th>#</th><th>Estudiante</th><th>Aula</th><th>Artículos</th>
                <th>Responsable</th><th>Fecha</th><th>Fecha límite</th><th>Estado</th><th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {loans.map(l => (
                <tr key={l.id} className={l.is_overdue ? 'row-overdue' : ''}>
                  <td><code className="inv-code">{l.id}</code></td>
                  <td>
                    <strong>{l.student_id}</strong>
                    {l.student_name && <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>{l.student_name}</div>}
                    {l.source === 'paper' && <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}><FileText size={11} style={{ verticalAlign: '-1px' }} /> Solicitud en papel</div>}
                  </td>
                  <td>{l.classroom === 'other' ? l.classroom_description : `Aula ${l.classroom}`}</td>
                  <td>
                    {pl(l.total_items, 'artículo', 'artículos')}
                    {l.status === 'partial' && <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>{l.pending_items} {l.pending_items === 1 ? 'pendiente' : 'pendientes'}</div>}
                  </td>
                  <td>{l.user_name}</td>
                  <td>{formatDateTime(l.created_at)}</td>
                  <td><DueDate due={l.due_date} status={l.status} overdue={l.is_overdue} /></td>
                  <td>{l.is_overdue ? <Badge value="overdue" /> : <Badge value={l.status} />}</td>
                  <td>
                    <button className="inv-action-btn" title="Ver detalle"
                      onClick={() => setDetailLoan(l.id)}>
                      <Eye size={15} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!loading && total > loans.length && (
        <div className="loans-more">
          <Button variant="secondary" loading={moreBusy} onClick={loadMore}>
            Cargar {Math.min(PAGE_SIZE, total - loans.length)} más (faltan {total - loans.length})
          </Button>
        </div>
      )}

      <LoanCart open={cartOpen} onClose={() => setCartOpen(false)} onCreated={() => { setCartOpen(false); load(); }} />

      {detailLoan && (
        <LoanDetail loanId={detailLoan} onClose={() => { setDetailLoan(null); load(); }} />
      )}
    </div>
  );
}

// Tarjeta con el alumno encontrado: nombre, carrera y avisos
function StudentFound({ who }) {
  if (!who.found) {
    return <div className="who-card who-card--none">Sin cuenta en el portal con ese número. Se puede prestar igual con <strong>{who.control_number}</strong>.</div>;
  }
  const blocked = who.late?.blocked_until;
  return (
    <div className={`who-card${who.overdue_loans || blocked ? ' who-card--warn' : ''}`}>
      <strong>{who.full_name}</strong>
      <span>{[who.career, who.group_name && `grupo ${who.group_name}`].filter(Boolean).join(' · ') || 'Sin carrera registrada'}</span>
      {who.status !== 'active' && <span className="who-alert">Cuenta {who.status === 'pending' ? 'pendiente de activar' : 'desactivada'}</span>}
      {who.overdue_loans > 0 && <span className="who-alert">Tiene {who.overdue_loans} préstamo(s) vencido(s) sin devolver</span>}
      {blocked && <span className="who-alert">Bloqueado en el portal por {who.late.late_count} retrasos (hasta el {new Date(blocked).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })})</span>}
      {!who.overdue_loans && !blocked && who.open_loans > 0 && <span>Tiene {who.open_loans} préstamo(s) abierto(s)</span>}
    </div>
  );
}

const emptyForm = () => ({ student_id: '', classroom: 'A', classroom_description: '', notes: '', due_date: defaultDueInput(0) });

function LoanCart({ open, onClose, onCreated }) {
  const [items, setItems] = useState([]);
  const [cartItems, setCartItems] = useState([]);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState(emptyForm());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [scanMsg, setScanMsg] = useState('');
  const { scanner } = useFeatures();   // lector de códigos (ESCANER=on en .env)
  const [who, setWho] = useState(null);       // alumno encontrado por número de control o credencial
  const [whoBusy, setWhoBusy] = useState(false);
  const searchRef = useRef(null);

  useEffect(() => {
    if (open) {
      inventoryAPI.list({ status: 'available', lendable: 'true' }).then(setItems).catch(console.error);
      setCartItems([]); setSearch(''); setError(''); setScanMsg(''); setWho(null);
      setForm(emptyForm());
      setTimeout(() => searchRef.current?.focus(), 100);
    }
  }, [open]);

  const filtered = items.filter(i =>
    (i.name.toLowerCase().includes(search.toLowerCase()) || i.code.toLowerCase().includes(search.toLowerCase()))
    && i.available_qty > 0
  );

  const addToCart = (item) => {
    setCartItems(cart => {
      const existing = cart.find(c => c.item_id === item.id);
      if (existing) return cart.map(c => c.item_id === item.id ? { ...c, quantity: Math.min(c.quantity + 1, item.available_qty) } : c);
      return [...cart, { item_id: item.id, name: item.name, code: item.code, max: item.available_qty, quantity: 1 }];
    });
  };

  // Busca al alumno (número escrito o credencial escaneada) y llena el campo
  const findStudent = async (raw) => {
    const q = String(raw || '').trim();
    if (!q) { setWho(null); return null; }
    setWhoBusy(true);
    try {
      const r = await studentsAPI.lookup(q);
      setWho(r);
      setForm(f => ({ ...f, student_id: r.control_number }));
      return r;
    } catch { setWho(null); return null; }
    finally { setWhoBusy(false); }
  };

  // Lector de código de barras: escribe el código y manda Enter.
  const handleSearchKey = async (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const code = cleanScan(search).toUpperCase();
    if (!code) return;
    const match = items.find(i => codeMatches(code, i.code, i.general_code, i.inventory_number));
    if (match && match.available_qty > 0) {
      addToCart(match);
      setScanMsg(`✓ ${match.name} agregado`);
      setSearch('');
    } else if (filtered.length === 1) {
      addToCart(filtered[0]);
      setScanMsg(`✓ ${filtered[0].name} agregado`);
      setSearch('');
    } else if (scanner && !match && /\d{6,}/.test(code)) {
      // No es un artículo: quizá escanearon la credencial del alumno
      const r = await findStudent(code);
      if (r?.found) { setScanMsg(`✓ Alumno: ${r.full_name}`); setSearch(''); }
      else setScanMsg(`No se encontró el código "${code}"`);
    } else {
      setScanMsg(match ? `Sin unidades disponibles de ${match.name}` : `No se encontró el código "${code}"`);
    }
  };

  const removeFromCart = (item_id) => setCartItems(c => c.filter(i => i.item_id !== item_id));
  const setQty = (item_id, qty, max) => setCartItems(c => c.map(i => i.item_id === item_id ? { ...i, quantity: Math.max(1, Math.min(qty || 1, max)) } : i));

  const handleSubmit = async () => {
    if (!form.student_id.trim()) return setError('El número de control es requerido.');
    if (!cartItems.length) return setError('Agrega al menos un artículo al préstamo.');
    if (form.classroom === 'other' && !form.classroom_description.trim()) return setError('Describe el aula.');
    const due = fromLocalInput(form.due_date);
    if (due && new Date(due) <= new Date()) return setError('La fecha límite debe ser posterior a este momento.');
    setLoading(true); setError('');
    try {
      await loansAPI.create({
        student_id: form.student_id.trim(),
        classroom: form.classroom,
        classroom_description: form.classroom_description,
        notes: form.notes,
        due_date: due,
        items: cartItems.map(c => ({ item_id: c.item_id, quantity: c.quantity }))
      });
      onCreated();
    } catch (e) { setError(e?.error || 'Error al registrar préstamo.'); }
    finally { setLoading(false); }
  };

  return (
    <Modal open={open} onClose={onClose} title="Nuevo préstamo" size="xl"
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button onClick={handleSubmit} loading={loading} icon={<ShoppingCart size={15} />}>
          Registrar préstamo ({cartItems.length})
        </Button>
      </>}>
      <div className="cart-layout">
        <div className="cart-search-panel">
          <h4 className="cart-panel-title">Agregar artículos</h4>
          <div className="inv-search-wrap" style={{ marginBottom: 12 }}>
            <Search size={16} className="inv-search-icon" />
            <input ref={searchRef} className="form-input inv-search" placeholder={scanner ? 'Buscar o escanear código...' : 'Buscar artículo por nombre o código...'}
              value={search} onChange={e => { setSearch(e.target.value); setScanMsg(''); }} onKeyDown={handleSearchKey} />
          </div>
          {(scanner || scanMsg) && (
            <p className="scan-hint">
              {scanner && <ScanLine size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} />}
              {scanMsg || 'Con lector de código de barras: escanea la etiqueta y se agrega solo.'}
            </p>
          )}
          <div className="cart-items-list">
            {filtered.length === 0
              ? <p style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem', textAlign: 'center', padding: 20 }}>Sin resultados</p>
              : filtered.map(item => (
                <div key={item.id} className="cart-item-option" onClick={() => addToCart(item)}>
                  <div>
                    <div className="cart-item-name">{item.name}</div>
                    <div className="cart-item-meta"><code style={{ fontSize: '0.7rem' }}>{item.code}</code> · {item.category_name}</div>
                  </div>
                  <div className="flex-gap">
                    <Badge value="available">{item.available_qty}</Badge>
                    <button className="btn btn-primary btn-sm"><Plus size={13} /></button>
                  </div>
                </div>
              ))
            }
          </div>
        </div>

        <div className="cart-right-panel">
          <h4 className="cart-panel-title">Carrito de préstamo</h4>

          {cartItems.length === 0
            ? <p className="cart-empty">Agrega artículos desde la lista</p>
            : <div className="cart-selected">
                {cartItems.map(c => (
                  <div key={c.item_id} className="cart-selected-row">
                    <div className="cart-selected-name">{c.name}</div>
                    <div className="flex-gap">
                      <input type="number" className="form-input cart-qty-input"
                        value={c.quantity} min={1} max={c.max}
                        onChange={e => setQty(c.item_id, parseInt(e.target.value), c.max)} />
                      <span className="cart-max">/ {c.max}</span>
                      <button className="inv-action-btn inv-action-btn--danger" onClick={() => removeFromCart(c.item_id)}>
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
          }

          <div className="divider" />
          <h4 className="cart-panel-title">Datos del préstamo</h4>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="form-group">
              <label className="form-label">Número de control *</label>
              <input className="form-input" value={form.student_id}
                onChange={e => { setForm(f => ({ ...f, student_id: e.target.value })); setWho(null); }}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); findStudent(form.student_id); } }}
                onBlur={() => { if (form.student_id.trim() && !who) findStudent(form.student_id); }}
                placeholder={scanner ? 'Escribe o escanea la credencial' : 'Ej: 21760001 (Enter para buscarlo)'} />
              {whoBusy && <span className="form-hint">Buscando…</span>}
              {who && <StudentFound who={who} />}
              {!who && <span className="form-hint">Si el alumno tiene cuenta en el portal, verá este préstamo y su fecha límite en su cuenta.</span>}
            </div>
            <div className="form-group">
              <label className="form-label">Aula *</label>
              <select className="form-input form-select"
                value={form.classroom} onChange={e => setForm(f => ({ ...f, classroom: e.target.value }))}>
                <option value="A">Aula A</option>
                <option value="B">Aula B</option>
                <option value="C">Aula C</option>
                <option value="other">Otro</option>
              </select>
            </div>
            {form.classroom === 'other' && (
              <div className="form-group">
                <label className="form-label">Describe el aula *</label>
                <input className="form-input" value={form.classroom_description}
                  onChange={e => setForm(f => ({ ...f, classroom_description: e.target.value }))}
                  placeholder="Ej: Pasillo 3, cubículo 2..." />
              </div>
            )}
            <div className="form-group">
              <label className="form-label">Fecha límite de devolución</label>
              <input type="datetime-local" min={toLocalInput(new Date())} className="form-input" value={form.due_date}
                onChange={e => setForm(f => ({ ...f, due_date: e.target.value }))} />
              <span className="form-hint">Si la dejas vacía, vence hoy a las 23:59.</span>
            </div>
            <div className="form-group">
              <label className="form-label">Observaciones</label>
              <textarea className="form-input" rows={2} value={form.notes}
                onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                placeholder="Notas adicionales..." />
            </div>
          </div>

          {error && <div className="error-text" style={{ marginTop: 8 }}>{error}</div>}
        </div>
      </div>
    </Modal>
  );
}
