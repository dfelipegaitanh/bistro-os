-- ============================================================================
-- RESTAURANT FAST-CASUAL POS & KDS — POSTGRESQL 16 SCHEMA
-- File: lib/db/schema.sql
-- ============================================================================

-- 0. SCHEMA METADATA (Control persistente de versión y migraciones)
CREATE TABLE IF NOT EXISTS _schema_meta (
    key VARCHAR(50) PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1. MENU CATEGORIES (Categorías de Platos)
CREATE TABLE IF NOT EXISTS categories (
    id VARCHAR(50) PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    display_order INT NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. PRODUCTS (Platos de Autor en CAD)
CREATE TABLE IF NOT EXISTS products (
    id VARCHAR(100) PRIMARY KEY,
    category_id VARCHAR(50) NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
    name VARCHAR(150) NOT NULL,
    description TEXT,
    base_price DECIMAL(10, 2) NOT NULL CHECK (base_price >= 0),
    unit_cost DECIMAL(10, 2) CHECK (unit_cost >= 0),
    image_url TEXT,
    is_available BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. ORDERS (Comandas de Kiosko con Idempotencia y Número de Turno)
CREATE TABLE IF NOT EXISTS orders (
    id VARCHAR(100) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    order_number SERIAL,
    idempotency_key UUID NOT NULL UNIQUE,
    customer_name VARCHAR(100),
    status VARCHAR(30) NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'IN_PREP', 'READY', 'SERVED', 'CANCELLED')),
    combo_discount DECIMAL(10, 2) NOT NULL DEFAULT 0.00 CHECK (combo_discount >= 0),
    total_amount DECIMAL(10, 2) NOT NULL DEFAULT 0.00 CHECK (total_amount >= 0),
    served_at TIMESTAMPTZ,
    rating_token UUID DEFAULT gen_random_uuid(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. ORDER ITEMS (Líneas de la Comanda con Snapshot de Precio, Modificadores y Combos)
CREATE TABLE IF NOT EXISTS order_items (
    id VARCHAR(100) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    order_id VARCHAR(100) NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id VARCHAR(100) NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    quantity INT NOT NULL CHECK (quantity > 0),
    unit_price DECIMAL(10, 2) NOT NULL CHECK (unit_price >= 0),
    unit_cost_snapshot DECIMAL(10, 2) CHECK (unit_cost_snapshot >= 0),
    subtotal DECIMAL(10, 2) NOT NULL CHECK (subtotal >= 0),
    modifiers JSONB NOT NULL DEFAULT '{"without":[],"extras":[]}'::jsonb,
    notes TEXT,
    combo_parent_id VARCHAR(100) REFERENCES order_items(id) ON DELETE CASCADE,
    status VARCHAR(30) NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'IN_PREP', 'READY', 'SERVED', 'CANCELLED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. ORDER RATINGS (Calificación general post-entrega 1-5★)
CREATE TABLE IF NOT EXISTS order_ratings (
    order_id VARCHAR(100) PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
    stars INT NOT NULL CHECK (stars BETWEEN 1 AND 5),
    comment TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. ITEM RATINGS (Calificación por plato real de la comanda 1-5★)
CREATE TABLE IF NOT EXISTS item_ratings (
    id VARCHAR(100) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    order_id VARCHAR(100) NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    order_item_id VARCHAR(100) NOT NULL UNIQUE REFERENCES order_items(id) ON DELETE CASCADE,
    product_id VARCHAR(100) NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    stars INT NOT NULL CHECK (stars BETWEEN 1 AND 5),
    tags JSONB NOT NULL DEFAULT '[]'::jsonb,
    comment TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. EXPENSES (Gastos Fijos, Nómina, Servicios y Merma para /finance)
CREATE TABLE IF NOT EXISTS expenses (
    id VARCHAR(100) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    category VARCHAR(40) NOT NULL
        CHECK (category IN ('arriendo','nomina','servicios','merma','marketing','insumos_extra','otro')),
    description TEXT NOT NULL,
    amount DECIMAL(10, 2) NOT NULL CHECK (amount > 0),
    expense_date DATE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Índices de Rendimiento
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_rating_token ON orders(rating_token);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_combo_parent ON order_items(combo_parent_id);
CREATE INDEX IF NOT EXISTS idx_item_ratings_product ON item_ratings(product_id);
CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(expense_date);
