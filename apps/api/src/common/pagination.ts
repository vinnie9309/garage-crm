import { BadRequestException } from '@nestjs/common';
import { type RawBuilder, type SelectQueryBuilder, sql } from 'kysely';
import { z } from 'zod';

export const PageQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().max(500).optional(),
});

export interface Page<T> {
  items: T[];
  /** Pass back as `cursor` for the next page; null on the last page. */
  nextCursor: string | null;
}

/**
 * Keyset pagination: the cursor holds the sort key of the last row returned,
 * so the next page is `WHERE (key) > (cursor)`. Unlike OFFSET, pages stay
 * stable when rows are added and stay fast deep into the list.
 */
export function encodeCursor(values: unknown[]): string {
  return Buffer.from(JSON.stringify(values)).toString('base64url');
}

export function decodeCursor<T>(cursor: string, schema: z.ZodType<T>): T {
  try {
    return schema.parse(JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')));
  } catch {
    throw new BadRequestException({ code: 'INVALID_CURSOR', message: 'Invalid cursor' });
  }
}

/** Call with up to limit + 1 rows: the extra row only signals that another page exists. */
export function toPage<R, T>(rows: R[], limit: number, cursorOf: (row: R) => unknown[], map: (row: R) => T): Page<T> {
  const items = rows.slice(0, limit);
  return {
    items: items.map(map),
    nextCursor: rows.length > limit ? encodeCursor(cursorOf(items[items.length - 1])) : null,
  };
}

export type SortDir = 'asc' | 'desc';

/** Text as a Bulgarian reader expects it: Cyrillic, then Latin, ignoring case. */
export const sortText = (expression: RawBuilder<unknown>) => sql`lower(${expression}) COLLATE "bg-x-icu"`;

/** The `sort` and `dir` query parameters of a list that can be sorted by any of `keys`. */
export function sortParams<K extends string>(keys: readonly [K, ...K[]], sort: K, dir: SortDir) {
  return { sort: z.enum(keys).default(sort), dir: z.enum(['asc', 'desc']).default(dir) };
}

/**
 * Orders a single-table list by one expression, empty values last either way, then by
 * id to break ties; with a cursor, continues after that row. The expression must come
 * from the service's own map of sort keys, never from input. Select it as `sort_key`,
 * and page with `(r) => [r.sort_key, r.id]`.
 */
export function sortedBy<QB extends SelectQueryBuilder<any, any, any>>(query: QB, key: RawBuilder<unknown>, dir: SortDir, cursor?: string): QB {
  const order = sql.raw(dir);
  const after = sql.raw(dir === 'asc' ? '>' : '<');
  const sorted = query.orderBy(sql`${key} ${order} NULLS LAST`).orderBy(sql`id ${order}`) as QB;
  if (!cursor) return sorted;

  const [value, id] = decodeCursor(cursor, z.tuple([z.union([z.string(), z.number()]).nullable(), z.uuid()]));
  return sorted.where(
    value === null
      ? sql<boolean>`${key} IS NULL AND id ${after} ${id}`
      : sql<boolean>`(${key} ${after} ${value} OR ${key} IS NULL OR (${key} = ${value} AND id ${after} ${id}))`,
  ) as QB;
}

/** Escapes % and _ so user input is matched literally inside ILIKE patterns. */
export const containsPattern = (q: string) => `%${q.replace(/[\\%_]/g, '\\$&')}%`;
