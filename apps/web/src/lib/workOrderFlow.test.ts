import { describe, expect, it } from 'vitest';
import { actionsFor, flowStep, isEditable, workLabel } from './workOrderFlow';

describe('actionsFor', () => {
  it('gives staff cancel beside approve on a draft, approve as the main action', () => {
    const { others, main } = actionsFor('draft', 'advisor');
    expect(others.map((a) => a.to)).toEqual(['cancelled']);
    expect(main?.to).toBe('approved');
  });
  it('lets a mechanic start an approved job but not cancel it', () => {
    const { others, main } = actionsFor('approved', 'mechanic');
    expect(others).toEqual([]);
    expect(main?.to).toBe('in_progress');
  });
  it('offers nothing to a mechanic on a draft, or to anyone once done', () => {
    expect(actionsFor('draft', 'mechanic').main).toBeUndefined();
    expect(actionsFor('done', 'owner').main).toBeUndefined();
  });
  it('lets staff step back from each stage, but not mechanics', () => {
    expect(actionsFor('approved', 'advisor').back?.to).toBe('draft');
    expect(actionsFor('in_progress', 'owner').back?.to).toBe('approved');
    expect(actionsFor('done', 'advisor').back?.to).toBe('in_progress');
    expect(actionsFor('draft', 'owner').back).toBeUndefined();
    expect(actionsFor('done', 'mechanic').back).toBeUndefined();
  });
  it('pauses as a secondary action while in progress', () => {
    const { others, main } = actionsFor('in_progress', 'mechanic');
    expect(others.map((a) => a.to)).toEqual(['waiting']);
    expect(main?.to).toBe('done');
  });
});

describe('workLabel', () => {
  it('calls the work planned in the offer, and done once finished', () => {
    expect(workLabel('draft')).toBe('workPlanned');
    expect(['approved', 'in_progress', 'waiting', 'cancelled'].map((s) => workLabel(s as never))).toEqual(['work', 'work', 'work', 'work']);
    expect([workLabel('done'), workLabel('invoiced')]).toEqual(['workDone', 'workDone']);
  });
});

describe('isEditable and flowStep', () => {
  it('allows edits until the work is done', () => {
    expect(['draft', 'approved', 'in_progress', 'waiting'].every((s) => isEditable(s as never))).toBe(true);
    expect(isEditable('done')).toBe(false);
  });
  it('maps statuses onto offer → repair → invoice', () => {
    expect([flowStep('draft'), flowStep('waiting'), flowStep('done'), flowStep('invoiced'), flowStep('cancelled')]).toEqual([0, 1, 2, 3, -1]);
  });
});
