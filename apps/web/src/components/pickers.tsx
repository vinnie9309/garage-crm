import { Select, type SelectProps } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, query } from '../api/client';
import type { Page, Part, User, Vehicle } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { formatMoney } from '../lib/format';

type PickerProps = Omit<SelectProps, 'data' | 'value' | 'onChange' | 'searchValue' | 'onSearchChange'> & {
  value: string | null;
  onChange: (id: string | null) => void;
};

/** Searches the API as you type (debounced) and shows up to 20 matches. */
function useSearch<T>(path: string, q: string) {
  const [debounced] = useDebouncedValue(q, 250);
  return useQuery({
    queryKey: [path, 'search', debounced],
    queryFn: () => api.get<Page<T>>(`${path}${query({ q: debounced, limit: 20 })}`),
    placeholderData: (previous) => previous,
  });
}

/** Pick a vehicle by plate, VIN, make or model. */
export function VehiclePicker({ value, onChange, ...props }: PickerProps) {
  const [search, setSearch] = useState('');
  const { data } = useSearch<Vehicle>('/vehicles', search);
  return (
    <Select
      label="Vehicle"
      placeholder="Type a plate, VIN or model"
      searchable
      clearable
      filter={({ options }) => options} // the API already filtered
      data={(data?.items ?? []).map((v) => ({ value: v.id, label: `${v.plate} · ${v.make} ${v.model}` }))}
      value={value}
      onChange={onChange}
      searchValue={search}
      onSearchChange={setSearch}
      nothingFoundMessage="No matching vehicle"
      {...props}
    />
  );
}

/** Pick a part by SKU or name; shows stock and price. */
export function PartPicker({ value, onChange, ...props }: PickerProps) {
  const [search, setSearch] = useState('');
  const { data } = useSearch<Part>('/parts', search);
  return (
    <Select
      label="Part"
      placeholder="Type a SKU or name"
      searchable
      clearable
      filter={({ options }) => options}
      data={(data?.items ?? []).map((p) => ({
        value: p.id,
        label: `${p.sku} · ${p.name} (${p.qtyOnHand} in stock, ${formatMoney(p.priceCents)})`,
      }))}
      value={value}
      onChange={onChange}
      searchValue={search}
      onSearchChange={setSearch}
      nothingFoundMessage="No matching part"
      {...props}
    />
  );
}

/**
 * The shop's staff, for showing names and picking mechanics. The users list is
 * for owners and advisors only, so mechanics get an empty list and see no names.
 */
export function useStaff() {
  const { can } = useAuth();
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
  const { mechanics } = useStaff();
  return (
    <Select
      label="Mechanic"
      placeholder="Choose a mechanic"
      data={mechanics.map((m) => ({ value: m.id, label: m.fullName }))}
      value={value}
      onChange={onChange}
      {...props}
    />
  );
}
