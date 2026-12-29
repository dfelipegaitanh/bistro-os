import type { OrderItemDetail, OrderSummary } from '../../types/domain.ts';
import type {
  CookingStep,
  IngredientGroup,
  PlatingLayer,
  RecipeGuide,
  RecipeIngredient,
  SauceOrMarinade,
} from '../../types/recipes.ts';

export interface RecipeDrawerTarget {
  orderNumber: number;
  customerName?: string | null;
  productId: string;
  productName: string;
  quantity: number;
  without: string[];
  extras: Array<{ id: string; name: string }>;
  notes: string | null;
}

export interface DrawerIngredientItem extends RecipeIngredient {
  flaggedByExclusion: boolean;
}

export interface DrawerBaseLink {
  id: string;
  name: string;
  kind: SauceOrMarinade['kind'];
  yield: string;
  href: string;
}

export interface RecipeDrawerViewModel {
  target: RecipeDrawerTarget;
  hasAlerts: boolean;
  hasExtras: boolean;
  ingredients: DrawerIngredientItem[];
  bases: DrawerBaseLink[];
  steps: CookingStep[];
  platingLayers: PlatingLayer[];
  fullManualHref: string;
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Checks whether a recipe ingredient corresponds to any "Sin ..." exclusion requested on a ticket.
 */
export function matchesExclusionTerm(
  ingredientName: string,
  withoutList: string[],
  group?: IngredientGroup
): boolean {
  if (withoutList.length === 0) return false;
  const normalizedIngredient = normalizeText(ingredientName);

  for (const rawTerm of withoutList) {
    const cleaned = normalizeText(rawTerm).replace(/^sin\s+/, '').trim();
    if (!cleaned) continue;

    if (cleaned === 'salsas' || cleaned === 'salsa') {
      if (group === 'aderezo' || normalizedIngredient.includes('salsa') || normalizedIngredient.includes('mayonesa') || normalizedIngredient.includes('emulsion') || normalizedIngredient.includes('tartara') || normalizedIngredient.includes('suero')) {
        return true;
      }
      continue;
    }

    if (normalizedIngredient.includes(cleaned)) {
      return true;
    }

    // Match individual significant tokens when the exclusion is a multi-word phrase (e.g. "pina calada" -> "pina")
    const tokens = cleaned.split(/\s+/).filter((t) => t.length >= 4 && t !== 'salsa' && t !== 'papa' && t !== 'extra');
    if (tokens.length > 0 && tokens.every((token) => normalizedIngredient.includes(token))) {
      return true;
    }
  }

  return false;
}

/** Builds a RecipeDrawerTarget payload from a kitchen order and clicked order item. */
export function createRecipeDrawerTarget(
  order: Pick<OrderSummary, 'order_number' | 'customer_name'>,
  item: OrderItemDetail
): RecipeDrawerTarget {
  const without = Array.isArray(item.modifiers?.without)
    ? item.modifiers.without.filter((w) => typeof w === 'string' && w.trim().length > 0)
    : [];
  const extras = Array.isArray(item.modifiers?.extras)
    ? item.modifiers.extras.map((e) => ({ id: e.id, name: e.name }))
    : [];
  const trimmedNotes = typeof item.notes === 'string' ? item.notes.trim() : '';

  return {
    orderNumber: order.order_number,
    customerName: order.customer_name ?? null,
    productId: item.product_id,
    productName: item.product_name,
    quantity: item.quantity,
    without,
    extras,
    notes: trimmedNotes.length > 0 ? trimmedNotes : null,
  };
}

/** Builds the view model rendered by RecipeQuickDrawer with highlighted ticket alerts and deduplicated bases. */
export function buildRecipeDrawerViewModel(
  recipe: RecipeGuide,
  target: RecipeDrawerTarget
): RecipeDrawerViewModel {
  const ingredients: DrawerIngredientItem[] = recipe.ingredients.map((ing) => ({
    ...ing,
    flaggedByExclusion: matchesExclusionTerm(ing.name, target.without, ing.group),
  }));

  const seenBases = new Set<string>();
  const bases: DrawerBaseLink[] = [];
  const allBases: SauceOrMarinade[] = [
    ...(recipe.doughs || []),
    ...recipe.marinades,
    ...recipe.dressings,
  ];

  for (const base of allBases) {
    if (seenBases.has(base.id)) continue;
    seenBases.add(base.id);
    bases.push({
      id: base.id,
      name: base.name,
      kind: base.kind,
      yield: base.yield,
      href: `/recipes/bases#${base.id}`,
    });
  }

  const steps = [...recipe.cookingSteps].sort((a, b) => a.stepNumber - b.stepNumber);
  const platingLayers = [...recipe.platingLayers].sort((a, b) => a.order - b.order);

  return {
    target,
    hasAlerts: target.without.length > 0 || Boolean(target.notes),
    hasExtras: target.extras.length > 0,
    ingredients,
    bases,
    steps,
    platingLayers,
    fullManualHref: `/recipes/${recipe.productId}`,
  };
}

/** Groups flat order items into root dishes and nested combo children per parent ID. */
export function groupOrderItemsForTicket(items: OrderItemDetail[]): {
  parents: OrderItemDetail[];
  childrenByParent: Map<string, OrderItemDetail[]>;
} {
  const childrenByParent = new Map<string, OrderItemDetail[]>();
  const parentIds = new Set(items.filter((i) => !i.combo_parent_id).map((i) => i.id));
  const parents: OrderItemDetail[] = [];

  for (const item of items) {
    if (item.combo_parent_id && parentIds.has(item.combo_parent_id)) {
      const list = childrenByParent.get(item.combo_parent_id) || [];
      list.push(item);
      childrenByParent.set(item.combo_parent_id, list);
    } else {
      parents.push(item);
    }
  }

  return { parents, childrenByParent };
}
