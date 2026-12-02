import { Button, Modal, NumberInput, SegmentedControl, Stack, Textarea, TextInput } from '@mantine/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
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
      showSuccess(customer ? 'Customer updated' : 'Customer created');
      onClose();
      onSaved?.(saved);
    },
    onError: showError,
  });

  return (
    <Modal opened={opened} onClose={onClose} title={customer ? 'Edit customer' : 'New customer'}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <Stack>
          <SegmentedControl
            data={[
              { value: 'person', label: 'Person' },
              { value: 'company', label: 'Company' },
            ]}
            value={form.type}
            onChange={(type) => setForm({ ...form, type: type as 'person' | 'company' })}
          />
          <TextInput label="Name" required value={form.name} onChange={set('name')} />
          <TextInput label="Phone" value={form.phone} onChange={set('phone')} />
          <TextInput label="Email" type="email" value={form.email} onChange={set('email')} />
          {form.type === 'company' && <TextInput label="VAT number" placeholder="BG123456789" value={form.vatNumber} onChange={set('vatNumber')} />}
          <Textarea label="Notes" autosize minRows={2} value={form.notes} onChange={set('notes')} />
          <Button type="submit" loading={save.isPending}>
            Save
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
      showSuccess(vehicle ? 'Vehicle updated' : 'Vehicle added');
      onClose();
    },
    onError: showError,
  });

  return (
    <Modal opened={opened} onClose={onClose} title={vehicle ? 'Edit vehicle' : 'Add vehicle'}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <Stack>
          <TextInput label="Plate" description="Cyrillic or Latin, spaces are fine" required value={form.plate} onChange={set('plate')} />
          <TextInput label="Make" required value={form.make} onChange={set('make')} />
          <TextInput label="Model" required value={form.model} onChange={set('model')} />
          <NumberInput label="Year" min={1900} max={2100} value={year} onChange={setYear} />
          <TextInput label="Engine" placeholder="e.g. 2.0 TDI" value={form.engine} onChange={set('engine')} />
          <TextInput label="VIN" description="17 characters" value={form.vin} onChange={set('vin')} />
          <NumberInput label="Mileage (km)" min={0} thousandSeparator=" " value={mileage} onChange={setMileage} />
          <Button type="submit" loading={save.isPending}>
            Save
          </Button>
        </Stack>
      </form>
    </Modal>
  );
}
