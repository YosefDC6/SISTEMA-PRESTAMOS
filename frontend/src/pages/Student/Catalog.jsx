import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { ordersAPI } from '../../api/orders';
import {
  Search, ShoppingCart, Package, Wifi, Cable, Cpu,
  HardDrive, Monitor, Router, Plus, Minus, CheckCircle,
  X, Filter
} from 'lucide-react';
import './Catalog.css';
import { pl } from '../../utils/plural';
import { useStudentCart, cartCount as countCart } from '../../utils/studentCart';

const STATUS_MAP = {
  available:     { label: 'Disponible',       color: '#10b981', bg: '#d1fae5' },
  loaned:        { label: 'Sin stock',         color: '#ef4444', bg: '#fee2e2' },
  review:        { label: 'En revisión',       color: '#f59e0b', bg: '#fef3c7' },
  out_of_service:{ label: 'Fuera de servicio', color: '#6b7280', bg: '#f3f4f6' },
};

// Icono por defecto según nombre/categoría
function ItemIcon({ name = '', size = 40 }) {
  const n = name.toLowerCase();
  if (n.includes('cable') && n.includes('consola')) return <Cable size={size} />;
  if (n.includes('cable')) return <Cable size={size} />;
  if (n.includes('router') || n.includes('ruteador')) return <Router size={size} />;
  if (n.includes('switch')) return <Cpu size={size} />;
  if (n.includes('laptop') || n.includes('computadora')) return <Monitor size={size} />;
  if (n.includes('disco') || n.includes('usb')) return <HardDrive size={size} />;
  if (n.includes('wifi') || n.includes('inalámbrico') || n.includes('antena')) return <Wifi size={size} />;
  return <Package size={size} />;
}

// "hoy a las 14:00", "mañana a las 9:00" o "el vie 12 a las 14:00"
function whenText(d) {
  const t = new Date(d);
  const hm = t.toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' });
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(t) - day(new Date())) / 86400000);
  if (diff === 0) return `hoy a las ${hm}`;
  if (diff === 1) return `mañana a las ${hm}`;
  return `el ${t.toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric' })} a las ${hm}`;
}

// Qué tan disponible está: cuántas hay o cuándo se libera la próxima
function availabilityText(item) {
  if (item.available_qty > 0) return `${item.available_qty} disponible${item.available_qty !== 1 ? 's' : ''} ahora`;
  if (item.next_return_at) return `Todas prestadas · se libera ${whenText(item.next_return_at)}`;
  return 'Por ahora no hay';
}

export default function Catalog() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [cart, setCart] = useStudentCart(); // se guarda aunque salgas del catálogo
  const [cartOpen, setCartOpen] = useState(false);
  const navigate = useNavigate();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await ordersAPI.getCatalog({ search });
      setItems(data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    const t = setTimeout(load, 350);
    return () => clearTimeout(t);
  }, [load]);

  const qtyOf = (id) => cart.find((c) => c.item_id === id)?.quantity || 0;

  const addToCart = (item) => {
    if (item.available_qty < 1) return;
    setCart(prev => {
      const cur = prev.find((c) => c.item_id === item.id);
      if (!cur) return [...prev, { item_id: item.id, item_name: item.name, quantity: 1, available: item.available_qty }];
      if (cur.quantity >= item.available_qty) return prev;
      return prev.map((c) => (c.item_id === item.id ? { ...c, quantity: c.quantity + 1, available: item.available_qty } : c));
    });
  };

  const removeFromCart = (itemId) => {
    setCart(prev => prev
      .map((c) => (c.item_id === itemId ? { ...c, quantity: c.quantity - 1 } : c))
      .filter((c) => c.quantity > 0));
  };

  const cartCount = countCart(cart);
  // Lo del carrito se muestra aunque no esté en la búsqueda actual
  const cartItems = cart.map((c) => ({
    ...(items.find((i) => i.id === c.item_id) || { id: c.item_id, name: c.item_name, available_qty: c.available }),
    qty: c.quantity,
  }));

  const goToOrder = () => navigate('/student/orders/new');

  return (
    <div className="catalog">
      {/* Header */}
      <div className="catalog-header">
        <div>
          <h1 className="catalog-title">Catálogo de Materiales</h1>
          <p className="catalog-subtitle">Explora los materiales disponibles en el laboratorio</p>
        </div>
        {cartCount > 0 && (
          <button className="catalog-cart-btn" onClick={() => setCartOpen(true)}>
            <ShoppingCart size={18} />
            <span>Carrito ({cartCount})</span>
          </button>
        )}
      </div>

      {/* Search */}
      <div className="catalog-search-wrap">
        <Search size={18} className="catalog-search-icon" />
        <input
          className="catalog-search-input"
          type="text"
          placeholder="Buscar por nombre o descripción..."
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
        {search && (
          <button className="catalog-search-clear" onClick={() => setSearch('')}>
            <X size={16} />
          </button>
        )}
      </div>

      {/* Grid */}
      {loading ? (
        <div className="catalog-loading">
          <div className="catalog-spinner" />
          <p>Cargando catálogo...</p>
        </div>
      ) : items.length === 0 ? (
        <div className="catalog-empty">
          <Package size={48} />
          <p>No se encontraron materiales{search && ` para "${search}"`}.</p>
        </div>
      ) : (
        <div className="catalog-grid">
          {items.map(item => {
            const status = STATUS_MAP[item.status] || STATUS_MAP.available;
            const inCart = qtyOf(item.id);
            const isAvailable = item.status === 'available' && item.available_qty > 0;

            return (
              <div key={item.id} className={`catalog-card${!isAvailable ? ' catalog-card-unavailable' : ''}`}>
                {/* Image or icon */}
                <div className="catalog-card-img">
                  {item.image_url
                    ? <img src={item.image_url} alt={item.name} className="catalog-card-photo" />
                    : <div className="catalog-card-icon"><ItemIcon name={item.name} size={42} /></div>
                  }
                </div>

                {/* Badge */}
                <span
                  className="catalog-card-status"
                  style={{ color: status.color, background: status.bg }}
                >
                  {status.label}
                </span>

                {/* Info */}
                <div className="catalog-card-body">
                  <h3 className="catalog-card-name">{item.name}</h3>
                  {item.category_name && (
                    <span className="catalog-card-category">{item.category_name}</span>
                  )}
                  {item.description && (
                    <p className="catalog-card-desc">{item.description}</p>
                  )}
                  <div className="catalog-card-qty">
                    <Package size={13} />
                    <span>{availabilityText(item)}</span>
                  </div>
                  {item.available_qty > 0 && item.available_qty <= 2 && item.on_loan_qty > 0 && item.next_return_at && (
                    <span className="catalog-card-next">{item.on_loan_qty} prestada{item.on_loan_qty !== 1 ? 's' : ''} · regresa una {whenText(item.next_return_at)}</span>
                  )}
                </div>

                {/* Cart controls */}
                <div className="catalog-card-footer">
                  {inCart > 0 ? (
                    <div className="catalog-qty-ctrl">
                      <button className="catalog-qty-btn" onClick={() => removeFromCart(item.id)}>
                        <Minus size={14} />
                      </button>
                      <span className="catalog-qty-val">{inCart}</span>
                      <button
                        className="catalog-qty-btn"
                        onClick={() => addToCart(item)}
                        disabled={inCart >= item.available_qty}
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                  ) : (
                    <button
                      className="catalog-add-btn"
                      onClick={() => addToCart(item)}
                      disabled={!isAvailable}
                    >
                      {isAvailable ? (
                        <><Plus size={15} /> Agregar</>
                      ) : (
                        'No disponible'
                      )}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Cart Sidebar */}
      {cartOpen && (
        <div className="catalog-cart-overlay" onClick={() => setCartOpen(false)}>
          <div className="catalog-cart-panel" onClick={e => e.stopPropagation()}>
            <div className="catalog-cart-header">
              <h3>Mi carrito</h3>
              <button className="catalog-cart-close" onClick={() => setCartOpen(false)}>
                <X size={20} />
              </button>
            </div>
            <div className="catalog-cart-items">
              {cartItems.map(item => (
                <div key={item.id} className="catalog-cart-item">
                  <div className="catalog-cart-item-info">
                    <span className="catalog-cart-item-name">{item.name}</span>
                    <span className="catalog-cart-item-avail">Máx. {item.available_qty}</span>
                  </div>
                  <div className="catalog-qty-ctrl">
                    <button className="catalog-qty-btn" onClick={() => removeFromCart(item.id)}>
                      <Minus size={14} />
                    </button>
                    <span className="catalog-qty-val">{item.qty}</span>
                    <button
                      className="catalog-qty-btn"
                      onClick={() => addToCart(item)}
                      disabled={item.qty >= item.available_qty}
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <div className="catalog-cart-footer">
              <div className="catalog-cart-total">
                <span>{pl(cartCount, 'artículo seleccionado', 'artículos seleccionados')}</span>
              </div>
              <button className="catalog-cart-checkout" onClick={goToOrder}>
                <CheckCircle size={16} />
                Continuar con el pedido
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
