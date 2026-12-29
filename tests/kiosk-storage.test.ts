import test from 'node:test';
import assert from 'node:assert/strict';
import type { CategoryWithProducts, Product } from '../types/domain.ts';
import {
  buildComboOptions,
  buildProductsById,
  reconcileCartWithCatalog,
} from '../lib/kiosk/cart.ts';
import type { CartEntry, ComboItemConfig, ItemModifiers } from '../lib/kiosk/cart.ts';
import {
  KIOSK_CART_STORAGE_KEY,
  KIOSK_CART_STORAGE_VERSION,
  clearPersistedCart,
  deserializeCartState,
  loadPersistedCart,
  savePersistedCart,
  serializeCartState,
} from '../lib/kiosk/cartStorage.ts';
import type { StorageLike } from '../lib/kiosk/cartStorage.ts';

class MemoryStorage implements StorageLike {
  store = new Map<string, string>();

  getItem(key: string): string | null {
    return this.store.has(key) ? this.store.get(key)! : null;
  }

  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }

  removeItem(key: string): void {
    this.store.delete(key);
  }
}

function makeProduct(
  overrides: Partial<Product> & Pick<Product, 'id' | 'category_id' | 'name' | 'base_price'>
): Product {
  return {
    is_available: true,
    image_url: `/images/products/${overrides.id}.jpeg`,
    ...overrides,
  };
}

test('serializeCartState + deserializeCartState roundtrips full cart, modifiers, combos, and idempotency key', () => {
  const storage = new MemoryStorage();
  const burger = makeProduct({
    id: 'bogotana-clasica',
    category_id: 'burgers',
    name: 'La Bogotana Clásica 2.0',
    base_price: 16.5,
  });
  const pizza = makeProduct({
    id: 'pizza-pepperoni-doble',
    category_id: 'pizzas',
    name: 'La Doble Pepperoni Crocante',
    base_price: 19.5,
  });

  const cart = new Map<string, CartEntry>([
    [burger.id, { product: burger, quantity: 2 }],
    [pizza.id, { product: pizza, quantity: 1 }],
  ]);
  const itemModifiers = new Map<string, ItemModifiers>([
    [burger.id, { without: ['Sin Cebolla'], extras: ['doble-queso'] }],
  ]);
  const itemNotes = new Map<string, string>([
    [burger.id, 'Salsas aparte, bien cocida'],
    [pizza.id, 'Cortar en 8 porciones'],
  ]);
  const combosByProduct = new Map<string, ComboItemConfig[]>([
    [burger.id, [{ sideId: 'papas-rusticas', drinkId: 'limonada-panela' }]],
  ]);
  const orderIdempotencyKey = '11111111-2222-4333-8444-555555555555';

  assert.equal(
    savePersistedCart({ cart, itemModifiers, itemNotes, combosByProduct, orderIdempotencyKey }, storage),
    true
  );

  const raw = storage.getItem(KIOSK_CART_STORAGE_KEY);
  assert.ok(raw, 'Expected serialized payload in storage');
  assert.equal(JSON.parse(raw).version, KIOSK_CART_STORAGE_VERSION);

  const loaded = loadPersistedCart(storage);
  assert.ok(loaded, 'Expected loaded state');
  assert.equal(loaded.orderIdempotencyKey, orderIdempotencyKey);
  assert.equal(loaded.cart.size, 2);
  assert.equal(loaded.cart.get(burger.id)?.quantity, 2);
  assert.equal(loaded.cart.get(burger.id)?.product.base_price, 16.5);
  assert.deepEqual(loaded.itemModifiers.get(burger.id), {
    without: ['Sin Cebolla'],
    extras: ['doble-queso'],
  });
  assert.equal(loaded.itemNotes.get(burger.id), 'Salsas aparte, bien cocida');
  assert.equal(loaded.itemNotes.get(pizza.id), 'Cortar en 8 porciones');
  assert.deepEqual(loaded.combosByProduct.get(burger.id), [
    { sideId: 'papas-rusticas', drinkId: 'limonada-panela' },
  ]);

  // Saving an empty cart clears storage key cleanly
  savePersistedCart(
    {
      cart: new Map(),
      itemModifiers: new Map(),
      combosByProduct: new Map(),
      orderIdempotencyKey: null,
    },
    storage
  );
  assert.equal(storage.getItem(KIOSK_CART_STORAGE_KEY), null);
});

test('deserializeCartState and loadPersistedCart tolerate corrupted JSON, wrong version, missing storage, and throwing storage', () => {
  const storage = new MemoryStorage();

  // Corrupted JSON is rejected and cleaned up
  storage.setItem(KIOSK_CART_STORAGE_KEY, '{not-valid-json');
  assert.equal(loadPersistedCart(storage), null);
  assert.equal(storage.getItem(KIOSK_CART_STORAGE_KEY), null);

  // Wrong schema version is rejected and cleaned up
  storage.setItem(
    KIOSK_CART_STORAGE_KEY,
    JSON.stringify({ version: 99, cart: [], itemModifiers: [], combosByProduct: [] })
  );
  assert.equal(loadPersistedCart(storage), null);
  assert.equal(storage.getItem(KIOSK_CART_STORAGE_KEY), null);

  // Null/absent storage (SSR / private mode) never throws
  assert.equal(loadPersistedCart(null), null);
  assert.equal(
    savePersistedCart(
      {
        cart: new Map(),
        itemModifiers: new Map(),
        combosByProduct: new Map(),
        orderIdempotencyKey: null,
      },
      null
    ),
    false
  );
  assert.doesNotThrow(() => clearPersistedCart(null));

  // Throwing storage (QuotaExceededError / SecurityError) never throws
  const brokenStorage: StorageLike = {
    getItem: () => {
      throw new Error('SecurityError');
    },
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
    removeItem: () => {
      throw new Error('SecurityError');
    },
  };
  assert.equal(loadPersistedCart(brokenStorage), null);
  assert.equal(
    savePersistedCart(
      {
        cart: new Map([
          [
            'bogotana-clasica',
            {
              product: makeProduct({
                id: 'bogotana-clasica',
                category_id: 'burgers',
                name: 'Bogotana',
                base_price: 16.5,
              }),
              quantity: 1,
            },
          ],
        ]),
        itemModifiers: new Map(),
        combosByProduct: new Map(),
        orderIdempotencyKey: 'abc',
      },
      brokenStorage
    ),
    false
  );

  // Orphaned modifiers and excess combos beyond quantity are pruned on deserialize
  const sanitized = deserializeCartState(
    JSON.stringify({
      version: 1,
      cart: [
        [
          'bogotana-clasica',
          {
            product: makeProduct({
              id: 'bogotana-clasica',
              category_id: 'burgers',
              name: 'Bogotana',
              base_price: 16.5,
            }),
            quantity: 1,
          },
        ],
      ],
      itemModifiers: [
        ['orphan-id', { without: ['Sin Cebolla'], extras: [] }],
        ['bogotana-clasica', { without: ['Sin Tomate', ''], extras: ['doble-queso'] }],
      ],
      combosByProduct: [
        [
          'bogotana-clasica',
          [
            { sideId: 'papas-rusticas', drinkId: 'gaseosa-postobon' },
            { sideId: 'yucas-crocantes', drinkId: 'soda-lulo' },
          ],
        ],
      ],
      orderIdempotencyKey: 'uuid-keep',
    })
  );
  assert.ok(sanitized);
  assert.equal(sanitized.itemModifiers.has('orphan-id'), false);
  assert.deepEqual(sanitized.itemModifiers.get('bogotana-clasica'), {
    without: ['Sin Tomate'],
    extras: ['doble-queso'],
  });
  assert.equal(sanitized.combosByProduct.get('bogotana-clasica')?.length, 1);
  assert.equal(sanitized.orderIdempotencyKey, 'uuid-keep');
  assert.equal(sanitized.itemNotes.size, 0);

  // Notes sanitization: prunes orphaned notes, drops blanks, and caps at 240 chars
  const sanitizedNotes = deserializeCartState(
    JSON.stringify({
      version: 1,
      cart: [
        [
          'bogotana-clasica',
          {
            product: makeProduct({
              id: 'bogotana-clasica',
              category_id: 'burgers',
              name: 'Bogotana',
              base_price: 16.5,
            }),
            quantity: 1,
          },
        ],
      ],
      itemModifiers: [],
      itemNotes: [
        ['orphan-id', 'Debe eliminarse'],
        ['bogotana-clasica', 'a'.repeat(300)],
      ],
      combosByProduct: [],
      orderIdempotencyKey: 'uuid-notes',
    })
  );
  assert.ok(sanitizedNotes);
  assert.equal(sanitizedNotes.itemNotes.has('orphan-id'), false);
  assert.equal(sanitizedNotes.itemNotes.get('bogotana-clasica')?.length, 240);
});

test('reconciling hydrated localStorage cart against updated catalog detects 86 items, sold-out combo children, and price changes', () => {
  const storage = new MemoryStorage();
  const burgerOld = makeProduct({
    id: 'bogotana-clasica',
    category_id: 'burgers',
    name: 'La Bogotana Clásica 2.0',
    base_price: 16.5,
  });
  const dogOld = makeProduct({
    id: 'callejero-monumental',
    category_id: 'dogs',
    name: 'El Callejero Monumental',
    base_price: 12.5,
  });

  // Persist before page reload
  savePersistedCart(
    {
      cart: new Map([
        [burgerOld.id, { product: burgerOld, quantity: 1 }],
        [dogOld.id, { product: dogOld, quantity: 1 }],
      ]),
      itemModifiers: new Map(),
      combosByProduct: new Map([
        [burgerOld.id, [{ sideId: 'papas-rusticas', drinkId: 'limonada-panela' }]],
      ]),
      orderIdempotencyKey: 'reload-uuid-1',
    },
    storage
  );

  // Hydrate after reload
  const hydrated = loadPersistedCart(storage)!;
  assert.equal(hydrated.orderIdempotencyKey, 'reload-uuid-1');

  // Fresh /api/menu: burger price increased to $18.00, dog is 86'd, limonada-panela is 86'd
  const liveCategories: CategoryWithProducts[] = [
    {
      id: 'burgers',
      name: 'Hamburguesas',
      display_order: 1,
      is_active: true,
      products: [{ ...burgerOld, base_price: 18.0 }],
    },
    {
      id: 'sides',
      name: 'Acompañamientos',
      display_order: 5,
      is_active: true,
      products: [
        makeProduct({
          id: 'papas-rusticas',
          category_id: 'sides',
          name: 'Papas Rústicas',
          base_price: 5.5,
        }),
      ],
    },
    {
      id: 'drinks',
      name: 'Bebidas',
      display_order: 6,
      is_active: true,
      products: [
        makeProduct({
          id: 'gaseosa-postobon',
          category_id: 'drinks',
          name: 'Gaseosa Postobón',
          base_price: 3.5,
        }),
      ],
    },
  ];

  const reconciled = reconcileCartWithCatalog(
    hydrated.cart,
    hydrated.combosByProduct,
    buildProductsById(liveCategories),
    buildComboOptions(liveCategories)
  );

  assert.equal(reconciled.changed, true);
  assert.deepEqual(reconciled.priceChangedProductIds, ['bogotana-clasica']);
  assert.equal(reconciled.nextCart.get('bogotana-clasica')?.product.base_price, 18.0);
  assert.deepEqual(reconciled.unavailableProductIds, ['callejero-monumental']);
  assert.deepEqual(reconciled.unavailableComboRefs, [
    {
      productId: 'bogotana-clasica',
      comboIndex: 0,
      field: 'drinkId',
      missingId: 'limonada-panela',
    },
  ]);

  // Verify serializeCartState clears idempotency key when cart is empty
  const emptySerialized = JSON.parse(
    serializeCartState({
      cart: new Map(),
      itemModifiers: new Map(),
      combosByProduct: new Map(),
      orderIdempotencyKey: 'should-clear',
    })
  );
  assert.equal(emptySerialized.orderIdempotencyKey, null);
});
