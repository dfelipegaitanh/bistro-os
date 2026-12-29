import test from 'node:test';
import assert from 'node:assert/strict';
import type { OrderItemDetail, OrderSummary } from '../types/domain.ts';
import { ALL_RECIPES, RECIPE_CATEGORIES } from '../lib/recipes/index.ts';
import {
  CATEGORY_TO_STATION,
  KITCHEN_STATIONS,
  countOrdersByStation,
  doesItemMatchStation,
  filterOrdersByStation,
  getOrderStations,
  getStationForCategory,
  getStationForOrderItem,
  orderHasItemsForStation,
} from '../lib/kitchen/stations.ts';

function makeItem(
  overrides: Partial<OrderItemDetail> & Pick<OrderItemDetail, 'id' | 'product_id' | 'product_name'>
): OrderItemDetail {
  return {
    quantity: 1,
    unit_price: 10,
    subtotal: 10,
    ...overrides,
  };
}

function makeOrder(id: string, orderNumber: number, items: OrderItemDetail[]): OrderSummary {
  return {
    id,
    order_number: orderNumber,
    idempotency_key: `key-${id}`,
    customer_name: 'Cliente',
    status: 'PENDING',
    combo_discount: 0,
    total_amount: 25,
    items,
    created_at: '2026-12-27T12:00:00.000Z',
    updated_at: '2026-12-27T12:00:00.000Z',
  };
}

test('CATEGORY_TO_STATION maps all 7 categories cleanly and covers every recipe category', () => {
  assert.equal(RECIPE_CATEGORIES.length, 7);
  assert.equal(Object.keys(CATEGORY_TO_STATION).length, 7);

  assert.equal(getStationForCategory('burgers'), 'plancha');
  assert.equal(getStationForCategory('dogs'), 'plancha');
  assert.equal(getStationForCategory('salchipapas'), 'freidora');
  assert.equal(getStationForCategory('sides'), 'freidora');
  assert.equal(getStationForCategory('pizzas'), 'horno');
  assert.equal(getStationForCategory('drinks'), 'barra');
  assert.equal(getStationForCategory('desserts'), 'barra');
  assert.equal(getStationForCategory('unknown'), null);
  assert.equal(getStationForCategory(undefined), null);

  for (const cat of RECIPE_CATEGORIES) {
    assert.ok(
      getStationForCategory(cat.id),
      `Category "${cat.id}" is missing a station mapping`
    );
  }

  assert.deepEqual(
    KITCHEN_STATIONS.map((s) => s.id),
    ['all', 'plancha', 'freidora', 'horno', 'barra']
  );
});

test('all 68 dishes from ALL_RECIPES resolve to a valid kitchen station with or without explicit category_id', () => {
  assert.equal(ALL_RECIPES.length, 68);

  for (const recipe of ALL_RECIPES) {
    const withCategory = getStationForOrderItem({
      product_id: recipe.productId,
      category_id: recipe.categoryId,
    });
    const fallbackByProductId = getStationForOrderItem({
      product_id: recipe.productId,
    });

    assert.ok(withCategory, `Dish ${recipe.productId} failed station lookup with category_id`);
    assert.equal(
      fallbackByProductId,
      withCategory,
      `Fallback lookup for ${recipe.productId} should match explicit category_id station`
    );
  }
});

test('multi-station combo tickets appear in each involved station and distinguish matching vs non-matching items', () => {
  // Combo order: burger (plancha) + papas (freidora) + limonada (barra)
  const burgerItem = makeItem({
    id: 'i1',
    product_id: 'bogotana-clasica',
    product_name: 'La Bogotana Clásica 2.0',
    category_id: 'burgers',
  });
  const friesItem = makeItem({
    id: 'i2',
    product_id: 'papas-rusticas',
    product_name: 'Papas Rústicas',
    category_id: 'sides',
    combo_parent_id: 'i1',
  });
  const drinkItem = makeItem({
    id: 'i3',
    product_id: 'limonada-panela',
    product_name: 'Limonada de Panela',
    category_id: 'drinks',
    combo_parent_id: 'i1',
  });

  // Pizza-only order: pizza (horno)
  const pizzaItem = makeItem({
    id: 'i4',
    product_id: 'pizza-pepperoni-doble',
    product_name: 'La Doble Pepperoni Crocante',
    category_id: 'pizzas',
  });

  // Dessert + salchipapa order: salchipapa (freidora) + churros (barra)
  const salchiItem = makeItem({
    id: 'i5',
    product_id: 'salchipapa-clasica',
    product_name: 'Salchipapa Clásica Bogotana',
    category_id: 'salchipapas',
  });
  const dessertItem = makeItem({
    id: 'i6',
    product_id: 'churros-criollos',
    product_name: 'Churros Criollos',
    category_id: 'desserts',
  });

  const comboOrder = makeOrder('o-combo', 101, [burgerItem, friesItem, drinkItem]);
  const pizzaOrder = makeOrder('o-pizza', 102, [pizzaItem]);
  const mixedOrder = makeOrder('o-mixed', 103, [salchiItem, dessertItem]);
  const allOrders = [comboOrder, pizzaOrder, mixedOrder];

  // Combo spans plancha, freidora, barra (NOT horno)
  assert.deepEqual(getOrderStations(comboOrder), ['plancha', 'freidora', 'barra']);
  assert.equal(orderHasItemsForStation(comboOrder, 'plancha'), true);
  assert.equal(orderHasItemsForStation(comboOrder, 'freidora'), true);
  assert.equal(orderHasItemsForStation(comboOrder, 'barra'), true);
  assert.equal(orderHasItemsForStation(comboOrder, 'horno'), false);

  // Item-level highlight/attenuation checks inside comboOrder when viewing Freidora
  assert.equal(doesItemMatchStation(burgerItem, 'freidora'), false);
  assert.equal(doesItemMatchStation(friesItem, 'freidora'), true);
  assert.equal(doesItemMatchStation(drinkItem, 'freidora'), false);
  assert.equal(doesItemMatchStation(burgerItem, 'all'), true);

  // Filtering tickets per station
  assert.deepEqual(
    filterOrdersByStation(allOrders, 'all').map((o) => o.id),
    ['o-combo', 'o-pizza', 'o-mixed']
  );
  assert.deepEqual(
    filterOrdersByStation(allOrders, 'plancha').map((o) => o.id),
    ['o-combo']
  );
  assert.deepEqual(
    filterOrdersByStation(allOrders, 'freidora').map((o) => o.id),
    ['o-combo', 'o-mixed']
  );
  assert.deepEqual(
    filterOrdersByStation(allOrders, 'horno').map((o) => o.id),
    ['o-pizza']
  );
  assert.deepEqual(
    filterOrdersByStation(allOrders, 'barra').map((o) => o.id),
    ['o-combo', 'o-mixed']
  );

  // Station counters match filtered counts
  assert.deepEqual(countOrdersByStation(allOrders), {
    all: 3,
    plancha: 1,
    freidora: 2,
    horno: 1,
    barra: 2,
  });
});
