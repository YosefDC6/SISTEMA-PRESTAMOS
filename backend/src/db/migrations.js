// Lista ordenada de migraciones. Cada una se ejecuta una sola vez y queda
// registrada en la tabla schema_migrations. Para un cambio nuevo, agrega un
// elemento al FINAL con un id nuevo; nunca edites una migración ya aplicada.
//
// Todas usan IF NOT EXISTS / IF EXISTS para que funcionen tanto en bases
// nuevas (creadas con schema.sql) como en las que ya estaban en uso.

export const migrations = [
  {
    id: '001_base_estudiantes_pedidos',
    sql: `
      ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT;

      CREATE TABLE IF NOT EXISTS students (
        id SERIAL PRIMARY KEY,
        control_number VARCHAR(50) NOT NULL UNIQUE,
        full_name VARCHAR(255) NOT NULL,
        career VARCHAR(150),
        group_name VARCHAR(50),
        password_hash VARCHAR(255) NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        last_login TIMESTAMP WITH TIME ZONE
      );
      ALTER TABLE students ADD COLUMN IF NOT EXISTS reset_password_requested BOOLEAN DEFAULT FALSE;

      CREATE TABLE IF NOT EXISTS orders (
        id SERIAL PRIMARY KEY,
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
        classroom VARCHAR(10) NOT NULL CHECK (classroom IN ('A', 'B', 'C', 'other')),
        classroom_description VARCHAR(255),
        observations TEXT,
        status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'cancelled')),
        approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        approved_at TIMESTAMP WITH TIME ZONE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS order_items (
        id SERIAL PRIMARY KEY,
        order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
        quantity INTEGER NOT NULL CHECK (quantity > 0)
      );

      ALTER TABLE items ADD COLUMN IF NOT EXISTS image_url TEXT;
      ALTER TABLE items ADD COLUMN IF NOT EXISTS visible_to_students BOOLEAN DEFAULT TRUE;
      ALTER TABLE loans ADD COLUMN IF NOT EXISTS student_db_id INTEGER REFERENCES students(id) ON DELETE SET NULL;
      ALTER TABLE loans ADD COLUMN IF NOT EXISTS order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL;

      CREATE INDEX IF NOT EXISTS idx_students_control ON students(control_number);
      CREATE INDEX IF NOT EXISTS idx_students_status ON students(status);
      CREATE INDEX IF NOT EXISTS idx_orders_student ON orders(student_id);
      CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
      CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at DESC);
    `,
  },
  {
    // Fecha límite de devolución en préstamos
    id: '002_fecha_limite_prestamos',
    sql: `
      ALTER TABLE loans ADD COLUMN IF NOT EXISTS due_date TIMESTAMP WITH TIME ZONE;
      CREATE INDEX IF NOT EXISTS idx_loans_due ON loans(due_date) WHERE status <> 'returned';
      CREATE INDEX IF NOT EXISTS idx_loans_student_db ON loans(student_db_id);
      CREATE INDEX IF NOT EXISTS idx_loans_order ON loans(order_id);

      -- Vincular préstamos manuales antiguos con la cuenta del estudiante
      UPDATE loans l SET student_db_id = s.id
      FROM students s
      WHERE l.student_db_id IS NULL AND s.control_number = l.student_id;
    `,
  },
  {
    // Unidades en revisión / dañadas por artículo, en lugar de marcar
    // todo el artículo como fuera de servicio por una sola pieza.
    id: '003_unidades_revision_danadas',
    sql: `
      ALTER TABLE items ADD COLUMN IF NOT EXISTS review_qty INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE items ADD COLUMN IF NOT EXISTS damaged_qty INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE items DROP CONSTRAINT IF EXISTS items_review_qty_check;
      ALTER TABLE items ADD CONSTRAINT items_review_qty_check CHECK (review_qty >= 0);
      ALTER TABLE items DROP CONSTRAINT IF EXISTS items_damaged_qty_check;
      ALTER TABLE items ADD CONSTRAINT items_damaged_qty_check CHECK (damaged_qty >= 0);

      ALTER TABLE loan_items DROP CONSTRAINT IF EXISTS loan_items_returned_qty_check;
      ALTER TABLE loan_items ADD CONSTRAINT loan_items_returned_qty_check
        CHECK (returned_qty >= 0 AND returned_qty <= quantity);
      CREATE INDEX IF NOT EXISTS idx_loan_items_loan ON loan_items(loan_id);
      CREATE INDEX IF NOT EXISTS idx_loan_items_item ON loan_items(item_id);
      CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
      CREATE INDEX IF NOT EXISTS idx_returns_loan ON returns(loan_id);
    `,
  },
  {
    // Cancelación con motivo y cancelación por el propio estudiante
    id: '004_cancelacion_pedidos',
    sql: `
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS cancel_reason TEXT;
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS cancelled_by INTEGER REFERENCES users(id) ON DELETE SET NULL;
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS cancelled_by_student BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMP WITH TIME ZONE;
    `,
  },
  {
    // Estado "pending" para cuentas de estudiante que esperan aprobación
    id: '005_estudiantes_pendientes',
    sql: `
      ALTER TABLE students DROP CONSTRAINT IF EXISTS students_status_check;
      ALTER TABLE students ADD CONSTRAINT students_status_check
        CHECK (status IN ('active', 'inactive', 'pending'));
    `,
  },
  {
    // Inventario general del laboratorio (todo lo que hay, NO se presta y
    // los estudiantes no lo ven). Independiente del inventario de préstamos.
    id: '006_inventario_general',
    sql: `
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
        active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_assets_category ON lab_assets(category_id);
      CREATE INDEX IF NOT EXISTS idx_assets_active ON lab_assets(active);
    `,
  },
  {
    // Un registro del inventario general puede "habilitarse para préstamo":
    // se liga al artículo que se creó (o al que se le sumaron unidades).
    id: '007_activo_ligado_a_prestamo',
    sql: `
      ALTER TABLE lab_assets ADD COLUMN IF NOT EXISTS loan_item_id INTEGER REFERENCES items(id) ON DELETE SET NULL;
      CREATE INDEX IF NOT EXISTS idx_assets_loan_item ON lab_assets(loan_item_id);
    `,
  },
  {
    // Solicitudes en papel: préstamos capturados desde la foto del formato
    // (nuevos o históricos), su foto y a qué artículo corresponde cada
    // material impreso del formato.
    id: '008_solicitudes_papel',
    sql: `
      ALTER TABLE loans ADD COLUMN IF NOT EXISTS source VARCHAR(10) NOT NULL DEFAULT 'system';
      ALTER TABLE loans ADD COLUMN IF NOT EXISTS requester_name VARCHAR(255);
      ALTER TABLE loans ADD COLUMN IF NOT EXISTS requester_career VARCHAR(150);
      ALTER TABLE loans ADD COLUMN IF NOT EXISTS request_image VARCHAR(100);
      DO $$ BEGIN
        ALTER TABLE loans ADD CONSTRAINT loans_source_check CHECK (source IN ('system', 'paper'));
      EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      CREATE TABLE IF NOT EXISTS form_materials (
        position INTEGER PRIMARY KEY CHECK (position BETWEEN 0 AND 9),
        label VARCHAR(100) NOT NULL,
        item_id INTEGER REFERENCES items(id) ON DELETE SET NULL
      );
      INSERT INTO form_materials (position, label) VALUES
        (0, 'Cable directo'), (1, 'Cable cruzado'), (2, 'Cable consola'), (3, 'Cable HDMI'), (4, 'Cable VGA'),
        (5, 'Rack Cisco'), (6, 'Bocinas'), (7, 'Access point'), (8, 'Pinza para ponchar'), (9, 'Multímetro')
      ON CONFLICT (position) DO NOTHING;
    `,
  },
  {
    // Notificaciones del panel (campana y puntitos del menú). notif_cursor
    // guarda hasta dónde se revisó cada fuente; se arranca en "ahora" para
    // no avisar de lo que ya existía. notif_low_stock recuerda qué artículos
    // ya se avisaron por stock bajo (para avisar una vez, no cada minuto).
    id: '009_notificaciones',
    sql: `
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
      CREATE TABLE IF NOT EXISTS notif_cursor (
        source VARCHAR(30) PRIMARY KEY,
        last_id BIGINT NOT NULL DEFAULT 0,
        last_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS notif_low_stock (
        item_id INTEGER PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
        empty BOOLEAN NOT NULL DEFAULT FALSE
      );
      ALTER TABLE students ADD COLUMN IF NOT EXISTS reset_requested_at TIMESTAMP WITH TIME ZONE;
      UPDATE students SET reset_requested_at = NOW() WHERE reset_password_requested AND reset_requested_at IS NULL;
      INSERT INTO notif_cursor (source, last_id) VALUES
        ('orders', COALESCE((SELECT MAX(id) FROM orders), 0)),
        ('students', COALESCE((SELECT MAX(id) FROM students), 0)),
        ('orders_cancel', 0), ('student_reset', 0), ('overdue', 0)
      ON CONFLICT (source) DO NOTHING;
      INSERT INTO notif_low_stock (item_id, empty)
        SELECT id, available_qty <= 0 FROM items WHERE active AND min_stock > 0 AND available_qty <= min_stock
      ON CONFLICT (item_id) DO NOTHING;
    `,
  },
  {
    // Equipos autorizados del personal: para entrar al panel no basta la
    // contraseña, el navegador debe estar aprobado (ver utils/devices.js).
    id: '010_equipos_personal',
    sql: `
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
    `,
  },
  {
    // Perfil del alumno: sesiones por dispositivo (para verlas y cerrarlas) y
    // avisos al alumno (pedido aprobado o rechazado).
    id: '011_alumno_perfil',
    sql: `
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
        revoked_at TIMESTAMP WITH TIME ZONE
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
    `,
  },
  {
    // Un solo inventario: todo nace en el inventario general y de ahí se
    // habilita para préstamo. Los artículos de préstamo que no tenían registro
    // en el general reciben uno (LAB-###) ya enlazado, y ningún registro queda
    // con menos piezas de las que hay en préstamos.
    id: '012_inventario_unico',
    sql: `
      DO $$
      DECLARE
        n BIGINT;
        it RECORD;
      BEGIN
        SELECT COALESCE(MAX((regexp_match(code, '^LAB-(\\d+)$'))[1]::bigint), 0) INTO n FROM lab_assets;
        FOR it IN
          SELECT i.* FROM items i
          WHERE i.active = TRUE
            AND NOT EXISTS (SELECT 1 FROM lab_assets a WHERE a.loan_item_id = i.id AND a.active = TRUE)
          ORDER BY i.id
        LOOP
          n := n + 1;
          INSERT INTO lab_assets (code, name, category_id, model, quantity, condition, observations, loan_item_id)
          VALUES ('LAB-' || lpad(n::text, 3, '0'), it.name, it.category_id, it.model, it.total_qty, 'good',
                  'Creado automáticamente desde Inventario préstamos (' || it.code || ').', it.id);
        END LOOP;
        UPDATE lab_assets a SET quantity = i.total_qty, updated_at = NOW()
          FROM items i
         WHERE a.loan_item_id = i.id AND a.active = TRUE AND i.active = TRUE AND a.quantity < i.total_qty;
      END $$;
    `,
  },
  {
    // Intentos fallidos y bloqueos de inicio de sesión: sobreviven a un reinicio
    id: '013_login_guard',
    sql: `
      CREATE TABLE IF NOT EXISTS login_guard (
        key VARCHAR(200) PRIMARY KEY,
        fails BIGINT[] NOT NULL DEFAULT '{}',
        locked_until BIGINT NOT NULL DEFAULT 0,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `,
  },
  {
    // Bitácora de seguridad (como eventos_seguridad de Kozmok)
    id: '014_security_events',
    sql: `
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
    `,
  },
  {
    // Un solo listado: todo queda en "items" con la casilla "Se presta" (lendable).
    // Lo que estaba solo en el Inventario general pasa como "no se presta" y oculto a
    // los alumnos; lo que ya estaba enlazado se une en un solo registro. La tabla
    // lab_assets NO se borra (queda de respaldo, con merged_item_id).
    id: '015_inventario_un_listado',
    sql: `
      ALTER TABLE items ADD COLUMN IF NOT EXISTS lendable BOOLEAN NOT NULL DEFAULT TRUE;
      ALTER TABLE items ADD COLUMN IF NOT EXISTS brand VARCHAR(100);
      ALTER TABLE items ADD COLUMN IF NOT EXISTS serial_number VARCHAR(150);
      ALTER TABLE items ADD COLUMN IF NOT EXISTS inventory_number VARCHAR(100);
      ALTER TABLE items ADD COLUMN IF NOT EXISTS location VARCHAR(150);
      ALTER TABLE items ADD COLUMN IF NOT EXISTS responsible VARCHAR(150);
      ALTER TABLE items ADD COLUMN IF NOT EXISTS acquired_at DATE;
      ALTER TABLE items ADD COLUMN IF NOT EXISTS condition VARCHAR(20) NOT NULL DEFAULT 'good';
      ALTER TABLE items ADD COLUMN IF NOT EXISTS general_code VARCHAR(100);
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'items_condition_check') THEN
          ALTER TABLE items ADD CONSTRAINT items_condition_check CHECK (condition IN ('good', 'fair', 'damaged', 'retired'));
        END IF;
      END $$;
      CREATE INDEX IF NOT EXISTS idx_items_lendable ON items(lendable);
      ALTER TABLE lab_assets ADD COLUMN IF NOT EXISTS merged_item_id INTEGER REFERENCES items(id) ON DELETE SET NULL;

      DO $$
      DECLARE
        a RECORD;
        found INT;
        new_code TEXT;
        k INT;
        target INT;
      BEGIN
        FOR a IN SELECT * FROM lab_assets WHERE active = TRUE AND merged_item_id IS NULL ORDER BY id LOOP
          found := NULL;
          IF a.loan_item_id IS NOT NULL THEN
            SELECT id INTO found FROM items WHERE id = a.loan_item_id AND general_code IS NULL AND active = TRUE;
          END IF;

          IF found IS NOT NULL THEN
            -- Ya estaba en préstamos: se completa con los datos del general
            UPDATE items SET
              lendable = TRUE,
              category_id = COALESCE(category_id, a.category_id),
              model = COALESCE(NULLIF(model, ''), a.model),
              brand = a.brand, serial_number = a.serial_number, inventory_number = a.inventory_number,
              location = a.location, responsible = a.responsible, acquired_at = a.acquired_at,
              condition = a.condition, general_code = a.code,
              observations = CASE
                WHEN NULLIF(a.observations, '') IS NULL OR a.observations LIKE 'Creado automáticamente%' THEN observations
                WHEN NULLIF(observations, '') IS NULL THEN a.observations
                WHEN position(a.observations IN observations) > 0 THEN observations
                ELSE observations || E'\n' || a.observations END,
              -- Ahora todas las piezas del artículo se prestan
              total_qty = GREATEST(total_qty, a.quantity),
              available_qty = available_qty + GREATEST(a.quantity - total_qty, 0)
            WHERE id = found;
            target := found;
          ELSE
            -- Solo estaba en el general: entra como "no se presta"
            new_code := a.code; k := 1;
            WHILE EXISTS (SELECT 1 FROM items WHERE code = new_code) LOOP
              new_code := a.code || '-G' || CASE WHEN k > 1 THEN k::text ELSE '' END; k := k + 1;
            END LOOP;
            INSERT INTO items (code, name, category_id, model, total_qty, available_qty, observations,
                               visible_to_students, lendable, brand, serial_number, inventory_number,
                               location, responsible, acquired_at, condition, general_code)
            VALUES (new_code, a.name, a.category_id, a.model, a.quantity, a.quantity, a.observations,
                    FALSE, FALSE, a.brand, a.serial_number, a.inventory_number,
                    a.location, a.responsible, a.acquired_at, a.condition, a.code)
            RETURNING id INTO target;
          END IF;
          UPDATE lab_assets SET merged_item_id = target WHERE id = a.id;
        END LOOP;

        UPDATE items SET status = CASE
            WHEN status IN ('review', 'out_of_service') THEN status
            WHEN available_qty > 0 THEN 'available'
            WHEN review_qty + damaged_qty >= total_qty AND total_qty > 0 THEN 'out_of_service'
            ELSE 'loaned' END
         WHERE active = TRUE;
      END $$;
    `,
  },
  {
    // Fecha y hora reales en que se capturó cada préstamo (la pone el servidor).
    // created_at es la fecha del préstamo (en una solicitud vieja, la de la hoja).
    id: '016_prestamo_fecha_real',
    sql: `
      ALTER TABLE loans ADD COLUMN IF NOT EXISTS registered_at TIMESTAMP WITH TIME ZONE;
      UPDATE loans SET registered_at = created_at WHERE registered_at IS NULL;
      ALTER TABLE loans ALTER COLUMN registered_at SET DEFAULT NOW();
      ALTER TABLE loans ALTER COLUMN registered_at SET NOT NULL;
    `,
  },
  {
    // Conteo físico del inventario: un conteo abierto a la vez; cada renglón guarda
    // cuánto se contó y, al cerrarlo, cuánto debía haber en ese momento.
    id: '017_conteo_fisico',
    sql: `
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
    `,
  },
  {
    id: '018_avisos_correo',
    sql: `
      ALTER TABLE students ADD COLUMN IF NOT EXISTS email VARCHAR(255);
      ALTER TABLE students ADD COLUMN IF NOT EXISTS email_notices BOOLEAN NOT NULL DEFAULT TRUE;
      CREATE TABLE IF NOT EXISTS loan_email_notices (
        loan_id INTEGER NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
        kind VARCHAR(20) NOT NULL CHECK (kind IN ('due_today', 'overdue')),
        to_email VARCHAR(255),
        sent_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        error TEXT,
        PRIMARY KEY (loan_id, kind)
      );
    `,
  },
  {
    id: '019_reservas_mantenimiento_retrasos',
    sql: `
      ALTER TABLE students ADD COLUMN IF NOT EXISTS late_forgiven_at TIMESTAMP WITH TIME ZONE;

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
      -- Las piezas que ya estaban en revisión o dañadas quedan como pendientes
      INSERT INTO maintenance_tickets (item_id, quantity, kind, problem)
        SELECT id, review_qty, 'review', 'Ya estaba en revisión antes de llevar el mantenimiento'
          FROM items WHERE active AND review_qty > 0
           AND NOT EXISTS (SELECT 1 FROM maintenance_tickets);
      INSERT INTO maintenance_tickets (item_id, quantity, kind, problem)
        SELECT id, damaged_qty, 'damaged', 'Ya estaba dañada antes de llevar el mantenimiento'
          FROM items WHERE active AND damaged_qty > 0
           AND NOT EXISTS (SELECT 1 FROM maintenance_tickets WHERE kind = 'damaged');
    `,
  },
  {
    id: '020_correos_cuentas',
    sql: `
      ALTER TABLE students ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMP WITH TIME ZONE;
      ALTER TABLE students ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE students ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMP WITH TIME ZONE;
      ALTER TABLE students ADD COLUMN IF NOT EXISTS created_by INTEGER REFERENCES users(id) ON DELETE SET NULL;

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
    `,
  },
  {
    id: '021_sesiones_cookie',
    sql: `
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
      ALTER TABLE student_sessions ADD COLUMN IF NOT EXISTS revoke_reason VARCHAR(60);
    `,
  },
];
