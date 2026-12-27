'use client';

import { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { Product } from '@/types/domain';
import {
  CartEntry,
  ComboItemConfig,
  ComboOptionsBundle,
  INITIAL_IDEMPOTENCY_STATE,
  IdempotencySessionState,
  ItemModifiers,
  MAX_ITEM_NOTE_LENGTH,
  ReconcileResult,
  computeCartTotals,
  computeMainComboStats,
  ensureIdempotencyKey,
  onCartMutated,
  onOrderSubmissionError,
  reconcileCartWithCatalog,
  resetIdempotencySession,
} from '@/lib/kiosk/cart';
import {
  clearPersistedCart,
  loadPersistedCart,
  savePersistedCart,
} from '@/lib/kiosk/cartStorage';

export interface SwapPickerTarget {
  productId: string;
  comboIndex: number;
  type: 'side' | 'drink';
}

export interface UseKioskCartOptions {
  productsById?: Map<string, Product>;
  comboOptions?: ComboOptionsBundle;
}

function generateIdempotencyUuid(): string {
  return crypto.randomUUID();
}

const EMPTY_COMBO_OPTIONS: ComboOptionsBundle = {
  sides: [],
  drinks: [],
  defaultCombo: null,
  baseComboPrice: 0,
  isComboAvailable: false,
};

/** Manages kiosk cart items, per-unit combo slots, ingredient modifiers, idempotency key, and catalog reconciliation. */
export function useKioskCart(options: UseKioskCartOptions = {}) {
  const { productsById, comboOptions } = options;
  const defaultCombo = comboOptions?.defaultCombo ?? null;
  const isComboAvailable = comboOptions?.isComboAvailable ?? false;

  const [cart, setCart] = useState<Map<string, CartEntry>>(new Map());
  const [itemModifiers, setItemModifiers] = useState<Map<string, ItemModifiers>>(new Map());
  const [itemNotes, setItemNotes] = useState<Map<string, string>>(new Map());
  const [combosByProduct, setCombosByProduct] = useState<Map<string, ComboItemConfig[]>>(new Map());
  const [customizingProductId, setCustomizingProductId] = useState<string | null>(null);
  const [openSwapPicker, setOpenSwapPicker] = useState<SwapPickerTarget | null>(null);
  const [orderIdempotencyKey, setOrderIdempotencyKey] = useState<string | null>(null);
  const [priceChangedProductIds, setPriceChangedProductIds] = useState<string[]>([]);
  const [hasHydratedStorage, setHasHydratedStorage] = useState<boolean>(false);

  const cartRef = useRef(cart);
  cartRef.current = cart;

  const combosRef = useRef(combosByProduct);
  combosRef.current = combosByProduct;

  const idempotencyRef = useRef<IdempotencySessionState>(INITIAL_IDEMPOTENCY_STATE);

  // Hydrate persisted cart session once on mount (tolerates SSR / corrupted JSON)
  useEffect(() => {
    const persisted = loadPersistedCart();
    if (persisted && persisted.cart.size > 0) {
      cartRef.current = persisted.cart;
      combosRef.current = persisted.combosByProduct;
      idempotencyRef.current = {
        key: persisted.orderIdempotencyKey,
        rotateOnNextCartEdit: false,
      };
      setCart(persisted.cart);
      setItemModifiers(persisted.itemModifiers);
      setItemNotes(persisted.itemNotes);
      setCombosByProduct(persisted.combosByProduct);
      setOrderIdempotencyKey(persisted.orderIdempotencyKey);
    }
    setHasHydratedStorage(true);
  }, []);

  // Auto-save cart session whenever state changes after hydration
  useEffect(() => {
    if (!hasHydratedStorage) return;
    savePersistedCart({
      cart,
      itemModifiers,
      itemNotes,
      combosByProduct,
      orderIdempotencyKey,
    });
  }, [hasHydratedStorage, cart, itemModifiers, itemNotes, combosByProduct, orderIdempotencyKey]);

  const updateIdempotencyState = useCallback(
    (updater: (prev: IdempotencySessionState) => IdempotencySessionState) => {
      const next = updater(idempotencyRef.current);
      idempotencyRef.current = next;
      setOrderIdempotencyKey(next.key);
    },
    []
  );

  const getOrCreateIdempotencyKey = useCallback((): string => {
    const { state, key } = ensureIdempotencyKey(idempotencyRef.current, generateIdempotencyUuid);
    idempotencyRef.current = state;
    setOrderIdempotencyKey(state.key);
    return key;
  }, []);

  const markOrderSubmitError = useCallback(
    (httpStatus: number | null) => {
      updateIdempotencyState((prev) => onOrderSubmissionError(prev, httpStatus));
    },
    [updateIdempotencyState]
  );

  const dismissPriceChangeNotice = useCallback(() => {
    setPriceChangedProductIds([]);
  }, []);

  const addToCart = useCallback(
    (product: Product) => {
      setCart((prev) => {
        const next = new Map(prev);
        const existing = next.get(product.id);
        next.set(product.id, {
          product,
          quantity: existing ? existing.quantity + 1 : 1,
        });
        return next;
      });
      updateIdempotencyState((prev) =>
        onCartMutated(prev, cartRef.current.size + 1, generateIdempotencyUuid)
      );
    },
    [updateIdempotencyState]
  );

  const removeFromCart = useCallback(
    (productId: string) => {
      const currentEntry = cartRef.current.get(productId);
      if (!currentEntry) return;

      const willDeleteEntry = currentEntry.quantity <= 1;
      const nextSize = willDeleteEntry ? Math.max(0, cartRef.current.size - 1) : cartRef.current.size;

      setCart((prev) => {
        const next = new Map(prev);
        const existing = next.get(productId);
        if (!existing) return next;

        if (existing.quantity > 1) {
          const newQty = existing.quantity - 1;
          next.set(productId, { product: existing.product, quantity: newQty });
        } else {
          next.delete(productId);
        }
        return next;
      });

      if (willDeleteEntry) {
        setCombosByProduct((cPrev) => {
          if (!cPrev.has(productId)) return cPrev;
          const cNext = new Map(cPrev);
          cNext.delete(productId);
          return cNext;
        });
        setItemModifiers((mPrev) => {
          if (!mPrev.has(productId)) return mPrev;
          const mNext = new Map(mPrev);
          mNext.delete(productId);
          return mNext;
        });
        setItemNotes((nPrev) => {
          if (!nPrev.has(productId)) return nPrev;
          const nNext = new Map(nPrev);
          nNext.delete(productId);
          return nNext;
        });
        setOpenSwapPicker((prev) => (prev?.productId === productId ? null : prev));
      } else {
        const newQty = currentEntry.quantity - 1;
        setCombosByProduct((cPrev) => {
          const currentCombos = cPrev.get(productId);
          if (!currentCombos || currentCombos.length <= newQty) return cPrev;
          const cNext = new Map(cPrev);
          cNext.set(productId, currentCombos.slice(0, newQty));
          return cNext;
        });
      }

      updateIdempotencyState((prev) => onCartMutated(prev, nextSize, generateIdempotencyUuid));
    },
    [updateIdempotencyState]
  );

  const deleteFromCart = useCallback(
    (productId: string) => {
      const existed = cartRef.current.has(productId);
      const nextSize = existed ? Math.max(0, cartRef.current.size - 1) : cartRef.current.size;

      setCart((prev) => {
        const next = new Map(prev);
        next.delete(productId);
        return next;
      });
      setItemModifiers((prev) => {
        const next = new Map(prev);
        next.delete(productId);
        return next;
      });
      setItemNotes((prev) => {
        if (!prev.has(productId)) return prev;
        const next = new Map(prev);
        next.delete(productId);
        return next;
      });
      setCombosByProduct((prev) => {
        const next = new Map(prev);
        next.delete(productId);
        return next;
      });
      setOpenSwapPicker((prev) => (prev?.productId === productId ? null : prev));

      if (existed) {
        updateIdempotencyState((prev) => onCartMutated(prev, nextSize, generateIdempotencyUuid));
      }
    },
    [updateIdempotencyState]
  );

  const clearAll = useCallback(() => {
    setCart(new Map());
    setItemModifiers(new Map());
    setItemNotes(new Map());
    setCombosByProduct(new Map());
    setCustomizingProductId(null);
    setOpenSwapPicker(null);
    setPriceChangedProductIds([]);
    updateIdempotencyState(() => resetIdempotencySession());
    clearPersistedCart();
  }, [updateIdempotencyState]);

  const addComboToProduct = useCallback(
    (productId: string) => {
      const entry = cartRef.current.get(productId);
      if (!entry || !isComboAvailable || !defaultCombo) return;

      setCombosByProduct((prev) => {
        const current = prev.get(productId) || [];
        if (current.length >= entry.quantity) return prev;
        const next = new Map(prev);
        next.set(productId, [...current, { ...defaultCombo }]);
        return next;
      });
      updateIdempotencyState((prev) =>
        onCartMutated(prev, cartRef.current.size, generateIdempotencyUuid)
      );
    },
    [isComboAvailable, defaultCombo, updateIdempotencyState]
  );

  const removeComboFromProduct = useCallback(
    (productId: string, comboIndex: number) => {
      setCombosByProduct((prev) => {
        const current = prev.get(productId) || [];
        const updated = current.filter((_, idx) => idx !== comboIndex);
        const next = new Map(prev);
        if (updated.length === 0) {
          next.delete(productId);
        } else {
          next.set(productId, updated);
        }
        return next;
      });
      setOpenSwapPicker((prev) =>
        prev?.productId === productId && prev.comboIndex === comboIndex ? null : prev
      );
      updateIdempotencyState((prev) =>
        onCartMutated(prev, cartRef.current.size, generateIdempotencyUuid)
      );
    },
    [updateIdempotencyState]
  );

  const replicateComboToAll = useCallback(
    (productId: string) => {
      const entry = cartRef.current.get(productId);
      if (!entry || !isComboAvailable || !defaultCombo) return;

      setCombosByProduct((prev) => {
        const current = prev.get(productId) || [];
        const template = current[0] || defaultCombo;
        const replicated: ComboItemConfig[] = Array.from({ length: entry.quantity }, () => ({
          ...template,
        }));
        const next = new Map(prev);
        next.set(productId, replicated);
        return next;
      });
      updateIdempotencyState((prev) =>
        onCartMutated(prev, cartRef.current.size, generateIdempotencyUuid)
      );
    },
    [isComboAvailable, defaultCombo, updateIdempotencyState]
  );

  const updateComboSlotField = useCallback(
    (productId: string, comboIndex: number, field: keyof ComboItemConfig, value: string) => {
      setCombosByProduct((prev) => {
        const current = prev.get(productId);
        if (!current || !current[comboIndex]) return prev;
        const updated = [...current];
        updated[comboIndex] = { ...updated[comboIndex], [field]: value };
        const next = new Map(prev);
        next.set(productId, updated);
        return next;
      });
      updateIdempotencyState((prev) =>
        onCartMutated(prev, cartRef.current.size, generateIdempotencyUuid)
      );
    },
    [updateIdempotencyState]
  );

  const toggleExclusion = useCallback(
    (productId: string, exclusion: string) => {
      setItemModifiers((prev) => {
        const next = new Map(prev);
        const current = next.get(productId) || { without: [], extras: [] };
        const without = current.without.includes(exclusion)
          ? current.without.filter((w) => w !== exclusion)
          : [...current.without, exclusion];
        next.set(productId, { ...current, without });
        return next;
      });
      updateIdempotencyState((prev) =>
        onCartMutated(prev, cartRef.current.size, generateIdempotencyUuid)
      );
    },
    [updateIdempotencyState]
  );

  const toggleExtra = useCallback(
    (productId: string, extraId: string) => {
      setItemModifiers((prev) => {
        const next = new Map(prev);
        const current = next.get(productId) || { without: [], extras: [] };
        const extras = current.extras.includes(extraId)
          ? current.extras.filter((e) => e !== extraId)
          : [...current.extras, extraId];
        next.set(productId, { ...current, extras });
        return next;
      });
      updateIdempotencyState((prev) =>
        onCartMutated(prev, cartRef.current.size, generateIdempotencyUuid)
      );
    },
    [updateIdempotencyState]
  );

  const setItemNote = useCallback(
    (productId: string, note: string) => {
      const capped = note.slice(0, MAX_ITEM_NOTE_LENGTH);
      setItemNotes((prev) => {
        const next = new Map(prev);
        if (capped.length === 0) {
          next.delete(productId);
        } else {
          next.set(productId, capped);
        }
        return next;
      });
      updateIdempotencyState((prev) =>
        onCartMutated(prev, cartRef.current.size, generateIdempotencyUuid)
      );
    },
    [updateIdempotencyState]
  );

  const reconcileWithCatalog = useCallback(
    (liveProductsById: Map<string, Product>, liveComboOptions: ComboOptionsBundle): ReconcileResult => {
      const result = reconcileCartWithCatalog(
        cartRef.current,
        combosRef.current,
        liveProductsById,
        liveComboOptions
      );
      if (result.changed) {
        cartRef.current = result.nextCart;
        setCart(result.nextCart);
      }
      if (result.priceChangedProductIds.length > 0) {
        setPriceChangedProductIds(result.priceChangedProductIds);
      }
      return result;
    },
    []
  );

  const availabilityStatus = useMemo(() => {
    if (!productsById || productsById.size === 0 || cart.size === 0) {
      return {
        unavailableProductIds: [] as string[],
        unavailableComboRefs: [] as ReconcileResult['unavailableComboRefs'],
      };
    }
    const result = reconcileCartWithCatalog(
      cart,
      combosByProduct,
      productsById,
      comboOptions ?? EMPTY_COMBO_OPTIONS
    );
    return {
      unavailableProductIds: result.unavailableProductIds,
      unavailableComboRefs: result.unavailableComboRefs,
    };
  }, [cart, combosByProduct, productsById, comboOptions]);

  const hasUnavailableItems =
    availabilityStatus.unavailableProductIds.length > 0 ||
    availabilityStatus.unavailableComboRefs.length > 0;

  const comboStats = useMemo(
    () => computeMainComboStats(cart, combosByProduct),
    [cart, combosByProduct]
  );

  const totals = useMemo(
    () => computeCartTotals(cart, combosByProduct, itemModifiers, productsById),
    [cart, combosByProduct, itemModifiers, productsById]
  );

  return {
    cart,
    itemModifiers,
    itemNotes,
    combosByProduct,
    orderIdempotencyKey,
    hasHydratedStorage,
    getOrCreateIdempotencyKey,
    markOrderSubmitError,
    reconcileWithCatalog,
    unavailableProductIds: availabilityStatus.unavailableProductIds,
    unavailableComboRefs: availabilityStatus.unavailableComboRefs,
    hasUnavailableItems,
    priceChangedProductIds,
    dismissPriceChangeNotice,
    customizingProductId,
    setCustomizingProductId,
    openSwapPicker,
    setOpenSwapPicker,
    addToCart,
    removeFromCart,
    deleteFromCart,
    clearAll,
    addComboToProduct,
    removeComboFromProduct,
    replicateComboToAll,
    updateComboSlotField,
    toggleExclusion,
    toggleExtra,
    setItemNote,
    comboStats,
    totals,
  };
}
