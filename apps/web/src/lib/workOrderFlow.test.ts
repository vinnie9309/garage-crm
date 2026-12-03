import { describe, expect, it } from 'vitest';
import { arrangeActions, badgeStatus, flowStep, workLabel } from './workOrderFlow';

describe('arrangeActions', () => {
  it('puts cancel beside approve on a draft, approve as the main action', () => {
    const { back, others, main } = arrangeActions(['approve', 'cancel']);
    expect(back).toBeUndefined();
    expect(others.map((a) => a.action)).toEqual(['cancel']);
    expect(main?.action).toBe('approve');
  });
  it('lays out a repair: a step back, pause and cancel, then finish', () => {
    const { back, others, main } = arrangeActions(['pause', 'finish', 'backToOffer', 'cancel']);
    expect(back?.action).toBe('backToOffer');
    expect(others.map((a) => a.action)).toEqual(['pause', 'cancel']);
    expect(main).toMatchObject({ action: 'finish', color: 'green' });
  });
  it('shows nothing when the order offers nothing', () => {
    expect(arrangeActions([])).toEqual({ back: undefined, others: [], main: undefined });
  });
});

describe('badgeStatus', () => {
  it('shows a paused repair as waiting', () => {
    expect(badgeStatus({ status: 'in_progress', waiting: true })).toBe('waiting');
    expect(badgeStatus({ status: 'in_progress', waiting: false })).toBe('in_progress');
  });
});

describe('workLabel and flowStep', () => {
  it('calls the work planned in the offer, and done once finished', () => {
    expect([workLabel('draft'), workLabel('in_progress'), workLabel('cancelled')]).toEqual(['workPlanned', 'work', 'work']);
    expect([workLabel('done'), workLabel('invoiced')]).toEqual(['workDone', 'workDone']);
  });
  it('maps statuses onto offer → repair → invoice', () => {
    expect([flowStep('draft'), flowStep('in_progress'), flowStep('done'), flowStep('invoiced'), flowStep('cancelled')]).toEqual([0, 1, 2, 3, -1]);
  });
});
