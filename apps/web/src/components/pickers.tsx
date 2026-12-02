import { Select, type SelectProps } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, query } from '../api/client';
import type { Customer, Page, Part, User, Vehicle } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { carLabel, formatMoney } from '../lib/format';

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

/** Pick a vehicle by plate, VIN, make or model. `selected` keeps a just-added vehicle listed. */
export function VehiclePicker({ value, onChange, selected, ...props }: PickerProps & { selected?: Vehicle }) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const { data } = useSearch<Vehicle>('/vehicles', search);
  const found = data?.items ?? [];
  const items = selected && !found.some((v) => v.id === selected.id) ? [selected, ...found] : found;
  return (
    <Select
      label={t('fields.vehicle')}
      placeholder={t('vehicle.pickerPlaceholder')}
      searchable
      clearable
      filter={({ options }) => options} // the API already filtered
      data={items.map((v) => ({ value: v.id, label: carLabel(v) }))}
      value={value}
      onChange={onChange}
      searchValue={search}
      onSearchChange={setSearch}
      nothingFoundMessage={t('vehicle.pickerNone')}
      {...props}
    />
  );
}

/** Pick a customer by name, phone, email or VAT number. */
export function CustomerPicker({ value, onChange, ...props }: PickerProps) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const { data } = useSearch<Customer>('/customers', search);
  return (
    <Select
      label={t('vehicle.owner')}
      placeholder={t('vehicle.ownerPlaceholder')}
      searchable
      clearable
      filter={({ options }) => options}
      data={(data?.items ?? []).map((c) => ({ value: c.id, label: c.phone ? `${c.name} · ${c.phone}` : c.name }))}
      value={value}
      onChange={onChange}
      searchValue={search}
      onSearchChange={setSearch}
      nothingFoundMessage={t('vehicle.ownerNone')}
      {...props}
    />
  );
}

/** Pick a part by SKU or name; shows stock and price. */
export function PartPicker({ value, onChange, ...props }: PickerProps) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const { data } = useSearch<Part>('/parts', search);
  return (
    <Select
      label={t('workOrder.part')}
      placeholder={t('part.pickerPlaceholder')}
      searchable
      clearable
      filter={({ options }) => options}
      data={(data?.items ?? []).map((p) => ({
        value: p.id,
        label: t('part.pickerLabel', { sku: p.sku, name: p.name, qty: p.qtyOnHand, price: formatMoney(p.priceCents) }),
      }))}
      value={value}
      onChange={onChange}
      searchValue={search}
      onSearchChange={setSearch}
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
