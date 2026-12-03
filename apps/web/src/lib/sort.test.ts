import { describe, expect, it } from 'vitest';
import { nextSort, sortRows } from './sort';

describe('sortRows', () => {
  const id = <T>(v: T) => v as never;

  it('sorts text as in Bulgarian: Cyrillic first, ignoring case', () => {
    expect(sortRows(['bora', 'Цветан', 'Anna', 'ана', 'Boris'], id, 'asc')).toEqual(['ана', 'Цветан', 'Anna', 'bora', 'Boris']);
  });
  it('sorts numbers by value, not as text', () => {
    expect(sortRows([9, 120, 85], id, 'desc')).toEqual([120, 85, 9]);
    expect(sortRows(['CA10', 'CA9', 'CA100'], id, 'asc')).toEqual(['CA9', 'CA10', 'CA100']);
  });
  it('puts empty values last in either direction', () => {
    expect(sortRows([2, null, 1, undefined], id, 'asc')).toEqual([1, 2, null, undefined]);
    expect(sortRows(['', 'b', 'a'], id, 'desc')).toEqual(['b', 'a', '']);
  });
  it('keeps equal rows in their order', () => {
    const rows = [{ n: 1, k: 'x' }, { n: 2, k: 'x' }, { n: 3, k: 'x' }];
    expect(sortRows(rows, (r) => r.k, 'desc').map((r) => r.n)).toEqual([1, 2, 3]);
  });
});

describe('nextSort', () => {
  it('flips the sorted column, and starts others in their type direction', () => {
    expect(nextSort({ key: 'name', dir: 'asc' }, 'name', 'text')).toEqual({ key: 'name', dir: 'desc' });
    expect(nextSort({ key: 'name', dir: 'asc' }, 'total', 'number')).toEqual({ key: 'total', dir: 'desc' });
    expect(nextSort({ key: 'total', dir: 'desc' }, 'name', 'text')).toEqual({ key: 'name', dir: 'asc' });
    expect(nextSort({ key: 'name', dir: 'asc' }, 'opened', 'date')).toEqual({ key: 'opened', dir: 'desc' });
  });
});
