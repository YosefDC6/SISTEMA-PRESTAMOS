import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ordersAPI } from '../../api/orders';
import { ordersAPI as catalogAPI } from '../../api/orders';
import {
  ShoppingCart, X, Plus, Minus, BookOpen,
  MapPin, FileText, CheckCircle, AlertCircle, CalendarClock
} from 'lucide-react';
import { reservationsAPI } from '../../api/reservations';
import { readSalon } from './StudentEntry';
import { useStudentCart } from '../../utils/studentCart';
import './NewOrder.css';

const CLASSROOMS = [
  { value: 'A', label: 'Aula A' },
  { value: 'B', label: 'Aula B' },
  { value: 'C', label: 'Aula C' },
  { value: 'other', label: 'Otro' },
];

export default function NewOrder() {
  const navigate = useNavigate();
  const [items, setItems] = useState([]); // catálogo
  const [cart, setCart] = useStudentCart(); // [{item_id, item_name, quantity, available}], se guarda solo
  // Si llegó escaneando el QR de un salón, ya viene elegido
  const [classroom, setClassroom] = useState(readSalon);
  const [classroomDesc, setClassroomDesc] = useState('');
  const [observations, setObservations] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [addSearch, setAddSearch] = useState('');
  const [showAddItem, setShowAddItem] = useState(false);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogItems, setCatalogItems] = useState([]);
  // ¿Para ahora (pedido) o para otro día (reserva)?
  const [when, setWhen] = useState('now');
  const tomorrow = new Date(Date.now() + 86400000);
  const [resDate, setResDate] = useState(`${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`);
  const [resStart, setResStart] = useState('09:00');
  const [resEnd, setResEnd] = useState('11:00');
  const [resAvail, setResAvail] = useState({});
  const resStarts = new Date(`${resDate}T${resStart}`);
  const resEnds = new Date(`${resDate}T${resEnd}`);

  useEffect(() => {
    if (when !== 'later' || !cart.length || !(resEnds > resStarts)) { setResAvail({}); return undefined; }
    const t = setTimeout(() => {
      reservationsAPI.checkMine({ starts_at: resStarts, ends_at: resEnds, items: cart.map(c => ({ item_id: c.item_id, quantity: c.quantity })) })
        .then(rows => setResAvail(Object.fromEntries(rows.map(r => [r.item_id, r])))).catch(() => setResAvail({}));
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [when, cart, resDate, resStart, resEnd]);


  const loadCatalog = async (search = '') => {
    setCatalogLoading(true);
    try {
      const data = await ordersAPI.getCatalog({ search });
      // Para reservar se puede elegir aunque hoy no haya
      setCatalogItems(when === 'later' ? data : data.filter(i => i.available_qty > 0));
    } catch {}
    finally { setCatalogLoading(false); }
  };

  useEffect(() => {
    if (showAddItem) {
      const t = setTimeout(() => loadCatalog(addSearch), 300);
      return () => clearTimeout(t);
    }
  }, [addSearch, showAddItem]);

  const addItem = (catalogItem) => {
    setCart(prev => {
      const existing = prev.find(c => c.item_id === catalogItem.id);
      if (existing) {
        if (when !== 'later' && existing.quantity >= catalogItem.available_qty) return prev;
        return prev.map(c => c.item_id === catalogItem.id
          ? { ...c, quantity: c.quantity + 1 } : c);
      }
      return [...prev, {
        item_id: catalogItem.id,
        item_name: catalogItem.name,
        quantity: 1,
        available: catalogItem.available_qty
      }];
    });
  };

  const updateQty = (item_id, qty) => {
    if (qty < 1) {
      setCart(prev => prev.filter(c => c.item_id !== item_id));
      return;
    }
    setCart(prev => prev.map(c => {
      if (c.item_id !== item_id) return c;
      const max = c.available || 999;
      return { ...c, quantity: Math.min(qty, max) };
    }));
  };

  const removeItem = (item_id) => {
    setCart(prev => prev.filter(c => c.item_id !== item_id));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!classroom) return setError('Selecciona un aula.');
    if (classroom === 'other' && !classroomDesc.trim())
      return setError('Describe el aula cuando seleccionas "Otro".');
    if (cart.length === 0) return setError('Agrega al menos un artículo al pedido.');

    setLoading(true);
    if (when === 'later') {
      if (!(resEnds > resStarts)) { setLoading(false); return setError('La hora de fin debe ser después de la de inicio.'); }
      try {
        await reservationsAPI.request({
          starts_at: resStarts, ends_at: resEnds, classroom,
          classroom_description: classroom === 'other' ? classroomDesc.trim() : undefined,
          notes: observations.trim() || undefined,
          items: cart.map(c => ({ item_id: c.item_id, quantity: c.quantity })),
        });
        setCart([]);
        setSuccess('reserva');
        setTimeout(() => navigate('/student/orders'), 3000);
      } catch (err) {
        setError(err?.error || 'No se pudo enviar la reserva.');
      } finally { setLoading(false); }
      return;
    }
    try {
      await ordersAPI.create({
        classroom,
        classroom_description: classroom === 'other' ? classroomDesc.trim() : undefined,
        observations: observations.trim() || undefined,
        items: cart.map(c => ({ item_id: c.item_id, quantity: c.quantity })),
      });
      setCart([]); // pedido enviado: el carrito queda vacío
      setSuccess(true);
      setTimeout(() => navigate('/student/orders'), 2500);
    } catch (err) {
      setError(err?.error || 'Error al crear el pedido.');
    } finally {
      setLoading(false);
    }
  };

  if (success) {
    return (
      <div className="norder-success">
        <div className="norder-success-card">
          <CheckCircle size={56} className="norder-success-icon" />
          <h2 className="norder-success-title">{success === 'reserva' ? '¡Reserva enviada!' : '¡Pedido enviado!'}</h2>
          <p className="norder-success-msg">{success === 'reserva'
            ? 'El personal la revisará; te llega un aviso cuando la confirmen. Ese día pasa por el material a la hora que elegiste.'
            : 'Tu pedido está pendiente de aprobación. El personal del laboratorio lo revisará cuando llegues.'}</p>
          <p className="norder-success-msg" style={{ marginTop: 8 }}>Redirigiendo a tus pedidos...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="norder">
      <div className="norder-header">
        <div>
          <h1 className="norder-title">Nuevo Pedido</h1>
          <p className="norder-subtitle">Solicita materiales para tu práctica. El personal los tendrá listos cuando llegues.</p>
        </div>
      </div>

      <form className="norder-form" onSubmit={handleSubmit}>
        <div className="norder-layout">
          {/* Left: items */}
          <div className="norder-main">
            {/* Cart section */}
            <div className="norder-card">
              <div className="norder-card-header">
                <ShoppingCart size={18} />
                <span>Materiales seleccionados</span>
                <span className="norder-badge">{cart.length}</span>
              </div>

              {cart.length === 0 ? (
                <div className="norder-empty">
                  <ShoppingCart size={36} className="norder-empty-icon" />
                  <p>No has agregado materiales.</p>
                  <button
                    type="button"
                    className="norder-add-link"
                    onClick={() => { setShowAddItem(true); loadCatalog(); }}
                  >
                    <BookOpen size={14} /> Explorar catálogo
                  </button>
                </div>
              ) : (
                <>
                  <div className="norder-items">
                    {cart.map(item => (
                      <div key={item.item_id} className="norder-item">
                        <div className="norder-item-name">{item.item_name}</div>
                        <div className="norder-item-controls">
                          <div className="norder-qty-ctrl">
                            <button
                              type="button"
                              className="norder-qty-btn"
                              onClick={() => updateQty(item.item_id, item.quantity - 1)}
                            ><Minus size={13} /></button>
                            <input
                              type="number"
                              min="1"
                              max={item.available}
                              value={item.quantity}
                              onChange={e => updateQty(item.item_id, parseInt(e.target.value) || 1)}
                              className="norder-qty-input"
                            />
                            <button
                              type="button"
                              className="norder-qty-btn"
                              onClick={() => updateQty(item.item_id, item.quantity + 1)}
                              disabled={item.quantity >= (item.available || 999)}
                            ><Plus size={13} /></button>
                          </div>
                          <button
                            type="button"
                            className="norder-remove-btn"
                            onClick={() => removeItem(item.item_id)}
                            title="Eliminar"
                          ><X size={15} /></button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="norder-add-more"
                    onClick={() => { setShowAddItem(true); loadCatalog(); }}
                  >
                    <Plus size={14} /> Agregar más materiales
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Right: details */}
          <div className="norder-aside">
            {/* Ahora o reservar para otro día */}
            <div className="norder-card">
              <div className="norder-card-header">
                <CalendarClock size={18} />
                <span>¿Para cuándo?</span>
              </div>
              <div className="norder-classroom-grid norder-when">
                <button type="button" className={`norder-classroom-btn${when === 'now' ? ' active' : ''}`} onClick={() => setWhen('now')}>Ahora</button>
                <button type="button" className={`norder-classroom-btn${when === 'later' ? ' active' : ''}`} onClick={() => setWhen('later')}>Otro día (reservar)</button>
              </div>
              {when === 'later' && (
                <div className="norder-res">
                  <label className="norder-label">Día<input type="date" className="norder-input" value={resDate} onChange={e => setResDate(e.target.value)} /></label>
                  <div className="norder-res-times">
                    <label className="norder-label">De<input type="time" className="norder-input" value={resStart} onChange={e => setResStart(e.target.value)} /></label>
                    <label className="norder-label">A<input type="time" className="norder-input" value={resEnd} onChange={e => setResEnd(e.target.value)} /></label>
                  </div>
                  {cart.some(c => resAvail[c.item_id] && !resAvail[c.item_id].ok) ? (
                    <p className="norder-res-warn">
                      No alcanza en ese horario: {cart.filter(c => resAvail[c.item_id] && !resAvail[c.item_id].ok)
                        .map(c => `${c.item_name} (hay ${resAvail[c.item_id].can})`).join(', ')}.
                    </p>
                  ) : (
                    <p className="norder-res-hint">El material queda apartado cuando el personal confirme la reserva.</p>
                  )}
                </div>
              )}
            </div>

            {/* Classroom */}
            <div className="norder-card">
              <div className="norder-card-header">
                <MapPin size={18} />
                <span>Aula</span>
              </div>
              <div className="norder-form-group">
                <label className="norder-label">Selecciona el aula *</label>
                <div className="norder-classroom-grid">
                  {CLASSROOMS.map(c => (
                    <button
                      key={c.value}
                      type="button"
                      className={`norder-classroom-btn${classroom === c.value ? ' active' : ''}`}
                      onClick={() => setClassroom(c.value)}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
                {classroom === 'other' && (
                  <input
                    className="norder-input"
                    placeholder="Describe el aula o lugar..."
                    value={classroomDesc}
                    onChange={e => setClassroomDesc(e.target.value)}
                    style={{ marginTop: 12 }}
                  />
                )}
              </div>
            </div>

            {/* Observations */}
            <div className="norder-card">
              <div className="norder-card-header">
                <FileText size={18} />
                <span>Observaciones</span>
                <span className="norder-optional-badge">Opcional</span>
              </div>
              <textarea
                className="norder-input"
                placeholder="¿Alguna nota adicional para el personal del laboratorio?"
                rows={3}
                value={observations}
                onChange={e => setObservations(e.target.value)}
              />
            </div>

            {/* Error */}
            {error && (
              <div className="norder-error">
                <AlertCircle size={16} />
                <span>{error}</span>
              </div>
            )}

            {/* Submit */}
            <button type="submit" className="norder-submit" disabled={loading}>
              {loading ? <span className="norder-spinner" /> : (
                <><CheckCircle size={17} /> {when === 'later' ? 'Enviar reserva' : 'Enviar pedido'}</>
              )}
            </button>
          </div>
        </div>
      </form>

      {/* Add item modal */}
      {showAddItem && (
        <div className="norder-modal-overlay" onClick={() => setShowAddItem(false)}>
          <div className="norder-modal" onClick={e => e.stopPropagation()}>
            <div className="norder-modal-header">
              <h3>Agregar material</h3>
              <button onClick={() => setShowAddItem(false)} className="norder-modal-close">
                <X size={18} />
              </button>
            </div>
            <div className="norder-modal-search">
              <input
                className="norder-input"
                placeholder="Buscar material..."
                value={addSearch}
                onChange={e => setAddSearch(e.target.value)}
                autoFocus
              />
            </div>
            <div className="norder-modal-list">
              {catalogLoading ? (
                <div className="norder-modal-loading"><div className="norder-spinner" /></div>
              ) : catalogItems.length === 0 ? (
                <p className="norder-modal-empty">No hay materiales disponibles.</p>
              ) : catalogItems.map(item => {
                const inCart = cart.find(c => c.item_id === item.id);
                return (
                  <div key={item.id} className="norder-modal-item">
                    <div className="norder-modal-item-info">
                      <span className="norder-modal-item-name">{item.name}</span>
                      <span className="norder-modal-item-qty">{item.available_qty} disponibles</span>
                    </div>
                    <button
                      className={`norder-modal-add${inCart ? ' added' : ''}`}
                      onClick={() => addItem(item)}
                      disabled={inCart && inCart.quantity >= item.available_qty}
                    >
                      {inCart ? `En carrito (${inCart.quantity})` : <><Plus size={14} /> Agregar</>}
                    </button>
                  </div>
                );
              })}
            </div>
            <div className="norder-modal-footer">
              <button className="norder-modal-done" onClick={() => setShowAddItem(false)}>
                Listo ({cart.length} artículo{cart.length !== 1 ? 's' : ''})
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
