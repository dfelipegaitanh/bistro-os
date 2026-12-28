import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { getRecipesNavState } from '../lib/recipes/nav.ts';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

test('getRecipesNavState keeps Platos, Salsas & Bases, and Prep-List tabs mutually exclusive', () => {
  // Catalog & dish detail routes highlight ONLY Platos
  assert.deepEqual(getRecipesNavState('/recipes'), {
    isBasesPage: false,
    isPrepPage: false,
    isRecipesCatalog: true,
  });
  assert.deepEqual(getRecipesNavState('/recipes/bogotana-clasica'), {
    isBasesPage: false,
    isPrepPage: false,
    isRecipesCatalog: true,
  });

  // Bases routes highlight ONLY Salsas & Bases
  assert.deepEqual(getRecipesNavState('/recipes/bases'), {
    isBasesPage: true,
    isPrepPage: false,
    isRecipesCatalog: false,
  });

  // Regression: /recipes/prep MUST NOT leave "Platos" highlighted simultaneously
  assert.deepEqual(getRecipesNavState('/recipes/prep'), {
    isBasesPage: false,
    isPrepPage: true,
    isRecipesCatalog: false,
  });
  assert.deepEqual(getRecipesNavState('/recipes/prep?preset=turno'), {
    isBasesPage: false,
    isPrepPage: true,
    isRecipesCatalog: false,
  });

  // Null / undefined safety
  assert.deepEqual(getRecipesNavState(null), {
    isBasesPage: false,
    isPrepPage: false,
    isRecipesCatalog: false,
  });
  assert.deepEqual(getRecipesNavState(undefined), {
    isBasesPage: false,
    isPrepPage: false,
    isRecipesCatalog: false,
  });
});

test('/recipes/prep route and RecipesNavbar integration satisfy UI contracts', () => {
  const prepPagePath = path.join(ROOT_DIR, 'app', 'recipes', 'prep', 'page.tsx');
  const navbarPath = path.join(ROOT_DIR, 'app', 'recipes', '_components', 'RecipesNavbar.tsx');

  assert.ok(fs.existsSync(prepPagePath), 'app/recipes/prep/page.tsx must exist');
  assert.ok(fs.existsSync(navbarPath), 'RecipesNavbar.tsx must exist');

  const prepSrc = fs.readFileSync(prepPagePath, 'utf8');
  const navbarSrc = fs.readFileSync(navbarPath, 'utf8');

  // Navbar uses shared nav state helper & links to /recipes/prep
  assert.match(navbarSrc, /getRecipesNavState/);
  assert.match(navbarSrc, /isPrepPage/);
  assert.match(navbarSrc, /href="\/recipes\/prep"/);
  assert.match(navbarSrc, /Prep-List/);
  assert.match(navbarSrc, /print:hidden/);

  // Prep page wires calculator, clipboard export, print view, and bases links
  assert.match(prepSrc, /calculatePrepList/);
  assert.match(prepSrc, /formatPrepListForClipboard/);
  assert.match(prepSrc, /window\.print\(\)/);
  assert.match(prepSrc, /print:bg-white/);
  assert.match(prepSrc, /href="\/recipes\/bases"/);
  assert.match(prepSrc, /Ingredientes Cuantificables/);
  assert.match(prepSrc, /A ojo \/ Al gusto/);
  assert.match(prepSrc, /Bases Necesarias/);
});
