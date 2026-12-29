import type { Product } from '../../types/domain.ts';
import { MAX_ITEM_NOTE_LENGTH } from './cart.ts';
import type { CartEntry, ComboItemConfig, ItemModifiers } from './cart.ts';

export const KIOSK_CART_STORAGE_KEY = 'bistro-kiosk-cart:v1';
export const KIOSK_CART_STORAGE_VERSION = 1;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface PersistedCartState {
  cart: Map<string, CartEntry>;
  itemModifiers: Map<string, ItemModifiers>;
  itemNotes?: Map<string, string>;
  combosByProduct: Map<string, ComboItemConfig[]>;
  orderIdempotencyKey: string | null;
}

export interface HydratedCartState extends PersistedCartState {
  itemNotes: Map<string, string>;
}

interface SerializedCartV1 {
  version: typeof KIOSK_CART_STORAGE_VERSION;
  cart: Array<[string, CartEntry]>;
  itemModifiers: Array<[string, ItemModifiers]>;
  itemNotes?: Array<[string, string]>;
  combosByProduct: Array<[string, ComboItemConfig[]]>;
  orderIdempotencyKey: string | null;
}

function getBrowserLocalStorage(): StorageLike | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function isValidPersistedProduct(raw: unknown): raw is Product {
  if (!raw || typeof raw !== 'object') return false;
  const p = raw as Record<string, unknown>;
  return (
    typeof p.id === 'string' &&
    p.id.trim().length > 0 &&
    typeof p.category_id === 'string' &&
    p.category_id.trim().length > 0 &&
    typeof p.name === 'string' &&
    p.name.trim().length > 0 &&
    typeof p.base_price === 'number' &&
    Number.isFinite(p.base_price) &&
    p.base_price >= 0
  );
}

/** Serializes the kiosk cart session into versioned JSON (`version: 1`). */
export function serializeCartState(state: PersistedCartState): string {
  const sanitizedNotes: Array<[string, string]> = [];
  if (state.itemNotes) {
    for (const [prodId, note] of state.itemNotes.entries()) {
      if (!state.cart.has(prodId) || typeof note !== 'string') continue;
      const capped = note.slice(0, MAX_ITEM_NOTE_LENGTH);
      if (capped.trim().length > 0) {
        sanitizedNotes.push([prodId, capped]);
      }
    }
  }

  const payload: SerializedCartV1 = {
    version: KIOSK_CART_STORAGE_VERSION,
    cart: Array.from(state.cart.entries()),
    itemModifiers: Array.from(state.itemModifiers.entries()),
    itemNotes: sanitizedNotes,
    combosByProduct: Array.from(state.combosByProduct.entries()),
    orderIdempotencyKey: state.cart.size > 0 ? state.orderIdempotencyKey : null,
  };
  return JSON.stringify(payload);
}

/**
 * Safely parses and sanitizes a serialized cart payload.
 * Returns null on missing data, corrupted JSON, or unsupported schema version.
 */
export function deserializeCartState(raw: string | null | undefined): HydratedCartState | null {
  if (!raw || typeof raw !== 'string') return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== 'object') return null;
  const record = parsed as Record<string, unknown>;
  if (record.version !== KIOSK_CART_STORAGE_VERSION) return null;
  if (!Array.isArray(record.cart)) return null;

  const cart = new Map<string, CartEntry>();
  for (const entry of record.cart) {
    if (!Array.isArray(entry) || entry.length !== 2) continue;
    const [prodId, value] = entry;
    if (typeof prodId !== 'string' || !value || typeof value !== 'object') continue;
    const entryObj = value as Record<string, unknown>;
    const qty = entryObj.quantity;
    if (
      typeof qty !== 'number' ||
      !Number.isInteger(qty) ||
      qty <= 0 ||
      !isValidPersistedProduct(entryObj.product)
    ) {
      continue;
    }
    const product: Product = {
      ...entryObj.product,
      is_available: entryObj.product.is_available !== false,
    };
    cart.set(prodId, { product, quantity: qty });
  }

  const itemModifiers = new Map<string, ItemModifiers>();
  if (Array.isArray(record.itemModifiers)) {
    for (const entry of record.itemModifiers) {
      if (!Array.isArray(entry) || entry.length !== 2) continue;
      const [prodId, value] = entry;
      if (typeof prodId !== 'string' || !cart.has(prodId) || !value || typeof value !== 'object') {
        continue;
      }
      const modObj = value as Record<string, unknown>;
      const without = Array.isArray(modObj.without)
        ? modObj.without.filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
        : [];
      const extras = Array.isArray(modObj.extras)
        ? modObj.extras.filter((e): e is string => typeof e === 'string' && e.trim().length > 0)
        : [];
      if (without.length > 0 || extras.length > 0) {
        itemModifiers.set(prodId, { without, extras });
      }
    }
  }

  const combosByProduct = new Map<string, ComboItemConfig[]>();
  if (Array.isArray(record.combosByProduct)) {
    for (const entry of record.combosByProduct) {
      if (!Array.isArray(entry) || entry.length !== 2) continue;
      const [prodId, value] = entry;
      const cartEntry = typeof prodId === 'string' ? cart.get(prodId) : undefined;
      if (!cartEntry || !Array.isArray(value)) continue;

      const validCombos: ComboItemConfig[] = [];
      for (const combo of value) {
        if (!combo || typeof combo !== 'object') continue;
        const c = combo as Record<string, unknown>;
        if (
          typeof c.sideId === 'string' &&
          c.sideId.trim().length > 0 &&
          typeof c.drinkId === 'string' &&
          c.drinkId.trim().length > 0
        ) {
          validCombos.push({ sideId: c.sideId, drinkId: c.drinkId });
        }
      }
      const bounded = validCombos.slice(0, cartEntry.quantity);
      if (bounded.length > 0) {
        combosByProduct.set(prodId, bounded);
      }
    }
  }

  const itemNotes = new Map<string, string>();
  if (Array.isArray(record.itemNotes)) {
    for (const entry of record.itemNotes) {
      if (!Array.isArray(entry) || entry.length !== 2) continue;
      const [prodId, rawNote] = entry;
      if (typeof prodId !== 'string' || !cart.has(prodId) || typeof rawNote !== 'string') {
        continue;
      }
      const capped = rawNote.slice(0, MAX_ITEM_NOTE_LENGTH);
      if (capped.trim().length > 0) {
        itemNotes.set(prodId, capped);
      }
    }
  }

  const rawKey = record.orderIdempotencyKey;
  const orderIdempotencyKey =
    cart.size > 0 && typeof rawKey === 'string' && rawKey.trim().length > 0
      ? rawKey.trim()
      : null;

  return {
    cart,
    itemModifiers,
    itemNotes,
    combosByProduct,
    orderIdempotencyKey,
  };
}

/** Reads persisted kiosk cart from storage, clearing corrupted/outdated payloads safely. */
export function loadPersistedCart(storage?: StorageLike | null): HydratedCartState | null {
  const target = storage === undefined ? getBrowserLocalStorage() : storage;
  if (!target) return null;

  let raw: string | null = null;
  try {
    raw = target.getItem(KIOSK_CART_STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;

  const parsed = deserializeCartState(raw);
  if (!parsed) {
    try {
      target.removeItem(KIOSK_CART_STORAGE_KEY);
    } catch {
      // ignore storage cleanup failure
    }
    return null;
  }

  return parsed;
}

/** Saves kiosk cart session to storage, or clears the key when the cart is empty. */
export function savePersistedCart(
  state: PersistedCartState,
  storage?: StorageLike | null
): boolean {
  const target = storage === undefined ? getBrowserLocalStorage() : storage;
  if (!target) return false;

  if (state.cart.size === 0) {
    clearPersistedCart(target);
    return true;
  }

  try {
    target.setItem(KIOSK_CART_STORAGE_KEY, serializeCartState(state));
    return true;
  } catch {
    return false;
  }
}

/** Removes persisted kiosk cart from storage safely. */
export function clearPersistedCart(storage?: StorageLike | null): void {
  const target = storage === undefined ? getBrowserLocalStorage() : storage;
  if (!target) return;
  try {
    target.removeItem(KIOSK_CART_STORAGE_KEY);
  } catch {
    // ignore storage removal failure
  }
}
