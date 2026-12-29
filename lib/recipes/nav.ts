// ============================================================================
// lib/recipes/nav.ts — Pure Navigation Active-State Helper for /recipes
// ============================================================================

export interface RecipesNavState {
  isBasesPage: boolean;
  isPrepPage: boolean;
  isRecipesCatalog: boolean;
}

/**
 * Resolves mutually exclusive active states for the /recipes navbar tabs so
 * /recipes/prep and /recipes/bases never keep "Platos" highlighted simultaneously.
 */
export function getRecipesNavState(pathname?: string | null): RecipesNavState {
  const safePath = pathname ?? '';
  const isBasesPage = safePath.startsWith('/recipes/bases');
  const isPrepPage = safePath.startsWith('/recipes/prep');
  const isRecipesCatalog =
    safePath === '/recipes' ||
    (safePath.startsWith('/recipes/') && !isBasesPage && !isPrepPage);

  return {
    isBasesPage,
    isPrepPage,
    isRecipesCatalog,
  };
}
