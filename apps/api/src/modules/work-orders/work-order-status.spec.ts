import { describe, expect, it } from 'vitest';
import type { WorkOrderStatus } from '../../db/types';
import { allowedActions, isEditable, refusal } from './work-order-status';

const ALL: WorkOrderStatus[] = ['draft', 'in_progress', 'done', 'invoiced', 'cancelled'];
const at = (status: WorkOrderStatus, waiting = false) => ({ status, waiting });

describe('work order actions', () => {
  it('offers the front desk every documented action', () => {
    expect(allowedActions(at('draft'), 'advisor')).toEqual(['approve', 'cancel']);
    expect(allowedActions(at('in_progress'), 'owner')).toEqual(['pause', 'finish', 'backToOffer', 'cancel']);
    expect(allowedActions(at('in_progress', true), 'owner')).toEqual(['resume']);
    expect(allowedActions(at('done'), 'advisor')).toEqual(['reopen']);
    expect(allowedActions(at('invoiced'), 'owner')).toEqual([]);
    expect(allowedActions(at('cancelled'), 'owner')).toEqual([]);
  });

  it('lets mechanics only pause, resume and finish work', () => {
    expect(allowedActions(at('draft'), 'mechanic')).toEqual([]);
    expect(allowedActions(at('in_progress'), 'mechanic')).toEqual(['pause', 'finish']);
    expect(allowedActions(at('in_progress', true), 'mechanic')).toEqual(['resume']);
    expect(allowedActions(at('done'), 'mechanic')).toEqual([]);
  });

  it('tells a wrong state from a wrong role', () => {
    expect(refusal(at('done'), 'owner', 'approve')).toBe('state');
    expect(refusal(at('done'), 'mechanic', 'reopen')).toBe('role');
    expect(refusal(at('in_progress', true), 'mechanic', 'finish')).toBe('state');
    expect(refusal(at('in_progress'), 'mechanic', 'finish')).toBeNull();
  });

  it('freezes orders once the work is done or cancelled', () => {
    expect(ALL.filter(isEditable)).toEqual(['draft', 'in_progress']);
  });
});
