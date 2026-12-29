// ============================================================================
// lib/admin/catalog.ts — Pure Admin Catalog Filtering, Stats & Price Input Helpers
// ============================================================================

import type { Product } from '../../types/domain.ts';

export type AdminAvailabilityFilter = 'ALL' | 'AVAILABLE' | 'SOLD_OUT';

export interface AdminCategoryStat {
  total: number;
  available: number;
  soldOut: number;
}

export interface AdminCatalogStats {
  total: number;
  available: number;
  soldOut: number;
  byCategory: Record<string, AdminCategoryStat>;
}

export interface AdminCatalogFilterOptions {
  search?: string;
  categoryId?: string;
  availability?: AdminAvailabilityFilter;
}

export interface ParsedPriceInput {
  valid: boolean;
  value?: number;
  error?: string;
}

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Computes global and per-category availability / 86 (sold-out) counters.
 */
export function computeAdminCatalogStats(products: Product[]): AdminCatalogStats {
  let available = 0;
  let soldOut = 0;
  const byCategory: Record<string, AdminCategoryStat> = {};

  for (const product of products) {
    const isAvail = Boolean(product.is_available);
    if (isAvail) available += 1;
    else soldOut += 1;

    if (!byCategory[product.category_id]) {
      byCategory[product.category_id] = { total: 0, available: 0, soldOut: 0 };
    }
    byCategory[product.category_id].total += 1;
    if (isAvail) byCategory[product.category_id].available += 1;
    else byCategory[product.category_id].soldOut += 1;
  }

  return {
    total: products.length,
    available,
    soldOut,
    byCategory,
  };
}

/**
 * Filters products by accent-insensitive search query, category ID, and availability state.
 */
export function filterAdminProducts(
  products: Product[],
  options: AdminCatalogFilterOptions = {}
): Product[] {
  const query = options.search ? normalizeSearchText(options.search) : '';
  const categoryId = options.categoryId && options.categoryId !== 'ALL' ? options.categoryId : null;
  const availability = options.availability ?? 'ALL';

  return products.filter((product) => {
    if (categoryId && product.category_id !== categoryId) {
      return false;
    }

    if (availability === 'AVAILABLE' && !product.is_available) {
      return false;
    }
    if (availability === 'SOLD_OUT' && product.is_available) {
      return false;
    }

    if (query) {
      const haystack = normalizeSearchText(
        `${product.name} ${product.description ?? ''} ${product.id} ${product.category ?? ''}`
      );
      if (!haystack.includes(query)) {
        return false;
      }
    }

    return true;
  });
}

/**
 * Parses and validates an inline CAD price text input (accepts '.' or ',' decimal separator).
 */
export function parsePriceInput(raw: string): ParsedPriceInput {
  if (typeof raw !== 'string') {
    return { valid: false, error: 'Precio inválido' };
  }
  const normalized = raw.trim().replace(',', '.');
  if (!normalized) {
    return { valid: false, error: 'Ingresa un precio' };
  }
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) {
    return { valid: false, error: 'Formato numérico inválido' };
  }
  const num = Number(normalized);
  if (!Number.isFinite(num)) {
    return { valid: false, error: 'Precio inválido' };
  }
  if (num < 0) {
    return { valid: false, error: 'El precio no puede ser negativo' };
  }
  return {
    valid: true,
    value: Math.round((num + Number.EPSILON) * 100) / 100,
  };
}

/**
 * Formats a CAD numeric amount cleanly for operational dashboards.
 */
export function formatCad(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `$${safe.toFixed(2)} CAD`;
}
