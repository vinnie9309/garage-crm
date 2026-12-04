/** What a form field says about its value: the browser's checks and the rules they were checked against. */
export type CheckedField = Pick<HTMLInputElement, 'validity' | 'type' | 'minLength'> & Partial<Pick<HTMLInputElement, 'min' | 'max'>>;

export type FieldProblem =
  | { key: 'form.required' | 'form.accept' | 'form.email' | 'form.invalid' }
  | { key: 'form.tooShort' | 'form.min' | 'form.max'; values: { n: string | number } };

/** Why a field fails its checks (required, email, minimum length, range), or undefined when it passes. */
export function fieldProblem({ validity, type, minLength, min, max }: CheckedField): FieldProblem | undefined {
  if (validity.valid) return undefined;
  if (validity.valueMissing) return { key: type === 'checkbox' ? 'form.accept' : 'form.required' };
  if (validity.typeMismatch && type === 'email') return { key: 'form.email' };
  if (validity.tooShort) return { key: 'form.tooShort', values: { n: minLength } };
  if (validity.rangeUnderflow) return { key: 'form.min', values: { n: min ?? '' } };
  if (validity.rangeOverflow) return { key: 'form.max', values: { n: max ?? '' } };
  return { key: 'form.invalid' };
}
