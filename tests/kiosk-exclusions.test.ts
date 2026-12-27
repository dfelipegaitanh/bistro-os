import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_RECIPES, filterRecipes } from '../lib/recipes/index.ts';
import { EXCLUSIONS_BY_CATEGORY } from '../lib/kiosk/cart.ts';
import {
  EXCLUSIONS_BY_PRODUCT_ID,
  getExclusionsForProduct,
} from '../lib/kiosk/exclusions.ts';

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

test('EXCLUSIONS_BY_PRODUCT_ID covers 100% of the 68 dishes in ALL_RECIPES with clean, non-empty, unique options', () => {
  assert.equal(ALL_RECIPES.length, 68);
  const recipeIds = new Set(ALL_RECIPES.map((r) => r.productId));
  const configuredIds = Object.keys(EXCLUSIONS_BY_PRODUCT_ID);

  assert.equal(
    configuredIds.length,
    ALL_RECIPES.length,
    `Expected 68 product exclusion lists, got ${configuredIds.length}`
  );

  for (const id of configuredIds) {
    assert.ok(recipeIds.has(id), `EXCLUSIONS_BY_PRODUCT_ID contains unknown productId: ${id}`);
  }

  for (const recipe of ALL_RECIPES) {
    const exclusions = EXCLUSIONS_BY_PRODUCT_ID[recipe.productId];
    assert.ok(
      Array.isArray(exclusions) && exclusions.length >= 2,
      `Missing or too few exclusions for ${recipe.productId}`
    );
    const unique = new Set(exclusions);
    assert.equal(
      unique.size,
      exclusions.length,
      `Duplicate exclusion option found on ${recipe.productId}`
    );
    assert.deepEqual(
      getExclusionsForProduct(recipe.productId, recipe.categoryId),
      exclusions
    );
  }
});

test('all 10 carnivore pizzas have strictly 0 onion, 0 pineapple, and 0 forbidden veggie exclusions', () => {
  const pizzas = filterRecipes({ categoryId: 'pizzas' });
  assert.equal(pizzas.length, 10);

  const forbiddenTerms = [
    'cebolla',
    'pina',
    'pineapple',
    'champinon',
    'hongo',
    'portobello',
    'aceituna',
    'pimenton',
    'espinaca',
    'rugula',
    'brocoli',
    'lechuga',
    'tomate',
    'veggie',
  ];

  for (const pizza of pizzas) {
    const exclusions = getExclusionsForProduct(pizza.productId, 'pizzas');
    assert.ok(exclusions.length >= 2, `Pizza ${pizza.productId} needs real exclusions`);

    for (const ex of exclusions) {
      const norm = normalize(ex);
      for (const forbidden of forbiddenTerms) {
        assert.equal(
          norm.includes(forbidden),
          false,
          `Pizza ${pizza.productId} exclusion "${ex}" must not include forbidden term "${forbidden}"`
        );
      }
    }
  }
});

test('per-dish exclusions match real recipe ingredients (no Sin Piña, Sin Cebolla, Sin Tocineta, Sin Hogao, or Sin Suero where absent)', () => {
  const checkedIngredients: Array<{ exclusionKeyword: string; recipeKeywords: string[] }> = [
    { exclusionKeyword: 'pina', recipeKeywords: ['pina'] },
    { exclusionKeyword: 'cebolla', recipeKeywords: ['cebolla', 'hogao'] },
    { exclusionKeyword: 'tocineta', recipeKeywords: ['tocineta'] },
    { exclusionKeyword: 'hogao', recipeKeywords: ['hogao'] },
    { exclusionKeyword: 'suero', recipeKeywords: ['suero'] },
    { exclusionKeyword: 'aguacate', recipeKeywords: ['aguacate', 'guacamole', 'guasacaca'] },
  ];

  for (const recipe of ALL_RECIPES) {
    const recipeCorpus = normalize(
      [
        recipe.title,
        recipe.subtitle,
        ...recipe.ingredients.map((i) => i.name),
        ...recipe.dressings.map((d) => d.name),
        ...recipe.marinades.map((m) => m.name),
      ].join(' ')
    );

    const exclusions = getExclusionsForProduct(recipe.productId, recipe.categoryId);
    for (const ex of exclusions) {
      const normEx = normalize(ex);
      for (const rule of checkedIngredients) {
        if (normEx.includes(rule.exclusionKeyword)) {
          const presentInRecipe = rule.recipeKeywords.some((kw) => recipeCorpus.includes(kw));
          assert.equal(
            presentInRecipe,
            true,
            `Dish ${recipe.productId} offers "${ex}" but recipe lacks ${rule.recipeKeywords.join('/')}`
          );
        }
      }
    }
  }

  // Spot-check salchipapa without pineapple no longer offers Sin Piña
  const maicitosExclusions = getExclusionsForProduct('salchipapa-maicitos', 'salchipapas');
  assert.equal(
    maicitosExclusions.some((e) => normalize(e).includes('pina')),
    false
  );
});

test('getExclusionsForProduct falls back to EXCLUSIONS_BY_CATEGORY and default for unknown products', () => {
  assert.deepEqual(
    getExclusionsForProduct('nuevo-perro-especial', 'dogs'),
    EXCLUSIONS_BY_CATEGORY['dogs']
  );
  assert.deepEqual(
    getExclusionsForProduct('nueva-pizza-especial', 'pizzas'),
    EXCLUSIONS_BY_CATEGORY['pizzas']
  );
  assert.deepEqual(
    getExclusionsForProduct('plato-sin-categoria', 'otra-categoria'),
    EXCLUSIONS_BY_CATEGORY['default']
  );
  assert.deepEqual(
    getExclusionsForProduct('plato-sin-categoria'),
    EXCLUSIONS_BY_CATEGORY['default']
  );
});
