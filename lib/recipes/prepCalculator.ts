// ============================================================================
// lib/recipes/prepCalculator.ts — Pure Batch Production / Prep-List Calculator
// ============================================================================

import type { RecipeGuide, SauceOrMarinade } from '../../types/recipes.ts';
import { ALL_RECIPES, getRecipeByProductId, SHARED_BASES } from './index.ts';

export interface PrepPlanItem {
  productId: string;
  quantity: number;
}

export interface ConsolidatedIngredient {
  key: string; // `${normalizedName}::${normalizedUnit}`
  name: string;
  unit: string; // 'g' | 'ml' | 'cda' | 'cdta' | 'taza' | 'unidad'
  totalAmount: number;
  sources: string[]; // títulos de platos que lo requieren
}

export interface UnquantifiedIngredient {
  name: string;
  amount: string;
  source: string;
  quantity: number;
}

export interface BaseUsageDish {
  productId: string;
  title: string;
  quantity: number;
}

export interface BaseUsageSummary {
  baseId: string;
  name: string;
  kind: 'masa' | 'adobo' | 'aderezo';
  imageUrl?: string;
  totalPlatesUsing: number;
  dishes: BaseUsageDish[];
  quantifiedTotals: Array<{ unit: string; totalAmount: number }>;
  hasUnquantifiedUses: boolean;
}

export interface PrepCalculationResult {
  totalDishes: number;
  quantifiedIngredients: ConsolidatedIngredient[];
  unquantifiedIngredients: UnquantifiedIngredient[];
  bases: BaseUsageSummary[];
}

export interface ParsedAmount {
  value: number;
  unit: string;
}

const UNIT_CONVERSIONS: Record<string, { canonical: string; factor: number }> = {
  g: { canonical: 'g', factor: 1 },
  gr: { canonical: 'g', factor: 1 },
  grs: { canonical: 'g', factor: 1 },
  gramo: { canonical: 'g', factor: 1 },
  gramos: { canonical: 'g', factor: 1 },
  kg: { canonical: 'g', factor: 1000 },
  kgs: { canonical: 'g', factor: 1000 },
  kilo: { canonical: 'g', factor: 1000 },
  kilos: { canonical: 'g', factor: 1000 },
  kilogramo: { canonical: 'g', factor: 1000 },
  kilogramos: { canonical: 'g', factor: 1000 },
  ml: { canonical: 'ml', factor: 1 },
  mls: { canonical: 'ml', factor: 1 },
  mililitro: { canonical: 'ml', factor: 1 },
  mililitros: { canonical: 'ml', factor: 1 },
  l: { canonical: 'ml', factor: 1000 },
  lt: { canonical: 'ml', factor: 1000 },
  lts: { canonical: 'ml', factor: 1000 },
  litro: { canonical: 'ml', factor: 1000 },
  litros: { canonical: 'ml', factor: 1000 },
  cda: { canonical: 'cda', factor: 1 },
  cdas: { canonical: 'cda', factor: 1 },
  cucharada: { canonical: 'cda', factor: 1 },
  cucharadas: { canonical: 'cda', factor: 1 },
  cdta: { canonical: 'cdta', factor: 1 },
  cdtas: { canonical: 'cdta', factor: 1 },
  cucharadita: { canonical: 'cdta', factor: 1 },
  cucharaditas: { canonical: 'cdta', factor: 1 },
  taza: { canonical: 'taza', factor: 1 },
  tazas: { canonical: 'taza', factor: 1 },
  unidad: { canonical: 'unidad', factor: 1 },
  unidades: { canonical: 'unidad', factor: 1 },
  ud: { canonical: 'unidad', factor: 1 },
  uds: { canonical: 'unidad', factor: 1 },
};

const STRICT_AMOUNT_REGEX = /^(\d+\s*\/\s*\d+|\d+(?:[.,]\d+)?)\s*([a-zA-ZáéíóúÁÉÍÓÚñÑ]+)$/;

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function normalizePrepText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parses a strict `<quantity><compatible unit>` string and normalizes:
 * - `g` / `kg` -> `g`
 * - `ml` / `L` -> `ml`
 * - `cda` / `cdas`, `cdta` / `cdtas`, `taza` / `tazas`, `unidad` / `unidades`
 *
 * Returns `null` for qualitative or compound strings like `"Al gusto"`, `"1 pizca"`,
 * `"25g + 15g"`, `"4-5 cubos"`, or incompatible units (preventing NaN / bogus sums).
 */
export function parseCompatibleAmount(rawAmount: string): ParsedAmount | null {
  if (typeof rawAmount !== 'string') return null;
  const trimmed = rawAmount.trim();
  if (!trimmed) return null;

  const match = STRICT_AMOUNT_REGEX.exec(trimmed);
  if (!match) return null;

  const qtyToken = match[1];
  const unitToken = match[2].toLowerCase();
  const unitSpec = UNIT_CONVERSIONS[unitToken];
  if (!unitSpec) return null;

  let rawQty: number;
  if (qtyToken.includes('/')) {
    const [numStr, denStr] = qtyToken.split('/');
    const num = Number(numStr.trim());
    const den = Number(denStr.trim());
    if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 0) {
      return null;
    }
    rawQty = num / den;
  } else {
    rawQty = Number(qtyToken.replace(',', '.'));
  }

  if (!Number.isFinite(rawQty) || rawQty < 0) return null;

  const converted = round2(rawQty * unitSpec.factor);
  if (!Number.isFinite(converted)) return null;

  return {
    value: converted,
    unit: unitSpec.canonical,
  };
}

function getAllRecipeBases(recipe: RecipeGuide): SauceOrMarinade[] {
  return [...(recipe.doughs || []), ...recipe.marinades, ...recipe.dressings];
}

function buildRecipeLookup(recipes?: RecipeGuide[]): Map<string, RecipeGuide> {
  if (!recipes) {
    return new Map(ALL_RECIPES.map((r) => [r.productId, r]));
  }
  return new Map(recipes.map((r) => [r.productId, r]));
}

function normalizePlanItems(items: PrepPlanItem[]): PrepPlanItem[] {
  const merged = new Map<string, number>();
  for (const item of items) {
    if (!item || typeof item.productId !== 'string') continue;
    const productId = item.productId.trim();
    if (!productId) continue;
    const qty = Number(item.quantity);
    if (!Number.isFinite(qty) || qty <= 0) continue;
    const cleanQty = Math.trunc(qty);
    if (cleanQty <= 0) continue;
    merged.set(productId, (merged.get(productId) ?? 0) + cleanQty);
  }
  return Array.from(merged.entries()).map(([productId, quantity]) => ({ productId, quantity }));
}

function sortQuantifiedUnits(totals: Map<string, number>): Array<{ unit: string; totalAmount: number }> {
  const order = ['g', 'ml', 'taza', 'cda', 'cdta', 'unidad'];
  return Array.from(totals.entries())
    .map(([unit, amount]) => ({ unit, totalAmount: round2(amount) }))
    .sort((a, b) => {
      const ia = order.indexOf(a.unit);
      const ib = order.indexOf(b.unit);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.unit.localeCompare(b.unit);
    });
}

/**
 * Computes consolidated batch production requirements (quantified ingredients,
 * unquantified / "al gusto" items, and shared/inline bases) for a list of dishes.
 *
 * Bases are discovered from `[...(recipe.doughs || []), ...recipe.marinades, ...recipe.dressings]`
 * rather than only `ingredient.baseId` so sides, desserts, and drinks are never missed.
 */
export function calculatePrepList(
  items: PrepPlanItem[],
  customRecipes?: RecipeGuide[]
): PrepCalculationResult {
  const planItems = normalizePlanItems(items);
  const recipeLookup = buildRecipeLookup(customRecipes);

  const quantifiedMap = new Map<
    string,
    { key: string; name: string; unit: string; totalAmount: number; sourcesSet: Set<string> }
  >();
  const unquantifiedIngredients: UnquantifiedIngredient[] = [];
  const baseMap = new Map<
    string,
    {
      baseId: string;
      name: string;
      kind: 'masa' | 'adobo' | 'aderezo';
      imageUrl?: string;
      totalPlatesUsing: number;
      dishesByProduct: Map<string, BaseUsageDish>;
      quantifiedByUnit: Map<string, number>;
      hasUnquantifiedUses: boolean;
    }
  >();

  const ensureBaseEntry = (base: {
    id: string;
    name: string;
    kind: 'masa' | 'adobo' | 'aderezo';
    imageUrl?: string;
  }) => {
    let entry = baseMap.get(base.id);
    if (!entry) {
      entry = {
        baseId: base.id,
        name: base.name,
        kind: base.kind,
        imageUrl: base.imageUrl,
        totalPlatesUsing: 0,
        dishesByProduct: new Map(),
        quantifiedByUnit: new Map(),
        hasUnquantifiedUses: false,
      };
      baseMap.set(base.id, entry);
    }
    return entry;
  };

  let totalDishes = 0;

  for (const planItem of planItems) {
    const recipe = customRecipes
      ? recipeLookup.get(planItem.productId)
      : getRecipeByProductId(planItem.productId);
    if (!recipe) continue;

    totalDishes += planItem.quantity;

    // 1. Discover all bases directly from recipe.doughs, recipe.marinades, and recipe.dressings
    const seenBaseIdsForRecipe = new Set<string>();
    const basesWithIngredientMatch = new Set<string>();

    for (const base of getAllRecipeBases(recipe)) {
      if (seenBaseIdsForRecipe.has(base.id)) continue;
      seenBaseIdsForRecipe.add(base.id);

      const entry = ensureBaseEntry({
        id: base.id,
        name: base.name,
        kind: base.kind,
        imageUrl: base.imageUrl ?? SHARED_BASES[base.id]?.imageUrl,
      });
      entry.totalPlatesUsing += planItem.quantity;
      const existingDish = entry.dishesByProduct.get(recipe.productId);
      if (existingDish) {
        existingDish.quantity += planItem.quantity;
      } else {
        entry.dishesByProduct.set(recipe.productId, {
          productId: recipe.productId,
          title: recipe.title,
          quantity: planItem.quantity,
        });
      }
    }

    // 2. Consolidate recipe ingredients & cross-reference ingredient.baseId when present
    for (const ingredient of recipe.ingredients) {
      const parsed = parseCompatibleAmount(ingredient.amount);

      if (parsed) {
        const normalizedName = normalizePrepText(ingredient.name);
        const key = `${normalizedName}::${parsed.unit}`;
        const scaledValue = round2(parsed.value * planItem.quantity);

        const existing = quantifiedMap.get(key);
        if (existing) {
          existing.totalAmount = round2(existing.totalAmount + scaledValue);
          existing.sourcesSet.add(recipe.title);
        } else {
          quantifiedMap.set(key, {
            key,
            name: ingredient.name,
            unit: parsed.unit,
            totalAmount: scaledValue,
            sourcesSet: new Set([recipe.title]),
          });
        }
      } else {
        unquantifiedIngredients.push({
          name: ingredient.name,
          amount: ingredient.amount,
          source: recipe.title,
          quantity: planItem.quantity,
        });
      }

      if (ingredient.baseId) {
        basesWithIngredientMatch.add(ingredient.baseId);
        const shared = SHARED_BASES[ingredient.baseId];
        const existingEntry = baseMap.get(ingredient.baseId);
        const entry =
          existingEntry ??
          ensureBaseEntry({
            id: ingredient.baseId,
            name: shared?.name ?? ingredient.name,
            kind: shared?.kind ?? (ingredient.group === 'adobo' ? 'adobo' : 'aderezo'),
            imageUrl: shared?.imageUrl,
          });

        if (!seenBaseIdsForRecipe.has(ingredient.baseId)) {
          seenBaseIdsForRecipe.add(ingredient.baseId);
          entry.totalPlatesUsing += planItem.quantity;
          entry.dishesByProduct.set(recipe.productId, {
            productId: recipe.productId,
            title: recipe.title,
            quantity: planItem.quantity,
          });
        }

        if (parsed) {
          const scaledValue = round2(parsed.value * planItem.quantity);
          entry.quantifiedByUnit.set(
            parsed.unit,
            round2((entry.quantifiedByUnit.get(parsed.unit) ?? 0) + scaledValue)
          );
        } else {
          entry.hasUnquantifiedUses = true;
        }
      }
    }

    // Any base declared on the recipe without a matching ingredient.baseId counts as unquantified use
    for (const baseId of seenBaseIdsForRecipe) {
      if (!basesWithIngredientMatch.has(baseId)) {
        const entry = baseMap.get(baseId);
        if (entry) entry.hasUnquantifiedUses = true;
      }
    }
  }

  const quantifiedIngredients: ConsolidatedIngredient[] = Array.from(quantifiedMap.values())
    .map((entry) => ({
      key: entry.key,
      name: entry.name,
      unit: entry.unit,
      totalAmount: round2(entry.totalAmount),
      sources: Array.from(entry.sourcesSet).sort((a, b) => a.localeCompare(b, 'es')),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'es') || a.unit.localeCompare(b.unit));

  const kindOrder: Record<'masa' | 'adobo' | 'aderezo', number> = {
    masa: 0,
    adobo: 1,
    aderezo: 2,
  };

  const bases: BaseUsageSummary[] = Array.from(baseMap.values())
    .map((entry) => ({
      baseId: entry.baseId,
      name: entry.name,
      kind: entry.kind,
      imageUrl: entry.imageUrl,
      totalPlatesUsing: entry.totalPlatesUsing,
      dishes: Array.from(entry.dishesByProduct.values()).sort((a, b) =>
        a.title.localeCompare(b.title, 'es')
      ),
      quantifiedTotals: sortQuantifiedUnits(entry.quantifiedByUnit),
      hasUnquantifiedUses: entry.hasUnquantifiedUses,
    }))
    .sort((a, b) => {
      if (b.totalPlatesUsing !== a.totalPlatesUsing) {
        return b.totalPlatesUsing - a.totalPlatesUsing;
      }
      if (kindOrder[a.kind] !== kindOrder[b.kind]) {
        return kindOrder[a.kind] - kindOrder[b.kind];
      }
      return a.name.localeCompare(b.name, 'es');
    });

  return {
    totalDishes,
    quantifiedIngredients,
    unquantifiedIngredients,
    bases,
  };
}

/**
 * Formats a canonical numeric quantity for human-readable prep lists.
 * Displays kg/L helper hints when grams >= 1000 or ml >= 1000.
 */
export function formatPrepAmount(totalAmount: number, unit: string): string {
  const clean = Number.isFinite(totalAmount) ? round2(totalAmount) : 0;
  const numStr = Number.isInteger(clean) ? String(clean) : String(clean).replace(/\.0+$/, '');

  if (unit === 'g' && clean >= 1000) {
    const kg = round2(clean / 1000);
    return `${numStr} g (${kg} kg)`;
  }
  if (unit === 'ml' && clean >= 1000) {
    const liters = round2(clean / 1000);
    return `${numStr} ml (${liters} L)`;
  }
  if (unit === 'unidad') {
    return `${numStr} ${clean === 1 ? 'unidad' : 'unidades'}`;
  }
  if (unit === 'taza') {
    return `${numStr} ${clean === 1 ? 'taza' : 'tazas'}`;
  }
  if (unit === 'cda') {
    return `${numStr} ${clean === 1 ? 'cda' : 'cdas'}`;
  }
  if (unit === 'cdta') {
    return `${numStr} ${clean === 1 ? 'cdta' : 'cdtas'}`;
  }
  return `${numStr} ${unit}`;
}

/**
 * Builds a clean plain-text shopping & prep checklist ready to copy to clipboard.
 */
export function formatPrepListForClipboard(result: PrepCalculationResult): string {
  const lines: string[] = [];
  lines.push(`LISTA DE PRODUCCION - ${result.totalDishes} platos`);
  lines.push('');

  lines.push(`== INGREDIENTES CUANTIFICABLES (${result.quantifiedIngredients.length}) ==`);
  if (result.quantifiedIngredients.length === 0) {
    lines.push('- Ninguno');
  } else {
    for (const item of result.quantifiedIngredients) {
      lines.push(`- ${item.name}: ${formatPrepAmount(item.totalAmount, item.unit)}`);
    }
  }
  lines.push('');

  lines.push(`== A OJO / AL GUSTO (${result.unquantifiedIngredients.length}) ==`);
  if (result.unquantifiedIngredients.length === 0) {
    lines.push('- Ninguno');
  } else {
    for (const item of result.unquantifiedIngredients) {
      lines.push(`- ${item.name}: ${item.amount} x${item.quantity} (${item.source})`);
    }
  }
  lines.push('');

  lines.push(`== BASES, MASAS, ADOBOS Y ADEREZOS (${result.bases.length}) ==`);
  if (result.bases.length === 0) {
    lines.push('- Ninguna');
  } else {
    for (const base of result.bases) {
      const qtySummary =
        base.quantifiedTotals.length > 0
          ? base.quantifiedTotals.map((t) => formatPrepAmount(t.totalAmount, t.unit)).join(' + ') +
            (base.hasUnquantifiedUses ? ' + usos sin medida exacta' : '')
          : '1 uso por plato (ver receta)';
      lines.push(
        `- [${base.kind.toUpperCase()}] ${base.name} (${base.totalPlatesUsing} platos) — ${qtySummary}`
      );
    }
  }

  return lines.join('\n');
}
