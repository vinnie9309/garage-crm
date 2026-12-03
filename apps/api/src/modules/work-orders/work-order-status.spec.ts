import { describe, expect, it } from 'vitest';
import type { WorkOrderStatus } from '../../db/types';
import { canTransition, isEditable, roleMaySet } from './work-order-status';

const ALL: WorkOrderStatus[] = ['draft', 'approved', 'in_progress', 'waiting', 'done', 'invoiced', 'cancelled'];

describe('work order status machine', () => {
  it('allows exactly the documented transitions', () => {
    const allowed = ALL.flatMap((from) => ALL.filter((to) => canTransition(from, to)).map((to) => `${from}→${to}`));
    expect(allowed.sort()).toEqual(
      [
        'draft→approved',
        'draft→cancelled',
        'approved→draft',
        'approved→in_progress',
        'in_progress→approved',
        'approved→cancelled',
        'in_progress→waiting',
        'waiting→in_progress',
        'in_progress→done',
        'done→in_progress',
        'done→invoiced',
      ].sort(),
    );
  });

  it('lets mechanics only start, pause and finish work', () => {
    expect(ALL.filter((to) => roleMaySet('mechanic', to))).toEqual(['in_progress', 'waiting', 'done']);
    expect(ALL.every((to) => roleMaySet('advisor', to) && roleMaySet('owner', to))).toBe(true);
  });

  it('freezes orders once the work is done or cancelled', () => {
    expect(ALL.filter(isEditable)).toEqual(['draft', 'approved', 'in_progress', 'waiting']);
  });
});
