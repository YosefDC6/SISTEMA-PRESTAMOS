import { useState, useEffect } from 'react';
import { loansAPI } from '../../api/loans';
import { returnsAPI } from '../../api/returns';
import { inventoryAPI } from '../../api/inventory';
import { useAuth } from '../../context/AuthContext';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import DueDate from '../../components/ui/DueDate';
import { toLocalInput, fromLocalInput, formatDateTime } from '../../utils/dates';
import { RotateCcw, Plus, Trash2, Edit, Search } from 'lucide-react';
import RequestPhoto from '../../components/RequestPhoto';
import ScanBar from '../../components/ui/ScanBar';
import { codeMatches } from '../../utils/scanCode';
import './Loans.css';
import './LoanDetail.css';

const CONDITIONS = [
  { value: 'functional', label: 'Funcional' },
  { value: 'damaged', label: 'Dañado' },
  { value: 'incomplete', label: 'Incompleto' },
  { value: 'review', label: 'Por revisión' },
];

export default function LoanDetail({ loanId, onClose, scanCode = null }) {
  const { isStaff } = useAuth();
  const [loan, setLoan] = useState(null);
  const [loading, setLoading] = useState(true);
  const [returnMode, setReturnMode] = useState(false);
  const [returnItems, setReturnItems] = useState([]);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [scanFlash, setScanFlash] = useState(null);

  // Edit mode states
  const [editMode, setEditMode] = useState(false);
  const [editItems, setEditItems] = useState([]);
  const [availableItems, setAvailableItems] = useState([]);
  const [search, setSearch] = useState('');
  const [studentId, setStudentId] = useState('');
  const [classroom, setClassroom] = useState('A');
  const [classroomDescription, setClassroomDescription] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editDue, setEditDue] = useState('');

  const load = () => {
    setLoading(true);
    loansAPI.get(loanId).then(d => {
      setLoan(d);
      // Si se llegó escaneando una pieza, solo esa va marcada (1 unidad); lo demás en 0
      const scanned = scanCode && d.status !== 'returned'
        ? d.items.find(i => i.quantity > i.returned_qty && codeMatches(scanCode, i.item_code, i.general_code, i.inventory_number))
        : null;
      setReturnItems(d.items.map(i => ({
        loan_item_id: i.id, item_id: i.item_id,
        name: i.item_name, code: i.item_code, alt: [i.general_code, i.inventory_number],
        quantity: i.quantity, returned_qty: i.returned_qty,
        pending: i.quantity - i.returned_qty,
        qty_to_return: scanned ? (i.id === scanned.id ? 1 : 0) : Math.max(0, i.quantity - i.returned_qty),
        condition: 'functional',
      })));
      if (scanned) {
        setReturnMode(true);
        setScanFlash({ ok: true, text: `${scanned.item_name}: 1 de ${scanned.quantity - scanned.returned_qty}. Escanea las demás piezas que traiga.` });
      }
    }).catch(console.error).finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [loanId]);

  const enterEditMode = () => {
    setStudentId(loan.student_id);
    setClassroom(loan.classroom);
    setClassroomDescription(loan.classroom_description || '');
    setEditNotes(loan.notes || '');
    setEditDue(toLocalInput(loan.due_date));
    setError('');

    inventoryAPI.list().then(items => {
      setAvailableItems(items);
      const itemsMap = new Map(items.map(i => [i.id, i.available_qty]));
      setEditItems(loan.items.map(i => {
        const stock = itemsMap.get(i.item_id) || 0;
        return {
          item_id: i.item_id,
          name: i.item_name,
          code: i.item_code,
          quantity: i.quantity,
          returned_qty: i.returned_qty,
          max: stock + i.quantity
        };
      }));
      setEditMode(true);
    }).catch(err => {
      setError('Error al cargar el inventario para edición.');
      console.error(err);
    });
  };

  const handleSaveEdit = async () => {
    if (!studentId) return setError('El número de control es requerido.');
    if (!editItems.length) return setError('Debes agregar al menos un artículo.');
    if (classroom === 'other' && !classroomDescription) return setError('Describe el aula.');

    setSaving(true); setError('');
    try {
      await loansAPI.update(loanId, {
        student_id: studentId,
        classroom,
        classroom_description: classroomDescription,
        notes: editNotes,
        due_date: fromLocalInput(editDue) || null,
        items: editItems.map(i => ({ item_id: i.item_id, quantity: i.quantity }))
      });
      setEditMode(false);
      load();
    } catch (e) {
      setError(e?.error || 'Error al guardar cambios.');
    } finally {
      setSaving(false);
    }
  };

  // Cada escaneo suma una pieza de ese artículo a la devolución
  const onScanReturn = (code) => {
    const row = returnItems.find(r => r.pending > 0 && codeMatches(code, r.code, r.alt));
    if (!row) return setScanFlash({ ok: false, text: `«${code}» no está pendiente en este préstamo.` });
    if (row.qty_to_return >= row.pending) return setScanFlash({ ok: false, text: `Ya marcaste las ${row.pending} piezas de ${row.name}.` });
    const n = row.qty_to_return + 1;
    setReturnItems(ri => ri.map(r => r.loan_item_id === row.loan_item_id ? { ...r, qty_to_return: n } : r));
    setScanFlash({ ok: true, text: `${row.name}: ${n} de ${row.pending}` });
  };

  const handleReturn = async () => {
    const toReturn = returnItems.filter(i => i.qty_to_return > 0);
    if (!toReturn.length) return setError('Selecciona al menos un artículo para devolver.');
    setSaving(true); setError('');
    try {
      await returnsAPI.register({
        loan_id: loanId, notes,
        items: toReturn.map(i => ({
          loan_item_id: i.loan_item_id,
          quantity_returned: i.qty_to_return, condition: i.condition,
        }))
      });
      onClose();
    } catch (e) { setError(e?.error || 'Error al registrar devolución.'); }
    finally { setSaving(false); }
  };

  const filterAvailable = (i) => {
    const matchesSearch = i.name.toLowerCase().includes(search.toLowerCase()) || i.code.toLowerCase().includes(search.toLowerCase());
    const editItem = editItems.find(ei => ei.item_id === i.id);
    const max = editItem ? editItem.max : i.available_qty;
    const currentQty = editItem ? editItem.quantity : 0;
    return matchesSearch && (i.lendable !== false || editItem) && (max - currentQty > 0);
  };
  const availableFiltered = availableItems.filter(filterAvailable);

  return (
    <Modal open={true} onClose={onClose} title={`Préstamo #${loanId}`} size={editMode ? "xl" : "lg"}
      footer={
        editMode
          ? <><Button variant="secondary" onClick={() => setEditMode(false)}>Cancelar</Button>
             <Button onClick={handleSaveEdit} loading={saving}>Guardar cambios</Button></>
          : loan?.status !== 'returned' && !returnMode
          ? <><Button variant="secondary" onClick={onClose}>Cerrar</Button>
             {isStaff && <Button variant="outline" icon={<Edit size={14} />} onClick={enterEditMode}>Modificar préstamo</Button>}
             <Button icon={<RotateCcw size={15} />} onClick={() => { setError(''); setReturnMode(true); }}>Registrar devolución</Button></>
          : returnMode
          ? <><Button variant="secondary" onClick={() => setReturnMode(false)}>Cancelar</Button>
             <Button onClick={handleReturn} loading={saving}>Confirmar devolución</Button></>
          : <Button variant="secondary" onClick={onClose}>Cerrar</Button>
      }>
      {loading ? <div className="flex-center" style={{ padding: 40 }}><span className="spinner spinner-lg" /></div>
        : loan && (
          editMode ? (
            <div className="cart-layout" style={{ margin: 0, minHeight: 460 }}>
              <div className="cart-search-panel" style={{ paddingRight: 20 }}>
                <h4 className="cart-panel-title">Agregar artículos</h4>
                <div className="inv-search-wrap" style={{ marginBottom: 12 }}>
                  <Search size={16} className="inv-search-icon" />
                  <input className="form-input inv-search" placeholder="Buscar herramienta..."
                    value={search} onChange={e => setSearch(e.target.value)} />
                </div>
                <div className="cart-items-list">
                  {availableFiltered.length === 0 ? (
                    <p style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem', textAlign: 'center', padding: 20 }}>Sin resultados</p>
                  ) : availableFiltered.map(item => {
                    const editItem = editItems.find(ei => ei.item_id === item.id);
                    const currentQty = editItem ? editItem.quantity : 0;
                    const max = editItem ? editItem.max : item.available_qty;
                    const remaining = max - currentQty;
                    return (
                      <div key={item.id} className="cart-item-option" onClick={() => {
                        setEditItems(prev => {
                          const existing = prev.find(ei => ei.item_id === item.id);
                          if (existing) {
                            return prev.map(ei => ei.item_id === item.id ? { ...ei, quantity: Math.min(ei.quantity + 1, ei.max) } : ei);
                          }
                          return [...prev, { item_id: item.id, name: item.name, code: item.code, quantity: 1, returned_qty: 0, max: item.available_qty }];
                        });
                      }}>
                        <div>
                          <div className="cart-item-name">{item.name}</div>
                          <div className="cart-item-meta"><code style={{ fontSize: '0.7rem' }}>{item.code}</code> · {item.category_name}</div>
                        </div>
                        <div className="flex-gap">
                          <Badge value="available">{remaining}</Badge>
                          <button className="btn btn-primary btn-sm"><Plus size={13} /></button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="cart-right-panel" style={{ paddingLeft: 0 }}>
                <h4 className="cart-panel-title">Carrito de préstamo</h4>
                <div className="cart-selected" style={{ minHeight: 120, maxHeight: 180 }}>
                  {editItems.map(c => (
                    <div key={c.item_id} className="cart-selected-row">
                      <div style={{ flex: 1 }}>
                        <div className="cart-selected-name">{c.name}</div>
                        {c.returned_qty > 0 && (
                          <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: 2 }}>
                            Devueltos: {c.returned_qty}
                          </div>
                        )}
                      </div>
                      <div className="flex-gap">
                        <input type="number" className="form-input cart-qty-input"
                          value={c.quantity} min={c.returned_qty || 1} max={c.max}
                          onChange={e => {
                            const val = parseInt(e.target.value) || 0;
                            setEditItems(prev => prev.map(ei => ei.item_id === c.item_id ? { ...ei, quantity: Math.max(c.returned_qty || 1, Math.min(val, c.max)) } : ei));
                          }} />
                        <span className="cart-max">/ {c.max}</span>
                        <button
                          className="inv-action-btn inv-action-btn--danger"
                          disabled={c.returned_qty > 0}
                          onClick={() => setEditItems(prev => prev.filter(ei => ei.item_id !== c.item_id))}
                          title={c.returned_qty > 0 ? "No se puede eliminar un artículo con devoluciones" : "Eliminar artículo"}>
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="divider" style={{ margin: '12px 0' }} />
                <h4 className="cart-panel-title">Datos del préstamo</h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div className="form-group">
                    <label className="form-label">Número de control *</label>
                    <input className="form-input" value={studentId}
                      onChange={e => setStudentId(e.target.value)}
                      placeholder="Ej: 21760001" />
                  </div>
                  <div className="form-group" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <div>
                      <label className="form-label">Aula *</label>
                      <select className="form-input form-select"
                        value={classroom} onChange={e => setClassroom(e.target.value)}>
                        <option value="A">Aula A</option>
                        <option value="B">Aula B</option>
                        <option value="C">Aula C</option>
                        <option value="other">Otro</option>
                      </select>
                    </div>
                    {classroom === 'other' && (
                      <div>
                        <label className="form-label">Describe el aula *</label>
                        <input className="form-input" value={classroomDescription}
                          onChange={e => setClassroomDescription(e.target.value)}
                          placeholder="Ej: Pasillo 3, cubículo 2..." />
                      </div>
                    )}
                  </div>
                  <div className="form-group">
                    <label className="form-label">Fecha límite de devolución</label>
                    <input type="datetime-local" min={toLocalInput(new Date())} className="form-input" value={editDue}
                      onChange={e => setEditDue(e.target.value)} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Observaciones</label>
                    <textarea className="form-input" rows={2} value={editNotes}
                      onChange={e => setEditNotes(e.target.value)}
                      placeholder="Notas adicionales..." />
                  </div>
                </div>
                {error && <div className="error-text" style={{ marginTop: 8 }}>{error}</div>}
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {loan.is_overdue && (
                <div className="alert-banner alert-banner--danger" style={{ marginBottom: 0 }}>
                  <span>Este préstamo está <strong>vencido</strong>. La fecha límite era el {formatDateTime(loan.due_date)}</span>
                </div>
              )}
              <div className="detail-info-grid">
                <div className="detail-field detail-field--wide">
                  <span className="detail-label">Estudiante</span>
                  <span className="detail-value">{loan.student_name || 'Sin nombre registrado'}</span>
                  <span className="detail-sub">
                    {[loan.student_id && loan.student_id !== 'S/N' ? `No. de control ${loan.student_id}` : 'Sin número de control',
                      !loan.student_db_id ? loan.requester_career : null].filter(Boolean).join(' · ')}
                  </span>
                </div>
                <div className="detail-field">
                  <span className="detail-label">Estado</span>
                  <span><Badge value={loan.status} /></span>
                  {loan.source === 'paper' && <span className="detail-sub">Solicitud en papel</span>}
                </div>
                <div className="detail-field">
                  <span className="detail-label">Aula</span>
                  <span className="detail-value">{loan.classroom === 'other' ? loan.classroom_description : `Aula ${loan.classroom}`}</span>
                </div>
                <div className="detail-field">
                  <span className="detail-label">Fecha del préstamo</span>
                  <span className="detail-value">{formatDateTime(loan.created_at)}</span>
                  {loan.registered_at && Math.abs(new Date(loan.registered_at) - new Date(loan.created_at)) > 3600000 && (
                    <span className="detail-sub">Capturado en el sistema el {formatDateTime(loan.registered_at)}</span>
                  )}
                </div>
                <div className="detail-field">
                  <span className="detail-label">Fecha límite</span>
                  <DueDate due={loan.due_date} status={loan.status} overdue={loan.is_overdue} />
                </div>
                <div className="detail-field">
                  <span className="detail-label">Prestó</span>
                  <span className="detail-value">{loan.user_name}</span>
                </div>
                {loan.order_id && (
                  <div className="detail-field">
                    <span className="detail-label">Pedido</span>
                    <span className="detail-value">#{loan.order_id}</span>
                  </div>
                )}
                {loan.notes && (
                  <div className="detail-field detail-field--full">
                    <span className="detail-label">Notas</span>
                    <span className="detail-value detail-value--text">{loan.notes}</span>
                  </div>
                )}
              </div>
              {isStaff && <RequestPhoto loan={loan} onChanged={load} />}

              <div className="divider" />

              {!returnMode ? (
                <>
                  <div>
                    <h4 className="cart-panel-title">Artículos</h4>
                    <table className="inv-table" style={{ fontSize: '0.875rem' }}>
                      <thead><tr><th>Artículo</th><th>Cantidad</th><th>Devueltos</th><th>Pendiente</th></tr></thead>
                      <tbody>
                        {loan.items.map(i => (
                          <tr key={i.id}>
                            <td><div style={{ fontWeight: 500 }}>{i.item_name}</div><code style={{ fontSize: '0.7rem' }}>{i.item_code}</code></td>
                            <td>{i.quantity}</td>
                            <td>{i.returned_qty}</td>
                            <td><span className={i.quantity - i.returned_qty > 0 ? 'inv-qty--low' : 'inv-qty--ok'} style={{ fontWeight: 600 }}>{i.quantity - i.returned_qty}</span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {loan.return_history?.length > 0 && (
                    <div>
                      <h4 className="cart-panel-title">Historial de devoluciones</h4>
                      <div className="return-history">
                        {loan.return_history.map(r => (
                          <div key={r.id} className="return-history-item">
                            <div className="return-history-head">
                              <span>{formatDateTime(r.created_at)}</span>
                              <span>Recibió: {r.user_name || '—'}</span>
                            </div>
                            <div className="return-history-lines">
                              {(r.items || []).map((it, idx) => (
                                <Badge key={idx} value={it.condition}>{it.item_name} ×{it.quantity_returned} · {CONDITIONS.find(c => c.value === it.condition)?.label}</Badge>
                              ))}
                            </div>
                            {r.notes && <div style={{ marginTop: 4, color: 'var(--color-text-muted)' }}>{r.notes}</div>}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div>
                  <h4 className="cart-panel-title">Registrar devolución</h4>
                  <p className="form-hint" style={{ marginTop: -6, marginBottom: 10 }}>
                    Escribe cuántas piezas regresó y en qué estado. Si regresó menos de lo que se llevó, el préstamo queda <strong>parcial</strong> y podrás registrar el resto después.
                  </p>
                  <ScanBar compact onScan={onScanReturn} flash={scanFlash} placeholder="Escanea cada pieza que regresa (suma 1)" />
                  <ul className="return-legend">
                    <li><strong>Funcional:</strong> regresa bien; vuelve a estar disponible para prestar.</li>
                    <li><strong>Incompleto</strong> o <strong>Por revisión:</strong> se aparta (no se presta) hasta que alguien la revise en Inventario.</li>
                    <li><strong>Dañado:</strong> se cuenta como dañada y no se presta. Sale en el reporte "Daños y faltantes".</li>
                  </ul>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {returnItems.filter(i => i.pending > 0).map(i => (
                      <div key={i.loan_item_id} className="return-row">
                        <div className="return-name">{i.name} <code style={{ fontSize: '0.7rem' }}>{i.code}</code></div>
                        <div className="flex-gap" style={{ flexWrap: 'wrap' }}>
                          <div className="form-group" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                            <label className="form-label" style={{ whiteSpace: 'nowrap' }}>Cant. a devolver</label>
                            <input type="number" className="form-input cart-qty-input"
                              value={i.qty_to_return} min={0} max={i.pending}
                              onChange={e => setReturnItems(ri => ri.map(r => r.loan_item_id === i.loan_item_id ? { ...r, qty_to_return: Math.max(0, Math.min(parseInt(e.target.value) || 0, i.pending)) } : r))} />
                            <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>/ {i.pending}</span>
                          </div>
                          <div className="form-group" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                            <label className="form-label">Estado</label>
                            <select className="form-input form-select" style={{ width: 'auto' }}
                              value={i.condition}
                              onChange={e => setReturnItems(ri => ri.map(r => r.loan_item_id === i.loan_item_id ? { ...r, condition: e.target.value } : r))}>
                              {CONDITIONS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
                            </select>
                          </div>
                        </div>
                      </div>
                    ))}
                    <div className="form-group">
                      <label className="form-label">Observaciones de devolución</label>
                      <textarea className="form-input" rows={2} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Ej. El conector de un cable viene roto" />
                      <span className="form-hint">Sobre todo si algo regresó mal: qué le pasó. Aparece en el reporte de daños.</span>
                    </div>
                  </div>
                  {error && <div className="error-text">{error}</div>}
                </div>
              )}
            </div>
          )
        )
      }
    </Modal>
  );
}
