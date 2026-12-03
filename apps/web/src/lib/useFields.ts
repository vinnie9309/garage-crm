import { type ChangeEvent, useState } from 'react';

/**
 * State for a form's text fields. `bind('name')` gives an input its value and
 * change handler, so each field is one short line.
 */
export function useFields<T extends Record<string, string>>(initial: T | (() => T)) {
  const [values, setValues] = useState(initial);
  const bind = (field: keyof T) => ({
    value: values[field],
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const value = e.currentTarget.value; // read now: React clears currentTarget before the update runs
      setValues((v) => ({ ...v, [field]: value }));
    },
  });
  return { values, setValues, bind };
}
