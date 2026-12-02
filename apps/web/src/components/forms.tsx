import { Button, Modal, NumberInput, SegmentedControl, Stack, Textarea, TextInput } from '@mantine/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import type { Customer, Vehicle } from '../api/types';
import { showError, showSuccess } from '../lib/errors';

/** Creates a customer, or edits one when `customer` is given. */
export function CustomerFormModal({ opened, onClose, customer, onSaved }: {
  opened: boolean;
  onClose: () => void;
  customer?: Customer;
  onSaved?: (c: Customer) => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [form, setForm] = useState(() => ({
    type: customer?.type ?? 'person',
    name: customer?.name ?? '',
    phone: customer?.phone ?? '',
    email: customer?.email ?? '',
    vatNumber: customer?.vatNumber ?? '',
    notes: customer?.notes ?? '',
  }));
  const set = (field: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm({ ...form, [field]: e.currentTarget.value });

  const save = useMutation({
    mutationFn: () => {
      // Empty optional fields are sent as null, i.e. "not set".
      const body = {
        type: form.type,
        name: form.name,
        phone: form.phone || null,
        email: form.email || null,
        vatNumber: form.vatNumber || null,
        notes: form.notes || null,
      };
      return customer ? api.patch<Customer>(`/customers/${customer.id}`, body) : api.post<Customer>('/customers', body);
    },
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: ['/customers'] });
      queryClient.invalidateQueries({ queryKey: ['customer', saved.id] });
      showSuccess(customer ? t('customer.updated') : t('customer.created'));
      onClose();
      onSaved?.(saved);
    },
    onError: showError,
  });

  return (
    <Modal opened={opened} onClose={onClose} title={customer ? t('customer.editTitle') : t('customer.new')}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <Stack>
          <SegmentedControl
            data={[
              { value: 'person', label: t('customer.person') },
              { value: 'company', label: t('customer.company') },
            ]}
            value={form.type}
            onChange={(type) => setForm({ ...form, type: type as 'person' | 'company' })}
          />
          <TextInput label={t('fields.name')} required value={form.name} onChange={set('name')} />
          <TextInput label={t('fields.phone')} value={form.phone} onChange={set('phone')} />
          <TextInput label={t('fields.email')} type="email" value={form.email} onChange={set('email')} />
          {form.type === 'company' && <TextInput label={t('fields.vatNumber')} placeholder="BG123456789" value={form.vatNumber} onChange={set('vatNumber')} />}
          <Textarea label={t('fields.notes')} autosize minRows={2} value={form.notes} onChange={set('notes')} />
          <Button type="submit" loading={save.isPending}>
            {t('common.save')}
          </Button>
        </Stack>
      </form>
    </Modal>
  );
}

/** Adds a vehicle to a customer, or edits one when `vehicle` is given. */
export function VehicleFormModal({ opened, onClose, customerId, vehicle }: {
  opened: boolean;
  onClose: () => void;
  customerId: string;
  vehicle?: Vehicle;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [form, setForm] = useState(() => ({
    plate: vehicle?.plate ?? '',
    vin: vehicle?.vin ?? '',
    make: vehicle?.make ?? '',
    model: vehicle?.model ?? '',
    engine: vehicle?.engine ?? '',
  }));
  const [year, setYear] = useState<number | string>(vehicle?.year ?? '');
  const [mileage, setMileage] = useState<number | string>(vehicle?.mileageKm ?? '');
  const set = (field: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [field]: e.currentTarget.value });

  const save = useMutation({
    mutationFn: () => {
      const body = {
        customerId,
        plate: form.plate,
        vin: form.vin || null,
        make: form.make,
        model: form.model,
        engine: form.engine || null,
        year: year === '' ? null : Number(year),
        mileageKm: mileage === '' ? null : Number(mileage),
      };
      return vehicle ? api.patch<Vehicle>(`/vehicles/${vehicle.id}`, body) : api.post<Vehicle>('/vehicles', body);
    },
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: ['/vehicles'] });
      queryClient.invalidateQueries({ queryKey: ['vehicle', saved.id] });
      queryClient.invalidateQueries({ queryKey: ['customer', customerId] });
      showSuccess(vehicle ? t('vehicle.updated') : t('vehicle.added'));
      onClose();
    },
    onError: showError,
  });

  return (
    <Modal opened={opened} onClose={onClose} title={vehicle ? t('vehicle.editTitle') : t('vehicle.add')}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <Stack>
          <TextInput label={t('fields.plate')} description={t('vehicle.plateHint')} required value={form.plate} onChange={set('plate')} />
          <TextInput label={t('fields.make')} required value={form.make} onChange={set('make')} />
          <TextInput label={t('fields.model')} required value={form.model} onChange={set('model')} />
          <NumberInput label={t('fields.year')} min={1900} max={2100} value={year} onChange={setYear} />
          <TextInput label={t('fields.engine')} placeholder={t('vehicle.enginePlaceholder')} value={form.engine} onChange={set('engine')} />
          <TextInput label={t('fields.vin')} description={t('vehicle.vinHint')} value={form.vin} onChange={set('vin')} />
          <NumberInput label={t('fields.mileageKm')} min={0} thousandSeparator=" " value={mileage} onChange={setMileage} />
          <Button type="submit" loading={save.isPending}>
            {t('common.save')}
          </Button>
        </Stack>
      </form>
    </Modal>
  );
}
