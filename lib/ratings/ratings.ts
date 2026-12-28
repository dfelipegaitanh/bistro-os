// ============================================================================
// lib/ratings/ratings.ts — Pure Post-Delivery Ratings Validation & Summaries
// ============================================================================

export const MIN_RATING_VOTES = 3;
export const MAX_RATING_COMMENT_LENGTH = 240;
export const LOW_RATING_ALERT_THRESHOLD = 3.5;

export const RATING_TAGS = [
  'Brutal',
  'Porción top',
  'Buen precio',
  'Llegó frío',
  'Muy salado',
  'Tardó mucho',
] as const;

export type RatingTag = (typeof RATING_TAGS)[number];

const ALLOWED_RATING_TAGS = new Set<string>(RATING_TAGS);

export interface ItemRatingInput {
  orderItemId: string;
  stars: number;
  tags?: string[];
  comment?: string;
}

export interface SubmitRatingPayload {
  orderStars: number;
  orderComment?: string;
  items: ItemRatingInput[];
}

export interface ValidatedItemRating {
  orderItemId: string;
  stars: number;
  tags: RatingTag[];
  comment: string | null;
}

export interface ValidatedRatingPayload {
  orderStars: number;
  orderComment: string | null;
  items: ValidatedItemRating[];
}

export interface RatingPayloadValidationResult {
  valid: boolean;
  data?: ValidatedRatingPayload;
  error?: string;
}

export interface RatingProductSummaryRow {
  product_id: string;
  product_name: string;
  category_id: string;
  avg_rating: number | string;
  rating_count: number | string;
}

export interface RatingFeedbackEntry {
  order_id: string;
  order_number: number;
  product_id?: string | null;
  product_name?: string | null;
  stars: number;
  tags: string[];
  comment: string | null;
  created_at: string;
}

export interface ProductRatingSummary {
  product_id: string;
  product_name: string;
  category_id: string;
  avg_rating: number;
  rating_count: number;
}

export interface RatingsSummary {
  avgOrderStars: number | null;
  responseCount: number;
  responseRate: number;
  topRated: ProductRatingSummary[];
  lowRatedAlerts: ProductRatingSummary[];
  recentFeedback: RatingFeedbackEntry[];
}

export type RatingEligibilityStatus =
  | 'READY_TO_RATE'
  | 'ALREADY_RATED'
  | 'NOT_DELIVERED'
  | 'CANCELLED'
  | 'NOT_FOUND';

export type RatingServiceErrorCode =
  | 'NOT_FOUND'
  | 'NOT_DELIVERED'
  | 'CANCELLED'
  | 'ALREADY_RATED'
  | 'INVALID_ITEM';

export interface RatingOrderItemDTO {
  orderItemId: string;
  productId: string;
  productName: string;
  quantity: number;
  isComboChild: boolean;
}

export interface RatingOrderDetailsDTO {
  orderId: string;
  orderNumber: number;
  customerName: string | null;
  status: string;
  alreadyRated: boolean;
  items: RatingOrderItemDTO[];
}

const UUID_ANY_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class RatingServiceError extends Error {
  public readonly code: RatingServiceErrorCode;
  public readonly httpStatus: number;

  constructor(code: RatingServiceErrorCode, message: string, httpStatus: number) {
    super(message);
    this.name = 'RatingServiceError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export function isValidRatingToken(token: unknown): token is string {
  return typeof token === 'string' && UUID_ANY_REGEX.test(token.trim());
}

/**
 * Pure guard returning the exact RatingServiceError for an ineligible order state, or null if ready.
 */
export function checkRatingSubmissionEligibility(
  order: { status: string; alreadyRated: boolean } | null | undefined
): RatingServiceError | null {
  const eligibility = getRatingEligibilityStatus(order);
  switch (eligibility) {
    case 'NOT_FOUND':
      return new RatingServiceError('NOT_FOUND', 'Enlace de calificación no encontrado', 404);
    case 'ALREADY_RATED':
      return new RatingServiceError('ALREADY_RATED', 'Este pedido ya fue calificado', 409);
    case 'CANCELLED':
      return new RatingServiceError(
        'CANCELLED',
        'Este pedido fue cancelado y no admite calificación',
        409
      );
    case 'NOT_DELIVERED':
      return new RatingServiceError(
        'NOT_DELIVERED',
        'Todavía estamos preparando tu pedido. Vuelve cuando te lo entreguen.',
        409
      );
    case 'READY_TO_RATE':
      return null;
  }
}

function round1(value: number): number {
  return Math.round((value + Number.EPSILON) * 10) / 10;
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function isValidStarValue(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5;
}

function normalizeOptionalComment(raw: unknown): { valid: boolean; value: string | null; error?: string } {
  if (raw === undefined || raw === null) {
    return { valid: true, value: null };
  }
  if (typeof raw !== 'string') {
    return { valid: false, value: null, error: 'Comment must be a string' };
  }
  const trimmed = raw.trim().slice(0, MAX_RATING_COMMENT_LENGTH);
  return { valid: true, value: trimmed.length > 0 ? trimmed : null };
}

/**
 * Validates and sanitizes a POST /api/rate/[token] payload.
 * Enforces integer stars 1..5, allowlisted tags, deduplicated orderItemId entries,
 * and comment trimming capped at 240 chars.
 */
export function validateRatingPayload(body: unknown): RatingPayloadValidationResult {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { valid: false, error: 'Request body must be a JSON object' };
  }

  const record = body as Record<string, unknown>;
  if (!isValidStarValue(record.orderStars)) {
    return { valid: false, error: 'orderStars must be an integer between 1 and 5' };
  }

  const orderCommentRes = normalizeOptionalComment(record.orderComment);
  if (!orderCommentRes.valid) {
    return { valid: false, error: orderCommentRes.error };
  }

  const rawItems = record.items === undefined ? [] : record.items;
  if (!Array.isArray(rawItems)) {
    return { valid: false, error: 'items must be an array' };
  }

  const seenItemIds = new Set<string>();
  const validatedItems: ValidatedItemRating[] = [];

  for (const rawItem of rawItems) {
    if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
      return { valid: false, error: 'Each item rating must be an object' };
    }
    const itemRec = rawItem as Record<string, unknown>;
    const orderItemId =
      typeof itemRec.orderItemId === 'string' ? itemRec.orderItemId.trim() : '';
    if (!orderItemId) {
      return { valid: false, error: 'Each item rating requires a non-empty orderItemId' };
    }
    if (seenItemIds.has(orderItemId)) {
      return { valid: false, error: `Duplicate item rating for orderItemId: ${orderItemId}` };
    }
    seenItemIds.add(orderItemId);

    if (!isValidStarValue(itemRec.stars)) {
      return { valid: false, error: `stars for item ${orderItemId} must be an integer between 1 and 5` };
    }

    const tagsSet = new Set<RatingTag>();
    if (itemRec.tags !== undefined && itemRec.tags !== null) {
      if (!Array.isArray(itemRec.tags)) {
        return { valid: false, error: `tags for item ${orderItemId} must be an array` };
      }
      for (const rawTag of itemRec.tags) {
        if (typeof rawTag !== 'string' || !ALLOWED_RATING_TAGS.has(rawTag)) {
          return { valid: false, error: `Invalid rating tag: ${String(rawTag)}` };
        }
        tagsSet.add(rawTag as RatingTag);
      }
    }

    const itemCommentRes = normalizeOptionalComment(itemRec.comment);
    if (!itemCommentRes.valid) {
      return { valid: false, error: itemCommentRes.error };
    }

    validatedItems.push({
      orderItemId,
      stars: itemRec.stars,
      tags: Array.from(tagsSet),
      comment: itemCommentRes.value,
    });
  }

  return {
    valid: true,
    data: {
      orderStars: record.orderStars,
      orderComment: orderCommentRes.value,
      items: validatedItems,
    },
  };
}

/**
 * Returns true when a product has enough verified votes to display a public star badge in /kiosk.
 */
export function shouldShowRatingBadge(
  avgRating: number | null | undefined,
  ratingCount: number | null | undefined,
  minVotes: number = MIN_RATING_VOTES
): boolean {
  if (avgRating === null || avgRating === undefined || !Number.isFinite(avgRating)) {
    return false;
  }
  const count = Number(ratingCount ?? 0);
  if (!Number.isFinite(count) || count < minVotes) {
    return false;
  }
  return avgRating >= 1 && avgRating <= 5;
}

/**
 * Classifies whether a given order token can be rated right now.
 */
export function getRatingEligibilityStatus(
  order: { status: string; alreadyRated: boolean } | null | undefined
): RatingEligibilityStatus {
  if (!order) return 'NOT_FOUND';
  if (order.alreadyRated) return 'ALREADY_RATED';
  if (order.status === 'CANCELLED') return 'CANCELLED';
  if (order.status !== 'SERVED') return 'NOT_DELIVERED';
  return 'READY_TO_RATE';
}

/**
 * Builds the aggregated ratings summary consumed by /admin (AdminRatingsPanel).
 */
export function buildRatingsSummary(params: {
  avgOrderStars: number | string | null | undefined;
  responseCount: number | string | null | undefined;
  servedOrdersCount: number | string | null | undefined;
  productRows: RatingProductSummaryRow[];
  recentFeedback: RatingFeedbackEntry[];
  minVotes?: number;
}): RatingsSummary {
  const minVotes = params.minVotes ?? MIN_RATING_VOTES;
  const responseCount = Math.max(0, Math.trunc(Number(params.responseCount ?? 0) || 0));
  const servedCount = Math.max(0, Math.trunc(Number(params.servedOrdersCount ?? 0) || 0));

  const parsedAvg =
    params.avgOrderStars === null || params.avgOrderStars === undefined || params.avgOrderStars === ''
      ? null
      : Number(params.avgOrderStars);
  const avgOrderStars =
    responseCount > 0 && parsedAvg !== null && Number.isFinite(parsedAvg)
      ? round1(parsedAvg)
      : null;

  const responseRate =
    servedCount > 0 ? Math.min(100, round1((responseCount / servedCount) * 100)) : 0;

  const normalizedProducts: ProductRatingSummary[] = params.productRows
    .map((row) => ({
      product_id: String(row.product_id),
      product_name: String(row.product_name),
      category_id: String(row.category_id),
      avg_rating: round2(Number(row.avg_rating) || 0),
      rating_count: Math.max(0, Math.trunc(Number(row.rating_count) || 0)),
    }))
    .filter((item) => item.rating_count > 0);

  const eligibleProducts = normalizedProducts.filter((item) => item.rating_count >= minVotes);

  const topRated = [...eligibleProducts]
    .sort((a, b) => {
      if (b.avg_rating !== a.avg_rating) return b.avg_rating - a.avg_rating;
      if (b.rating_count !== a.rating_count) return b.rating_count - a.rating_count;
      return a.product_name.localeCompare(b.product_name);
    })
    .slice(0, 5);

  const lowRatedAlerts = eligibleProducts
    .filter((item) => item.avg_rating < LOW_RATING_ALERT_THRESHOLD)
    .sort((a, b) => {
      if (a.avg_rating !== b.avg_rating) return a.avg_rating - b.avg_rating;
      if (b.rating_count !== a.rating_count) return b.rating_count - a.rating_count;
      return a.product_name.localeCompare(b.product_name);
    });

  return {
    avgOrderStars,
    responseCount,
    responseRate,
    topRated,
    lowRatedAlerts,
    recentFeedback: params.recentFeedback.slice(0, 12),
  };
}
