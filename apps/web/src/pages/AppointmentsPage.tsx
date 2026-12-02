import { ActionIcon, Button, Card, Group, Menu, Modal, NumberInput, SimpleGrid, Stack, Text, Textarea, Title } from '@mantine/core';
import { DateInput, TimeInput } from '@mantine/dates';
import { useDisclosure } from '@mantine/hooks';
import { IconChevronLeft, IconChevronRight, IconDots, IconPlus } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs, { type Dayjs } from 'dayjs';
import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { api, query } from '../api/client';
import type { AppointmentListItem } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { PageHeader, QueryState, StatusBadge } from '../components/common';
import { MechanicPicker, useStaff, VehiclePicker } from '../components/pickers';
import { showError, showSuccess } from '../lib/errors';
import { formatDate, formatTime } from '../lib/format';

/** Monday of the week containing `d` (dayjs weeks start on Sunday). */
const mondayOf = (d: Dayjs) => d.startOf('day').subtract((d.day() + 6) % 7, 'day');

/** A week of appointments, Monday to Saturday. Mechanics see only their own (the API filters). */
export function AppointmentsPage() {
  const { t } = useTranslation();
  const { can } = useAuth();
  const { nameOf } = useStaff();
  const queryClient = useQueryClient();
  const [weekStart, setWeekStart] = useState(() => mondayOf(dayjs()));
  const [newOpen, newModal] = useDisclosure();
  const days = Array.from({ length: 6 }, (_, i) => weekStart.add(i, 'day'));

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
        <ActionIcon variant="default" size="lg" onClick={() => setWeekStart(weekStart.subtract(7, 'day'))} aria-label={t('appointment.prevWeek')}>
          <IconChevronLeft size={18} />
        </ActionIcon>
        <Button variant="default" onClick={() => setWeekStart(mondayOf(dayjs()))}>
          {t('appointment.thisWeek')}
        </Button>
        <ActionIcon variant="default" size="lg" onClick={() => setWeekStart(weekStart.add(7, 'day'))} aria-label={t('appointment.nextWeek')}>
          <IconChevronRight size={18} />
        </ActionIcon>
        {can('owner', 'advisor') && (
          <Button leftSection={<IconPlus size={16} />} onClick={newModal.open}>
            {t('appointment.book')}
          </Button>
        )}
      </PageHeader>
      <Text c="dimmed" mb="md">
        {formatDate(weekStart.toISOString())} – {formatDate(weekStart.add(5, 'day').toISOString())}
      </Text>
      <QueryState isLoading={isLoading} error={error}>
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 3, xl: 6 }} spacing="sm">
          {days.map((day) => {
            const items = (data?.items ?? []).filter((a) => dayjs(a.startsAt).isSame(day, 'day'));
            const isToday = day.isSame(dayjs(), 'day');
            return (
              <Card key={day.toISOString()} withBorder p="sm" bg={isToday ? 'indigo.0' : 'gray.0'}>
                <Title order={6} mb="xs">{day.format('ddd D MMM')}</Title>
                <Stack gap="xs">
                  {items.map((a) => (
                    <Card key={a.id} withBorder p="xs" opacity={a.status === 'cancelled' ? 0.5 : 1}>
                      <Group justify="space-between" gap={4} wrap="nowrap">
                        <Text size="sm" fw={600}>{formatTime(a.startsAt)}–{formatTime(a.endsAt)}</Text>
                        {can('owner', 'advisor') && a.status === 'booked' && (
                          <Menu position="bottom-end">
                            <Menu.Target>
                              <ActionIcon variant="subtle" size="sm" aria-label={t('appointment.actions')}>
                                <IconDots size={14} />
                              </ActionIcon>
                            </Menu.Target>
                            <Menu.Dropdown>
                              <Menu.Item onClick={() => setStatus.mutate({ id: a.id, status: 'done' })}>{t('appointment.markDone')}</Menu.Item>
                              <Menu.Item color="red" onClick={() => setStatus.mutate({ id: a.id, status: 'cancelled' })}>{t('appointment.cancel')}</Menu.Item>
                            </Menu.Dropdown>
                          </Menu>
                        )}
                      </Group>
                      <Text size="sm" component={Link} to={`/vehicles/${a.vehicle.id}`}>
                        {a.vehicle.plate} · {a.vehicle.make} {a.vehicle.model}
                      </Text>
                      {can('owner', 'advisor') && <Text size="xs" c="dimmed">{nameOf(a.mechanicId)}</Text>}
                      {a.note && <Text size="xs" lineClamp={2}>{a.note}</Text>}
                      {a.status !== 'booked' && <StatusBadge kind="appointment" status={a.status} />}
                    </Card>
                  ))}
                  {items.length === 0 && <Text size="xs" c="dimmed">{t('appointment.free')}</Text>}
                </Stack>
              </Card>
            );
          })}
        </SimpleGrid>
      </QueryState>
      <BookModal key={String(newOpen)} opened={newOpen} onClose={newModal.close} />
    </>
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
      <form
        onSubmit={(e) => {
          e.preventDefault();
          book.mutate();
        }}
      >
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
      </form>
    </Modal>
  );
}
