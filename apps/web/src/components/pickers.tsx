import { type AutocompleteProps, type SelectProps, Text } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, query } from '../api/client';
import type { Customer, Page, Part, PartSuggestion, User, Vehicle } from '../api/types';
import { Autocomplete, Select } from './inputs';
import { carLabel, formatMoney } from '../lib/format';
import { useCan } from '../stores/auth';

type PickerProps = Omit<SelectProps, 'data' | 'value' | 'onChange' | 'searchValue' | 'onSearchChange'> & {
  value: string | null;
  onChange: (id: string | null) => void;
};

/** Searches the API as you type (debounced) and shows up to 20 matches. */
function useApiSearch<T>(path: string, q: string) {
  const [debounced] = useDebouncedValue(q, 250);
  const { data } = useQuery({
    queryKey: [path, 'search', debounced],
    queryFn: () => api.get<Page<T>>(`${path}${query({ q: debounced, limit: 20 })}`),
    placeholderData: (previous) => previous,
  });
  return data?.items ?? [];
}

/** A select that asks the API for matches as you type. */
function SearchPicker<T extends { id: string }>({ path, toLabel, pinned, value, onChange, ...props }: PickerProps & {
  path: string;
  toLabel: (item: T) => string;
  /** Kept in the list even when the search doesn't find it (e.g. a record just added). */
  pinned?: T;
}) {
  const [search, setSearch] = useState('');
  const found = useApiSearch<T>(path, search);
  const items = pinned && !found.some((i) => i.id === pinned.id) ? [pinned, ...found] : found;
  return (
    <Select
      searchable
      clearable
      filter={({ options }) => options} // the API already filtered
      data={items.map((i) => ({ value: i.id, label: toLabel(i) }))}
      value={value}
      onChange={onChange}
      searchValue={search}
      onSearchChange={setSearch}
      {...props}
    />
  );
}

/** Pick a vehicle by plate, VIN, make or model. `selected` keeps a just-added vehicle listed. */
/** Enough of a car to show it in the list: a full Vehicle, or the car on an appointment. */
type CarRef = Pick<Vehicle, 'id' | 'plate' | 'make' | 'model'>;

export function VehiclePicker({ selected, ...props }: PickerProps & { selected?: CarRef }) {
  const { t } = useTranslation();
  return (
    <SearchPicker<CarRef>
      path="/vehicles"
      toLabel={carLabel}
      pinned={selected}
      label={t('fields.vehicle')}
      placeholder={t('vehicle.pickerPlaceholder')}
      nothingFoundMessage={t('vehicle.pickerNone')}
      {...props}
    />
  );
}

/** Pick a customer by name, phone, email or VAT number. */
export function CustomerPicker(props: PickerProps) {
  const { t } = useTranslation();
  return (
    <SearchPicker<Customer>
      path="/customers"
      toLabel={(c) => (c.phone ? `${c.name} · ${c.phone}` : c.name)}
      label={t('vehicle.owner')}
      placeholder={t('vehicle.ownerPlaceholder')}
      nothingFoundMessage={t('vehicle.ownerNone')}
      {...props}
    />
  );
}

/** Pick a part by SKU or name; shows stock and price. */
export function PartPicker(props: PickerProps) {
  const { t } = useTranslation();
  return (
    <SearchPicker<Part>
      path="/parts"
      toLabel={(p) => t('part.pickerLabel', { sku: p.sku, name: p.name, qty: p.qtyOnHand, price: formatMoney(p.priceCents) })}
      label={t('workOrder.part')}
      placeholder={t('part.pickerPlaceholder')}
      nothingFoundMessage={t('part.pickerNone')}
      {...props}
    />
  );
}

/**
 * The shop's staff, for showing names and picking mechanics. The users list is
 * for owners and advisors only, so mechanics get an empty list and see no names.
 */
export function useStaff() {
  const can = useCan();
  const { data } = useQuery({
    queryKey: ['users'],
    queryFn: () => api.get<User[]>('/users'),
    enabled: can('owner', 'advisor'),
    staleTime: 5 * 60_000,
  });
  const staff = data ?? [];
  const nameOf = (id: string | null) => (id ? (staff.find((u) => u.id === id)?.fullName ?? '—') : '—');
  const mechanics = staff.filter((u) => u.role === 'mechanic' && u.active);
  return { staff, mechanics, nameOf };
}

export function MechanicPicker({ value, onChange, ...props }: PickerProps) {
  const { t } = useTranslation();
  const { mechanics } = useStaff();
  return (
    <Select
      label={t('fields.mechanic')}
      placeholder={t('mechanic.placeholder')}
      data={mechanics.map((m) => ({ value: m.id, label: m.fullName }))}
      value={value}
      onChange={onChange}
      {...props}
    />
  );
}

const suggestionKey = (s: PartSuggestion) => (s.sku ? `${s.name} (${s.sku})` : s.name);

/**
 * A part's name, suggesting parts from the price list and parts typed in before.
 * Picking one hands it to `onPick`, to fill in its number and price.
 */
export function PartNameInput({ value, onChange, onPick, ...props }: Omit<AutocompleteProps, 'data' | 'value' | 'onChange'> & {
  value: string;
  onChange: (name: string) => void;
  onPick: (part: PartSuggestion) => void;
}) {
  const [q] = useDebouncedValue(value.trim(), 250);
  const { data } = useQuery({
    queryKey: ['/parts/suggestions', q],
    queryFn: () => api.get<PartSuggestion[]>(`/parts/suggestions${query({ q })}`),
    enabled: q.length >= 2,
    placeholderData: (previous) => previous,
  });
  const byKey = new Map((q.length >= 2 ? (data ?? []) : []).map((s) => [suggestionKey(s), s]));
  return (
    <Autocomplete
      data={[...byKey.keys()]}
      filter={({ options }) => options} // the API already filtered
      value={value}
      onChange={(v) => {
        const picked = byKey.get(v);
        if (picked) onPick(picked);
        onChange(picked ? picked.name : v);
      }}
      renderOption={({ option }) => {
        const s = byKey.get(option.value);
        return (
          <div>
            <Text size="sm">{s?.name ?? option.value}</Text>
            {s && <Text size="xs" c="dimmed">{[s.sku, formatMoney(s.priceCents)].filter(Boolean).join(' · ')}</Text>}
          </div>
        );
      }}
      {...props}
    />
  );
}

const customerKey = (c: Customer) => (c.phone ? `${c.name} · ${c.phone}` : c.name);

/**
 * A customer's name, suggesting saved customers as it is typed. Picking one hands
 * it to `onPick`; a name typed without picking is a new customer.
 */
export function CustomerNameInput({ value, onChange, onPick, ...props }: Omit<AutocompleteProps, 'data' | 'value' | 'onChange'> & {
  value: string;
  onChange: (name: string) => void;
  onPick: (customer: Customer) => void;
}) {
  const q = value.trim();
  const found = useApiSearch<Customer>('/customers', q);
  const byKey = new Map((q.length >= 2 ? found : []).map((c) => [customerKey(c), c]));
  return (
    <Autocomplete
      data={[...byKey.keys()]}
      filter={({ options }) => options} // the API already filtered
      value={value}
      onChange={(v) => {
        const picked = byKey.get(v);
        if (picked) onPick(picked);
        onChange(picked ? picked.name : v);
      }}
      renderOption={({ option }) => {
        const c = byKey.get(option.value);
        return (
          <div>
            <Text size="sm">{c?.name ?? option.value}</Text>
            {c?.phone && <Text size="xs" c="dimmed">{c.phone}</Text>}
          </div>
        );
      }}
      {...props}
    />
  );
}
