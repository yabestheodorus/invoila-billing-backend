/**
 * Shared pagination helpers for list endpoints.
 *
 * KEEP `PaginationMeta` / `Paginated` IN SYNC with the frontend
 * `frontend/types/pagination.ts`.
 */

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

/** A page of `data` plus the metadata to navigate the rest. */
export interface Paginated<T> {
  data: T[];
  pagination: PaginationMeta;
}

/** Raw `?page=&limit=` query (strings, as Express delivers them). */
export interface PaginationQuery {
  page?: string;
  limit?: string;
}

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 100;

/**
 * Parse + clamp `?page=&limit=` into safe values plus the Prisma `skip`. Invalid
 * or out-of-range input falls back to page 1 / the default limit (never throws).
 */
export function parsePagination(
  query: PaginationQuery,
  opts?: { defaultLimit?: number; maxLimit?: number },
): { page: number; limit: number; skip: number } {
  const defaultLimit = opts?.defaultLimit ?? DEFAULT_LIMIT;
  const maxLimit = opts?.maxLimit ?? MAX_LIMIT;

  let page = Number.parseInt(query.page ?? '', 10);
  let limit = Number.parseInt(query.limit ?? '', 10);
  if (!Number.isFinite(page) || page < 1) page = 1;
  if (!Number.isFinite(limit) || limit < 1) limit = defaultLimit;
  if (limit > maxLimit) limit = maxLimit;

  return { page, limit, skip: (page - 1) * limit };
}

/** Build the metadata for a page given its 1-based `page`, `limit` and `total`. */
export function paginationMeta(
  page: number,
  limit: number,
  total: number,
): PaginationMeta {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return {
    page,
    limit,
    total,
    totalPages,
    hasNextPage: page < totalPages,
    hasPrevPage: page > 1,
  };
}
