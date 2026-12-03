import { Anchor, Button, Group, Modal, SegmentedControl, Stack } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import type { Customer, Vehicle, WorkOrder } from '../api/types';
import { NumberInput, TextInput, Textarea } from './inputs';
import { showError, showSuccess } from '../lib/errors';
import { useFields } from '../lib/useFields';
import { Form } from './common';
import { CustomerPicker, VehiclePicker } from './pickers';

/** Creates a customer, or edits one when `customer` is given. */
export function CustomerFormModal({ opened, onClose, customer, onSaved }: {
  opened: boolean;
  onClose: () => void;
  customer?: Customer;
  onSaved?: (c: Customer) => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [type, setType] = useState<'person' | 'company'>(customer?.type ?? 'person');
  const { values: form, bind } = useFields(() => ({
    name: customer?.name ?? '',
    phone: customer?.phone ?? '',
    email: customer?.email ?? '',
    vatNumber: customer?.vatNumber ?? '',
    notes: customer?.notes ?? '',
  }));

  const save = useMutation({
    mutationFn: () => {
      // Empty optional fields are sent as null, i.e. "not set".
      const body = {
        type,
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
      <Form onSubmit={() => save.mutate()}>
        <Stack>
          <SegmentedControl
            data={[
              { value: 'person', label: t('customer.person') },
              { value: 'company', label: t('customer.company') },
            ]}
            value={type}
            onChange={(v) => setType(v as typeof type)}
          />
          <TextInput label={t('fields.name')} required {...bind('name')} />
          <TextInput label={t('fields.phone')} {...bind('phone')} />
          <TextInput label={t('fields.email')} type="email" {...bind('email')} />
          {type === 'company' && <TextInput label={t('fields.vatNumber')} placeholder="BG123456789" {...bind('vatNumber')} />}
          <Textarea label={t('fields.notes')} autosize minRows={2} {...bind('notes')} />
          <Button type="submit" loading={save.isPending}>
            {t('common.save')}
          </Button>
        </Stack>
      </Form>
    </Modal>
  );
}

/**
 * Adds a vehicle, or edits one when `vehicle` is given. Without `customerId`
 * the form asks for the owner: an existing customer, or a new one by name and phone.
 */
export function VehicleFormModal({ opened, onClose, customerId: presetCustomerId, vehicle, onSaved }: {
  opened: boolean;
  onClose: () => void;
  customerId?: string;
  vehicle?: Vehicle;
  onSaved?: (v: Vehicle) => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const askOwner = !presetCustomerId && !vehicle;
  const [ownerId, setOwnerId] = useState<string | null>(null);
  const [newOwner, setNewOwner] = useState<{ name: string; phone: string } | null>(null);
  // Kept once created, so retrying after an error (e.g. a duplicate plate) doesn't add the customer twice.
  const [createdOwnerId, setCreatedOwnerId] = useState<string | null>(null);
  // Year, engine, VIN and mileage are optional, so a new car hides them until asked for.
  const [showDetails, setShowDetails] = useState(!!vehicle);
  const { values: form, bind } = useFields(() => ({
    plate: vehicle?.plate ?? '',
    vin: vehicle?.vin ?? '',
    make: vehicle?.make ?? '',
    model: vehicle?.model ?? '',
    engine: vehicle?.engine ?? '',
  }));
  const [year, setYear] = useState<number | string>(vehicle?.year ?? '');
  const [mileage, setMileage] = useState<number | string>(vehicle?.mileageKm ?? '');

  async function resolveOwner() {
    if (presetCustomerId) return presetCustomerId;
    if (vehicle) return vehicle.customerId;
    if (!newOwner) return ownerId!;
    if (createdOwnerId) return createdOwnerId;
    const created = await api.post<Customer>('/customers', { type: 'person', name: newOwner.name, phone: newOwner.phone || null });
    queryClient.invalidateQueries({ queryKey: ['/customers'] });
    setCreatedOwnerId(created.id);
    return created.id;
  }

  const save = useMutation({
    mutationFn: async () => {
      const customerId = await resolveOwner();
      const body = {
        customerId,
        plate: form.plate.trim() || null,
        vin: form.vin || null,
        make: form.make,
        model: form.model.trim() || null,
        engine: form.engine || null,
        year: year === '' ? null : Number(year),
        mileageKm: mileage === '' ? null : Number(mileage),
      };
      return vehicle ? api.patch<Vehicle>(`/vehicles/${vehicle.id}`, body) : api.post<Vehicle>('/vehicles', body);
    },
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: ['/vehicles'] });
      queryClient.invalidateQueries({ queryKey: ['vehicle', saved.id] });
      queryClient.invalidateQueries({ queryKey: ['customer', saved.customerId] });
      showSuccess(vehicle ? t('vehicle.updated') : t('vehicle.added'));
      onClose();
      onSaved?.(saved);
    },
    onError: showError,
  });

  return (
    <Modal opened={opened} onClose={onClose} title={vehicle ? t('vehicle.editTitle') : t('vehicle.add')}>
      <Form onSubmit={() => save.mutate()}>
        <Stack>
          {askOwner &&
            (newOwner ? (
              <>
                <TextInput label={t('vehicle.newOwnerName')} required data-autofocus value={newOwner.name} onChange={(e) => setNewOwner({ ...newOwner, name: e.currentTarget.value })} />
                <TextInput label={t('fields.phone')} required value={newOwner.phone} onChange={(e) => setNewOwner({ ...newOwner, phone: e.currentTarget.value })} />
                <Anchor component="button" type="button" size="sm" ta="left" onClick={() => setNewOwner(null)}>
                  {t('vehicle.existingOwner')}
                </Anchor>
              </>
            ) : (
              <>
                <CustomerPicker value={ownerId} onChange={setOwnerId} required />
                <Anchor component="button" type="button" size="sm" ta="left" mt={-8} onClick={() => setNewOwner({ name: '', phone: '' })}>
                  {t('vehicle.newOwner')}
                </Anchor>
              </>
            ))}
          <TextInput label={t('fields.plate')} description={t('vehicle.plateHint')} {...bind('plate')} />
          <Group grow align="flex-start">
            <TextInput label={t('fields.make')} required {...bind('make')} />
            <TextInput label={t('fields.model')} {...bind('model')} />
          </Group>
          {showDetails ? (
            <>
              <NumberInput label={t('fields.year')} min={1900} max={2100} value={year} onChange={setYear} />
              <TextInput label={t('fields.engine')} placeholder={t('vehicle.enginePlaceholder')} {...bind('engine')} />
              <TextInput label={t('fields.vin')} description={t('vehicle.vinHint')} {...bind('vin')} />
              <NumberInput label={t('fields.mileageKm')} min={0} thousandSeparator=" " value={mileage} onChange={setMileage} />
            </>
          ) : (
            <Anchor component="button" type="button" size="sm" ta="left" onClick={() => setShowDetails(true)}>
              {t('vehicle.moreDetails')}
            </Anchor>
          )}
          <Button type="submit" loading={save.isPending} disabled={askOwner && !newOwner && !ownerId}>
            {t('common.save')}
          </Button>
        </Stack>
      </Form>
    </Modal>
  );
}

/** Opens a draft work order for a vehicle, then goes to it. */
export function NewWorkOrderModal({ opened, onClose, vehicleId: presetVehicleId }: {
  opened: boolean;
  onClose: () => void;
  vehicleId?: string;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [vehicleId, setVehicleId] = useState<string | null>(presetVehicleId ?? null);
  const [addedVehicle, setAddedVehicle] = useState<Vehicle>();
  const [vehicleFormOpen, vehicleForm] = useDisclosure();
  const [complaint, setComplaint] = useState('');
  const [mileage, setMileage] = useState<number | string>('');

  const create = useMutation({
    mutationFn: () =>
      api.post<WorkOrder>('/work-orders', {
        vehicleId,
        complaint,
        mileageInKm: mileage === '' ? null : Number(mileage),
      }),
    onSuccess: (wo) => {
      queryClient.invalidateQueries({ queryKey: ['work-orders'] });
      onClose();
      navigate(`/work-orders/${wo.id}`);
    },
    onError: showError,
  });

  return (
    <Modal opened={opened} onClose={onClose} title={t('board.newWorkOrder')}>
      <Form onSubmit={() => create.mutate()}>
        <Stack>
          {!presetVehicleId && (
            <>
              <VehiclePicker value={vehicleId} onChange={setVehicleId} selected={addedVehicle} required />
              <Anchor component="button" type="button" size="sm" ta="left" mt={-8} onClick={vehicleForm.open}>
                {t('board.newVehicle')}
              </Anchor>
            </>
          )}
          <Textarea label={t('board.complaint')} placeholder={t('board.complaintPlaceholder')} autosize minRows={3} value={complaint} onChange={(e) => setComplaint(e.currentTarget.value)} />
          <NumberInput label={t('fields.mileageKm')} min={0} thousandSeparator=" " value={mileage} onChange={setMileage} />
          <Button type="submit" loading={create.isPending} disabled={!vehicleId}>
            {t('board.open')}
          </Button>
        </Stack>
      </Form>
      <VehicleFormModal
        key={String(vehicleFormOpen)}
        opened={vehicleFormOpen}
        onClose={vehicleForm.close}
        onSaved={(v) => {
          setAddedVehicle(v);
          setVehicleId(v.id);
        }}
      />
    </Modal>
  );
}
