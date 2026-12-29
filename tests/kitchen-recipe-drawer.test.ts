import test from 'node:test';
import assert from 'node:assert/strict';
import type { OrderItemDetail } from '../types/domain.ts';
import { ALL_RECIPES, getRecipeByProductId } from '../lib/recipes/index.ts';
import {
  buildRecipeDrawerViewModel,
  createRecipeDrawerTarget,
  groupOrderItemsForTicket,
  matchesExclusionTerm,
} from '../lib/kitchen/recipeDrawer.ts';

function makeOrderItem(
  overrides: Partial<OrderItemDetail> & Pick<OrderItemDetail, 'id' | 'product_id' | 'product_name'>
): OrderItemDetail {
  return {
    quantity: 1,
    unit_price: 16.5,
    subtotal: 16.5,
    modifiers: { without: [], extras: [] },
    notes: null,
    combo_parent_id: null,
    ...overrides,
  };
}

test('createRecipeDrawerTarget extracts ticket context, trims notes, and sanitizes blank exclusions', () => {
  const item = makeOrderItem({
    id: 'oi-1',
    product_id: 'bogotana-clasica',
    product_name: 'La Bogotana Clásica 2.0',
    quantity: 2,
    modifiers: {
      without: ['Sin Cebolla', '   '],
      extras: [{ id: 'doble-queso', name: 'Doble Queso', price: 2.0 }],
    },
    notes: '  Salsas aparte y carne bien cocida  ',
  });

  const target = createRecipeDrawerTarget(
    { order_number: 108, customer_name: 'Camila' },
    item
  );

  assert.deepEqual(target, {
    orderNumber: 108,
    customerName: 'Camila',
    productId: 'bogotana-clasica',
    productName: 'La Bogotana Clásica 2.0',
    quantity: 2,
    without: ['Sin Cebolla'],
    extras: [{ id: 'doble-queso', name: 'Doble Queso' }],
    notes: 'Salsas aparte y carne bien cocida',
  });

  const blankNotesTarget = createRecipeDrawerTarget(
    { order_number: 109, customer_name: null },
    makeOrderItem({ id: 'oi-2', product_id: 'soda-lulo', product_name: 'Soda Lulo', notes: '   ' })
  );
  assert.equal(blankNotesTarget.notes, null);
  assert.equal(blankNotesTarget.customerName, null);
});

test('matchesExclusionTerm matches accent-insensitively and handles Sin Salsas without false positives', () => {
  assert.equal(matchesExclusionTerm('Cebolla grillé caramelizada', ['Sin Cebolla']), true);
  assert.equal(matchesExclusionTerm('Piña calada en panela', ['Sin Pina']), true);
  assert.equal(matchesExclusionTerm('Salsa tártara de la casa', ['Sin Salsas'], 'aderezo'), true);
  assert.equal(matchesExclusionTerm('Salchicha americana ahumada', ['Sin Salsas'], 'proteina'), false);
  assert.equal(matchesExclusionTerm('Carne Angus 160g', ['Sin Tomate'], 'proteina'), false);
});

test('buildRecipeDrawerViewModel flags excluded ingredients, deduplicates dough/marinade/dressing bases, and links manual', () => {
  const burgerRecipe = getRecipeByProductId('bogotana-clasica');
  assert.ok(burgerRecipe, 'bogotana-clasica recipe must exist');

  const target = createRecipeDrawerTarget(
    { order_number: 104, customer_name: 'Andrés' },
    makeOrderItem({
      id: 'oi-10',
      product_id: 'bogotana-clasica',
      product_name: burgerRecipe.title,
      modifiers: {
        without: ['Sin Cebolla', 'Sin Tomate'],
        extras: [{ id: 'extra-tocineta', name: 'Extra Tocineta', price: 2.5 }],
      },
      notes: 'Pan extra tostado',
    })
  );

  const vm = buildRecipeDrawerViewModel(burgerRecipe, target);
  assert.equal(vm.hasAlerts, true);
  assert.equal(vm.hasExtras, true);
  assert.equal(vm.fullManualHref, '/recipes/bogotana-clasica');

  const flagged = vm.ingredients.filter((i) => i.flaggedByExclusion);
  assert.ok(flagged.length >= 2, 'Expected cebolla and tomate ingredients to be flagged');
  assert.ok(
    vm.bases.every((b) => b.href.startsWith('/recipes/bases#')),
    'Every base link must point to /recipes/bases#<id>'
  );

  // Pizza with doughs + dressings must expose both in deduplicated bases list
  const pizzaRecipe = getRecipeByProductId('pizza-borde-queso-suprema');
  assert.ok(pizzaRecipe, 'pizza-borde-queso-suprema recipe must exist');
  const pizzaVm = buildRecipeDrawerViewModel(
    pizzaRecipe,
    createRecipeDrawerTarget(
      { order_number: 105, customer_name: 'Laura' },
      makeOrderItem({
        id: 'oi-11',
        product_id: pizzaRecipe.productId,
        product_name: pizzaRecipe.title,
      })
    )
  );
  assert.equal(pizzaVm.hasAlerts, false);
  assert.ok(pizzaVm.bases.some((b) => b.kind === 'masa'), 'Pizza drawer must include dough base');
  assert.ok(
    pizzaVm.bases.some((b) => b.kind === 'aderezo'),
    'Pizza drawer must include dressing/sauce bases'
  );
  const uniqueBaseIds = new Set(pizzaVm.bases.map((b) => b.id));
  assert.equal(uniqueBaseIds.size, pizzaVm.bases.length, 'Base links must be deduplicated');
});

test('buildRecipeDrawerViewModel succeeds for 100% of the 68 real recipes in ALL_RECIPES', () => {
  assert.equal(ALL_RECIPES.length, 68);

  for (const recipe of ALL_RECIPES) {
    const target = createRecipeDrawerTarget(
      { order_number: 200, customer_name: 'Test' },
      makeOrderItem({
        id: `oi-${recipe.productId}`,
        product_id: recipe.productId,
        product_name: recipe.title,
      })
    );
    const vm = buildRecipeDrawerViewModel(recipe, target);
    assert.equal(vm.fullManualHref, `/recipes/${recipe.productId}`);
    assert.ok(vm.ingredients.length > 0, `No ingredients for ${recipe.productId}`);
    assert.ok(vm.steps.length > 0, `No steps for ${recipe.productId}`);
    assert.ok(vm.steps.every((s) => s.visualCue.trim().length > 0));
    assert.ok(vm.platingLayers.length > 0, `No plating layers for ${recipe.productId}`);
  }
});

test('groupOrderItemsForTicket nests combo children under their parent and preserves orphan items safely', () => {
  const items: OrderItemDetail[] = [
    makeOrderItem({ id: 'p1', product_id: 'bogotana-clasica', product_name: 'Bogotana' }),
    makeOrderItem({
      id: 'c1',
      product_id: 'papas-rusticas',
      product_name: 'Papas',
      combo_parent_id: 'p1',
    }),
    makeOrderItem({
      id: 'c2',
      product_id: 'limonada-panela',
      product_name: 'Limonada',
      combo_parent_id: 'p1',
    }),
    makeOrderItem({ id: 'p2', product_id: 'pizza-pepperoni-doble', product_name: 'Pepperoni' }),
    makeOrderItem({
      id: 'orphan',
      product_id: 'yucas-crocantes',
      product_name: 'Yucas',
      combo_parent_id: 'missing-parent',
    }),
  ];

  const { parents, childrenByParent } = groupOrderItemsForTicket(items);
  assert.deepEqual(
    parents.map((p) => p.id),
    ['p1', 'p2', 'orphan']
  );
  assert.deepEqual(
    (childrenByParent.get('p1') || []).map((c) => c.id),
    ['c1', 'c2']
  );
  assert.equal(childrenByParent.has('p2'), false);
});
