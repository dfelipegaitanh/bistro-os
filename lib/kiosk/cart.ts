import type {
  CategoryWithProducts,
  OrderItemInput,
  OrderItemModifiersInput,
  Product,
} from '../../types/domain.ts';

export interface ExtraOption {
  id: string;
  name: string;
  price: number;
  unitCost?: number;
  icon: string;
  categories?: string[];
}

export interface ExtrasValidationResult {
  valid: boolean;
  error?: string;
  resolvedExtras: ExtraOption[];
}

export interface ComboOption {
  id: string;
  name: string;
  basePrice: number;
  delta: number;
  icon: string;
}

export interface ComboItemConfig {
  sideId: string;
  drinkId: string;
}

export interface ComboOptionsBundle {
  sides: ComboOption[];
  drinks: ComboOption[];
  defaultCombo: ComboItemConfig | null;
  baseComboPrice: number;
  isComboAvailable: boolean;
}

export interface ComboChildProductRef {
  id: string;
  category_id: string;
  is_available: boolean;
}

export interface ComboChildrenValidationResult {
  valid: boolean;
  error?: string;
}

export interface UnavailableComboRef {
  productId: string;
  comboIndex: number;
  field: 'sideId' | 'drinkId';
  missingId: string;
}

export interface ReconcileResult {
  nextCart: Map<string, CartEntry>;
  unavailableProductIds: string[];
  unavailableComboRefs: UnavailableComboRef[];
  priceChangedProductIds: string[];
  changed: boolean;
}

export interface IdempotencySessionState {
  key: string | null;
  rotateOnNextCartEdit: boolean;
}

export const INITIAL_IDEMPOTENCY_STATE: IdempotencySessionState = {
  key: null,
  rotateOnNextCartEdit: false,
};

export interface ItemModifiers {
  without: string[];
  extras: string[];
}

export interface CartEntry {
  product: Product;
  quantity: number;
}

export interface CartTotals {
  totalItems: number;
  subtotalAmount: number;
  totalComboDiscount: number;
  totalAmount: number;
}

export interface MainComboStats {
  totalMains: number;
  activeCombosCount: number;
  mainsWithoutComboCount: number;
}

export const COMBO_DISCOUNT_CAD = 1.5;
export const MAX_ITEM_NOTE_LENGTH = 240;

export const EXCLUSIONS_BY_CATEGORY: Record<string, string[]> = {
  burgers: ['Sin Cebolla', 'Sin Tomate', 'Sin Salsas', 'Sin Lechuga'],
  dogs: ['Sin Ripio de Papa', 'Sin Piña Calada', 'Sin Salsas', 'Sin Tocineta'],
  salchipapas: ['Sin Salsa Tártara', 'Sin Piña', 'Sin Hogao', 'Sin Suero'],
  pizzas: ['Sin Salsa Rosada', 'Sin Mantequilla de Ajo', 'Sin Tocineta', 'Sin Queso Extra'],
  default: ['Sin Salsas', 'Sin Cebolla'],
};

const CRIOLLO_EXTRA_CATEGORIES = ['burgers', 'dogs', 'salchipapas'];

export const AVAILABLE_EXTRAS: ExtraOption[] = [
  { id: 'doble-queso', name: 'Doble Queso', price: 2.0, icon: '🧀', categories: CRIOLLO_EXTRA_CATEGORIES },
  { id: 'extra-tocineta', name: 'Extra Tocineta', price: 2.5, icon: '🥓', categories: CRIOLLO_EXTRA_CATEGORIES },
  { id: 'huevo-criollo', name: 'Huevo Criollo', price: 1.5, icon: '🍳', categories: CRIOLLO_EXTRA_CATEGORIES },
  { id: 'borde-queso', name: 'Borde Relleno de Queso', price: 3.0, icon: '🧀', categories: ['pizzas'] },
  { id: 'extra-pepperoni', name: 'Extra Pepperoni', price: 2.5, icon: '🍕', categories: ['pizzas'] },
  { id: 'salsa-rosada-extra', name: 'Salsa Rosada Extra', price: 1.0, icon: '🥣', categories: ['pizzas'] },
  { id: 'mantequilla-ajo-borde', name: 'Mantequilla de Ajo en Borde', price: 1.0, icon: '🧄', categories: ['pizzas'] },
];

const EXTRAS_BY_ID_MAP = new Map<string, ExtraOption>(
  AVAILABLE_EXTRAS.map((extra) => [extra.id, extra])
);

export function isExtraAllowedForCategory(extra: ExtraOption, categoryId: string): boolean {
  if (!extra.categories) {
    return isMainDish(categoryId);
  }
  return extra.categories.includes(categoryId);
}

/** Returns only the paid extras eligible for a given product category. */
export function getExtrasForCategory(categoryId: string): ExtraOption[] {
  return AVAILABLE_EXTRAS.filter((extra) => isExtraAllowedForCategory(extra, categoryId));
}

/**
 * Validates that every requested extra ID exists and is permitted for the product's category.
 * Used authoritatively on the server inside createOrderAtomic and testable directly in unit tests.
 */
export function validateExtrasForCategory(
  extraIds: readonly string[],
  categoryId: string
): ExtrasValidationResult {
  const seen = new Set<string>();
  const resolvedExtras: ExtraOption[] = [];

  for (const extraId of extraIds) {
    if (typeof extraId !== 'string' || seen.has(extraId)) continue;
    const catalogExtra = EXTRAS_BY_ID_MAP.get(extraId);
    if (!catalogExtra) {
      return {
        valid: false,
        error: `Invalid extra modifier ID: ${extraId}`,
        resolvedExtras: [],
      };
    }
    if (!isExtraAllowedForCategory(catalogExtra, categoryId)) {
      return {
        valid: false,
        error: `Extra modifier '${extraId}' is not allowed for category '${categoryId}'`,
        resolvedExtras: [],
      };
    }
    seen.add(extraId);
    resolvedExtras.push(catalogExtra);
  }

  return { valid: true, resolvedExtras };
}

const SIDE_METADATA: Record<string, { icon: string; order: number }> = {
  'papas-rusticas': { icon: '🍟', order: 1 },
  'arepitas-choclo': { icon: '🌽', order: 2 },
  'yucas-crocantes': { icon: '🥢', order: 3 },
  'empanaditas-criollas': { icon: '🥟', order: 4 },
};

const DRINK_METADATA: Record<string, { icon: string; order: number }> = {
  'gaseosa-postobon': { icon: '🥤', order: 1 },
  'malta-leche-condensada': { icon: '🥛', order: 2 },
  'limonada-panela': { icon: '🍋', order: 3 },
  'soda-lulo': { icon: '🍹', order: 4 },
  'limonada-coco': { icon: '🥥', order: 5 },
};

function roundCad(amount: number): number {
  return Number(amount.toFixed(2));
}

function mapCategoryToComboOptions(
  products: Product[],
  metadata: Record<string, { icon: string; order: number }>,
  fallbackIcon: string
): ComboOption[] {
  const available = products.filter(
    (p) => p.is_available !== false && Number.isFinite(Number(p.base_price)) && Number(p.base_price) >= 0
  );
  if (available.length === 0) return [];

  const minPrice = Math.min(...available.map((p) => Number(p.base_price)));

  return available
    .map((p) => {
      const basePrice = roundCad(Number(p.base_price));
      const delta = Math.max(0, roundCad(basePrice - minPrice));
      return {
        id: p.id,
        name: p.name,
        basePrice,
        delta,
        icon: metadata[p.id]?.icon ?? fallbackIcon,
      };
    })
    .sort((a, b) => {
      if (a.basePrice !== b.basePrice) return a.basePrice - b.basePrice;
      const orderA = metadata[a.id]?.order ?? Number.MAX_SAFE_INTEGER;
      const orderB = metadata[b.id]?.order ?? Number.MAX_SAFE_INTEGER;
      if (orderA !== orderB) return orderA - orderB;
      return a.name.localeCompare(b.name, 'es');
    });
}

/** Builds a flat product lookup map from categorized menu responses. */
export function buildProductsById(categories: CategoryWithProducts[]): Map<string, Product> {
  const map = new Map<string, Product>();
  for (const category of categories) {
    for (const product of category.products) {
      map.set(product.id, product);
    }
  }
  return map;
}

/** Derives Combo Criollo side/drink options, dynamic deltas, and base combo price directly from DB menu categories. */
export function buildComboOptions(categories: CategoryWithProducts[]): ComboOptionsBundle {
  const sidesCat = categories.find((c) => c.id === 'sides' && c.is_active !== false);
  const drinksCat = categories.find((c) => c.id === 'drinks' && c.is_active !== false);

  const sides = mapCategoryToComboOptions(sidesCat?.products ?? [], SIDE_METADATA, '🍟');
  const drinks = mapCategoryToComboOptions(drinksCat?.products ?? [], DRINK_METADATA, '🥤');

  const isComboAvailable = sides.length > 0 && drinks.length > 0;
  const defaultCombo: ComboItemConfig | null = isComboAvailable
    ? { sideId: sides[0].id, drinkId: drinks[0].id }
    : null;
  const baseComboPrice = isComboAvailable
    ? Math.max(0, roundCad(sides[0].basePrice + drinks[0].basePrice - COMBO_DISCOUNT_CAD))
    : 0;

  return {
    sides,
    drinks,
    defaultCombo,
    baseComboPrice,
    isComboAvailable,
  };
}

/** Returns true when a category represents a main dish eligible for Combo Criollo. */
export function isMainDish(categoryId: string): boolean {
  return categoryId === 'burgers' || categoryId === 'dogs' || categoryId === 'salchipapas';
}

/**
 * Validates that a Combo Criollo bundle has an eligible main parent (quantity 1)
 * and exactly 1 available side + 1 available drink (no duplicate or foreign categories).
 */
export function validateComboChildren(
  parentCategoryId: string,
  parentQuantity: number,
  children: Array<ComboChildProductRef | null | undefined>,
  parentProductId = ''
): ComboChildrenValidationResult {
  if (!isMainDish(parentCategoryId)) {
    return {
      valid: false,
      error: `Product ${parentProductId} is not eligible for Combo Criollo`,
    };
  }
  if (parentQuantity !== 1) {
    return {
      valid: false,
      error: 'Combo bundle parent lines must have quantity 1',
    };
  }

  let sideCount = 0;
  let drinkCount = 0;

  for (const child of children) {
    if (!child || !child.is_available) {
      return {
        valid: false,
        error: `Invalid or unavailable combo child product_id: ${child?.id ?? ''}`,
      };
    }
    if (child.category_id === 'sides') {
      sideCount += 1;
    } else if (child.category_id === 'drinks') {
      drinkCount += 1;
    } else {
      return {
        valid: false,
        error: `Combo Criollo child ${child.id} must belong to 'sides' or 'drinks' (got '${child.category_id}')`,
      };
    }
  }

  if (children.length !== 2 || sideCount !== 1 || drinkCount !== 1) {
    return {
      valid: false,
      error: `Combo Criollo requires exactly 1 side and 1 drink (got ${sideCount} sides and ${drinkCount} drinks)`,
    };
  }

  return { valid: true };
}

/** Counts main dishes currently in the cart alongside configured combo slots. */
export function computeMainComboStats(
  cart: Map<string, CartEntry>,
  combosByProduct: Map<string, ComboItemConfig[]>
): MainComboStats {
  let mains = 0;
  let combos = 0;

  for (const [prodId, entry] of cart.entries()) {
    if (isMainDish(entry.product.category_id)) {
      mains += entry.quantity;
      combos += Math.min(entry.quantity, (combosByProduct.get(prodId) || []).length);
    }
  }

  return {
    totalMains: mains,
    activeCombosCount: combos,
    mainsWithoutComboCount: Math.max(0, mains - combos),
  };
}

/** Computes total item count, gross subtotal, combo savings, and final CAD total using live catalog prices. */
export function computeCartTotals(
  cart: Map<string, CartEntry>,
  combosByProduct: Map<string, ComboItemConfig[]>,
  itemModifiers: Map<string, ItemModifiers>,
  productsById?: Map<string, Product>
): CartTotals {
  let itemsCount = 0;
  let subtotal = 0;
  let comboDiscount = 0;

  for (const [prodId, entry] of cart.entries()) {
    const liveProduct = productsById?.get(prodId) ?? entry.product;
    const categoryId = liveProduct.category_id;
    const rawCombos = isMainDish(categoryId) ? (combosByProduct.get(prodId) || []) : [];
    const activeCombos = rawCombos.slice(0, entry.quantity);
    itemsCount += entry.quantity + activeCombos.length * 2;

    const mods = itemModifiers.get(prodId);
    const extrasCost = (mods?.extras || []).reduce((sum, extraId) => {
      const extra = EXTRAS_BY_ID_MAP.get(extraId);
      if (!extra || !isExtraAllowedForCategory(extra, categoryId)) return sum;
      return roundCad(sum + extra.price);
    }, 0);

    const unitPrice = roundCad(Number(liveProduct.base_price) + extrasCost);
    subtotal = roundCad(subtotal + roundCad(entry.quantity * unitPrice));

    for (const c of activeCombos) {
      const side = productsById?.get(c.sideId);
      const drink = productsById?.get(c.drinkId);
      if (side) subtotal = roundCad(subtotal + Number(side.base_price));
      if (drink) subtotal = roundCad(subtotal + Number(drink.base_price));
      if (side && drink) {
        comboDiscount = roundCad(comboDiscount + COMBO_DISCOUNT_CAD);
      }
    }
  }

  const finalAmount = Math.max(0, roundCad(subtotal - comboDiscount));

  return {
    totalItems: itemsCount,
    subtotalAmount: roundCad(subtotal),
    totalComboDiscount: roundCad(comboDiscount),
    totalAmount: roundCad(finalAmount),
  };
}

function toModifiersInput(mods?: ItemModifiers): OrderItemModifiersInput | undefined {
  if (!mods || (mods.without.length === 0 && mods.extras.length === 0)) {
    return undefined;
  }
  return {
    without: mods.without,
    extras: mods.extras,
  };
}

export function normalizeItemNote(raw?: string | null): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().slice(0, MAX_ITEM_NOTE_LENGTH);
  return trimmed.length > 0 ? trimmed : undefined;
}

/** Builds structured API order lines preserving recipe modifiers, notes, and explicit parent-child combo bundles. */
export function buildOrderItemsPayload(
  cart: Map<string, CartEntry>,
  combosByProduct: Map<string, ComboItemConfig[]>,
  itemModifiers: Map<string, ItemModifiers>,
  itemNotes?: Map<string, string>
): OrderItemInput[] {
  const payload: OrderItemInput[] = [];

  for (const [prodId, entry] of cart.entries()) {
    const modifiers = toModifiersInput(itemModifiers.get(prodId));
    const notes = normalizeItemNote(itemNotes?.get(prodId));
    const rawCombos = isMainDish(entry.product.category_id) ? combosByProduct.get(prodId) || [] : [];
    const activeCombos = rawCombos.slice(0, entry.quantity);

    for (const combo of activeCombos) {
      payload.push({
        product_id: prodId,
        quantity: 1,
        ...(modifiers ? { modifiers } : {}),
        ...(notes ? { notes } : {}),
        combo_children: [
          { product_id: combo.sideId },
          { product_id: combo.drinkId },
        ],
      });
    }

    const soloQty = entry.quantity - activeCombos.length;
    if (soloQty > 0) {
      payload.push({
        product_id: prodId,
        quantity: soloQty,
        ...(modifiers ? { modifiers } : {}),
        ...(notes ? { notes } : {}),
      });
    }
  }

  return payload;
}

/**
 * Reconciles active cart entries and combo references against the latest catalog snapshot.
 * Refreshes mutable product metadata (name, base_price, image_url, description, is_available)
 * and surfaces sold-out products or combo children without dropping user selections silently.
 */
export function reconcileCartWithCatalog(
  cart: Map<string, CartEntry>,
  combosByProduct: Map<string, ComboItemConfig[]>,
  productsById: Map<string, Product>,
  comboOptions: ComboOptionsBundle
): ReconcileResult {
  const nextCart = new Map<string, CartEntry>();
  const unavailableProductIds: string[] = [];
  const unavailableComboRefs: UnavailableComboRef[] = [];
  const priceChangedProductIds: string[] = [];
  let changed = false;

  const availableSideIds = new Set(comboOptions.sides.map((s) => s.id));
  const availableDrinkIds = new Set(comboOptions.drinks.map((d) => d.id));

  for (const [prodId, entry] of cart.entries()) {
    const live = productsById.get(prodId);

    if (!live || live.is_available === false) {
      unavailableProductIds.push(prodId);
      if (entry.product.is_available !== false) {
        nextCart.set(prodId, {
          ...entry,
          product: { ...entry.product, is_available: false },
        });
        changed = true;
      } else {
        nextCart.set(prodId, entry);
      }
    } else {
      const livePrice = roundCad(Number(live.base_price));
      const oldPrice = roundCad(Number(entry.product.base_price));
      if (livePrice !== oldPrice) {
        priceChangedProductIds.push(prodId);
      }

      const needsRefresh =
        livePrice !== oldPrice ||
        live.name !== entry.product.name ||
        live.image_url !== entry.product.image_url ||
        live.description !== entry.product.description ||
        entry.product.is_available !== true;

      if (needsRefresh) {
        nextCart.set(prodId, {
          ...entry,
          product: {
            ...entry.product,
            name: live.name,
            base_price: livePrice,
            image_url: live.image_url,
            description: live.description,
            is_available: true,
          },
        });
        changed = true;
      } else {
        nextCart.set(prodId, entry);
      }
    }

    const categoryId = live?.category_id ?? entry.product.category_id;
    if (isMainDish(categoryId)) {
      const activeCombos = (combosByProduct.get(prodId) || []).slice(0, entry.quantity);
      activeCombos.forEach((combo, comboIndex) => {
        if (!availableSideIds.has(combo.sideId)) {
          unavailableComboRefs.push({
            productId: prodId,
            comboIndex,
            field: 'sideId',
            missingId: combo.sideId,
          });
        }
        if (!availableDrinkIds.has(combo.drinkId)) {
          unavailableComboRefs.push({
            productId: prodId,
            comboIndex,
            field: 'drinkId',
            missingId: combo.drinkId,
          });
        }
      });
    }
  }

  return {
    nextCart: changed ? nextCart : cart,
    unavailableProductIds,
    unavailableComboRefs,
    priceChangedProductIds,
    changed,
  };
}

/** Ensures a non-null idempotency key exists right before sending POST /api/orders. */
export function ensureIdempotencyKey(
  state: IdempotencySessionState,
  generateKey: () => string
): { state: IdempotencySessionState; key: string } {
  if (state.key) {
    return { state, key: state.key };
  }
  const key = generateKey();
  return {
    state: { key, rotateOnNextCartEdit: false },
    key,
  };
}

/**
 * Updates idempotency key state after a cart edit:
 * - Emptying the cart clears the key.
 * - Adding the first item generates a new key.
 * - Editing the cart after a definitive HTTP 400 rotates to a fresh key.
 * - Normal cart edits preserve the session key.
 */
export function onCartMutated(
  state: IdempotencySessionState,
  nextCartSize: number,
  generateKey: () => string
): IdempotencySessionState {
  if (nextCartSize <= 0) {
    return { key: null, rotateOnNextCartEdit: false };
  }
  if (!state.key || state.rotateOnNextCartEdit) {
    return { key: generateKey(), rotateOnNextCartEdit: false };
  }
  return state;
}

/**
 * Records a failed order submission:
 * - Network failure (null), timeout (408), rate limit (429), or 5xx keeps the EXACT same key for safe retries.
 * - Definitive client validation error (e.g. HTTP 400) flags rotation on the next cart edit.
 */
export function onOrderSubmissionError(
  state: IdempotencySessionState,
  httpStatus: number | null
): IdempotencySessionState {
  const isDefinitiveClientError =
    httpStatus !== null && httpStatus >= 400 && httpStatus < 500 && httpStatus !== 408 && httpStatus !== 429;

  if (isDefinitiveClientError) {
    return { key: state.key, rotateOnNextCartEdit: true };
  }
  return { key: state.key, rotateOnNextCartEdit: false };
}

/** Resets idempotency key state when starting a new customer session or clearing the cart. */
export function resetIdempotencySession(): IdempotencySessionState {
  return { key: null, rotateOnNextCartEdit: false };
}
