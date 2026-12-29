import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { CategoryWithProducts, Product } from '../types/domain.ts';
import {
  COMBO_DISCOUNT_CAD,
  INITIAL_IDEMPOTENCY_STATE,
  MAX_ITEM_NOTE_LENGTH,
  buildComboOptions,
  buildOrderItemsPayload,
  buildProductsById,
  computeCartTotals,
  computeMainComboStats,
  ensureIdempotencyKey,
  getExtrasForCategory,
  isMainDish,
  normalizeItemNote,
  onCartMutated,
  onOrderSubmissionError,
  reconcileCartWithCatalog,
  resetIdempotencySession,
  validateComboChildren,
  validateExtrasForCategory,
} from '../lib/kiosk/cart.ts';
import type { CartEntry, ComboItemConfig, ItemModifiers } from '../lib/kiosk/cart.ts';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const SEED_SQL_PATH = path.join(ROOT_DIR, 'lib', 'db', 'seed.sql');

function parseSeedCatalog(): CategoryWithProducts[] {
  const sql = fs.readFileSync(SEED_SQL_PATH, 'utf8');
  const productsMatch = sql.match(
    /INSERT INTO products\s*\([^)]+\)\s*VALUES([\s\S]*?)ON CONFLICT/i
  );
  assert.ok(productsMatch, 'Could not locate products INSERT block in seed.sql');

  const categoryNames: Record<string, string> = {
    burgers: 'Hamburguesas Criollas',
    dogs: 'Perros Calientes Salvajes',
    salchipapas: 'Salchipapas Monumentales',
    pizzas: 'Pizzas Carnívoras',
    sides: 'Acompañamientos & Entradas',
    drinks: 'Bebidas Artesanales',
    desserts: 'Postres Rápidos',
  };

  const catMap = new Map<string, CategoryWithProducts>();
  Object.entries(categoryNames).forEach(([id, name], idx) => {
    catMap.set(id, {
      id,
      name,
      display_order: idx + 1,
      is_active: true,
      products: [],
    });
  });

  const rowRegex = /^\s*\('([^']+)'\s*,\s*'([^']+)'\s*,\s*'([^']+)'\s*,\s*'[^']*'\s*,\s*([0-9]+(?:\.[0-9]+)?)\s*,\s*'([^']+)'\s*,\s*(true|false)\)/gm;
  let match: RegExpExecArray | null;
  while ((match = rowRegex.exec(productsMatch[1])) !== null) {
    const [, id, categoryId, name, priceStr, imageUrl, availStr] = match;
    const cat = catMap.get(categoryId);
    if (!cat) continue;
    cat.products.push({
      id,
      category_id: categoryId,
      category: cat.name,
      name,
      base_price: Number(priceStr),
      image_url: imageUrl,
      is_available: availStr === 'true',
    });
  }

  return Array.from(catMap.values());
}

function makeProduct(overrides: Partial<Product> & Pick<Product, 'id' | 'category_id' | 'name' | 'base_price'>): Product {
  return {
    is_available: true,
    ...overrides,
  };
}

test('buildComboOptions derives exact seed.sql prices and deltas (limonada-panela & soda-lulo = +$2.00)', () => {
  const categories = parseSeedCatalog();
  const bundle = buildComboOptions(categories);

  assert.equal(bundle.isComboAvailable, true);
  assert.deepEqual(bundle.defaultCombo, {
    sideId: 'papas-rusticas',
    drinkId: 'gaseosa-postobon',
  });
  // 5.50 (papas-rusticas) + 3.50 (gaseosa-postobon) - 1.50 (COMBO_DISCOUNT_CAD) = 7.50
  assert.equal(bundle.baseComboPrice, 7.5);

  const sidesById = new Map(bundle.sides.map((s) => [s.id, s]));
  assert.equal(bundle.sides.length, 4);
  assert.equal(sidesById.get('papas-rusticas')?.basePrice, 5.5);
  assert.equal(sidesById.get('papas-rusticas')?.delta, 0);
  assert.equal(sidesById.get('arepitas-choclo')?.basePrice, 6.0);
  assert.equal(sidesById.get('arepitas-choclo')?.delta, 0.5);
  assert.equal(sidesById.get('yucas-crocantes')?.basePrice, 6.5);
  assert.equal(sidesById.get('yucas-crocantes')?.delta, 1.0);
  assert.equal(sidesById.get('empanaditas-criollas')?.basePrice, 7.5);
  assert.equal(sidesById.get('empanaditas-criollas')?.delta, 2.0);

  const drinksById = new Map(bundle.drinks.map((d) => [d.id, d]));
  assert.equal(bundle.drinks.length, 5);
  assert.equal(drinksById.get('gaseosa-postobon')?.basePrice, 3.5);
  assert.equal(drinksById.get('gaseosa-postobon')?.delta, 0);
  assert.equal(drinksById.get('malta-leche-condensada')?.basePrice, 4.5);
  assert.equal(drinksById.get('malta-leche-condensada')?.delta, 1.0);
  assert.equal(drinksById.get('limonada-panela')?.basePrice, 5.5);
  assert.equal(drinksById.get('limonada-panela')?.delta, 2.0);
  assert.equal(drinksById.get('soda-lulo')?.basePrice, 5.5);
  assert.equal(drinksById.get('soda-lulo')?.delta, 2.0);
  assert.equal(drinksById.get('limonada-coco')?.basePrice, 6.5);
  assert.equal(drinksById.get('limonada-coco')?.delta, 3.0);
});

test('buildComboOptions dynamically shifts defaultCombo, baseComboPrice, and deltas when cheapest option is sold out or repriced', () => {
  const categories = parseSeedCatalog();
  const sidesCat = categories.find((c) => c.id === 'sides')!;
  const drinksCat = categories.find((c) => c.id === 'drinks')!;

  // Mark papas-rusticas unavailable (86) and bump limonada-panela to $6.50
  sidesCat.products = sidesCat.products.map((p) =>
    p.id === 'papas-rusticas' ? { ...p, is_available: false } : p
  );
  drinksCat.products = drinksCat.products.map((p) =>
    p.id === 'limonada-panela' ? { ...p, base_price: 6.5 } : p
  );

  const bundle = buildComboOptions(categories);
  assert.equal(bundle.isComboAvailable, true);
  assert.deepEqual(bundle.defaultCombo, {
    sideId: 'arepitas-choclo',
    drinkId: 'gaseosa-postobon',
  });
  // 6.00 (arepitas-choclo) + 3.50 (gaseosa-postobon) - 1.50 = 8.00
  assert.equal(bundle.baseComboPrice, 8.0);
  assert.equal(bundle.sides.find((s) => s.id === 'arepitas-choclo')?.delta, 0);
  assert.equal(bundle.sides.find((s) => s.id === 'yucas-crocantes')?.delta, 0.5);
  assert.equal(bundle.drinks.find((d) => d.id === 'limonada-panela')?.delta, 3.0);
});

test('buildComboOptions sets isComboAvailable = false when all sides or all drinks are exhausted or category is inactive', () => {
  const noDrinksCategories = parseSeedCatalog().map((cat) =>
    cat.id === 'drinks'
      ? { ...cat, products: cat.products.map((p) => ({ ...p, is_available: false })) }
      : cat
  );
  const noDrinks = buildComboOptions(noDrinksCategories);
  assert.equal(noDrinks.isComboAvailable, false);
  assert.equal(noDrinks.defaultCombo, null);
  assert.equal(noDrinks.baseComboPrice, 0);
  assert.equal(noDrinks.drinks.length, 0);
  assert.equal(noDrinks.sides.length, 4);

  const noSidesCategories = parseSeedCatalog().map((cat) =>
    cat.id === 'sides' ? { ...cat, products: [] } : cat
  );
  const noSides = buildComboOptions(noSidesCategories);
  assert.equal(noSides.isComboAvailable, false);
  assert.equal(noSides.defaultCombo, null);
  assert.equal(noSides.baseComboPrice, 0);

  const inactiveDrinks = parseSeedCatalog().map((cat) =>
    cat.id === 'drinks' ? { ...cat, is_active: false } : cat
  );
  assert.equal(buildComboOptions(inactiveDrinks).isComboAvailable, false);

  assert.equal(buildComboOptions([]).isComboAvailable, false);
});

test('buildComboOptions clamps baseComboPrice to 0 and assigns fallback icons for new products', () => {
  const categories: CategoryWithProducts[] = [
    {
      id: 'sides',
      name: 'Sides',
      display_order: 1,
      is_active: true,
      products: [makeProduct({ id: 'custom-side', category_id: 'sides', name: 'Patacón Mini', base_price: 0.5 })],
    },
    {
      id: 'drinks',
      name: 'Drinks',
      display_order: 2,
      is_active: true,
      products: [makeProduct({ id: 'custom-drink', category_id: 'drinks', name: 'Agua', base_price: 0.5 })],
    },
  ];
  const bundle = buildComboOptions(categories);
  assert.equal(bundle.isComboAvailable, true);
  assert.equal(bundle.baseComboPrice, 0);
  assert.equal(bundle.sides[0].icon, '🍟');
  assert.equal(bundle.drinks[0].icon, '🥤');
});

test('computeCartTotals matches DB authoritative prices for limonada-panela, soda-lulo, extras, and live catalog updates', () => {
  const categories = parseSeedCatalog();
  const productsById = buildProductsById(categories);
  const burger = productsById.get('bogotana-clasica')!;

  const cart = new Map<string, CartEntry>([
    [burger.id, { product: burger, quantity: 2 }],
  ]);
  const combosByProduct = new Map<string, ComboItemConfig[]>([
    [
      burger.id,
      [
        { sideId: 'papas-rusticas', drinkId: 'limonada-panela' },
        { sideId: 'empanaditas-criollas', drinkId: 'soda-lulo' },
      ],
    ],
  ]);
  const itemModifiers = new Map<string, ItemModifiers>([
    [burger.id, { without: ['Sin Cebolla'], extras: ['doble-queso'] }],
  ]);

  const totals = computeCartTotals(cart, combosByProduct, itemModifiers, productsById);
  // 2 * (16.50 + 2.00) = 37.00
  // Combo 1: 5.50 + 5.50 = 11.00
  // Combo 2: 7.50 + 5.50 = 13.00
  // Gross subtotal = 61.00; Discount = 2 * 1.50 = 3.00; Total = 58.00
  assert.equal(totals.totalItems, 6);
  assert.equal(totals.subtotalAmount, 61.0);
  assert.equal(totals.totalComboDiscount, COMBO_DISCOUNT_CAD * 2);
  assert.equal(totals.totalAmount, 58.0);

  // Live price update via productsById overrides stale cart entry price
  const updatedProductsById = new Map(productsById);
  updatedProductsById.set(burger.id, { ...burger, base_price: 18.0 });
  updatedProductsById.set('limonada-panela', {
    ...productsById.get('limonada-panela')!,
    base_price: 6.5,
  });

  const liveTotals = computeCartTotals(cart, combosByProduct, itemModifiers, updatedProductsById);
  // 2 * (18.00 + 2.00) + (5.50 + 6.50) + (7.50 + 5.50) = 40 + 12 + 13 = 65.00; minus 3.00 = 62.00
  assert.equal(liveTotals.subtotalAmount, 65.0);
  assert.equal(liveTotals.totalAmount, 62.0);
});

test('computeCartTotals guards edge cases: excess combos, non-main dishes (pizzas), and missing combo children', () => {
  const categories = parseSeedCatalog();
  const productsById = buildProductsById(categories);
  const burger = productsById.get('bogotana-clasica')!;
  const pizza = productsById.get('pizza-pepperoni-doble')!;

  // Excess combo slots (2 combos on qty 1) + combo mistakenly attached to pizza
  const cart = new Map<string, CartEntry>([
    [burger.id, { product: burger, quantity: 1 }],
    [pizza.id, { product: pizza, quantity: 1 }],
  ]);
  const combosByProduct = new Map<string, ComboItemConfig[]>([
    [
      burger.id,
      [
        { sideId: 'papas-rusticas', drinkId: 'gaseosa-postobon' },
        { sideId: 'yucas-crocantes', drinkId: 'soda-lulo' },
      ],
    ],
    [pizza.id, [{ sideId: 'papas-rusticas', drinkId: 'gaseosa-postobon' }]],
  ]);

  const totals = computeCartTotals(cart, combosByProduct, new Map(), productsById);
  // Burger (16.50) + 1 clamped combo (5.50 + 3.50) + Pizza (19.50) = 45.00; discount = 1.50; total = 43.50
  assert.equal(totals.totalItems, 4);
  assert.equal(totals.subtotalAmount, 45.0);
  assert.equal(totals.totalComboDiscount, 1.5);
  assert.equal(totals.totalAmount, 43.5);

  // Missing drink in productsById must not apply phantom combo discount
  const partialCatalog = new Map(productsById);
  partialCatalog.delete('gaseosa-postobon');
  const partialTotals = computeCartTotals(
    new Map([[burger.id, { product: burger, quantity: 1 }]]),
    new Map([[burger.id, [{ sideId: 'papas-rusticas', drinkId: 'gaseosa-postobon' }]]]),
    new Map(),
    partialCatalog
  );
  assert.equal(partialTotals.totalComboDiscount, 0);
  assert.equal(partialTotals.totalAmount, 22.0); // 16.50 + 5.50

  // Backwards compatibility when productsById is omitted for solo items
  const soloTotals = computeCartTotals(
    new Map([[pizza.id, { product: pizza, quantity: 2 }]]),
    new Map(),
    new Map()
  );
  assert.equal(soloTotals.totalItems, 2);
  assert.equal(soloTotals.totalAmount, 39.0);
});

test('validateComboChildren enforces exactly 1 available side and 1 available drink on eligible main dishes', () => {
  const sideA = { id: 'papas-rusticas', category_id: 'sides', is_available: true };
  const sideB = { id: 'yucas-crocantes', category_id: 'sides', is_available: true };
  const drinkA = { id: 'gaseosa-postobon', category_id: 'drinks', is_available: true };
  const drinkB = { id: 'soda-lulo', category_id: 'drinks', is_available: true };
  const dessert = { id: 'oblea-septima', category_id: 'desserts', is_available: true };
  const soldOutDrink = { id: 'limonada-coco', category_id: 'drinks', is_available: false };

  // Valid combos on burgers, dogs, salchipapas (order-independent)
  assert.equal(validateComboChildren('burgers', 1, [sideA, drinkA], 'bogotana-clasica').valid, true);
  assert.equal(validateComboChildren('dogs', 1, [drinkA, sideA], 'callejero-monumental').valid, true);
  assert.equal(validateComboChildren('salchipapas', 1, [sideB, drinkB], 'salchipapa-clasica').valid, true);

  // Rejects duplicate categories (2 sides + 1 drink, 1 side + 2 drinks, 2 sides, 2 drinks)
  const dupSidesWithDrink = validateComboChildren('burgers', 1, [sideA, sideB, drinkA], 'bogotana-clasica');
  assert.equal(dupSidesWithDrink.valid, false);
  assert.match(dupSidesWithDrink.error ?? '', /exactly 1 side and 1 drink/i);

  const dupDrinksWithSide = validateComboChildren('burgers', 1, [sideA, drinkA, drinkB], 'bogotana-clasica');
  assert.equal(dupDrinksWithSide.valid, false);

  assert.equal(validateComboChildren('burgers', 1, [sideA, sideB], 'bogotana-clasica').valid, false);
  assert.equal(validateComboChildren('burgers', 1, [drinkA, drinkB], 'bogotana-clasica').valid, false);

  // Rejects incomplete children
  assert.equal(validateComboChildren('burgers', 1, [sideA], 'bogotana-clasica').valid, false);
  assert.equal(validateComboChildren('burgers', 1, [drinkA], 'bogotana-clasica').valid, false);
  assert.equal(validateComboChildren('burgers', 1, [], 'bogotana-clasica').valid, false);

  // Rejects foreign category child (e.g. dessert)
  const foreignChild = validateComboChildren('burgers', 1, [sideA, dessert], 'bogotana-clasica');
  assert.equal(foreignChild.valid, false);
  assert.match(foreignChild.error ?? '', /sides.*drinks/i);

  // Rejects unavailable or missing child
  assert.equal(validateComboChildren('burgers', 1, [sideA, soldOutDrink], 'bogotana-clasica').valid, false);
  assert.equal(validateComboChildren('burgers', 1, [sideA, null], 'bogotana-clasica').valid, false);

  // Rejects ineligible parent category (pizzas, sides, drinks, desserts)
  assert.equal(validateComboChildren('pizzas', 1, [sideA, drinkA], 'pizza-pepperoni-doble').valid, false);
  assert.equal(validateComboChildren('drinks', 1, [sideA, drinkA], 'soda-lulo').valid, false);

  // Rejects parent quantity != 1
  assert.equal(validateComboChildren('burgers', 2, [sideA, drinkA], 'bogotana-clasica').valid, false);
});

test('isMainDish, computeMainComboStats, and buildOrderItemsPayload stay consistent for mixed carts', () => {
  assert.equal(isMainDish('burgers'), true);
  assert.equal(isMainDish('dogs'), true);
  assert.equal(isMainDish('salchipapas'), true);
  assert.equal(isMainDish('pizzas'), false);
  assert.equal(isMainDish('sides'), false);
  assert.equal(isMainDish('drinks'), false);
  assert.equal(isMainDish('desserts'), false);

  const productsById = buildProductsById(parseSeedCatalog());
  const burger = productsById.get('bogotana-clasica')!;
  const pizza = productsById.get('pizza-pepperoni-doble')!;

  const cart = new Map<string, CartEntry>([
    [burger.id, { product: burger, quantity: 3 }],
    [pizza.id, { product: pizza, quantity: 1 }],
  ]);
  const combos = new Map<string, ComboItemConfig[]>([
    [
      burger.id,
      [
        { sideId: 'papas-rusticas', drinkId: 'limonada-panela' },
        { sideId: 'yucas-crocantes', drinkId: 'soda-lulo' },
      ],
    ],
  ]);
  const mods = new Map<string, ItemModifiers>([
    [burger.id, { without: ['Sin Tomate'], extras: ['huevo-criollo'] }],
  ]);

  const stats = computeMainComboStats(cart, combos);
  assert.deepEqual(stats, {
    totalMains: 3,
    activeCombosCount: 2,
    mainsWithoutComboCount: 1,
  });

  const payload = buildOrderItemsPayload(cart, combos, mods);
  assert.equal(payload.length, 4);
  assert.deepEqual(payload[0], {
    product_id: 'bogotana-clasica',
    quantity: 1,
    modifiers: { without: ['Sin Tomate'], extras: ['huevo-criollo'] },
    combo_children: [{ product_id: 'papas-rusticas' }, { product_id: 'limonada-panela' }],
  });
  assert.deepEqual(payload[1], {
    product_id: 'bogotana-clasica',
    quantity: 1,
    modifiers: { without: ['Sin Tomate'], extras: ['huevo-criollo'] },
    combo_children: [{ product_id: 'yucas-crocantes' }, { product_id: 'soda-lulo' }],
  });
  assert.deepEqual(payload[2], {
    product_id: 'bogotana-clasica',
    quantity: 1,
    modifiers: { without: ['Sin Tomate'], extras: ['huevo-criollo'] },
  });
  assert.deepEqual(payload[3], {
    product_id: 'pizza-pepperoni-doble',
    quantity: 1,
  });
});

test('reconcileCartWithCatalog refreshes live prices/metadata and avoids unnecessary mutations when unchanged', () => {
  const categories = parseSeedCatalog();
  const productsById = buildProductsById(categories);
  const comboOptions = buildComboOptions(categories);
  const burger = productsById.get('bogotana-clasica')!;

  const cart = new Map<string, CartEntry>([
    [burger.id, { product: { ...burger }, quantity: 1 }],
  ]);

  // No-op when catalog matches cart entry
  const noChange = reconcileCartWithCatalog(cart, new Map(), productsById, comboOptions);
  assert.equal(noChange.changed, false);
  assert.equal(noChange.nextCart, cart);
  assert.deepEqual(noChange.unavailableProductIds, []);
  assert.deepEqual(noChange.unavailableComboRefs, []);
  assert.deepEqual(noChange.priceChangedProductIds, []);

  // Live catalog update changes price and name
  const updatedCatalog = new Map(productsById);
  updatedCatalog.set(burger.id, {
    ...burger,
    name: 'La Bogotana Clásica 3.0',
    base_price: 18.25,
    image_url: '/images/products/bogotana-v3.jpeg',
  });

  const reconciled = reconcileCartWithCatalog(cart, new Map(), updatedCatalog, comboOptions);
  assert.equal(reconciled.changed, true);
  assert.deepEqual(reconciled.priceChangedProductIds, [burger.id]);
  assert.deepEqual(reconciled.unavailableProductIds, []);
  assert.equal(reconciled.nextCart.get(burger.id)?.product.base_price, 18.25);
  assert.equal(reconciled.nextCart.get(burger.id)?.product.name, 'La Bogotana Clásica 3.0');
  assert.equal(
    reconciled.nextCart.get(burger.id)?.product.image_url,
    '/images/products/bogotana-v3.jpeg'
  );

  // Second pass against the updated cart is stable (no infinite loop)
  const secondPass = reconcileCartWithCatalog(
    reconciled.nextCart,
    new Map(),
    updatedCatalog,
    comboOptions
  );
  assert.equal(secondPass.changed, false);
  assert.equal(secondPass.nextCart, reconciled.nextCart);
});

test('reconcileCartWithCatalog detects sold-out main items and sold-out combo sides/drinks, and recovers when restocked', () => {
  const categories = parseSeedCatalog();
  const productsById = buildProductsById(categories);
  const burger = productsById.get('bogotana-clasica')!;
  const dog = productsById.get('callejero-monumental')!;

  const cart = new Map<string, CartEntry>([
    [burger.id, { product: { ...burger }, quantity: 2 }],
    [dog.id, { product: { ...dog }, quantity: 1 }],
  ]);
  const combos = new Map<string, ComboItemConfig[]>([
    [
      burger.id,
      [
        { sideId: 'papas-rusticas', drinkId: 'gaseosa-postobon' },
        { sideId: 'yucas-crocantes', drinkId: 'limonada-panela' },
      ],
    ],
  ]);

  // Simulate /admin marking dog as 86 (removed from GET /api/menu) and limonada-panela as 86
  const updatedCategories = categories.map((cat) => ({
    ...cat,
    products: cat.products.filter(
      (p) => p.id !== dog.id && p.id !== 'limonada-panela'
    ),
  }));
  const liveProductsById = buildProductsById(updatedCategories);
  const liveComboOptions = buildComboOptions(updatedCategories);

  const result = reconcileCartWithCatalog(cart, combos, liveProductsById, liveComboOptions);
  assert.equal(result.changed, true);
  assert.deepEqual(result.unavailableProductIds, [dog.id]);
  assert.equal(result.nextCart.get(dog.id)?.product.is_available, false);
  assert.deepEqual(result.unavailableComboRefs, [
    {
      productId: burger.id,
      comboIndex: 1,
      field: 'drinkId',
      missingId: 'limonada-panela',
    },
  ]);

  // Also detects explicitly is_available === false even if product stays in productsById
  const explicitUnavailable = new Map(liveProductsById);
  explicitUnavailable.set(burger.id, { ...burger, is_available: false });
  const explicitResult = reconcileCartWithCatalog(cart, combos, explicitUnavailable, liveComboOptions);
  assert.deepEqual(explicitResult.unavailableProductIds, [burger.id, dog.id]);

  // Restocking dog restores is_available = true and clears unavailableProductIds
  const restocked = reconcileCartWithCatalog(
    result.nextCart,
    new Map([[burger.id, [{ sideId: 'papas-rusticas', drinkId: 'gaseosa-postobon' }]]]),
    productsById,
    buildComboOptions(categories)
  );
  assert.equal(restocked.changed, true);
  assert.deepEqual(restocked.unavailableProductIds, []);
  assert.deepEqual(restocked.unavailableComboRefs, []);
  assert.equal(restocked.nextCart.get(dog.id)?.product.is_available, true);
});

test('idempotency key session matrix: persists across retries/5xx/network errors and rotates on post-400 cart edit or reset', () => {
  let counter = 0;
  const gen = () => `uuid-${++counter}`;

  // 1. Empty initial state -> adding first item generates uuid-1
  let state = INITIAL_IDEMPOTENCY_STATE;
  assert.equal(state.key, null);

  state = onCartMutated(state, 1, gen);
  assert.equal(state.key, 'uuid-1');
  assert.equal(state.rotateOnNextCartEdit, false);

  // 2. Adding more items or editing before any 400 keeps uuid-1
  state = onCartMutated(state, 2, gen);
  assert.equal(state.key, 'uuid-1');

  // 3. ensureIdempotencyKey returns identical uuid-1 (double-click safe)
  const ensured1 = ensureIdempotencyKey(state, gen);
  assert.equal(ensured1.key, 'uuid-1');
  state = ensured1.state;

  // 4. Network drop (null), timeout (408), rate limit (429), and 5xx preserve uuid-1
  for (const status of [null, 408, 429, 500, 502, 503]) {
    state = onOrderSubmissionError(state, status);
    assert.equal(state.key, 'uuid-1');
    assert.equal(state.rotateOnNextCartEdit, false);
    assert.equal(ensureIdempotencyKey(state, gen).key, 'uuid-1');
  }

  // 5. Definitive 400 flags rotation; next cart edit rotates to uuid-2
  state = onOrderSubmissionError(state, 400);
  assert.equal(state.key, 'uuid-1');
  assert.equal(state.rotateOnNextCartEdit, true);

  state = onCartMutated(state, 1, gen);
  assert.equal(state.key, 'uuid-2');
  assert.equal(state.rotateOnNextCartEdit, false);

  // Subsequent edit after rotation preserves uuid-2
  state = onCartMutated(state, 2, gen);
  assert.equal(state.key, 'uuid-2');

  // 6. Emptying cart clears key to null; next item gets uuid-3
  state = onCartMutated(state, 0, gen);
  assert.equal(state.key, null);
  state = onCartMutated(state, 1, gen);
  assert.equal(state.key, 'uuid-3');

  // 7. resetIdempotencySession clears key; ensureIdempotencyKey on null generates uuid-4
  state = resetIdempotencySession();
  assert.equal(state.key, null);
  const ensuredFromEmpty = ensureIdempotencyKey(state, gen);
  assert.equal(ensuredFromEmpty.key, 'uuid-4');
  assert.equal(ensuredFromEmpty.state.key, 'uuid-4');
});

test('normalizeItemNote and buildOrderItemsPayload handle per-item notes (combo + solo, trim, omit blank, cap 240 chars)', () => {
  assert.equal(MAX_ITEM_NOTE_LENGTH, 240);
  assert.equal(normalizeItemNote(undefined), undefined);
  assert.equal(normalizeItemNote('    '), undefined);
  assert.equal(normalizeItemNote('  Salsas aparte  '), 'Salsas aparte');

  const longNote = 'x'.repeat(300);
  assert.equal(normalizeItemNote(longNote)?.length, 240);

  const productsById = buildProductsById(parseSeedCatalog());
  const burger = productsById.get('bogotana-clasica')!;
  const pizza = productsById.get('pizza-pepperoni-doble')!;
  const drink = productsById.get('soda-lulo')!;

  const cart = new Map<string, CartEntry>([
    [burger.id, { product: burger, quantity: 2 }],
    [pizza.id, { product: pizza, quantity: 1 }],
    [drink.id, { product: drink, quantity: 1 }],
  ]);
  const combos = new Map<string, ComboItemConfig[]>([
    [burger.id, [{ sideId: 'papas-rusticas', drinkId: 'limonada-panela' }]],
  ]);
  const notes = new Map<string, string>([
    [burger.id, '  Bien cocida, salsas aparte  '],
    [pizza.id, longNote],
    [drink.id, '   '],
  ]);

  const payload = buildOrderItemsPayload(cart, combos, new Map(), notes);
  assert.equal(payload.length, 4);

  // Combo parent line carries trimmed note
  assert.equal(payload[0].product_id, burger.id);
  assert.equal(payload[0].notes, 'Bien cocida, salsas aparte');
  assert.equal(payload[0].combo_children?.length, 2);

  // Solo burger line carries same trimmed note
  assert.equal(payload[1].product_id, burger.id);
  assert.equal(payload[1].notes, 'Bien cocida, salsas aparte');

  // Pizza note is capped at 240 chars
  assert.equal(payload[2].product_id, pizza.id);
  assert.equal(payload[2].notes?.length, 240);

  // Whitespace-only note on drink is omitted completely
  assert.equal(payload[3].product_id, drink.id);
  assert.equal('notes' in payload[3], false);

  // OrderConfirmedModal renders item.notes in ticket summary
  const modalSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'app', 'kiosk', '_components', 'OrderConfirmedModal.tsx'),
    'utf8'
  );
  assert.match(modalSrc, /item\.notes/);
});

test('getExtrasForCategory separates criollo vs pizza extras and returns empty for sides, drinks, and desserts', () => {
  const criolloIds = ['doble-queso', 'extra-tocineta', 'huevo-criollo'];
  const pizzaIds = ['borde-queso', 'extra-pepperoni', 'salsa-rosada-extra', 'mantequilla-ajo-borde'];

  for (const cat of ['burgers', 'dogs', 'salchipapas']) {
    assert.deepEqual(
      getExtrasForCategory(cat).map((e) => e.id),
      criolloIds
    );
  }

  const pizzaExtras = getExtrasForCategory('pizzas');
  assert.deepEqual(
    pizzaExtras.map((e) => e.id),
    pizzaIds
  );
  assert.equal(pizzaExtras.find((e) => e.id === 'borde-queso')?.price, 3.0);
  assert.equal(pizzaExtras.find((e) => e.id === 'extra-pepperoni')?.price, 2.5);
  assert.equal(pizzaExtras.find((e) => e.id === 'salsa-rosada-extra')?.price, 1.0);
  assert.equal(pizzaExtras.find((e) => e.id === 'mantequilla-ajo-borde')?.price, 1.0);

  for (const cat of ['sides', 'drinks', 'desserts']) {
    assert.deepEqual(getExtrasForCategory(cat), []);
  }
});

test('validateExtrasForCategory enforces category boundaries and computeCartTotals prices pizza extras accurately', () => {
  // Valid criollo extras on burgers (deduplicated)
  const validBurger = validateExtrasForCategory(['doble-queso', 'doble-queso', 'huevo-criollo'], 'burgers');
  assert.equal(validBurger.valid, true);
  assert.deepEqual(
    validBurger.resolvedExtras.map((e) => e.id),
    ['doble-queso', 'huevo-criollo']
  );

  // Valid pizza extras on pizzas
  const validPizza = validateExtrasForCategory(['borde-queso', 'salsa-rosada-extra'], 'pizzas');
  assert.equal(validPizza.valid, true);
  assert.equal(validPizza.resolvedExtras.length, 2);

  // Rejects cross-category extras (criollo on pizza, pizza on burger/drink/side)
  const eggOnPizza = validateExtrasForCategory(['huevo-criollo'], 'pizzas');
  assert.equal(eggOnPizza.valid, false);
  assert.match(eggOnPizza.error ?? '', /not allowed for category 'pizzas'/i);

  const crustOnBurger = validateExtrasForCategory(['borde-queso'], 'burgers');
  assert.equal(crustOnBurger.valid, false);
  assert.match(crustOnBurger.error ?? '', /not allowed for category 'burgers'/i);

  const crustOnDrink = validateExtrasForCategory(['borde-queso'], 'drinks');
  assert.equal(crustOnDrink.valid, false);

  const cheeseOnSide = validateExtrasForCategory(['doble-queso'], 'sides');
  assert.equal(cheeseOnSide.valid, false);

  const unknownExtra = validateExtrasForCategory(['extra-inexistente'], 'pizzas');
  assert.equal(unknownExtra.valid, false);
  assert.match(unknownExtra.error ?? '', /Invalid extra modifier ID/i);

  // computeCartTotals charges pizza extras accurately and ignores disallowed cross-category extras
  const productsById = buildProductsById(parseSeedCatalog());
  const pizza = productsById.get('pizza-pepperoni-doble')!; // $19.50
  const totals = computeCartTotals(
    new Map([[pizza.id, { product: pizza, quantity: 2 }]]),
    new Map(),
    new Map([
      [
        pizza.id,
        {
          without: ['Sin Salsa Rosada'],
          extras: ['borde-queso', 'salsa-rosada-extra', 'huevo-criollo'],
        },
      ],
    ]),
    productsById
  );
  // 2 * (19.50 + 3.00 + 1.00) = 47.00 (huevo-criollo ignored on pizza)
  assert.equal(totals.totalItems, 2);
  assert.equal(totals.totalComboDiscount, 0);
  assert.equal(totals.totalAmount, 47.0);
});
