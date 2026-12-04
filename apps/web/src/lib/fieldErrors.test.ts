import { describe, expect, it } from 'vitest';
import { type CheckedField, fieldProblem } from './fieldErrors';

const field = (failed: Partial<ValidityState>, rest: Partial<CheckedField> = {}): CheckedField => ({
  validity: { valid: Object.keys(failed).length === 0, ...failed } as ValidityState,
  type: 'text',
  minLength: -1,
  ...rest,
});

describe('fieldProblem', () => {
  it('passes a valid field', () => {
    expect(fieldProblem(field({}))).toBeUndefined();
  });
  it('asks to fill in a required field', () => {
    expect(fieldProblem(field({ valueMissing: true }))).toEqual({ key: 'form.required' });
    expect(fieldProblem(field({ valueMissing: true }, { type: 'checkbox' }))).toEqual({ key: 'form.accept' });
  });
  it('asks for a valid email', () => {
    expect(fieldProblem(field({ typeMismatch: true }, { type: 'email' }))).toEqual({ key: 'form.email' });
  });
  it('says how long and how big a value must be', () => {
    expect(fieldProblem(field({ tooShort: true }, { minLength: 10 }))).toEqual({ key: 'form.tooShort', values: { n: 10 } });
    expect(fieldProblem(field({ rangeUnderflow: true }, { min: '1' }))).toEqual({ key: 'form.min', values: { n: '1' } });
    expect(fieldProblem(field({ rangeOverflow: true }, { max: '5' }))).toEqual({ key: 'form.max', values: { n: '5' } });
  });
  it('falls back to a plain message for any other problem', () => {
    expect(fieldProblem(field({ badInput: true }))).toEqual({ key: 'form.invalid' });
  });
});
