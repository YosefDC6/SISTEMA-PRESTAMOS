// Reservas: material apartado para una práctica o clase de otro día.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarClock, Plus, Check, X, PackageCheck, Trash2, Minus } from 'lucide-react';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import SectionHelp from '../../components/ui/SectionHelp';
import { reservationsAPI } from '../../api/reservations';
import { inventoryAPI } from '../../api/inventory';
import '../Maintenance/Maintenance.css';
import './Reservations.css';

const STATUS = { pending: 'Por confirmar', confirmed: 'Confirmada', delivered: 'Entregada', rejected: 'Rechazada', cancelled: 'Cancelada' };
const place = (r) => (r.classroom === 'other' ? (r.classroom_description || 'Otro lugar') : `Aula ${r.classroom}`);
const dayKey = (d) => new Date(d).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
const hm = (d) => new Date(d).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
const soon = (r) => new Date(r.starts_at).getTime() - Date.now() <= 12 * 3600000;

export default function Reservations() {
  const [tab, setTab] = useState('upcoming');
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(null);
  const [newOpen, setNewOpen] = useState(false);
  const [rejecting, setRejecting] = useState(null);

  const load = useCallback(() => {
    setRows(null); setError('');
    reservationsAPI.list(tab).then(setRows).catch((e) => setError(e?.error || 'No se pudo cargar.'));
  }, [tab]);
  useEffect(() => { load(); }, [load]);

  const groups = useMemo(() => {
    const m = new Map();
    for (const r of rows || []) {
      const k = dayKey(r.starts_at);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(r);
    }
    return [...m.entries()];
  }, [rows]);

  const act = async (r, fn, ok) => {
    setBusy(r.id); setError(''); setMsg('');
    try { const out = await fn(); setMsg(typeof ok === 'function' ? ok(out) : ok); load(); }
    catch (e) { setError(e?.error || 'No se pudo.'); }
    finally { setBusy(null); }
  };

  return (
    <div className="animate-fade-in">
      <div className="flex-between" style={{ marginBottom: 20, gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h1 className="page-title">Reservas</h1>
          <p className="page-subtitle">Material apartado para prácticas o clases de otro día</p>
        </div>
        <Button icon={<Plus size={16} />} onClick={() => setNewOpen(true)}>Nueva reserva</Button>
      </div>
      <SectionHelp section="/reservations" />

      <div className="maint-tabs">
        <button type="button" className={tab === 'upcoming' ? 'on' : ''} onClick={() => setTab('upcoming')}>Próximas</button>
        <button type="button" className={tab === 'past' ? 'on' : ''} onClick={() => setTab('past')}>Pasadas</button>
      </div>

      {msg && <div className="res-msg">{msg}</div>}
      {error && <div className="error-text" style={{ marginBottom: 12 }}>{error}</div>}
      {!rows && !error && <div className="flex-center" style={{ padding: 60 }}><span className="spinner spinner-lg" /></div>}
      {rows?.length === 0 && (
        <div className="empty-state"><CalendarClock size={44} />
          <p>{tab === 'upcoming' ? 'No hay material apartado. Con «Nueva reserva» apartas material para una práctica.' : 'Sin reservas pasadas.'}</p>
        </div>
      )}

      {groups.map(([day, list]) => (
        <section key={day} className="res-day">
          <h2>{day}</h2>
          <div className="res-list">
            {list.map((r) => (
              <article key={r.id} className={`res-card res-card--${r.status}`}>
                <div className="res-time">
                  <strong>{hm(r.starts_at)}</strong>
                  <span>a {new Date(r.ends_at).toDateString() === new Date(r.starts_at).toDateString() ? hm(r.ends_at) : `${dayKey(r.ends_at)}, ${hm(r.ends_at)}`}</span>
                </div>
                <div className="res-body">
                  <div className="res-head">
                    <h3>{r.requester}</h3>
                    <span className={`res-pill res-pill--${r.status}`}>{STATUS[r.status]}</span>
                  </div>
                  <span className="res-sub">{place(r)}{r.control_number ? ` · No. control ${r.control_number}` : ''}{!r.created_by ? ' · la pidió desde el portal' : ''}</span>
                  <ul className="res-items">{r.items.map((i) => <li key={i.item_id}><b>{i.quantity}</b> {i.name}</li>)}</ul>
                  {r.notes && <p className="res-notes">{r.notes}</p>}
                  {r.reject_reason && <p className="res-notes">Motivo: {r.reject_reason}</p>}
                  {r.loan_id && <span className="res-sub">Se entregó como préstamo #{r.loan_id}</span>}
                  {tab === 'upcoming' && (
                    <div className="res-actions">
                      {r.status === 'pending' && <>
                        <Button size="sm" icon={<Check size={15} />} loading={busy === r.id}
                          onClick={() => act(r, () => reservationsAPI.decide(r.id, 'confirm'), `Reserva de ${r.requester} confirmada.`)}>Confirmar</Button>
                        <Button size="sm" variant="secondary" icon={<X size={15} />} onClick={() => setRejecting(r)}>Rechazar</Button>
                      </>}
                      {r.status === 'confirmed' && <>
                        <Button size="sm" icon={<PackageCheck size={15} />} loading={busy === r.id} disabled={!soon(r)}
                          title={soon(r) ? '' : 'Se entrega el mismo día de la reserva'}
                          onClick={() => act(r, () => reservationsAPI.deliver(r.id), (o) => `Entregada: quedó registrada como préstamo #${o.loan_id}.`)}>Entregar</Button>
                        <Button size="sm" variant="ghost" icon={<Trash2 size={15} />}
                          onClick={() => window.confirm('¿Cancelar esta reserva? El material queda libre.') && act(r, () => reservationsAPI.decide(r.id, 'cancel'), 'Reserva cancelada.')}>Cancelar</Button>
                      </>}
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>
      ))}

      {newOpen && <NewReservation onClose={() => setNewOpen(false)} onDone={() => { setNewOpen(false); setTab('upcoming'); setMsg('Reserva guardada: ese material ya no se puede prestar en ese horario.'); load(); }} />}
      {rejecting && <RejectModal r={rejecting} onClose={() => setRejecting(null)} onDone={() => { setRejecting(null); setMsg('Reserva rechazada; al alumno le llega el aviso.'); load(); }} />}
    </div>
  );
}

function RejectModal({ r, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const go = async () => {
    if (!reason.trim()) return setError('Escribe el motivo.');
    setBusy(true);
    try { await reservationsAPI.decide(r.id, 'reject', reason.trim()); onDone(); }
    catch (e) { setError(e?.error || 'No se pudo.'); setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} size="sm" title={`Rechazar reserva de ${r.requester}`}
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button variant="danger" loading={busy} onClick={go}>Rechazar</Button></>}>
      <div className="form-group">
        <label className="form-label">Motivo (lo verá el alumno)</label>
        <textarea className="form-input" rows={3} autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ej. Ese día el laboratorio está cerrado" />
        {error && <div className="error-text">{error}</div>}
      </div>
    </Modal>
  );
}

// ── Nueva reserva (personal) y pedido de reserva (alumno) usan el mismo armado ──
export function useReservationDraft(checkFn, catalog) {
  const tomorrow = new Date(Date.now() + 86400000);
  const ymd = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
  const [d, setD] = useState({ date: ymd, start: '09:00', end: '11:00', classroom: 'A', classroom_description: '', notes: '' });
  const [items, setItems] = useState([]);       // [{ item_id, name, quantity }]
  const [avail, setAvail] = useState({});       // item_id → { can, ok }
  const starts = useMemo(() => new Date(`${d.date}T${d.start}`), [d.date, d.start]);
  const ends = useMemo(() => new Date(`${d.date}T${d.end}`), [d.date, d.end]);
  useEffect(() => {
    if (!items.length || !(ends > starts)) { setAvail({}); return undefined; }
    const t = setTimeout(() => {
      checkFn({ starts_at: starts, ends_at: ends, items: items.map(({ item_id, quantity }) => ({ item_id, quantity })) })
        .then((rows) => setAvail(Object.fromEntries(rows.map((r) => [r.item_id, r]))))
        .catch(() => setAvail({}));
    }, 350);
    return () => clearTimeout(t);
  }, [items, starts, ends, checkFn]);
  const add = (it) => setItems((l) => (l.some((x) => x.item_id === it.id) ? l : [...l, { item_id: it.id, name: it.name, quantity: 1 }]));
  const setQty = (id, q) => setItems((l) => l.map((x) => (x.item_id === id ? { ...x, quantity: Math.max(1, q) } : x)));
  const remove = (id) => setItems((l) => l.filter((x) => x.item_id !== id));
  const payload = () => ({
    starts_at: starts, ends_at: ends, classroom: d.classroom, classroom_description: d.classroom_description, notes: d.notes,
    items: items.map(({ item_id, quantity }) => ({ item_id, quantity })),
  });
  const short = items.some((i) => avail[i.item_id] && !avail[i.item_id].ok);
  return { d, setD, items, add, setQty, remove, avail, payload, short, starts, ends, catalog };
}

export function ReservationFields({ draft, catalog, showRequester = false, requester, setRequester }) {
  const { d, setD, items, add, setQty, remove, avail } = draft;
  const [q, setQ] = useState('');
  const term = q.trim().toLowerCase();
  const found = term ? catalog.filter((i) => i.name.toLowerCase().includes(term) || (i.code || '').toLowerCase().includes(term)).slice(0, 8) : [];
  return (
    <div className="res-form">
      {showRequester && (
        <div className="res-row2">
          <div className="form-group">
            <label className="form-label">¿Quién la pide? *</label>
            <input className="form-input" autoFocus value={requester.requester} onChange={(e) => setRequester((r) => ({ ...r, requester: e.target.value }))} placeholder="Ej. Ing. Ramírez (Redes I)" />
          </div>
          <div className="form-group">
            <label className="form-label">No. de control (si es alumno)</label>
            <input className="form-input" value={requester.control_number} onChange={(e) => setRequester((r) => ({ ...r, control_number: e.target.value }))} placeholder="Opcional" />
          </div>
        </div>
      )}
      <div className="res-row3">
        <div className="form-group"><label className="form-label">Día</label>
          <input type="date" className="form-input" value={d.date} onChange={(e) => setD((x) => ({ ...x, date: e.target.value }))} /></div>
        <div className="form-group"><label className="form-label">De</label>
          <input type="time" className="form-input" value={d.start} onChange={(e) => setD((x) => ({ ...x, start: e.target.value }))} /></div>
        <div className="form-group"><label className="form-label">A</label>
          <input type="time" className="form-input" value={d.end} onChange={(e) => setD((x) => ({ ...x, end: e.target.value }))} /></div>
      </div>
      <div className="res-row2">
        <div className="form-group"><label className="form-label">Aula</label>
          <select className="form-input form-select" value={d.classroom} onChange={(e) => setD((x) => ({ ...x, classroom: e.target.value }))}>
            <option value="A">Aula A</option><option value="B">Aula B</option><option value="C">Aula C</option><option value="other">Otro</option>
          </select></div>
        {d.classroom === 'other' && <div className="form-group"><label className="form-label">¿Dónde?</label>
          <input className="form-input" value={d.classroom_description} onChange={(e) => setD((x) => ({ ...x, classroom_description: e.target.value }))} /></div>}
      </div>
      <div className="form-group">
        <label className="form-label">Material</label>
        <input className="form-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Busca y agrega artículos" />
        {found.length > 0 && (
          <ul className="maint-pick">
            {found.map((i) => <li key={i.id}><button type="button" onClick={() => { add(i); setQ(''); }}><strong>{i.name}</strong>{i.code && <code>{i.code}</code>}</button></li>)}
          </ul>
        )}
      </div>
      {items.length > 0 && (
        <ul className="res-picked">
          {items.map((i) => {
            const a = avail[i.item_id];
            return (
              <li key={i.item_id} className={a && !a.ok ? 'bad' : ''}>
                <span className="res-picked-name">{i.name}</span>
                <span className="res-qty">
                  <button type="button" onClick={() => setQty(i.item_id, i.quantity - 1)} aria-label="Menos"><Minus size={14} /></button>
                  <input type="number" min={1} value={i.quantity} onChange={(e) => setQty(i.item_id, parseInt(e.target.value, 10) || 1)} />
                  <button type="button" onClick={() => setQty(i.item_id, i.quantity + 1)} aria-label="Más"><Plus size={14} /></button>
                </span>
                <span className="res-avail">{a ? (a.ok ? `hay ${a.can}` : `solo hay ${a.can}`) : ''}</span>
                <button type="button" className="inv-action-btn inv-action-btn--danger" onClick={() => remove(i.item_id)} aria-label="Quitar"><Trash2 size={13} /></button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="form-group">
        <label className="form-label">Notas</label>
        <input className="form-input" value={d.notes} onChange={(e) => setD((x) => ({ ...x, notes: e.target.value }))} placeholder="Ej. Práctica 4 de enrutamiento" />
      </div>
    </div>
  );
}

function NewReservation({ onClose, onDone }) {
  const [catalog, setCatalog] = useState([]);
  useEffect(() => { inventoryAPI.list({ lendable: 'true' }).then(setCatalog).catch(() => {}); }, []);
  const draft = useReservationDraft(reservationsAPI.check, catalog);
  const [who, setWho] = useState({ requester: '', control_number: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const go = async () => {
    if (!who.requester.trim() && !who.control_number.trim()) return setError('Escribe quién la pide.');
    if (!draft.items.length) return setError('Agrega al menos un artículo.');
    if (!(draft.ends > draft.starts)) return setError('La hora de fin debe ser después de la de inicio.');
    setBusy(true); setError('');
    try { await reservationsAPI.create({ ...draft.payload(), ...who }); onDone(); }
    catch (e) { setError(e?.error || 'No se pudo guardar.'); }
    finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} size="lg" title="Nueva reserva"
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button onClick={go} loading={busy} disabled={draft.short}>Guardar reserva</Button></>}>
      <ReservationFields draft={draft} catalog={catalog} showRequester requester={who} setRequester={setWho} />
      {draft.short && <div className="error-text">No alcanza alguna pieza en ese horario: cambia la cantidad o la hora.</div>}
      {error && <div className="error-text">{error}</div>}
    </Modal>
  );
}
