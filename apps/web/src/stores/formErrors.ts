import { create } from 'zustand';

/**
 * Messages for form fields that failed their checks, by input id. `Form` sets
 * them on submit; the inputs in `components/inputs` show them under the field.
 */
export const useFormErrors = create<Record<string, string>>(() => ({}));

export const useFieldError = (id: string): string | undefined => useFormErrors((errors) => errors[id]);

export const hasFieldError = (id: string) => id in useFormErrors.getState();

/** Shows a message under the field with this id, or removes it (undefined). */
export function setFieldError(id: string, message: string | undefined) {
  useFormErrors.setState((errors) => {
    const next = { ...errors };
    if (message) next[id] = message;
    else delete next[id];
    return next;
  }, true);
}
