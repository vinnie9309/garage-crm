import {
  Autocomplete as MantineAutocomplete,
  Checkbox as MantineCheckbox,
  NumberInput as MantineNumberInput,
  PasswordInput as MantinePasswordInput,
  Select as MantineSelect,
  Textarea as MantineTextarea,
  TextInput as MantineTextInput,
} from '@mantine/core';
import { DateInput as MantineDateInput, TimeInput as MantineTimeInput } from '@mantine/dates';
import { type ComponentType, type ReactNode, useId } from 'react';
import { useFieldError } from '../stores/formErrors';

/**
 * The form inputs the app uses. Each is Mantine's own, plus the message `Form`
 * gives it when its value fails a check, shown in red under the field.
 */
function withFieldError<C>(Input: C): C {
  const Component = Input as ComponentType<FieldProps>;
  function Field(props: FieldProps) {
    const ownId = useId();
    const id = props.id ?? ownId;
    const error = useFieldError(id);
    return <Component {...props} id={id} error={props.error ?? error} />;
  }
  // Same props as the Mantine input, generics included (Select's value type, for one).
  return Field as C;
}

interface FieldProps {
  id?: string;
  error?: ReactNode;
}

export const TextInput = withFieldError(MantineTextInput);
export const Checkbox = withFieldError(MantineCheckbox);
export const PasswordInput = withFieldError(MantinePasswordInput);
export const Textarea = withFieldError(MantineTextarea);
export const NumberInput = withFieldError(MantineNumberInput);
export const Select = withFieldError(MantineSelect);
export const Autocomplete = withFieldError(MantineAutocomplete);
export const DateInput = withFieldError(MantineDateInput);
export const TimeInput = withFieldError(MantineTimeInput);
