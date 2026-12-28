import test from 'node:test';
import assert from 'node:assert/strict';
import type { RecipeGuide } from '../types/recipes.ts';
import {
  calculatePrepList,
  formatPrepAmount,
  formatPrepListForClipboard,
  parseCompatibleAmount,
} from '../lib/recipes/prepCalculator.ts';

function makeSyntheticRecipe(overrides: Partial<RecipeGuide> & Pick<RecipeGuide, 'productId' | 'title'>): RecipeGuide {
  return {
    categoryId: 'burgers',
    categoryName: 'Test',
    subtitle: 'Test',
    imageUrl: '/images/products/bogotana-clasica.jpeg',
    difficulty: 'Fácil',
    prepMinutes: 5,
    cookMinutes: 5,
    totalMinutes: 10,
    servings: 1,
    equipment: [],
    ingredients: [],
    marinades: [],
    dressings: [],
    cookingSteps: [],
    platingLayers: [],
    platingSummary: '',
    chefTipsForBeginners: [],
    ...overrides,
  };
}

test('parseCompatibleAmount converts kg->g, L->ml, fractions, and rejects unquantified/compound amounts', () => {
  assert.deepEqual(parseCompatibleAmount('160g'), { value: 160, unit: 'g' });
  assert.deepEqual(parseCompatibleAmount('1.5 kg'), { value: 1500, unit: 'g' });
  assert.deepEqual(parseCompatibleAmount('0,5 kg'), { value: 500, unit: 'g' });
  assert.deepEqual(parseCompatibleAmount('250 ml'), { value: 250, unit: 'ml' });
  assert.deepEqual(parseCompatibleAmount('1.2 L'), { value: 1200, unit: 'ml' });
  assert.deepEqual(parseCompatibleAmount('2 cdas'), { value: 2, unit: 'cda' });
  assert.deepEqual(parseCompatibleAmount('1/2 cdta'), { value: 0.5, unit: 'cdta' });
  assert.deepEqual(parseCompatibleAmount('3/4 taza'), { value: 0.75, unit: 'taza' });
  assert.deepEqual(parseCompatibleAmount('3 unidades'), { value: 3, unit: 'unidad' });

  // Qualitative, ranges, compound expressions, and unknown units MUST return null (never NaN)
  const invalid = [
    '',
    'Al gusto',
    'al gusto',
    '1 pizca',
    '1 puñado pequeño',
    '25g + 15g',
    '1 L + 1 cda',
    '4-5 cubos',
    '2 tajadas',
    '1 botella (330 ml)',
    '160g total',
    '45g de cada uno',
  ];
  for (const sample of invalid) {
    assert.equal(parseCompatibleAmount(sample), null, `Expected "${sample}" to stay unquantified`);
  }
});

test('calculatePrepList consolidates kg+g and L+ml across recipes and isolates Al gusto / 1 pizca', () => {
  const customRecipes: RecipeGuide[] = [
    makeSyntheticRecipe({
      productId: 'r1',
      title: 'Plato Uno',
      ingredients: [
        { name: 'Carne Molida', amount: '0.5 kg', group: 'proteina' },
        { name: 'Caldo', amount: '0.25 L', group: 'base' },
        { name: 'Sal Marina', amount: '1 pizca', group: 'adobo' },
        { name: 'Salsa Especial', amount: 'Al gusto', group: 'aderezo' },
      ],
    }),
    makeSyntheticRecipe({
      productId: 'r2',
      title: 'Plato Dos',
      ingredients: [
        { name: 'carne molida', amount: '200g', group: 'proteina' },
        { name: 'Caldo', amount: '150 ml', group: 'base' },
      ],
    }),
  ];

  const result = calculatePrepList(
    [
      { productId: 'r1', quantity: 2 },
      { productId: 'r2', quantity: 3 },
      { productId: 'r2', quantity: 0 }, // ignored
      { productId: 'r2', quantity: -2 }, // ignored
      { productId: 'missing-id', quantity: 5 }, // ignored
    ],
    customRecipes
  );

  assert.equal(result.totalDishes, 5);

  const carne = result.quantifiedIngredients.find((i) => i.key === 'carne molida::g');
  assert.ok(carne);
  // 2 * 500g + 3 * 200g = 1600g
  assert.equal(carne.totalAmount, 1600);
  assert.deepEqual(carne.sources, ['Plato Dos', 'Plato Uno']);

  const caldo = result.quantifiedIngredients.find((i) => i.key === 'caldo::ml');
  assert.ok(caldo);
  // 2 * 250ml + 3 * 150ml = 950ml
  assert.equal(caldo.totalAmount, 950);

  // Unquantified items separated safely with zero NaN
  assert.equal(result.unquantifiedIngredients.length, 2);
  assert.deepEqual(
    result.unquantifiedIngredients.map((u) => u.amount).sort(),
    ['1 pizca', 'Al gusto']
  );
  for (const item of result.quantifiedIngredients) {
    assert.equal(Number.isFinite(item.totalAmount), true);
  }
});

test('calculatePrepList discovers bases from sides and desserts even with zero ingredient.baseId, and handles drinks with 0 bases cleanly', () => {
  const result = calculatePrepList([
    { productId: 'empanaditas-criollas', quantity: 5 },
    { productId: 'yucas-crocantes', quantity: 3 },
    { productId: 'churros-criollos', quantity: 4 },
    { productId: 'limonada-panela', quantity: 6 },
  ]);

  assert.equal(result.totalDishes, 18);
  assert.ok(result.bases.length > 0, 'Expected bases from sides/desserts even without baseId');

  // Verify bases discovered directly from marinades/dressings despite 0 ingredient.baseId
  const baseIds = new Set(result.bases.map((b) => b.baseId));
  for (const expectedId of [
    'adobo-criollo-res',
    'hogao-campesino',
    'aji-tomate-arbol',
    'suero-cebollino',
    'dip-cafe-caramelo',
  ]) {
    assert.equal(baseIds.has(expectedId), true, `Expected base "${expectedId}" to be discovered`);
  }

  // Drinks have 0 declared bases in drinks.ts; must not invent phantom bases
  const dishIdsInBases = new Set(result.bases.flatMap((b) => b.dishes.map((d) => d.productId)));
  assert.equal(dishIdsInBases.has('empanaditas-criollas'), true);
  assert.equal(dishIdsInBases.has('yucas-crocantes'), true);
  assert.equal(dishIdsInBases.has('churros-criollos'), true);
  assert.equal(dishIdsInBases.has('limonada-panela'), false);

  // Because sides/desserts lack baseId, they must be flagged as hasUnquantifiedUses = true
  for (const base of result.bases) {
    assert.equal(base.hasUnquantifiedUses, true);
    assert.ok(base.totalPlatesUsing >= 3);
  }
});

test('calculatePrepList handles real batch: 20 Bogotanas + 10 Pizzas Doble Pepperoni + 5 Empanaditas', () => {
  const result = calculatePrepList([
    { productId: 'bogotana-clasica', quantity: 20 },
    { productId: 'pizza-pepperoni-doble', quantity: 10 },
    { productId: 'empanaditas-criollas', quantity: 5 },
  ]);

  assert.equal(result.totalDishes, 35);
  assert.ok(result.quantifiedIngredients.length > 0);
  assert.ok(result.bases.length > 0);

  // Every quantified amount must be finite and positive
  for (const ing of result.quantifiedIngredients) {
    assert.equal(Number.isFinite(ing.totalAmount), true);
    assert.ok(ing.totalAmount > 0);
    assert.ok(ing.sources.length >= 1);
  }

  // Bogotana uses 160g carne Angus -> 20 * 160 = 3200g
  const angus = result.quantifiedIngredients.find(
    (i) => i.unit === 'g' && i.sources.includes('La Bogotana Clásica 2.0') && /angus/i.test(i.name)
  );
  assert.ok(angus, 'Expected Angus beef entry for 20 Bogotanas');
  assert.equal(angus.totalAmount, 3200);

  // Pizza dough must appear in bases with kind = 'masa' and 10 plates
  const pizzaDough = result.bases.find((b) => b.kind === 'masa');
  assert.ok(pizzaDough, 'Expected pizza dough base');
  assert.equal(pizzaDough.totalPlatesUsing, 10);

  // Empanaditas base must also be present despite 0 baseId references
  const empanaditasBase = result.bases.find((b) =>
    b.dishes.some((d) => d.productId === 'empanaditas-criollas')
  );
  assert.ok(empanaditasBase, 'Expected empanaditas base discovered from dressings/marinades');

  // Clipboard output formatting
  assert.equal(formatPrepAmount(3200, 'g'), '3200 g (3.2 kg)');
  assert.equal(formatPrepAmount(1500, 'ml'), '1500 ml (1.5 L)');
  assert.equal(formatPrepAmount(1, 'unidad'), '1 unidad');
  assert.equal(formatPrepAmount(5, 'unidad'), '5 unidades');

  const text = formatPrepListForClipboard(result);
  assert.match(text, /LISTA DE PRODUCCION - 35 platos/);
  assert.match(text, /INGREDIENTES CUANTIFICABLES/);
  assert.match(text, /A OJO \/ AL GUSTO/);
  assert.match(text, /BASES, MASAS, ADOBOS Y ADEREZOS/);
  assert.doesNotMatch(text, /NaN/);
});
