import { useState } from 'react';

export type SortDir = 'asc' | 'desc';
export interface Sort<K extends string> {
  key: K;
  dir: SortDir;
}

/**
 * How a column sorts: text alphabetically (ignoring case), numbers and dates by
 * value. Text starts A→Я; numbers and dates start with the biggest or newest.
 */
export type SortType = 'text' | 'number' | 'date';
const FIRST_DIR: Record<SortType, SortDir> = { text: 'asc', number: 'desc', date: 'desc' };

/** What a row sorts by in one column. Dates are timestamps. */
export type SortValue = string | number | null | undefined;
export interface SortColumn<T> {
  type: SortType;
  value: (row: T) => SortValue;
}

/** Clicking a column: the sorted one flips direction; another starts in its type's direction. */
export function nextSort<K extends string>(current: Sort<K> | null, key: K, type: SortType): Sort<K> {
  if (current?.key === key) return { key, dir: current.dir === 'asc' ? 'desc' : 'asc' };
  return { key, dir: FIRST_DIR[type] };
}

const collator = new Intl.Collator('bg', { numeric: true, sensitivity: 'base' });
const isEmpty = (v: SortValue) => v === null || v === undefined || v === '';

/** A sorted copy of `rows`. Empty values go last in either direction; equal rows keep their order. */
export function sortRows<T>(rows: readonly T[], value: (row: T) => SortValue, dir: SortDir): T[] {
  return [...rows].sort((x, y) => {
    const a = value(x);
    const b = value(y);
    if (isEmpty(a) || isEmpty(b)) return Number(isEmpty(a)) - Number(isEmpty(b));
    const order = typeof a === 'number' && typeof b === 'number' ? a - b : collator.compare(String(a), String(b));
    return dir === 'asc' ? order : -order;
  });
}

/**
 * The sort of a table whose sortable columns have these types; `onSort` is the header click.
 * Until a header is clicked the sort is null and the table keeps its usual order.
 */
export function useSort<K extends string>(types: Record<K, SortType>) {
  const [sort, setSort] = useState<Sort<K> | null>(null);
  return { sort, onSort: (key: K) => setSort((s) => nextSort(s, key, types[key])) };
}

/** For tables that hold all their rows: sorts them in the browser once a header is clicked. */
export function useSortedRows<T, K extends string>(rows: readonly T[] | undefined, columns: Record<K, SortColumn<T>>) {
  const types = Object.fromEntries(Object.entries<SortColumn<T>>(columns).map(([k, c]) => [k, c.type])) as Record<K, SortType>;
  const { sort, onSort } = useSort(types);
  return { rows: sort ? sortRows(rows ?? [], columns[sort.key].value, sort.dir) : (rows ?? []), sort, onSort };
}

/** A server-sorted list's query parameters (none: the API's usual order); the API pages through them. */
export const sortParams = <K extends string>(sort: Sort<K> | null) => (sort ? { sort: sort.key, dir: sort.dir } : {});

/** A date string as a number to sort by. */
export const time = (iso: string | null | undefined) => (iso ? Date.parse(iso) : null);
