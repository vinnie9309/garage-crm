import { describe, expect, it } from 'vitest';
import type { Page, WorkOrderListItem } from '../api/types';
import { boardRows, countLabel, matchesSearch, noJobs, totalLabel } from './board';

const job = (number: number, over: Partial<WorkOrderListItem> = {}) =>
  ({ id: `wo-${number}`, number, complaint: 'Brakes squeak', vehicle: { id: 'v', plate: 'CA1234AB', make: 'Opel', model: 'Astra' }, ...over }) as WorkOrderListItem;
const page = (items: WorkOrderListItem[], nextCursor: string | null = null): Page<WorkOrderListItem> => ({ items, nextCursor });

describe('matchesSearch', () => {
  it('matches number, plate, make, model and complaint', () => {
    for (const needle of ['17', 'ca12', 'opel', 'astra', 'squeak']) expect(matchesSearch(job(17), needle)).toBe(true);
  });
  it('matches everything when the search is empty', () => {
    expect(matchesSearch(job(1), '')).toBe(true);
  });
  it('copes with a car that has no plate or model', () => {
    expect(matchesSearch(job(1, { vehicle: { id: 'v', plate: null, make: 'BMW', model: null } }), 'audi')).toBe(false);
  });
});

describe('boardRows', () => {
  const pages = { draft: page([job(3), job(9)]), in_progress: page([job(5)]) };
  it('joins the statuses, newest first', () => {
    expect(boardRows(pages, ['draft', 'in_progress'], '').map((w) => w.number)).toEqual([9, 5, 3]);
  });
  it('filters by the trimmed, lower-case search', () => {
    expect(boardRows(pages, ['draft', 'in_progress'], '  9 ').map((w) => w.number)).toEqual([9]);
  });
  it('skips statuses that have not loaded', () => {
    expect(boardRows(pages, ['done'], '')).toEqual([]);
  });
});

describe('tab labels', () => {
  it('shows … while loading and + when there are more', () => {
    expect(countLabel(undefined)).toBe('…');
    expect(countLabel(page([job(1)]))).toBe('1');
    expect(countLabel(page([job(1)], 'next'))).toBe('1+');
  });
  it('totals only once every status has loaded', () => {
    expect(totalLabel({ draft: page([job(1)]) }, ['draft', 'done'])).toBe('…');
    expect(totalLabel({ draft: page([job(1)]), done: page([job(2), job(3)]) }, ['draft', 'done'])).toBe('3');
  });
});

describe('noJobs', () => {
  it('is true only when every status has loaded empty', () => {
    expect(noJobs({ draft: page([]), done: page([]) }, ['draft', 'done'])).toBe(true);
    expect(noJobs({ draft: page([]), done: page([job(1)]) }, ['draft', 'done'])).toBe(false);
    expect(noJobs({ draft: page([]) }, ['draft', 'done'])).toBe(false);
  });
});
