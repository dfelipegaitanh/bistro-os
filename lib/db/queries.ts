// ============================================================================
// lib/db/queries.ts — Fast-Casual Kiosk & KDS Database Operations
// ============================================================================

import { getDb, DbClient } from './index';
import {
  CategoryWithProducts,
  Product,
  OrderStatus,
  OrderSummary,
  OrderItemDetail,
  OrderItemInput,
  OrderItemModifiers,
  OrderItemModifiersInput,
} from '@/types/domain';
import {
  COMBO_DISCOUNT_CAD,
  validateComboChildren,
  validateExtrasForCategory,
} from '@/lib/kiosk/cart';
import { VALID_ORDER_TRANSITIONS } from '@/lib/kitchen/orderLifecycle';
import {
  AdminDailyMetrics,
  AdminProductPatch,
  RawOrdersAggregateRow,
  RawTopProductRow,
  normalizeAdminDailyMetrics,
} from '@/lib/admin/metrics';
import {
  RatingOrderDetailsDTO,
  RatingServiceError,
  ValidatedRatingPayload,
  buildRatingsSummary,
  checkRatingSubmissionEligibility,
  isValidRatingToken,
} from '@/lib/ratings/ratings';
import { computeUnitCostSnapshot, parseNullableCost } from '@/lib/finance/costSnapshot';
import {
  type ExpenseCategory,
  type ExpenseInput,
  type ExpenseRecord,
  type MenuMatrixResult,
  type ProductProfitItem,
  computeMenuMatrix,
  computePercentDelta,
} from '@/lib/finance/analytics';

const ORDER_ITEMS_SELECT_SQL = `
  SELECT oi.id, oi.order_id, oi.product_id, p.name as product_name,
         p.category_id,
         oi.quantity, oi.unit_price, oi.unit_cost_snapshot, oi.subtotal, oi.modifiers,
         oi.notes, oi.combo_parent_id, oi.status
  FROM order_items oi
  JOIN products p ON oi.product_id = p.id
`;

function normalizeModifiers(raw: unknown): OrderItemModifiers {
  let parsed: any = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }
  }
  const without = Array.isArray(parsed?.without)
    ? parsed.without.filter((w: unknown): w is string => typeof w === 'string' && w.trim().length > 0)
    : [];
  const extras = Array.isArray(parsed?.extras)
    ? parsed.extras
        .filter((e: any) => e && typeof e.id === 'string' && typeof e.name === 'string')
        .map((e: any) => ({
          id: e.id,
          name: e.name,
          price: Number(e.price) || 0,
        }))
    : [];
  return { without, extras };
}

function mapOrderItemRow(row: any): OrderItemDetail {
  return {
    id: row.id,
    product_id: row.product_id,
    product_name: row.product_name,
    category_id: row.category_id || undefined,
    quantity: Number(row.quantity),
    unit_price: Number(row.unit_price),
    unit_cost_snapshot: parseNullableCost(row.unit_cost_snapshot),
    subtotal: Number(row.subtotal),
    status: row.status,
    modifiers: normalizeModifiers(row.modifiers),
    notes: row.notes || null,
    combo_parent_id: row.combo_parent_id || null,
  };
}

function mapOrderRow(
  o: any,
  items: OrderItemDetail[],
  options: { includePrivateRatingToken?: boolean } = {}
): OrderSummary {
  const mapped: OrderSummary = {
    id: o.id,
    order_number: Number(o.order_number),
    idempotency_key: o.idempotency_key,
    customer_name: o.customer_name || null,
    status: o.status,
    combo_discount: Number(o.combo_discount ?? 0),
    total_amount: Number(o.total_amount),
    served_at: o.served_at ? new Date(o.served_at).toISOString() : null,
    created_at: new Date(o.created_at).toISOString(),
    updated_at: new Date(o.updated_at).toISOString(),
    items,
  };

  if (options.includePrivateRatingToken && o.rating_token) {
    mapped.rating_token = String(o.rating_token);
  }
  if (o.is_rated !== undefined && o.is_rated !== null) {
    mapped.is_rated = Boolean(o.is_rated);
  }

  return mapped;
}

function normalizeNotes(notes?: string): string | null {
  if (typeof notes !== 'string') return null;
  const trimmed = notes.trim().slice(0, 240);
  return trimmed.length > 0 ? trimmed : null;
}

function resolveModifiers(
  input: OrderItemModifiersInput | undefined,
  categoryId: string
): {
  modifiers: OrderItemModifiers;
  extrasUnitCost: number;
  resolvedExtras: Array<{ id: string; name: string; price: number; unitCost?: number }>;
} {
  const withoutSet = new Set<string>();
  if (Array.isArray(input?.without)) {
    for (const w of input.without) {
      if (typeof w === 'string') {
        const cleaned = w.trim().slice(0, 100);
        if (cleaned) withoutSet.add(cleaned);
      }
    }
  }

  const extrasSnapshots: OrderItemModifiers['extras'] = [];
  const resolvedExtras: Array<{ id: string; name: string; price: number; unitCost?: number }> = [];
  let extrasUnitCost = 0;

  if (Array.isArray(input?.extras) && input.extras.length > 0) {
    const validation = validateExtrasForCategory(input.extras, categoryId);
    if (!validation.valid) {
      throw new Error(validation.error || 'Invalid extra modifier');
    }
    for (const catalogExtra of validation.resolvedExtras) {
      extrasSnapshots.push({
        id: catalogExtra.id,
        name: catalogExtra.name,
        price: catalogExtra.price,
      });
      resolvedExtras.push({
        id: catalogExtra.id,
        name: catalogExtra.name,
        price: catalogExtra.price,
        unitCost: catalogExtra.unitCost,
      });
      extrasUnitCost = Number((extrasUnitCost + catalogExtra.price).toFixed(2));
    }
  }

  return {
    modifiers: {
      without: Array.from(withoutSet),
      extras: extrasSnapshots,
    },
    extrasUnitCost,
    resolvedExtras,
  };
}

export interface CreateOrderParams {
  idempotency_key: string;
  customer_name?: string;
  items: OrderItemInput[];
}

export interface CreatedOrderResult {
  order: OrderSummary;
  replayed: boolean;
}

// ----------------------------------------------------------------------------
// 1. MENU & CATALOG QUERIES
// ----------------------------------------------------------------------------

export async function getMenu(): Promise<{
  categories: CategoryWithProducts[];
  products: Product[];
}> {
  const db = await getDb();

  // 1. Fetch active categories ordered by display_order
  const catRes = await db.query(`
    SELECT id, name, display_order, is_active, created_at
    FROM categories
    WHERE is_active = TRUE
    ORDER BY display_order ASC;
  `);

  // 2. Fetch available products with aggregated item ratings (single LEFT JOIN, zero N+1)
  const prodRes = await db.query(`
    SELECT 
      p.id,
      p.category_id,
      c.name as category,
      p.name,
      p.description,
      p.base_price,
      p.unit_cost,
      p.image_url,
      p.is_available,
      p.created_at,
      p.updated_at,
      ROUND(r.avg_rating::numeric, 2) AS avg_rating,
      COALESCE(r.rating_count, 0)::int AS rating_count
    FROM products p
    JOIN categories c ON c.id = p.category_id
    LEFT JOIN (
      SELECT
        product_id,
        AVG(stars) AS avg_rating,
        COUNT(*)::int AS rating_count
      FROM item_ratings
      GROUP BY product_id
    ) r ON r.product_id = p.id
    WHERE p.is_available = TRUE
    ORDER BY p.name ASC;
  `);

  const products: Product[] = prodRes.rows.map((r: any) => ({
    id: r.id,
    category_id: r.category_id,
    category: r.category,
    name: r.name,
    description: r.description || '',
    base_price: Number(r.base_price),
    unit_cost: parseNullableCost(r.unit_cost),
    image_url: r.image_url || '🍽️',
    is_available: r.is_available,
    avg_rating:
      r.avg_rating !== null && r.avg_rating !== undefined && Number(r.rating_count) > 0
        ? Number(r.avg_rating)
        : null,
    rating_count: Number(r.rating_count ?? 0),
    created_at: new Date(r.created_at).toISOString(),
    updated_at: new Date(r.updated_at).toISOString(),
  }));

  const categoryMap = new Map<string, CategoryWithProducts>();
  for (const c of catRes.rows) {
    categoryMap.set(c.id, {
      id: c.id,
      name: c.name,
      display_order: Number(c.display_order),
      is_active: c.is_active,
      created_at: new Date(c.created_at).toISOString(),
      products: [],
    });
  }

  for (const prod of products) {
    const cat = categoryMap.get(prod.category_id);
    if (cat) {
      cat.products.push(prod);
    }
  }

  return {
    categories: Array.from(categoryMap.values()),
    products,
  };
}

// ----------------------------------------------------------------------------
// 2. ATOMIC ORDER INGESTION (KIOSK FAST-CASUAL WITH IDEMPOTENCY)
// ----------------------------------------------------------------------------

export async function fetchFullOrderByIdempotencyKey(
  client: DbClient,
  idempotencyKey: string
): Promise<OrderSummary | null> {
  const orderRes = await client.query(
    `SELECT o.id, o.order_number, o.idempotency_key, o.customer_name, o.status,
            o.combo_discount, o.total_amount, o.served_at, o.rating_token,
            EXISTS (SELECT 1 FROM order_ratings r WHERE r.order_id = o.id) AS is_rated,
            o.created_at, o.updated_at
     FROM orders o
     WHERE o.idempotency_key = $1`,
    [idempotencyKey]
  );

  if (orderRes.rows.length === 0) return null;
  const o = orderRes.rows[0];

  const itemsRes = await client.query(
    `${ORDER_ITEMS_SELECT_SQL}
     WHERE oi.order_id = $1
     ORDER BY oi.created_at ASC, (oi.combo_parent_id IS NOT NULL) ASC, oi.id ASC`,
    [o.id]
  );

  return mapOrderRow(o, itemsRes.rows.map(mapOrderItemRow), {
    includePrivateRatingToken: true,
  });
}

interface ProcessedLineItem {
  product_id: string;
  product_name: string;
  category_id: string;
  quantity: number;
  unit_price: number;
  unit_cost_snapshot: number | null;
  subtotal: number;
  modifiers: OrderItemModifiers;
  notes: string | null;
  children: Array<{
    product_id: string;
    product_name: string;
    category_id: string;
    quantity: number;
    unit_price: number;
    unit_cost_snapshot: number | null;
    subtotal: number;
    modifiers: OrderItemModifiers;
    notes: string | null;
  }>;
}

export async function createOrderAtomic(params: CreateOrderParams): Promise<CreatedOrderResult> {
  const db = await getDb();

  // 1. Fast check if idempotency_key already exists
  const existingOrder = await fetchFullOrderByIdempotencyKey(db, params.idempotency_key);
  if (existingOrder) {
    return { order: existingOrder, replayed: true };
  }

  // 2. Validate items array
  if (!Array.isArray(params.items) || params.items.length === 0) {
    throw new Error('Order must contain at least one item');
  }

  // 3. Collect all parent + combo child product IDs for authoritative server-side pricing
  const productIdSet = new Set<string>();
  for (const item of params.items) {
    productIdSet.add(item.product_id);
    if (Array.isArray(item.combo_children)) {
      for (const child of item.combo_children) {
        if (child?.product_id) productIdSet.add(child.product_id);
      }
    }
  }

  const productsRes = await db.query(
    `SELECT id, category_id, name, base_price, unit_cost, is_available FROM products WHERE id = ANY($1::text[])`,
    [Array.from(productIdSet)]
  );
  const productMap = new Map(productsRes.rows.map((p) => [p.id, p]));

  let grossTotal = 0;
  let comboDiscount = 0;
  const processedItems: ProcessedLineItem[] = [];

  for (const item of params.items) {
    if (typeof item.quantity !== 'number' || item.quantity <= 0 || !Number.isInteger(item.quantity)) {
      throw new Error('Item quantity must be a positive integer');
    }

    const prod = productMap.get(item.product_id);
    if (!prod || !prod.is_available) {
      throw new Error(`Invalid or unavailable product_id: ${item.product_id}`);
    }

    const { modifiers, extrasUnitCost, resolvedExtras } = resolveModifiers(
      item.modifiers,
      String(prod.category_id)
    );
    const notes = normalizeNotes(item.notes);
    const unitPrice = Number((Number(prod.base_price) + extrasUnitCost).toFixed(2));
    const unitCostSnapshot = computeUnitCostSnapshot(prod.unit_cost, resolvedExtras);
    const subtotal = Number((unitPrice * item.quantity).toFixed(2));
    grossTotal = Number((grossTotal + subtotal).toFixed(2));

    const processedChildren: ProcessedLineItem['children'] = [];
    const comboChildren = Array.isArray(item.combo_children) ? item.combo_children : [];

    if (comboChildren.length > 0) {
      const resolvedChildRefs = comboChildren.map((child) => {
        const childProd = child?.product_id ? productMap.get(child.product_id) : undefined;
        if (!childProd) {
          return {
            id: String(child?.product_id ?? ''),
            category_id: '',
            is_available: false,
          };
        }
        return {
          id: String(childProd.id),
          category_id: String(childProd.category_id),
          is_available: Boolean(childProd.is_available),
        };
      });

      const comboValidation = validateComboChildren(
        String(prod.category_id),
        item.quantity,
        resolvedChildRefs,
        String(prod.id)
      );
      if (!comboValidation.valid) {
        throw new Error(comboValidation.error || 'Invalid Combo Criollo configuration');
      }

      for (const child of comboChildren) {
        const childProd = productMap.get(child.product_id)!;
        const childResolved = resolveModifiers(child.modifiers, String(childProd.category_id));
        const childNotes = normalizeNotes(child.notes);
        const childUnitPrice = Number((Number(childProd.base_price) + childResolved.extrasUnitCost).toFixed(2));
        const childUnitCostSnapshot = computeUnitCostSnapshot(
          childProd.unit_cost,
          childResolved.resolvedExtras
        );
        grossTotal = Number((grossTotal + childUnitPrice).toFixed(2));

        processedChildren.push({
          product_id: childProd.id,
          product_name: childProd.name,
          category_id: childProd.category_id,
          quantity: 1,
          unit_price: childUnitPrice,
          unit_cost_snapshot: childUnitCostSnapshot,
          subtotal: childUnitPrice,
          modifiers: childResolved.modifiers,
          notes: childNotes,
        });
      }

      comboDiscount = Number((comboDiscount + COMBO_DISCOUNT_CAD).toFixed(2));
    }

    processedItems.push({
      product_id: prod.id,
      product_name: prod.name,
      category_id: prod.category_id,
      quantity: item.quantity,
      unit_price: unitPrice,
      unit_cost_snapshot: unitCostSnapshot,
      subtotal,
      modifiers,
      notes,
      children: processedChildren,
    });
  }

  const orderTotal = Math.max(0, Number((grossTotal - comboDiscount).toFixed(2)));

  // 4. Atomic transaction insertion
  return await db.transaction(async (tx) => {
    const orderInsert = await tx.query(
      `INSERT INTO orders (idempotency_key, customer_name, status, combo_discount, total_amount, created_at, updated_at)
       VALUES ($1, $2, 'PENDING', $3, $4, NOW(), NOW())
       ON CONFLICT (idempotency_key) DO NOTHING
       RETURNING id, order_number, idempotency_key, customer_name, status, combo_discount, total_amount, served_at, rating_token, created_at, updated_at`,
      [params.idempotency_key, params.customer_name || null, comboDiscount, orderTotal]
    );

    if (orderInsert.rows.length === 0) {
      const replayed = await fetchFullOrderByIdempotencyKey(tx, params.idempotency_key);
      if (!replayed) throw new Error('Concurrent order creation collision resolution failed');
      return { order: replayed, replayed: true };
    }

    const orderRow = orderInsert.rows[0];
    const orderId = orderRow.id;
    const insertedItems: OrderItemDetail[] = [];

    for (const pItem of processedItems) {
      const parentInsert = await tx.query(
        `INSERT INTO order_items (order_id, product_id, quantity, unit_price, unit_cost_snapshot, subtotal, modifiers, notes, combo_parent_id, status, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, NULL, 'PENDING', clock_timestamp())
         RETURNING id`,
        [
          orderId,
          pItem.product_id,
          pItem.quantity,
          pItem.unit_price,
          pItem.unit_cost_snapshot,
          pItem.subtotal,
          JSON.stringify(pItem.modifiers),
          pItem.notes,
        ]
      );

      const parentId = parentInsert.rows[0].id as string;
      insertedItems.push({
        id: parentId,
        product_id: pItem.product_id,
        product_name: pItem.product_name,
        category_id: pItem.category_id,
        quantity: pItem.quantity,
        unit_price: pItem.unit_price,
        unit_cost_snapshot: pItem.unit_cost_snapshot,
        subtotal: pItem.subtotal,
        status: 'PENDING',
        modifiers: pItem.modifiers,
        notes: pItem.notes,
        combo_parent_id: null,
      });

      for (const child of pItem.children) {
        const childInsert = await tx.query(
          `INSERT INTO order_items (order_id, product_id, quantity, unit_price, unit_cost_snapshot, subtotal, modifiers, notes, combo_parent_id, status, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, 'PENDING', clock_timestamp())
           RETURNING id`,
          [
            orderId,
            child.product_id,
            child.quantity,
            child.unit_price,
            child.unit_cost_snapshot,
            child.subtotal,
            JSON.stringify(child.modifiers),
            child.notes,
            parentId,
          ]
        );

        insertedItems.push({
          id: childInsert.rows[0].id,
          product_id: child.product_id,
          product_name: child.product_name,
          category_id: child.category_id,
          quantity: child.quantity,
          unit_price: child.unit_price,
          unit_cost_snapshot: child.unit_cost_snapshot,
          subtotal: child.subtotal,
          status: 'PENDING',
          modifiers: child.modifiers,
          notes: child.notes,
          combo_parent_id: parentId,
        });
      }
    }

    return {
      order: mapOrderRow(
        { ...orderRow, is_rated: false },
        insertedItems,
        { includePrivateRatingToken: true }
      ),
      replayed: false,
    };
  });
}

// ----------------------------------------------------------------------------
// 3. KITCHEN KDS QUERIES & STATUS TRANSITIONS
// ----------------------------------------------------------------------------

export async function getKitchenOrders(): Promise<OrderSummary[]> {
  const db = await getDb();

  const ordersRes = await db.query(`
    SELECT id, order_number, idempotency_key, customer_name, status, combo_discount, total_amount, served_at, created_at, updated_at
    FROM orders
    WHERE status IN ('PENDING', 'IN_PREP', 'READY')
    ORDER BY created_at ASC;
  `);

  if (ordersRes.rows.length === 0) return [];

  const orderIds = ordersRes.rows.map((o) => o.id);
  const itemsRes = await db.query(
    `${ORDER_ITEMS_SELECT_SQL}
     WHERE oi.order_id = ANY($1::text[])
     ORDER BY oi.created_at ASC, (oi.combo_parent_id IS NOT NULL) ASC, oi.id ASC`,
    [orderIds]
  );

  const itemsByOrder = new Map<string, OrderItemDetail[]>();
  for (const row of itemsRes.rows) {
    if (!itemsByOrder.has(row.order_id)) itemsByOrder.set(row.order_id, []);
    itemsByOrder.get(row.order_id)!.push(mapOrderItemRow(row));
  }

  return ordersRes.rows.map((o: any) => mapOrderRow(o, itemsByOrder.get(o.id) || []));
}

export async function getOrderHistory(limit = 30): Promise<OrderSummary[]> {
  const db = await getDb();
  const safeLimit = Math.min(100, Math.max(1, Math.trunc(Number(limit) || 30)));

  const ordersRes = await db.query(
    `SELECT o.id, o.order_number, o.idempotency_key, o.customer_name, o.status,
            o.combo_discount, o.total_amount, o.served_at, o.rating_token,
            EXISTS (SELECT 1 FROM order_ratings r WHERE r.order_id = o.id) AS is_rated,
            o.created_at, o.updated_at
     FROM orders o
     WHERE o.status IN ('SERVED', 'CANCELLED')
     ORDER BY o.updated_at DESC
     LIMIT $1`,
    [safeLimit]
  );

  if (ordersRes.rows.length === 0) return [];

  const orderIds = ordersRes.rows.map((o) => o.id);
  const itemsRes = await db.query(
    `${ORDER_ITEMS_SELECT_SQL}
     WHERE oi.order_id = ANY($1::text[])
     ORDER BY oi.created_at ASC, (oi.combo_parent_id IS NOT NULL) ASC, oi.id ASC`,
    [orderIds]
  );

  const itemsByOrder = new Map<string, OrderItemDetail[]>();
  for (const row of itemsRes.rows) {
    if (!itemsByOrder.has(row.order_id)) itemsByOrder.set(row.order_id, []);
    itemsByOrder.get(row.order_id)!.push(mapOrderItemRow(row));
  }

  return ordersRes.rows.map((o: any) =>
    mapOrderRow(o, itemsByOrder.get(o.id) || [], { includePrivateRatingToken: true })
  );
}

export async function updateOrderStatus(
  orderId: string,
  newStatus: OrderStatus
): Promise<{ order: OrderSummary; oldStatus: OrderStatus }> {
  const db = await getDb();

  const orderRes = await db.query(`SELECT id, status FROM orders WHERE id = $1`, [orderId]);
  if (orderRes.rows.length === 0) {
    throw new Error('Order not found');
  }

  const currentOrder = orderRes.rows[0];
  const oldStatus: OrderStatus = currentOrder.status;

  if (oldStatus === newStatus) {
    const full = await fetchFullOrderById(orderId);
    return { order: full, oldStatus };
  }

  const allowed = VALID_ORDER_TRANSITIONS[oldStatus] || [];
  if (!allowed.includes(newStatus)) {
    throw new Error(`Invalid status transition from '${oldStatus}' to '${newStatus}'`);
  }

  await db.transaction(async (tx) => {
    if (newStatus === 'SERVED') {
      await tx.query(
        `UPDATE orders SET status = $1, served_at = COALESCE(served_at, NOW()), updated_at = NOW() WHERE id = $2`,
        [newStatus, orderId]
      );
    } else {
      await tx.query(
        `UPDATE orders SET status = $1, updated_at = NOW() WHERE id = $2`,
        [newStatus, orderId]
      );
    }
    await tx.query(
      `UPDATE order_items SET status = $1 WHERE order_id = $2`,
      [newStatus, orderId]
    );
  });

  const updatedOrder = await fetchFullOrderById(orderId);
  return { order: updatedOrder, oldStatus };
}

export async function fetchFullOrderById(orderId: string): Promise<OrderSummary> {
  const db = await getDb();
  const orderRes = await db.query(
    `SELECT id, order_number, idempotency_key, customer_name, status, combo_discount, total_amount, served_at, created_at, updated_at
     FROM orders WHERE id = $1`,
    [orderId]
  );

  if (orderRes.rows.length === 0) throw new Error('Order not found');
  const o = orderRes.rows[0];

  const itemsRes = await db.query(
    `${ORDER_ITEMS_SELECT_SQL}
     WHERE oi.order_id = $1
     ORDER BY oi.created_at ASC, (oi.combo_parent_id IS NOT NULL) ASC, oi.id ASC`,
    [o.id]
  );

  return mapOrderRow(o, itemsRes.rows.map(mapOrderItemRow));
}

// ----------------------------------------------------------------------------
// 4. ADMIN OPERATIONS (CATALOG 86/PRICING & DAILY METRICS)
// ----------------------------------------------------------------------------

export async function getAllProductsForAdmin(): Promise<{
  categories: CategoryWithProducts[];
  products: Product[];
}> {
  const db = await getDb();

  const catRes = await db.query(`
    SELECT id, name, display_order, is_active, created_at
    FROM categories
    ORDER BY display_order ASC, name ASC;
  `);

  const prodRes = await db.query(`
    SELECT
      p.id,
      p.category_id,
      c.name as category,
      p.name,
      p.description,
      p.base_price,
      p.unit_cost,
      p.image_url,
      p.is_available,
      p.created_at,
      p.updated_at
    FROM products p
    JOIN categories c ON c.id = p.category_id
    ORDER BY c.display_order ASC, p.name ASC;
  `);

  const products: Product[] = prodRes.rows.map((r: any) => ({
    id: r.id,
    category_id: r.category_id,
    category: r.category,
    name: r.name,
    description: r.description || '',
    base_price: Number(r.base_price),
    unit_cost: parseNullableCost(r.unit_cost),
    image_url: r.image_url || '🍽️',
    is_available: Boolean(r.is_available),
    created_at: new Date(r.created_at).toISOString(),
    updated_at: new Date(r.updated_at).toISOString(),
  }));

  const categoryMap = new Map<string, CategoryWithProducts>();
  for (const c of catRes.rows) {
    categoryMap.set(c.id, {
      id: c.id,
      name: c.name,
      display_order: Number(c.display_order),
      is_active: Boolean(c.is_active),
      created_at: new Date(c.created_at).toISOString(),
      products: [],
    });
  }

  for (const prod of products) {
    const cat = categoryMap.get(prod.category_id);
    if (cat) {
      cat.products.push(prod);
    }
  }

  return {
    categories: Array.from(categoryMap.values()),
    products,
  };
}

export async function updateProductAdmin(
  id: string,
  patch: AdminProductPatch
): Promise<Product | null> {
  const db = await getDb();

  const setClauses: string[] = [];
  const params: any[] = [];

  if (typeof patch.is_available === 'boolean') {
    params.push(patch.is_available);
    setClauses.push(`is_available = $${params.length}`);
  }

  if (typeof patch.base_price === 'number') {
    params.push(Number(patch.base_price.toFixed(2)));
    setClauses.push(`base_price = $${params.length}`);
  }

  if (setClauses.length === 0) {
    throw new Error('At least one of is_available or base_price must be provided');
  }

  setClauses.push('updated_at = NOW()');
  params.push(id);

  const updateRes = await db.query(
    `UPDATE products
     SET ${setClauses.join(', ')}
     WHERE id = $${params.length}
     RETURNING id`,
    params
  );

  if (updateRes.rows.length === 0) {
    return null;
  }

  const prodRes = await db.query(
    `SELECT
       p.id,
       p.category_id,
       c.name as category,
       p.name,
       p.description,
       p.base_price,
       p.image_url,
       p.is_available,
       p.created_at,
       p.updated_at
     FROM products p
     JOIN categories c ON c.id = p.category_id
     WHERE p.id = $1`,
    [id]
  );

  if (prodRes.rows.length === 0) return null;
  const r = prodRes.rows[0];
  return {
    id: r.id,
    category_id: r.category_id,
    category: r.category,
    name: r.name,
    description: r.description || '',
    base_price: Number(r.base_price),
    unit_cost: parseNullableCost(r.unit_cost),
    image_url: r.image_url || '🍽️',
    is_available: Boolean(r.is_available),
    created_at: new Date(r.created_at).toISOString(),
    updated_at: new Date(r.updated_at).toISOString(),
  };
}

export async function getAdminDailyMetrics(
  startUtc: string,
  endUtc: string
): Promise<AdminDailyMetrics> {
  const db = await getDb();

  // Query 1: Orders-only aggregation (no JOIN with order_items to avoid multiplying total_amount / combo_discount)
  const ordersAggRes = await db.query<RawOrdersAggregateRow>(
    `SELECT
       COALESCE(SUM(CASE WHEN status = 'SERVED' THEN total_amount ELSE 0 END), 0) AS served_sales_cad,
       COALESCE(SUM(CASE WHEN status IN ('PENDING', 'IN_PREP', 'READY') THEN total_amount ELSE 0 END), 0) AS active_sales_cad,
       COALESCE(SUM(CASE WHEN status <> 'CANCELLED' THEN combo_discount ELSE 0 END), 0) AS combo_discounts_cad,
       COUNT(*) FILTER (WHERE status IN ('PENDING', 'IN_PREP', 'READY')) AS active_count,
       COUNT(*) FILTER (WHERE status = 'SERVED') AS served_count,
       COUNT(*) FILTER (WHERE status = 'CANCELLED') AS cancelled_count,
       AVG(
         CASE
           WHEN status = 'SERVED' AND COALESCE(served_at, updated_at) >= created_at
           THEN EXTRACT(EPOCH FROM (COALESCE(served_at, updated_at) - created_at)) / 60.0
           ELSE NULL
         END
       ) AS avg_prep_minutes
     FROM orders
     WHERE created_at >= $1::timestamptz
       AND created_at < $2::timestamptz`,
    [startUtc, endUtc]
  );

  // Query 2: Separate Top 5 products aggregation over order_items JOIN orders (excluding CANCELLED)
  const topProductsRes = await db.query<RawTopProductRow>(
    `SELECT
       oi.product_id,
       p.name AS product_name,
       p.category_id,
       COALESCE(SUM(oi.quantity), 0) AS units_sold,
       COALESCE(SUM(oi.subtotal), 0) AS revenue_cad
     FROM order_items oi
     JOIN orders o ON o.id = oi.order_id
     JOIN products p ON p.id = oi.product_id
     WHERE o.created_at >= $1::timestamptz
       AND o.created_at < $2::timestamptz
       AND o.status <> 'CANCELLED'
     GROUP BY oi.product_id, p.name, p.category_id
     ORDER BY units_sold DESC, revenue_cad DESC, p.name ASC
     LIMIT 5`,
    [startUtc, endUtc]
  );

  // Query 3: Order ratings aggregate (no JOIN with item_ratings to avoid double counting)
  const orderRatingsAggRes = await db.query<{
    avg_order_stars: string | number | null;
    response_count: string | number | null;
  }>(
    `SELECT
       AVG(r.stars) AS avg_order_stars,
       COUNT(*)::int AS response_count
     FROM order_ratings r
     JOIN orders o ON o.id = r.order_id
     WHERE o.created_at >= $1::timestamptz
       AND o.created_at < $2::timestamptz
       AND o.status = 'SERVED'`,
    [startUtc, endUtc]
  );

  // Query 4: Item ratings aggregated by product
  const productRatingsRes = await db.query<{
    product_id: string;
    product_name: string;
    category_id: string;
    avg_rating: string | number;
    rating_count: string | number;
  }>(
    `SELECT
       ir.product_id,
       p.name AS product_name,
       p.category_id,
       AVG(ir.stars) AS avg_rating,
       COUNT(*)::int AS rating_count
     FROM item_ratings ir
     JOIN orders o ON o.id = ir.order_id
     JOIN products p ON p.id = ir.product_id
     WHERE o.created_at >= $1::timestamptz
       AND o.created_at < $2::timestamptz
     GROUP BY ir.product_id, p.name, p.category_id`,
    [startUtc, endUtc]
  );

  // Query 5: Recent item & order feedback comments/tags
  const recentItemFeedbackRes = await db.query(
    `SELECT
       ir.order_id,
       o.order_number,
       ir.product_id,
       p.name AS product_name,
       ir.stars,
       ir.tags,
       ir.comment,
       ir.created_at
     FROM item_ratings ir
     JOIN orders o ON o.id = ir.order_id
     JOIN products p ON p.id = ir.product_id
     WHERE o.created_at >= $1::timestamptz
       AND o.created_at < $2::timestamptz
     ORDER BY ir.created_at DESC
     LIMIT 12`,
    [startUtc, endUtc]
  );

  const metrics = normalizeAdminDailyMetrics(ordersAggRes.rows[0], topProductsRes.rows);
  metrics.ratings = buildRatingsSummary({
    avgOrderStars: orderRatingsAggRes.rows[0]?.avg_order_stars,
    responseCount: orderRatingsAggRes.rows[0]?.response_count,
    servedOrdersCount: metrics.orders.served,
    productRows: productRatingsRes.rows,
    recentFeedback: recentItemFeedbackRes.rows.map((row: any) => ({
      order_id: String(row.order_id),
      order_number: Number(row.order_number),
      product_id: row.product_id ? String(row.product_id) : null,
      product_name: row.product_name ? String(row.product_name) : null,
      stars: Number(row.stars),
      tags: Array.isArray(row.tags) ? row.tags.map(String) : [],
      comment: row.comment ? String(row.comment) : null,
      created_at: new Date(row.created_at).toISOString(),
    })),
  });

  return metrics;
}

// ----------------------------------------------------------------------------
// 5. POST-DELIVERY RATINGS (/rate/[token])
// ----------------------------------------------------------------------------

export async function getOrderForRating(token: string): Promise<RatingOrderDetailsDTO | null> {
  if (!isValidRatingToken(token)) {
    return null;
  }
  const cleanToken = token.trim();
  const db = await getDb();

  const orderRes = await db.query(
    `SELECT o.id,
            o.order_number,
            o.customer_name,
            o.status,
            EXISTS (SELECT 1 FROM order_ratings r WHERE r.order_id = o.id) AS already_rated
     FROM orders o
     WHERE o.rating_token = $1::uuid`,
    [cleanToken]
  );

  if (orderRes.rows.length === 0) {
    return null;
  }

  const orderRow = orderRes.rows[0];
  const itemsRes = await db.query(
    `SELECT oi.id AS order_item_id,
            oi.product_id,
            p.name AS product_name,
            oi.quantity,
            oi.combo_parent_id
     FROM order_items oi
     JOIN products p ON p.id = oi.product_id
     WHERE oi.order_id = $1
     ORDER BY oi.created_at ASC, (oi.combo_parent_id IS NOT NULL) ASC, oi.id ASC`,
    [orderRow.id]
  );

  return {
    orderId: String(orderRow.id),
    orderNumber: Number(orderRow.order_number),
    customerName: orderRow.customer_name || null,
    status: String(orderRow.status),
    alreadyRated: Boolean(orderRow.already_rated),
    items: itemsRes.rows.map((row: any) => ({
      orderItemId: String(row.order_item_id),
      productId: String(row.product_id),
      productName: String(row.product_name),
      quantity: Number(row.quantity),
      isComboChild: Boolean(row.combo_parent_id),
    })),
  };
}

export async function submitOrderRating(
  token: string,
  payload: ValidatedRatingPayload
): Promise<{
  orderId: string;
  orderNumber: number;
  stars: number;
  submittedAt: string;
}> {
  if (!isValidRatingToken(token)) {
    throw new RatingServiceError('NOT_FOUND', 'Enlace de calificación no encontrado', 404);
  }
  const cleanToken = token.trim();
  const db = await getDb();

  return await db.transaction(async (tx) => {
    const orderRes = await tx.query(
      `SELECT o.id,
              o.order_number,
              o.status,
              EXISTS (SELECT 1 FROM order_ratings r WHERE r.order_id = o.id) AS already_rated
       FROM orders o
       WHERE o.rating_token = $1::uuid
       FOR UPDATE`,
      [cleanToken]
    );

    if (orderRes.rows.length === 0) {
      throw new RatingServiceError('NOT_FOUND', 'Enlace de calificación no encontrado', 404);
    }

    const orderRow = orderRes.rows[0];
    const eligibilityError = checkRatingSubmissionEligibility({
      status: String(orderRow.status),
      alreadyRated: Boolean(orderRow.already_rated),
    });
    if (eligibilityError) {
      throw eligibilityError;
    }

    const orderId = String(orderRow.id);
    const orderNumber = Number(orderRow.order_number);

    // Fetch authoritative order items for ownership validation (never trust client product_id)
    const itemsRes = await tx.query(
      `SELECT id, product_id FROM order_items WHERE order_id = $1`,
      [orderId]
    );
    const productByOrderItemId = new Map<string, string>(
      itemsRes.rows.map((r: any) => [String(r.id), String(r.product_id)])
    );

    for (const itemRating of payload.items) {
      if (!productByOrderItemId.has(itemRating.orderItemId)) {
        throw new RatingServiceError(
          'INVALID_ITEM',
          `El ítem ${itemRating.orderItemId} no pertenece a esta orden`,
          400
        );
      }
    }

    // Insert order rating with atomic duplicate guard
    const orderRatingInsert = await tx.query(
      `INSERT INTO order_ratings (order_id, stars, comment, created_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (order_id) DO NOTHING
       RETURNING created_at`,
      [orderId, payload.orderStars, payload.orderComment]
    );

    if (orderRatingInsert.rows.length === 0) {
      throw new RatingServiceError('ALREADY_RATED', 'Este pedido ya fue calificado', 409);
    }

    for (const itemRating of payload.items) {
      const productId = productByOrderItemId.get(itemRating.orderItemId)!;
      await tx.query(
        `INSERT INTO item_ratings (order_id, order_item_id, product_id, stars, tags, comment, created_at)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6, NOW())`,
        [
          orderId,
          itemRating.orderItemId,
          productId,
          itemRating.stars,
          JSON.stringify(itemRating.tags),
          itemRating.comment,
        ]
      );
    }

    return {
      orderId,
      orderNumber,
      stars: payload.orderStars,
      submittedAt: new Date(orderRatingInsert.rows[0].created_at).toISOString(),
    };
  });
}

// ----------------------------------------------------------------------------
// 6. FINANCE & PROFITABILITY (/finance)
// ----------------------------------------------------------------------------

export interface FinanceReportParams {
  from: string;
  to: string;
  tz: string;
  startUtc: string;
  endUtc: string;
  prevFrom: string;
  prevTo: string;
  prevStartUtc: string;
  prevEndUtc: string;
  includeActive: boolean;
  category: string; // 'ALL' or category_id
}

export interface FinanceSummary {
  grossSales: number;
  comboDiscounts: number;
  netRevenue: number;
  revenueWithCost: number;
  cogs: number | null;
  grossProfit: number | null;
  grossMarginPct: number | null;
  costCoverage: {
    costedProducts: number;
    totalProducts: number;
    percentage: number;
  };
  hasPendingCostLines: boolean;
  totalExpenses: number;
  netProfit: number | null;
  ordersCount: number;
  avgTicket: number;
}

export interface FinanceReportDTO {
  range: {
    from: string;
    to: string;
    tz: string;
    startUtc: string;
    endUtc: string;
    prevFrom: string;
    prevTo: string;
  };
  includeActive: boolean;
  category: string;
  comparisonPrevPeriod: {
    grossSalesDeltaPct: number | null;
    netRevenueDeltaPct: number | null;
    grossProfitDeltaPct: number | null;
    ordersCountDeltaPct: number | null;
    avgTicketDeltaPct: number | null;
    prevNetRevenue: number;
    prevGrossProfit: number | null;
    prevOrdersCount: number;
    prevAvgTicket: number;
  };
  summary: FinanceSummary;
  byProduct: MenuMatrixResult['items'];
  matrixMeta: {
    medianVolume: number;
    medianUnitMarginCad: number;
    counts: MenuMatrixResult['counts'];
  };
  byCategory: Array<{
    category_id: string;
    category_name: string;
    units_total: number;
    revenue_cad: number;
    cogs_cad: number | null;
    gross_profit_cad: number | null;
    gross_margin_pct: number | null;
  }>;
  byExtra: Array<{
    extra_id: string;
    extra_name: string;
    units_sold: number;
    revenue_cad: number;
  }>;
  combosSummary: {
    comboOrdersCount: number;
    soloOrdersCount: number;
    comboRevenueCad: number;
    soloRevenueCad: number;
    comboDiscountsCad: number;
    avgTicketComboCad: number;
    avgTicketSoloCad: number;
  };
  hourly: Array<{
    hour: number;
    ordersCount: number;
    revenueCad: number;
  }>;
  ratingsJoined: {
    productsWithRatings: number;
  };
}

function round2Fin(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function round1Fin(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 10) / 10;
}

export async function getFinanceReport(params: FinanceReportParams): Promise<FinanceReportDTO> {
  const db = await getDb();
  const allowedStatuses = params.includeActive
    ? ['SERVED', 'PENDING', 'IN_PREP', 'READY']
    : ['SERVED'];
  const filterByCategory = params.category && params.category !== 'ALL';

  // Query 1: Orders aggregate for current period (never joins order_items -> zero double-counting)
  const ordersCurrRes = await db.query(
    `SELECT
       COALESCE(SUM(total_amount), 0) AS net_revenue,
       COALESCE(SUM(combo_discount), 0) AS combo_discounts,
       COUNT(*)::int AS orders_count
     FROM orders
     WHERE created_at >= $1::timestamptz
       AND created_at < $2::timestamptz
       AND status = ANY($3::text[])`,
    [params.startUtc, params.endUtc, allowedStatuses]
  );

  // Query 2: Orders aggregate for previous period
  const ordersPrevRes = await db.query(
    `SELECT
       COALESCE(SUM(total_amount), 0) AS net_revenue,
       COALESCE(SUM(combo_discount), 0) AS combo_discounts,
       COUNT(*)::int AS orders_count
     FROM orders
     WHERE created_at >= $1::timestamptz
       AND created_at < $2::timestamptz
       AND status = ANY($3::text[])`,
    [params.prevStartUtc, params.prevEndUtc, allowedStatuses]
  );

  // Query 3: Line-item profitability by product (current period, excludes CANCELLED)
  const itemParams: any[] = [params.startUtc, params.endUtc, allowedStatuses];
  const categoryClause = filterByCategory ? `AND p.category_id = $4` : '';
  if (filterByCategory) itemParams.push(params.category);

  const byProductRes = await db.query(
    `WITH combo_parents AS (
       SELECT DISTINCT combo_parent_id AS parent_id
       FROM order_items
       WHERE combo_parent_id IS NOT NULL
     )
     SELECT
       oi.product_id,
       p.name AS product_name,
       p.category_id,
       c.name AS category_name,
       p.base_price AS current_base_price,
       p.unit_cost AS current_unit_cost,
       COALESCE(SUM(oi.quantity), 0)::int AS units_total,
       COALESCE(SUM(CASE WHEN oi.combo_parent_id IS NULL AND cp.parent_id IS NULL THEN oi.quantity ELSE 0 END), 0)::int AS units_solo,
       COALESCE(SUM(CASE WHEN oi.combo_parent_id IS NOT NULL OR cp.parent_id IS NOT NULL THEN oi.quantity ELSE 0 END), 0)::int AS units_combo,
       COALESCE(SUM(oi.subtotal), 0) AS revenue_cad,
       COALESCE(SUM(CASE WHEN oi.unit_cost_snapshot IS NOT NULL THEN oi.subtotal ELSE 0 END), 0) AS revenue_with_cost_cad,
       SUM(CASE WHEN oi.unit_cost_snapshot IS NOT NULL THEN oi.unit_cost_snapshot * oi.quantity ELSE NULL END) AS cogs_cad,
       COALESCE(SUM(CASE WHEN oi.unit_cost_snapshot IS NOT NULL THEN oi.quantity ELSE 0 END), 0)::int AS units_with_cost,
       COALESCE(SUM(CASE WHEN oi.unit_cost_snapshot IS NULL THEN oi.quantity ELSE 0 END), 0)::int AS units_pending_cost
     FROM order_items oi
     JOIN orders o ON o.id = oi.order_id
     JOIN products p ON p.id = oi.product_id
     JOIN categories c ON c.id = p.category_id
     LEFT JOIN combo_parents cp ON cp.parent_id = oi.id
     WHERE o.created_at >= $1::timestamptz
       AND o.created_at < $2::timestamptz
       AND o.status = ANY($3::text[])
       ${categoryClause}
     GROUP BY oi.product_id, p.name, p.category_id, c.name, p.base_price, p.unit_cost`,
    itemParams
  );

  // Query 3B: Order-level prorated combo_discount subtraction on costed lines (current period)
  // Ensures for 100% costed orders: revenueWithCost === netRevenue and grossProfit === netRevenue - cogs.
  const currCostedNetRes = await db.query(
    `WITH order_totals AS (
       SELECT
         o.id AS order_id,
         o.combo_discount,
         COALESCE(SUM(oi.subtotal), 0) AS order_gross_subtotal
       FROM orders o
       JOIN order_items oi ON oi.order_id = o.id
       WHERE o.created_at >= $1::timestamptz
         AND o.created_at < $2::timestamptz
         AND o.status = ANY($3::text[])
       GROUP BY o.id, o.combo_discount
     )
     SELECT
       COALESCE(SUM(
         CASE
           WHEN oi.unit_cost_snapshot IS NOT NULL THEN
             oi.subtotal - CASE
               WHEN ot.order_gross_subtotal > 0
               THEN ot.combo_discount * (oi.subtotal / ot.order_gross_subtotal)
               ELSE 0
             END
           ELSE 0
         END
       ), 0) AS revenue_with_cost,
       SUM(
         CASE WHEN oi.unit_cost_snapshot IS NOT NULL THEN oi.unit_cost_snapshot * oi.quantity ELSE NULL END
       ) AS cogs,
       COALESCE(SUM(
         CASE WHEN oi.unit_cost_snapshot IS NOT NULL THEN oi.quantity ELSE 0 END
       ), 0)::int AS units_with_cost
     FROM order_items oi
     JOIN order_totals ot ON ot.order_id = oi.order_id
     JOIN products p ON p.id = oi.product_id
     WHERE 1=1 ${categoryClause}`,
    itemParams
  );

  // Query 4: Previous period costed net revenue & COGS aggregate (same prorated combo_discount formula)
  const prevCogsRes = await db.query(
    `WITH order_totals AS (
       SELECT
         o.id AS order_id,
         o.combo_discount,
         COALESCE(SUM(oi.subtotal), 0) AS order_gross_subtotal
       FROM orders o
       JOIN order_items oi ON oi.order_id = o.id
       WHERE o.created_at >= $1::timestamptz
         AND o.created_at < $2::timestamptz
         AND o.status = ANY($3::text[])
       GROUP BY o.id, o.combo_discount
     )
     SELECT
       COALESCE(SUM(
         CASE
           WHEN oi.unit_cost_snapshot IS NOT NULL THEN
             oi.subtotal - CASE
               WHEN ot.order_gross_subtotal > 0
               THEN ot.combo_discount * (oi.subtotal / ot.order_gross_subtotal)
               ELSE 0
             END
           ELSE 0
         END
       ), 0) AS revenue_with_cost,
       SUM(
         CASE WHEN oi.unit_cost_snapshot IS NOT NULL THEN oi.unit_cost_snapshot * oi.quantity ELSE NULL END
       ) AS cogs,
       COALESCE(SUM(
         CASE WHEN oi.unit_cost_snapshot IS NOT NULL THEN oi.quantity ELSE 0 END
       ), 0)::int AS units_with_cost
     FROM order_items oi
     JOIN order_totals ot ON ot.order_id = oi.order_id`,
    [params.prevStartUtc, params.prevEndUtc, allowedStatuses]
  );

  // Query 5: Expenses in [from, to]
  const expensesRes = await db.query(
    `SELECT COALESCE(SUM(amount), 0) AS total_expenses
     FROM expenses
     WHERE expense_date >= $1::date
       AND expense_date <= $2::date`,
    [params.from, params.to]
  );

  // Query 6: Product ratings aggregate (all-time verified votes for BCG x ★)
  const ratingsRes = await db.query(
    `SELECT product_id, AVG(stars) AS avg_rating, COUNT(*)::int AS rating_count
     FROM item_ratings
     GROUP BY product_id`
  );
  const ratingsByProduct = new Map<string, { avg: number; count: number }>();
  for (const r of ratingsRes.rows) {
    ratingsByProduct.set(String(r.product_id), {
      avg: round2Fin(Number(r.avg_rating) || 0),
      count: Math.max(0, Math.trunc(Number(r.rating_count) || 0)),
    });
  }

  // Query 7: Paid extras breakdown
  const extrasRes = await db.query(
    `SELECT
       extra->>'id' AS extra_id,
       extra->>'name' AS extra_name,
       COALESCE(SUM(oi.quantity), 0)::int AS units_sold,
       COALESCE(SUM(COALESCE((extra->>'price')::numeric, 0) * oi.quantity), 0) AS revenue_cad
     FROM order_items oi
     JOIN orders o ON o.id = oi.order_id
     CROSS JOIN LATERAL jsonb_array_elements(COALESCE(oi.modifiers->'extras', '[]'::jsonb)) AS extra
     WHERE o.created_at >= $1::timestamptz
       AND o.created_at < $2::timestamptz
       AND o.status = ANY($3::text[])
     GROUP BY extra->>'id', extra->>'name'
     ORDER BY revenue_cad DESC, units_sold DESC`,
    [params.startUtc, params.endUtc, allowedStatuses]
  );

  // Query 8: Combo vs Solo orders summary (orders-only -> zero duplication)
  const combosOrdersRes = await db.query(
    `SELECT
       COUNT(*) FILTER (WHERE combo_discount > 0)::int AS combo_orders_count,
       COUNT(*) FILTER (WHERE combo_discount = 0)::int AS solo_orders_count,
       COALESCE(SUM(CASE WHEN combo_discount > 0 THEN total_amount ELSE 0 END), 0) AS combo_revenue_cad,
       COALESCE(SUM(CASE WHEN combo_discount = 0 THEN total_amount ELSE 0 END), 0) AS solo_revenue_cad,
       COALESCE(SUM(combo_discount), 0) AS combo_discounts_cad
     FROM orders
     WHERE created_at >= $1::timestamptz
       AND created_at < $2::timestamptz
       AND status = ANY($3::text[])`,
    [params.startUtc, params.endUtc, allowedStatuses]
  );

  // Query 9: Hourly curve in target timezone (0..23)
  const hourlyRes = await db.query(
    `SELECT
       EXTRACT(HOUR FROM (created_at AT TIME ZONE $4))::int AS hour,
       COUNT(*)::int AS orders_count,
       COALESCE(SUM(total_amount), 0) AS revenue_cad
     FROM orders
     WHERE created_at >= $1::timestamptz
       AND created_at < $2::timestamptz
       AND status = ANY($3::text[])
     GROUP BY hour
     ORDER BY hour ASC`,
    [params.startUtc, params.endUtc, allowedStatuses, params.tz]
  );

  // Query 10: Cost coverage across full catalog
  const coverageRes = await db.query(
    `SELECT
       COUNT(*)::int AS total_products,
       COUNT(*) FILTER (WHERE unit_cost IS NOT NULL)::int AS costed_products
     FROM products`
  );

  const currOrd = ordersCurrRes.rows[0] || {};
  const prevOrd = ordersPrevRes.rows[0] || {};

  const netRevenue = round2Fin(Number(currOrd.net_revenue ?? 0));
  const comboDiscounts = round2Fin(Number(currOrd.combo_discounts ?? 0));
  const grossSales = round2Fin(netRevenue + comboDiscounts);
  const ordersCount = Math.max(0, Math.trunc(Number(currOrd.orders_count ?? 0)));
  const avgTicket = ordersCount > 0 ? round2Fin(netRevenue / ordersCount) : 0;

  const prevNetRevenue = round2Fin(Number(prevOrd.net_revenue ?? 0));
  const prevComboDiscounts = round2Fin(Number(prevOrd.combo_discounts ?? 0));
  const prevGrossSales = round2Fin(prevNetRevenue + prevComboDiscounts);
  const prevOrdersCount = Math.max(0, Math.trunc(Number(prevOrd.orders_count ?? 0)));
  const prevAvgTicket = prevOrdersCount > 0 ? round2Fin(prevNetRevenue / prevOrdersCount) : 0;

  let totalRevenueWithCost = 0;
  let totalCogsKnown = 0;
  let hasCostedLines = false;
  let hasPendingCostLines = false;

  const categoryAgg = new Map<
    string,
    {
      category_id: string;
      category_name: string;
      units_total: number;
      revenue_cad: number;
      revenue_with_cost_cad: number;
      cogs_cad: number;
      has_cost: boolean;
    }
  >();

  const productItems: ProductProfitItem[] = byProductRes.rows.map((row: any) => {
    const unitsTotal = Math.max(0, Math.trunc(Number(row.units_total ?? 0)));
    const unitsSolo = Math.max(0, Math.trunc(Number(row.units_solo ?? 0)));
    const unitsCombo = Math.max(0, Math.trunc(Number(row.units_combo ?? 0)));
    const revCad = round2Fin(Number(row.revenue_cad ?? 0));
    const revWithCost = round2Fin(Number(row.revenue_with_cost_cad ?? 0));
    const unitsWithCost = Math.max(0, Math.trunc(Number(row.units_with_cost ?? 0)));
    const unitsPendingCost = Math.max(0, Math.trunc(Number(row.units_pending_cost ?? 0)));
    const cogsCad =
      unitsWithCost > 0 && row.cogs_cad !== null && row.cogs_cad !== undefined
        ? round2Fin(Number(row.cogs_cad))
        : null;

    if (unitsPendingCost > 0) hasPendingCostLines = true;
    if (cogsCad !== null && unitsWithCost > 0) {
      hasCostedLines = true;
      totalRevenueWithCost += revWithCost;
      totalCogsKnown += cogsCad;
    }

    const grossProfit = cogsCad !== null ? round2Fin(revWithCost - cogsCad) : null;
    const grossMarginPct =
      grossProfit !== null && revWithCost > 0
        ? round1Fin((grossProfit / revWithCost) * 100)
        : null;
    const unitMarginCad =
      grossProfit !== null && unitsWithCost > 0 ? round2Fin(grossProfit / unitsWithCost) : null;

    const ratingInfo = ratingsByProduct.get(String(row.product_id));

    const catKey = String(row.category_id);
    const catEntry = categoryAgg.get(catKey) ?? {
      category_id: catKey,
      category_name: String(row.category_name),
      units_total: 0,
      revenue_cad: 0,
      revenue_with_cost_cad: 0,
      cogs_cad: 0,
      has_cost: false,
    };
    catEntry.units_total += unitsTotal;
    catEntry.revenue_cad = round2Fin(catEntry.revenue_cad + revCad);
    if (cogsCad !== null) {
      catEntry.has_cost = true;
      catEntry.revenue_with_cost_cad = round2Fin(catEntry.revenue_with_cost_cad + revWithCost);
      catEntry.cogs_cad = round2Fin(catEntry.cogs_cad + cogsCad);
    }
    categoryAgg.set(catKey, catEntry);

    return {
      product_id: String(row.product_id),
      product_name: String(row.product_name),
      category_id: catKey,
      category_name: String(row.category_name),
      units_total: unitsTotal,
      units_solo: unitsSolo,
      units_combo: unitsCombo,
      revenue_cad: revCad,
      revenue_with_cost_cad: revWithCost,
      cogs_cad: cogsCad,
      units_with_cost: unitsWithCost,
      units_pending_cost: unitsPendingCost,
      gross_profit_cad: grossProfit,
      gross_margin_pct: grossMarginPct,
      unit_margin_cad: unitMarginCad,
      avg_unit_price_cad: unitsTotal > 0 ? round2Fin(revCad / unitsTotal) : 0,
      avg_unit_cost_cad:
        cogsCad !== null && unitsWithCost > 0 ? round2Fin(cogsCad / unitsWithCost) : null,
      current_base_price: round2Fin(Number(row.current_base_price ?? 0)),
      current_unit_cost: parseNullableCost(row.current_unit_cost),
      avg_rating: ratingInfo ? ratingInfo.avg : null,
      rating_count: ratingInfo ? ratingInfo.count : 0,
    };
  });

  const matrix = computeMenuMatrix(productItems);

  // Use prorated combo-discount SQL CTE (Query 3B) so 100%-costed combo orders satisfy:
  // revenueWithCost === netRevenue and grossProfit === netRevenue - cogs (never grossSales - cogs).
  const currCostedRow = currCostedNetRes.rows[0] || {};
  const currCostedUnits = Math.max(0, Math.trunc(Number(currCostedRow.units_with_cost ?? 0)));
  const revenueWithCost =
    currCostedUnits > 0 ? round2Fin(Math.max(0, Number(currCostedRow.revenue_with_cost ?? 0))) : 0;
  const cogs =
    currCostedUnits > 0 && currCostedRow.cogs !== null && currCostedRow.cogs !== undefined
      ? round2Fin(Number(currCostedRow.cogs))
      : null;
  const grossProfit = cogs !== null ? round2Fin(revenueWithCost - cogs) : null;
  const grossMarginPct =
    grossProfit !== null && revenueWithCost > 0
      ? round1Fin((grossProfit / revenueWithCost) * 100)
      : null;

  const prevCogsRow = prevCogsRes.rows[0] || {};
  const prevUnitsWithCost = Math.max(0, Math.trunc(Number(prevCogsRow.units_with_cost ?? 0)));
  const prevRevWithCost =
    prevUnitsWithCost > 0 ? round2Fin(Math.max(0, Number(prevCogsRow.revenue_with_cost ?? 0))) : 0;
  const prevCogs =
    prevUnitsWithCost > 0 && prevCogsRow.cogs !== null && prevCogsRow.cogs !== undefined
      ? round2Fin(Number(prevCogsRow.cogs))
      : null;
  const prevGrossProfit = prevCogs !== null ? round2Fin(prevRevWithCost - prevCogs) : null;

  const totalExpenses = round2Fin(Number(expensesRes.rows[0]?.total_expenses ?? 0));
  const netProfit =
    grossProfit !== null
      ? round2Fin(grossProfit - totalExpenses)
      : totalExpenses > 0
      ? round2Fin(-totalExpenses)
      : null;

  const totalProducts = Math.max(0, Math.trunc(Number(coverageRes.rows[0]?.total_products ?? 0)));
  const costedProducts = Math.max(0, Math.trunc(Number(coverageRes.rows[0]?.costed_products ?? 0)));

  const combosRow = combosOrdersRes.rows[0] || {};
  const comboOrdersCount = Math.max(0, Math.trunc(Number(combosRow.combo_orders_count ?? 0)));
  const soloOrdersCount = Math.max(0, Math.trunc(Number(combosRow.solo_orders_count ?? 0)));
  const comboRevenueCad = round2Fin(Number(combosRow.combo_revenue_cad ?? 0));
  const soloRevenueCad = round2Fin(Number(combosRow.solo_revenue_cad ?? 0));
  const comboDiscountsCad = round2Fin(Number(combosRow.combo_discounts_cad ?? 0));

  const hourlyMap = new Map<number, { ordersCount: number; revenueCad: number }>();
  for (const r of hourlyRes.rows) {
    hourlyMap.set(Number(r.hour), {
      ordersCount: Math.max(0, Math.trunc(Number(r.orders_count ?? 0))),
      revenueCad: round2Fin(Number(r.revenue_cad ?? 0)),
    });
  }
  const hourly = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    ordersCount: hourlyMap.get(hour)?.ordersCount ?? 0,
    revenueCad: hourlyMap.get(hour)?.revenueCad ?? 0,
  }));

  const byCategory = Array.from(categoryAgg.values())
    .map((c) => {
      const cProfit = c.has_cost ? round2Fin(c.revenue_with_cost_cad - c.cogs_cad) : null;
      return {
        category_id: c.category_id,
        category_name: c.category_name,
        units_total: c.units_total,
        revenue_cad: c.revenue_cad,
        cogs_cad: c.has_cost ? c.cogs_cad : null,
        gross_profit_cad: cProfit,
        gross_margin_pct:
          cProfit !== null && c.revenue_with_cost_cad > 0
            ? round1Fin((cProfit / c.revenue_with_cost_cad) * 100)
            : null,
      };
    })
    .sort((a, b) => b.revenue_cad - a.revenue_cad);

  return {
    range: {
      from: params.from,
      to: params.to,
      tz: params.tz,
      startUtc: params.startUtc,
      endUtc: params.endUtc,
      prevFrom: params.prevFrom,
      prevTo: params.prevTo,
    },
    includeActive: params.includeActive,
    category: params.category || 'ALL',
    comparisonPrevPeriod: {
      grossSalesDeltaPct: computePercentDelta(grossSales, prevGrossSales),
      netRevenueDeltaPct: computePercentDelta(netRevenue, prevNetRevenue),
      grossProfitDeltaPct:
        grossProfit !== null && prevGrossProfit !== null
          ? computePercentDelta(grossProfit, prevGrossProfit)
          : null,
      ordersCountDeltaPct: computePercentDelta(ordersCount, prevOrdersCount),
      avgTicketDeltaPct: computePercentDelta(avgTicket, prevAvgTicket),
      prevNetRevenue,
      prevGrossProfit,
      prevOrdersCount,
      prevAvgTicket,
    },
    summary: {
      grossSales,
      comboDiscounts,
      netRevenue,
      revenueWithCost,
      cogs,
      grossProfit,
      grossMarginPct,
      costCoverage: {
        costedProducts,
        totalProducts,
        percentage: totalProducts > 0 ? round1Fin((costedProducts / totalProducts) * 100) : 0,
      },
      hasPendingCostLines,
      totalExpenses,
      netProfit,
      ordersCount,
      avgTicket,
    },
    byProduct: matrix.items,
    matrixMeta: {
      medianVolume: matrix.medianVolume,
      medianUnitMarginCad: matrix.medianUnitMarginCad,
      counts: matrix.counts,
    },
    byCategory,
    byExtra: extrasRes.rows.map((r: any) => ({
      extra_id: String(r.extra_id || ''),
      extra_name: String(r.extra_name || ''),
      units_sold: Math.max(0, Math.trunc(Number(r.units_sold ?? 0))),
      revenue_cad: round2Fin(Number(r.revenue_cad ?? 0)),
    })),
    combosSummary: {
      comboOrdersCount,
      soloOrdersCount,
      comboRevenueCad,
      soloRevenueCad,
      comboDiscountsCad,
      avgTicketComboCad: comboOrdersCount > 0 ? round2Fin(comboRevenueCad / comboOrdersCount) : 0,
      avgTicketSoloCad: soloOrdersCount > 0 ? round2Fin(soloRevenueCad / soloOrdersCount) : 0,
    },
    hourly,
    ratingsJoined: {
      productsWithRatings: productItems.filter((p) => p.rating_count > 0).length,
    },
  };
}

export async function updateProductUnitCost(
  id: string,
  unitCost: number | null
): Promise<{ id: string; base_price: number; unit_cost: number | null } | null> {
  const db = await getDb();
  const res = await db.query(
    `UPDATE products
     SET unit_cost = $1, updated_at = NOW()
     WHERE id = $2
     RETURNING id, base_price, unit_cost`,
    [unitCost, id]
  );

  if (res.rows.length === 0) return null;
  const r = res.rows[0];
  return {
    id: String(r.id),
    base_price: round2Fin(Number(r.base_price)),
    unit_cost: parseNullableCost(r.unit_cost),
  };
}

function mapExpenseRow(r: any): ExpenseRecord {
  const dateVal =
    r.expense_date instanceof Date
      ? r.expense_date.toISOString().slice(0, 10)
      : String(r.expense_date).slice(0, 10);
  return {
    id: String(r.id),
    category: String(r.category) as ExpenseCategory,
    description: String(r.description),
    amount: round2Fin(Number(r.amount)),
    expense_date: dateVal,
    created_at: new Date(r.created_at).toISOString(),
  };
}

export async function listExpenses(
  from?: string,
  to?: string
): Promise<{ expenses: ExpenseRecord[]; total: number }> {
  const db = await getDb();
  const conditions: string[] = [];
  const params: any[] = [];

  if (from) {
    params.push(from);
    conditions.push(`expense_date >= $${params.length}::date`);
  }
  if (to) {
    params.push(to);
    conditions.push(`expense_date <= $${params.length}::date`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const res = await db.query(
    `SELECT id, category, description, amount, expense_date, created_at
     FROM expenses
     ${whereClause}
     ORDER BY expense_date DESC, created_at DESC`,
    params
  );

  const expenses = res.rows.map(mapExpenseRow);
  const total = round2Fin(expenses.reduce((sum, e) => sum + e.amount, 0));
  return { expenses, total };
}

export async function createExpense(input: ExpenseInput): Promise<ExpenseRecord> {
  const db = await getDb();
  const res = await db.query(
    `INSERT INTO expenses (category, description, amount, expense_date, created_at)
     VALUES ($1, $2, $3, $4::date, NOW())
     RETURNING id, category, description, amount, expense_date, created_at`,
    [input.category, input.description, input.amount, input.expense_date]
  );
  return mapExpenseRow(res.rows[0]);
}

export async function deleteExpense(id: string): Promise<boolean> {
  const db = await getDb();
  const res = await db.query(`DELETE FROM expenses WHERE id = $1 RETURNING id`, [id]);
  return res.rows.length > 0;
}
