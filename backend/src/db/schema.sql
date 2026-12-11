-- ============================================================
-- Schema — Sistema de Inventario Laboratorio de Redes
-- Estado completo de la base (incluye todas las migraciones de
-- src/db/migrations.js). Lo usan init.js y el respaldo.
-- Si cambias la estructura: agrega una migración Y actualiza este archivo.
-- ============================================================

CREATE TABLE IF NOT EXISTS schema_migrations (
  id VARCHAR(100) PRIMARY KEY,
  applied_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  full_name VARCHAR(255) NOT NULL,
  username VARCHAR(100) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(20) NOT NULL CHECK (role IN ('admin', 'aux')),
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  avatar_url TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  last_login TIMESTAMP WITH TIME ZONE
);

CREATE TABLE IF NOT EXISTS students (
  id SERIAL PRIMARY KEY,
  control_number VARCHAR(50) NOT NULL UNIQUE,
  full_name VARCHAR(255) NOT NULL,
  career VARCHAR(150),
  group_name VARCHAR(50),
  password_hash VARCHAR(255) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  reset_password_requested BOOLEAN DEFAULT FALSE,
  reset_requested_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  last_login TIMESTAMP WITH TIME ZONE,
  email VARCHAR(255),                         -- para avisos de devolución (opcional)
  email_notices BOOLEAN NOT NULL DEFAULT TRUE,
  late_forgiven_at TIMESTAMP WITH TIME ZONE,   -- retrasos anteriores a esta fecha ya no cuentan
  email_verified_at TIMESTAMP WITH TIME ZONE,  -- abrió el enlace del correo de la escuela
  must_change_password BOOLEAN NOT NULL DEFAULT FALSE, -- contraseña provisional: la cambia al entrar
  password_changed_at TIMESTAMP WITH TIME ZONE,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,  -- cuenta creada por el personal
  CONSTRAINT students_status_check CHECK (status IN ('active', 'inactive', 'pending'))
);

CREATE TABLE IF NOT EXISTS categories (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  description TEXT,
  active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- total_qty = available_qty + unidades prestadas + review_qty + damaged_qty
CREATE TABLE IF NOT EXISTS items (
  id SERIAL PRIMARY KEY,
  code VARCHAR(100) NOT NULL UNIQUE,
  name VARCHAR(255) NOT NULL,
  category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  description TEXT,
  model VARCHAR(100),
  image_url TEXT,
  total_qty INTEGER NOT NULL DEFAULT 0 CHECK (total_qty >= 0),
  available_qty INTEGER NOT NULL DEFAULT 0 CHECK (available_qty >= 0),
  review_qty INTEGER NOT NULL DEFAULT 0,
  damaged_qty INTEGER NOT NULL DEFAULT 0,
  status VARCHAR(30) NOT NULL DEFAULT 'available'
    CHECK (status IN ('available', 'loaned', 'review', 'out_of_service')),
  min_stock INTEGER NOT NULL DEFAULT 0,
  observations TEXT,
  visible_to_students BOOLEAN DEFAULT TRUE,
  -- "Se presta": si es FALSE el artículo solo es inventario (no se presta ni lo ven los alumnos)
  lendable BOOLEAN NOT NULL DEFAULT TRUE,
  brand VARCHAR(100),
  serial_number VARCHAR(150),
  inventory_number VARCHAR(100),
  location VARCHAR(150),
  responsible VARCHAR(150),
  acquired_at DATE,
  condition VARCHAR(20) NOT NULL DEFAULT 'good',
  general_code VARCHAR(100),           -- código que tenía en el antiguo Inventario general
  active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  CONSTRAINT items_condition_check CHECK (condition IN ('good', 'fair', 'damaged', 'retired')),
  CONSTRAINT items_review_qty_check CHECK (review_qty >= 0),
  CONSTRAINT items_damaged_qty_check CHECK (damaged_qty >= 0)
);

-- Antiguo inventario general. Desde la migración 015 todo vive en "items"
-- (con la casilla "Se presta"); esta tabla queda solo como respaldo.
CREATE TABLE IF NOT EXISTS lab_assets (
  id SERIAL PRIMARY KEY,
  code VARCHAR(100) NOT NULL UNIQUE,
  name VARCHAR(255) NOT NULL,
  category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  brand VARCHAR(100),
  model VARCHAR(100),
  serial_number VARCHAR(150),
  inventory_number VARCHAR(100),
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 0),
  location VARCHAR(150),
  condition VARCHAR(20) NOT NULL DEFAULT 'good'
    CHECK (condition IN ('good', 'fair', 'damaged', 'retired')),
  responsible VARCHAR(150),
  acquired_at DATE,
  observations TEXT,
  loan_item_id INTEGER REFERENCES items(id) ON DELETE SET NULL,
  merged_item_id INTEGER REFERENCES items(id) ON DELETE SET NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Pedidos realizados por estudiantes (NO descuentan inventario)
CREATE TABLE IF NOT EXISTS orders (
  id SERIAL PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  classroom VARCHAR(10) NOT NULL CHECK (classroom IN ('A', 'B', 'C', 'other')),
  classroom_description VARCHAR(255),
  observations TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'cancelled')),
  approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  approved_at TIMESTAMP WITH TIME ZONE,
  cancel_reason TEXT,
  cancelled_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  cancelled_by_student BOOLEAN NOT NULL DEFAULT FALSE,
  cancelled_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_items (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
  quantity INTEGER NOT NULL CHECK (quantity > 0)
);

CREATE TABLE IF NOT EXISTS loans (
  id SERIAL PRIMARY KEY,
  student_id VARCHAR(50) NOT NULL,
  student_db_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
  order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
  classroom VARCHAR(10) NOT NULL CHECK (classroom IN ('A', 'B', 'C', 'other')),
  classroom_description VARCHAR(255),
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'returned', 'partial')),
  notes TEXT,
  due_date TIMESTAMP WITH TIME ZONE,
  -- 'paper': capturado desde la foto de una Solicitud en papel
  source VARCHAR(10) NOT NULL DEFAULT 'system' CONSTRAINT loans_source_check CHECK (source IN ('system', 'paper')),
  requester_name VARCHAR(255),      -- nombre escrito en la solicitud (si no hay estudiante registrado)
  requester_career VARCHAR(150),
  request_image VARCHAR(100),       -- foto de la solicitud (carpeta privada, ver utils/images.js)
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  registered_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW() -- cuándo se capturó de verdad
);

CREATE TABLE IF NOT EXISTS loan_items (
  id SERIAL PRIMARY KEY,
  loan_id INTEGER NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  returned_qty INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT loan_items_returned_qty_check CHECK (returned_qty >= 0 AND returned_qty <= quantity)
);

CREATE TABLE IF NOT EXISTS returns (
  id SERIAL PRIMARY KEY,
  loan_id INTEGER NOT NULL REFERENCES loans(id) ON DELETE RESTRICT,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS return_items (
  id SERIAL PRIMARY KEY,
  return_id INTEGER NOT NULL REFERENCES returns(id) ON DELETE CASCADE,
  loan_item_id INTEGER NOT NULL REFERENCES loan_items(id) ON DELETE RESTRICT,
  item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
  quantity_returned INTEGER NOT NULL CHECK (quantity_returned > 0),
  condition VARCHAR(30) NOT NULL
    CHECK (condition IN ('functional', 'damaged', 'incomplete', 'review'))
);

-- Materiales impresos en el formato de Solicitud → artículo del inventario de préstamos
CREATE TABLE IF NOT EXISTS form_materials (
  position INTEGER PRIMARY KEY CHECK (position BETWEEN 0 AND 9),
  label VARCHAR(100) NOT NULL,
  item_id INTEGER REFERENCES items(id) ON DELETE SET NULL
);
INSERT INTO form_materials (position, label) VALUES
  (0, 'Cable directo'), (1, 'Cable cruzado'), (2, 'Cable consola'), (3, 'Cable HDMI'), (4, 'Cable VGA'),
  (5, 'Rack Cisco'), (6, 'Bocinas'), (7, 'Access point'), (8, 'Pinza para ponchar'), (9, 'Multímetro')
ON CONFLICT (position) DO NOTHING;

-- Sesiones del alumno por dispositivo y sus avisos (perfil del alumno)
CREATE TABLE IF NOT EXISTS student_sessions (
  id SERIAL PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  user_agent VARCHAR(300),
  ip VARCHAR(64),
  remember BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMP WITH TIME ZONE,
  revoke_reason VARCHAR(60)
);
CREATE INDEX IF NOT EXISTS idx_student_sessions_student ON student_sessions(student_id);
CREATE TABLE IF NOT EXISTS student_notifications (
  id BIGSERIAL PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  category VARCHAR(20) NOT NULL,
  title VARCHAR(160) NOT NULL,
  body VARCHAR(400),
  url VARCHAR(200),
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_student_notifications ON student_notifications(student_id, is_read, id DESC);

-- Equipos autorizados del personal (ver utils/devices.js)
CREATE TABLE IF NOT EXISTS staff_devices (
  id SERIAL PRIMARY KEY,
  secret_hash CHAR(64) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  user_agent VARCHAR(300),
  status VARCHAR(10) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'revoked')),
  requested_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  approved_at TIMESTAMP WITH TIME ZONE,
  last_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  last_seen_at TIMESTAMP WITH TIME ZONE,
  last_ip VARCHAR(64),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_staff_devices_status ON staff_devices(status);

-- Notificaciones del panel (campana y puntitos del menú; ver modules/notifications).
CREATE TABLE IF NOT EXISTS notifications (
  id BIGSERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category VARCHAR(20) NOT NULL,
  title VARCHAR(160) NOT NULL,
  body VARCHAR(400),
  url VARCHAR(200),
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read, id DESC);
-- Hasta dónde se revisó cada fuente de avisos
CREATE TABLE IF NOT EXISTS notif_cursor (
  source VARCHAR(30) PRIMARY KEY,
  last_id BIGINT NOT NULL DEFAULT 0,
  last_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);
INSERT INTO notif_cursor (source) VALUES ('orders'), ('students'), ('orders_cancel'), ('student_reset'), ('overdue')
ON CONFLICT (source) DO NOTHING;
-- Artículos que ya se avisaron por stock bajo
CREATE TABLE IF NOT EXISTS notif_low_stock (
  item_id INTEGER PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
  empty BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS audit_log (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action VARCHAR(100) NOT NULL,
  entity_type VARCHAR(50),
  entity_id INTEGER,
  detail JSONB,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Índices
CREATE INDEX IF NOT EXISTS idx_items_code ON items(code);
CREATE INDEX IF NOT EXISTS idx_items_category ON items(category_id);
CREATE INDEX IF NOT EXISTS idx_items_status ON items(status);
CREATE INDEX IF NOT EXISTS idx_assets_category ON lab_assets(category_id);
CREATE INDEX IF NOT EXISTS idx_assets_active ON lab_assets(active);
CREATE INDEX IF NOT EXISTS idx_assets_loan_item ON lab_assets(loan_item_id);
CREATE INDEX IF NOT EXISTS idx_loans_student ON loans(student_id);
CREATE INDEX IF NOT EXISTS idx_items_lendable ON items(lendable);
CREATE INDEX IF NOT EXISTS idx_loans_status ON loans(status);
CREATE INDEX IF NOT EXISTS idx_loans_due ON loans(due_date) WHERE status <> 'returned';
CREATE INDEX IF NOT EXISTS idx_loans_student_db ON loans(student_db_id);
CREATE INDEX IF NOT EXISTS idx_loans_order ON loans(order_id);
CREATE INDEX IF NOT EXISTS idx_loan_items_loan ON loan_items(loan_id);
CREATE INDEX IF NOT EXISTS idx_loan_items_item ON loan_items(item_id);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_returns_loan ON returns(loan_id);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_user ON audit_log(user_id);
CREATE INDEX IF NOT EXISTS idx_students_control ON students(control_number);
CREATE INDEX IF NOT EXISTS idx_students_status ON students(status);
CREATE INDEX IF NOT EXISTS idx_orders_student ON orders(student_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at DESC);

-- Intentos fallidos y bloqueos de inicio de sesión (sobreviven a un reinicio)
CREATE TABLE IF NOT EXISTS login_guard (
  key VARCHAR(200) PRIMARY KEY,
  fails BIGINT[] NOT NULL DEFAULT '{}',
  locked_until BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Bitácora de seguridad (inyección SQL, XSS, CSRF, bloqueos, exceso de peticiones, tokens falsos)
CREATE TABLE IF NOT EXISTS security_events (
  id SERIAL PRIMARY KEY,
  type VARCHAR(30) NOT NULL,
  severity VARCHAR(8) NOT NULL DEFAULT 'media' CHECK (severity IN ('info', 'baja', 'media', 'alta')),
  ip VARCHAR(64),
  user_agent VARCHAR(300),
  method VARCHAR(8),
  path VARCHAR(200),
  detail VARCHAR(500),
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  student_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
  data JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_security_events_created ON security_events (created_at DESC);

-- Conteo físico del inventario (ver migración 017)
CREATE TABLE IF NOT EXISTS inventory_counts (
  id SERIAL PRIMARY KEY,
  status VARCHAR(10) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  notes TEXT,
  started_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  started_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  closed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  closed_at TIMESTAMP WITH TIME ZONE,
  applied_at TIMESTAMP WITH TIME ZONE
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_inventory_counts_one_open ON inventory_counts ((status)) WHERE status = 'open';
CREATE TABLE IF NOT EXISTS inventory_count_lines (
  count_id INTEGER NOT NULL REFERENCES inventory_counts(id) ON DELETE CASCADE,
  item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  counted_qty INTEGER NOT NULL DEFAULT 0 CHECK (counted_qty >= 0),
  expected_qty INTEGER,
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  PRIMARY KEY (count_id, item_id)
);

-- Avisos de devolución enviados por correo (uno por tipo y préstamo)
CREATE TABLE IF NOT EXISTS loan_email_notices (
  loan_id INTEGER NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  kind VARCHAR(20) NOT NULL CHECK (kind IN ('due_today', 'overdue')),
  to_email VARCHAR(255),
  sent_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  error TEXT,
  PRIMARY KEY (loan_id, kind)
);

-- Reservas de material para otra fecha y mantenimiento de piezas en revisión o dañadas
CREATE TABLE IF NOT EXISTS reservations (
  id SERIAL PRIMARY KEY,
  student_db_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
  requester VARCHAR(255) NOT NULL,
  control_number VARCHAR(50),
  classroom VARCHAR(10) NOT NULL DEFAULT 'A' CHECK (classroom IN ('A', 'B', 'C', 'other')),
  classroom_description VARCHAR(255),
  starts_at TIMESTAMP WITH TIME ZONE NOT NULL,
  ends_at TIMESTAMP WITH TIME ZONE NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'confirmed', 'rejected', 'cancelled', 'delivered')),
  notes TEXT,
  reject_reason TEXT,
  loan_id INTEGER REFERENCES loans(id) ON DELETE SET NULL,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  decided_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  CHECK (ends_at > starts_at)
);
CREATE INDEX IF NOT EXISTS reservations_when ON reservations (starts_at, ends_at);
CREATE TABLE IF NOT EXISTS reservation_items (
  reservation_id INTEGER NOT NULL REFERENCES reservations(id) ON DELETE CASCADE,
  item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  PRIMARY KEY (reservation_id, item_id)
);

CREATE TABLE IF NOT EXISTS maintenance_tickets (
  id SERIAL PRIMARY KEY,
  item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  kind VARCHAR(10) NOT NULL CHECK (kind IN ('review', 'damaged')),
  problem TEXT,
  source VARCHAR(10) NOT NULL DEFAULT 'manual' CHECK (source IN ('return', 'manual')),
  return_id INTEGER REFERENCES returns(id) ON DELETE SET NULL,
  loan_id INTEGER REFERENCES loans(id) ON DELETE SET NULL,
  status VARCHAR(12) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'repaired', 'discarded')),
  resolution TEXT,
  opened_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  opened_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  closed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  closed_at TIMESTAMP WITH TIME ZONE
);
CREATE INDEX IF NOT EXISTS maintenance_open ON maintenance_tickets (item_id) WHERE status = 'open';

-- Correos: enlaces de un solo uso y registro de envíos
-- Enlaces de un solo uso que se mandan por correo (se guarda solo su huella, no el enlace)
CREATE TABLE IF NOT EXISTS student_tokens (
  id SERIAL PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  kind VARCHAR(10) NOT NULL CHECK (kind IN ('verify', 'reset')),
  token_hash CHAR(64) NOT NULL UNIQUE,
  sent_to VARCHAR(255),
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
  used_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS student_tokens_student ON student_tokens (student_id, kind);

-- Qué correos salieron (para revisar en Usuarios → Correos)
CREATE TABLE IF NOT EXISTS mail_log (
  id SERIAL PRIMARY KEY,
  to_email VARCHAR(255) NOT NULL,
  kind VARCHAR(30) NOT NULL,
  subject VARCHAR(255),
  student_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
  status VARCHAR(10) NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'failed')),
  error TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Sesiones del personal por equipo (cookie HttpOnly, cierre por inactividad)
CREATE TABLE IF NOT EXISTS staff_sessions (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  user_agent VARCHAR(300),
  ip VARCHAR(64),
  remember BOOLEAN NOT NULL DEFAULT FALSE,
  device_id INTEGER,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMP WITH TIME ZONE,
  revoke_reason VARCHAR(60)
);
CREATE INDEX IF NOT EXISTS idx_staff_sessions_user ON staff_sessions(user_id);
