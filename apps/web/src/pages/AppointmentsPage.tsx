import { ActionIcon, Button, Card, Group, Menu, Modal, NumberInput, SimpleGrid, Stack, Text, Textarea, Title } from '@mantine/core';
import { DateInput, TimeInput } from '@mantine/dates';
import { useDisclosure } from '@mantine/hooks';
import { IconChevronLeft, IconChevronRight, IconDots } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs, { type Dayjs } from 'dayjs';
import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { api, query } from '../api/client';
import type { AppointmentListItem } from '../api/types';
import { AddButton, Form, PageHeader, QueryState, StatusBadge } from '../components/common';
import { MechanicPicker, useStaff, VehiclePicker } from '../components/pickers';
import { mondayOf, startingOn, workDays } from '../lib/appointments';
import { showError, showSuccess } from '../lib/errors';
import { carLabel, formatDate, formatTime } from '../lib/format';
import { useCan } from '../stores/auth';

/** A week of appointments, Monday to Saturday. Mechanics see only their own (the API filters). */
export function AppointmentsPage() {
  const { t } = useTranslation();
  const can = useCan();
  const queryClient = useQueryClient();
  const [weekStart, setWeekStart] = useState(() => mondayOf(dayjs()));
  const [newOpen, newModal] = useDisclosure();

  const from = weekStart.toISOString();
  const to = weekStart.add(7, 'day').toISOString();
  const { data, isLoading, error } = useQuery({
    queryKey: ['appointments', from],
    queryFn: () => api.get<{ items: AppointmentListItem[] }>(`/appointments${query({ from, to })}`),
  });

  const setStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'done' | 'cancelled' }) => api.patch(`/appointments/${id}`, { status }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['appointments'] }),
    onError: showError,
  });

  return (
    <>
      <PageHeader title={t('appointment.title')}>
        <WeekNav onChange={setWeekStart} weekStart={weekStart} />
        {can('owner', 'advisor') && <AddButton onClick={newModal.open}>{t('appointment.book')}</AddButton>}
      </PageHeader>
      <Text c="dimmed" mb="md">
        {formatDate(weekStart.toISOString())} – {formatDate(weekStart.add(5, 'day').toISOString())}
      </Text>
      <QueryState isLoading={isLoading} error={error}>
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 3, xl: 6 }} spacing="sm">
          {workDays(weekStart).map((day) => (
            <DayColumn key={day.toISOString()} day={day} items={startingOn(data?.items ?? [], day)} onStatus={(id, status) => setStatus.mutate({ id, status })} />
          ))}
        </SimpleGrid>
      </QueryState>
      <BookModal key={String(newOpen)} opened={newOpen} onClose={newModal.close} />
    </>
  );
}

/** Previous week, this week, next week. */
function WeekNav({ weekStart, onChange }: { weekStart: Dayjs; onChange: (monday: Dayjs) => void }) {
  const { t } = useTranslation();
  return (
    <>
      <ActionIcon variant="default" size="lg" onClick={() => onChange(weekStart.subtract(7, 'day'))} aria-label={t('appointment.prevWeek')}>
        <IconChevronLeft size={18} />
      </ActionIcon>
      <Button variant="default" onClick={() => onChange(mondayOf(dayjs()))}>
        {t('appointment.thisWeek')}
      </Button>
      <ActionIcon variant="default" size="lg" onClick={() => onChange(weekStart.add(7, 'day'))} aria-label={t('appointment.nextWeek')}>
        <IconChevronRight size={18} />
      </ActionIcon>
    </>
  );
}

type OnStatus = (id: string, status: 'done' | 'cancelled') => void;

function DayColumn({ day, items, onStatus }: { day: Dayjs; items: AppointmentListItem[]; onStatus: OnStatus }) {
  const { t } = useTranslation();
  const isToday = day.isSame(dayjs(), 'day');
  return (
    <Card withBorder p="sm" bg={isToday ? 'indigo.0' : 'gray.0'}>
      <Title order={6} mb="xs">{day.format('ddd D MMM')}</Title>
      <Stack gap="xs">
        {items.map((a) => (
          <AppointmentCard key={a.id} appointment={a} onStatus={onStatus} />
        ))}
        {items.length === 0 && <Text size="xs" c="dimmed">{t('appointment.free')}</Text>}
      </Stack>
    </Card>
  );
}

function AppointmentCard({ appointment: a, onStatus }: { appointment: AppointmentListItem; onStatus: OnStatus }) {
  const can = useCan();
  const { nameOf } = useStaff();
  const staffView = can('owner', 'advisor');
  return (
    <Card withBorder p="xs" opacity={a.status === 'cancelled' ? 0.5 : 1}>
      <Group justify="space-between" gap={4} wrap="nowrap">
        <Text size="sm" fw={600}>{formatTime(a.startsAt)}–{formatTime(a.endsAt)}</Text>
        {staffView && a.status === 'booked' && <AppointmentMenu onStatus={(status) => onStatus(a.id, status)} />}
      </Group>
      <Text size="sm" component={Link} to={`/vehicles/${a.vehicle.id}`}>
        {carLabel(a.vehicle)}
      </Text>
      {staffView && <Text size="xs" c="dimmed">{nameOf(a.mechanicId)}</Text>}
      {a.note && <Text size="xs" lineClamp={2}>{a.note}</Text>}
      {a.status !== 'booked' && <StatusBadge kind="appointment" status={a.status} />}
    </Card>
  );
}

function AppointmentMenu({ onStatus }: { onStatus: (status: 'done' | 'cancelled') => void }) {
  const { t } = useTranslation();
  return (
    <Menu position="bottom-end">
      <Menu.Target>
        <ActionIcon variant="subtle" size="sm" aria-label={t('appointment.actions')}>
          <IconDots size={14} />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Item onClick={() => onStatus('done')}>{t('appointment.markDone')}</Menu.Item>
        <Menu.Item color="red" onClick={() => onStatus('cancelled')}>{t('appointment.cancel')}</Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}

function BookModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [vehicleId, setVehicleId] = useState<string | null>(null);
  const [mechanicId, setMechanicId] = useState<string | null>(null);
  const [date, setDate] = useState<string | null>(dayjs().add(1, 'day').format('YYYY-MM-DD'));
  const [time, setTime] = useState('09:00');
  const [hours, setHours] = useState<number | string>(1);
  const [note, setNote] = useState('');

  const book = useMutation({
    mutationFn: () => {
      // Date and time are in the browser's time zone (the shop's, in practice).
      const start = dayjs(`${date}T${time}`);
      return api.post('/appointments', {
        vehicleId,
        mechanicId,
        startsAt: start.toISOString(),
        endsAt: start.add(Number(hours) * 60, 'minute').toISOString(),
        note: note.trim() || null,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['appointments'] });
      showSuccess(t('appointment.booked'));
      onClose();
    },
    onError: showError, // 409 OVERLAP: the mechanic is busy then
  });

  return (
    <Modal opened={opened} onClose={onClose} title={t('appointment.bookTitle')}>
      <Form onSubmit={() => book.mutate()}>
        <Stack>
          <VehiclePicker value={vehicleId} onChange={setVehicleId} required />
          <MechanicPicker value={mechanicId} onChange={setMechanicId} required />
          <Group grow>
            <DateInput label={t('appointment.date')} required value={date} onChange={setDate} valueFormat="DD MMM YYYY" />
            <TimeInput label={t('appointment.start')} required value={time} onChange={(e) => setTime(e.currentTarget.value)} />
          </Group>
          <NumberInput label={t('appointment.duration')} min={0.25} max={12} step={0.5} decimalScale={2} value={hours} onChange={setHours} />
          <Textarea label={t('appointment.note')} autosize value={note} onChange={(e) => setNote(e.currentTarget.value)} />
          <Button type="submit" loading={book.isPending} disabled={!vehicleId || !mechanicId || !date || !time}>
            {t('appointment.book')}
          </Button>
        </Stack>
      </Form>
    </Modal>
  );
}
