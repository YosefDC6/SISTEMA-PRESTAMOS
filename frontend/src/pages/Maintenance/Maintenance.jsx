// Mantenimiento: piezas en revisión o dañadas, qué les pasa y qué se hizo.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Wrench, Plus, CheckCircle2, ArrowRightLeft, Trash2, PencilLine, MapPin, Undo2 } from 'lucide-react';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import SectionHelp from '../../components/ui/SectionHelp';
import { maintenanceAPI } from '../../api/maintenance';
import { inventoryAPI } from '../../api/inventory';
import { useAuth } from '../../context/AuthContext';
import { formatDateTime } from '../../utils/dates';
import './Maintenance.css';

const KIND = { review: 'En revisión', damaged: 'Dañada' };
const DONE = { repaired: 'Reparada', discarded: 'Dada de baja' };
const days = (d) => Math.floor((Date.now() - new Date(d).getTime()) / 86400000);
const ago = (d) => { const n = days(d); return n === 0 ? 'hoy' : n === 1 ? 'ayer' : `hace ${n} días`; };

const ACTIONS = {
  repaired: { title: 'Marcar como reparada', label: '¿Qué se le hizo?', hint: 'Vuelve a estar disponible para prestar.', placeholder: 'Ej. Se cambió el conector', button: 'Ya quedó', required: false },
  to_damaged: { title: 'Pasar a dañada', label: '¿Qué tiene?', hint: 'Sigue sin prestarse; queda como dañada.', placeholder: 'Ej. La tarjeta no enciende', button: 'Pasar a dañada', required: false },
  to_review: { title: 'Regresar a revisión', label: 'Nota', hint: 'Queda en revisión para que alguien la vuelva a ver.', placeholder: 'Ej. Probar con otro cable', button: 'Regresar a revisión', required: false },
  discarded: { title: 'Dar de baja', label: '¿Por qué se da de baja?', hint: 'Se resta del inventario. Solo administradores.', placeholder: 'Ej. Sin reparación, se desecha', button: 'Dar de baja', required: true },
};

export default function Maintenance() {
  const { isAdmin } = useAuth();
  const [tab, setTab] = useState('open');
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [act, setAct] = useState(null);      // { ticket, action }
  const [edit, setEdit] = useState(null);    // ticket cuya nota se edita
  const [reportOpen, setReportOpen] = useState(false);

  const load = useCallback(() => {
    setRows(null); setError('');
    maintenanceAPI.list(tab).then(setRows).catch((e) => setError(e?.error || 'No se pudo cargar.'));
  }, [tab]);
  useEffect(() => { load(); }, [load]);

  const totals = useMemo(() => (rows || []).reduce((a, t) => {
    if (t.status === 'open') a[t.kind] += t.quantity;
    return a;
  }, { review: 0, damaged: 0 }), [rows]);
  const oldest = tab === 'open' && rows?.length ? rows[0].opened_at : null;

  return (
    <div className="animate-fade-in maint">
      <div className="flex-between" style={{ marginBottom: 20, gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h1 className="page-title">Mantenimiento</h1>
          <p className="page-subtitle">Piezas que no se prestan porque están en revisión o dañadas</p>
        </div>
        <Button icon={<Plus size={16} />} onClick={() => setReportOpen(true)}>Reportar una falla</Button>
      </div>
      <SectionHelp section="/maintenance" />

      <div className="maint-tabs">
        <button type="button" className={tab === 'open' ? 'on' : ''} onClick={() => setTab('open')}>Pendientes</button>
        <button type="button" className={tab === 'closed' ? 'on' : ''} onClick={() => setTab('closed')}>Resueltas</button>
      </div>

      {tab === 'open' && rows?.length > 0 && (
        <p className="maint-summary">
          {[totals.review > 0 && <span key="r"><strong>{totals.review}</strong> en revisión</span>,
            totals.damaged > 0 && <span key="d"><strong>{totals.damaged}</strong> {totals.damaged === 1 ? 'dañada' : 'dañadas'}</span>,
            oldest && days(oldest) >= 1 && <span key="o">la más vieja lleva <strong>{days(oldest)} {days(oldest) === 1 ? 'día' : 'días'}</strong></span>,
          ].filter(Boolean).reduce((a, x, i) => (i ? [...a, ' · ', x] : [x]), [])}
        </p>
      )}

      {error && <div className="error-text">{error}</div>}
      {!rows && !error && <div className="flex-center" style={{ padding: 60 }}><span className="spinner spinner-lg" /></div>}
      {rows?.length === 0 && (
        <div className="empty-state">
          <Wrench size={44} />
          <p>{tab === 'open' ? 'No hay piezas pendientes de revisar. Todo lo que hay se puede prestar.' : 'Todavía no se ha resuelto ninguna.'}</p>
        </div>
      )}

      {rows?.length > 0 && (
        <div className="maint-list">
          {rows.map((t) => (
            <article key={t.id} className={`maint-card maint-card--${t.status === 'open' ? t.kind : t.status}`}>
              <header>
                <div>
                  <h3>{t.item_name}</h3>
                  <span className="maint-meta"><code>{t.item_code}</code>{t.location && <><MapPin size={12} /> {t.location}</>}</span>
                </div>
                <span className="maint-qty">{t.quantity} {t.quantity === 1 ? 'pieza' : 'piezas'}</span>
              </header>
              <div className="maint-state">
                <span className={`maint-pill maint-pill--${t.status === 'open' ? t.kind : t.status}`}>{t.status === 'open' ? KIND[t.kind] : DONE[t.status]}</span>
                <span>{t.status === 'open' ? ago(t.opened_at) : formatDateTime(t.closed_at)}</span>
              </div>
              <p className="maint-problem">{t.problem || <em>Sin descripción del problema</em>}</p>
              <span className="maint-origin">
                {t.source === 'return' && t.loan_id
                  ? <>Regresó así en el préstamo #{t.loan_id}{t.student_name ? ` (${t.student_name})` : ''}</>
                  : <>Reportó {t.opened_by_name || 'el sistema'}</>}
                {' · '}{formatDateTime(t.opened_at)}
              </span>
              {t.status !== 'open' && (t.resolution || t.closed_by_name) && (
                <span className="maint-origin">{DONE[t.status]} por {t.closed_by_name || '—'}{t.resolution ? `: “${t.resolution}”` : ''}</span>
              )}
              {t.status === 'open' && (
                <footer>
                  <Button size="sm" icon={<CheckCircle2 size={15} />} onClick={() => setAct({ ticket: t, action: 'repaired' })}>Ya quedó</Button>
                  {t.kind === 'review'
                    ? <Button size="sm" variant="secondary" icon={<ArrowRightLeft size={15} />} onClick={() => setAct({ ticket: t, action: 'to_damaged' })}>Está dañada</Button>
                    : <Button size="sm" variant="secondary" icon={<Undo2 size={15} />} onClick={() => setAct({ ticket: t, action: 'to_review' })}>A revisión</Button>}
                  <Button size="sm" variant="secondary" icon={<PencilLine size={15} />} onClick={() => setEdit(t)}>Nota</Button>
                  {isAdmin && <Button size="sm" variant="ghost" className="maint-discard" icon={<Trash2 size={15} />} onClick={() => setAct({ ticket: t, action: 'discarded' })}>Baja</Button>}
                </footer>
              )}
            </article>
          ))}
        </div>
      )}

      {act && <ResolveModal act={act} onClose={() => setAct(null)} onDone={() => { setAct(null); load(); }} />}
      {edit && <NoteModal ticket={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); load(); }} />}
      {reportOpen && <ReportModal onClose={() => setReportOpen(false)} onDone={() => { setReportOpen(false); setTab('open'); load(); }} />}
    </div>
  );
}

function ResolveModal({ act, onClose, onDone }) {
  const a = ACTIONS[act.action];
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const go = async (e) => {
    e?.preventDefault();
    if (a.required && !text.trim()) return setError('Escribe el motivo.');
    setBusy(true); setError('');
    try { await maintenanceAPI.resolve(act.ticket.id, act.action, text.trim()); onDone(); }
    catch (err) { setError(err?.error || 'No se pudo guardar.'); }
    finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} size="sm" title={`${a.title}: ${act.ticket.item_name}`}
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button onClick={go} loading={busy} variant={act.action === 'discarded' ? 'danger' : 'primary'}>{a.button}</Button></>}>
      <form onSubmit={go} className="form-group">
        <label className="form-label">{a.label}{a.required ? ' *' : ''}</label>
        <textarea className="form-input" rows={3} autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={a.placeholder} />
        <span className="form-hint">{act.ticket.quantity} {act.ticket.quantity === 1 ? 'pieza' : 'piezas'}. {a.hint}</span>
        {error && <div className="error-text">{error}</div>}
      </form>
    </Modal>
  );
}

function NoteModal({ ticket, onClose, onDone }) {
  const [text, setText] = useState(ticket.problem || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const go = async () => {
    setBusy(true); setError('');
    try { await maintenanceAPI.update(ticket.id, text.trim()); onDone(); }
    catch (err) { setError(err?.error || 'No se pudo guardar.'); }
    finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} size="sm" title={`Nota: ${ticket.item_name}`}
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button onClick={go} loading={busy}>Guardar</Button></>}>
      <div className="form-group">
        <label className="form-label">Qué tiene, qué se revisó, qué falta</label>
        <textarea className="form-input" rows={4} autoFocus value={text} onChange={(e) => setText(e.target.value)} />
        {error && <div className="error-text">{error}</div>}
      </div>
    </Modal>
  );
}

function ReportModal({ onClose, onDone }) {
  const [items, setItems] = useState([]);
  const [q, setQ] = useState('');
  const [item, setItem] = useState(null);
  const [form, setForm] = useState({ quantity: 1, kind: 'review', problem: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { inventoryAPI.list().then(setItems).catch(() => {}); }, []);
  const term = q.trim().toLowerCase();
  const found = term ? items.filter((i) => i.available_qty > 0 && (i.name.toLowerCase().includes(term) || i.code.toLowerCase().includes(term))).slice(0, 8) : [];
  const go = async () => {
    if (!item) return setError('Elige el artículo.');
    if (!form.problem.trim()) return setError('Escribe qué le pasa.');
    setBusy(true); setError('');
    try { await maintenanceAPI.report({ item_id: item.id, ...form }); onDone(); }
    catch (err) { setError(err?.error || 'No se pudo guardar.'); }
    finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} size="md" title="Reportar una falla"
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button onClick={go} loading={busy}>Reportar</Button></>}>
      <div className="maint-report">
        <p className="form-hint" style={{ marginTop: 0 }}>Para una pieza que está en el laboratorio y falla. Deja de prestarse hasta que la marques como reparada.</p>
        {!item ? (
          <div className="form-group">
            <label className="form-label">Artículo</label>
            <input className="form-input" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Busca por nombre o escanea el código" />
            {found.length > 0 && (
              <ul className="maint-pick">
                {found.map((i) => (
                  <li key={i.id}><button type="button" onClick={() => setItem(i)}><strong>{i.name}</strong> <code>{i.code}</code> <span>{i.available_qty} disponibles</span></button></li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="maint-chosen"><strong>{item.name}</strong> <code>{item.code}</code>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setItem(null)}>Cambiar</button></div>
        )}
        <div className="maint-row">
          <div className="form-group">
            <label className="form-label">Piezas</label>
            <input type="number" className="form-input" min={1} max={item?.available_qty || 99} value={form.quantity}
              onChange={(e) => setForm((f) => ({ ...f, quantity: Math.max(1, parseInt(e.target.value, 10) || 1) }))} />
          </div>
          <div className="form-group">
            <label className="form-label">Cómo está</label>
            <select className="form-input form-select" value={form.kind} onChange={(e) => setForm((f) => ({ ...f, kind: e.target.value }))}>
              <option value="review">Hay que revisarla</option>
              <option value="damaged">Está dañada</option>
            </select>
          </div>
        </div>
        <div className="form-group">
          <label className="form-label">¿Qué le pasa?</label>
          <textarea className="form-input" rows={3} value={form.problem} onChange={(e) => setForm((f) => ({ ...f, problem: e.target.value }))} placeholder="Ej. El puerto 3 no da enlace" />
        </div>
        {error && <div className="error-text">{error}</div>}
      </div>
    </Modal>
  );
}
