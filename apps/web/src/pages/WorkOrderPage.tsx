import {
  ActionIcon,
  Anchor,
  Button,
  Card,
  Divider,
  Grid,
  Group,
  NumberInput,
  Stack,
  Table,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core';
import { IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { api, ApiError, query } from '../api/client';
import type { Invoice, InvoiceDetail, Page, Role, WorkOrderDetail, WorkOrderStatus } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { PageHeader, QueryState, StatusBadge } from '../components/common';
import { MechanicPicker, PartPicker, useStaff } from '../components/pickers';
import { showError, showSuccess } from '../lib/errors';
import { formatDateTime, formatKm, formatMoney, laborNetCents, lineVatCents, toCents } from '../lib/format';

/** The buttons for each status. Mirrors the API's state machine; the API has the final say. */
const ACTIONS: Record<WorkOrderStatus, { to: WorkOrderStatus; label: 'approve' | 'start' | 'markDone' | 'cancel'; color?: string; roles: Role[] }[]> = {
  draft: [
    { to: 'approved', label: 'approve', roles: ['owner', 'advisor'] },
    { to: 'cancelled', label: 'cancel', color: 'red', roles: ['owner', 'advisor'] },
  ],
  approved: [
    { to: 'in_progress', label: 'start', roles: ['owner', 'advisor', 'mechanic'] },
    { to: 'cancelled', label: 'cancel', color: 'red', roles: ['owner', 'advisor'] },
  ],
  in_progress: [{ to: 'done', label: 'markDone', color: 'green', roles: ['owner', 'advisor', 'mechanic'] }],
  done: [],
  invoiced: [],
  cancelled: [],
};

const EDITABLE: WorkOrderStatus[] = ['draft', 'approved', 'in_progress'];

export function WorkOrderPage() {
  const { id = '' } = useParams();
  const { data: wo, isLoading, error } = useQuery({
    queryKey: ['work-order', id],
    queryFn: () => api.get<WorkOrderDetail>(`/work-orders/${id}`),
  });

  return (
    <QueryState isLoading={isLoading} error={error}>
      {wo && <WorkOrderView wo={wo} />}
    </QueryState>
  );
}

function WorkOrderView({ wo }: { wo: WorkOrderDetail }) {
  const { t } = useTranslation();
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const editable = EDITABLE.includes(wo.status);
  const canEditLines = editable && can('owner', 'advisor');

  /** After any change, reload this order and the board. */
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['work-order', wo.id] });
    queryClient.invalidateQueries({ queryKey: ['work-orders'] });
  };
  /** A 409 VERSION_CONFLICT means someone else changed the order: show it and reload. */
  const onError = (error: unknown) => {
    showError(error);
    if (error instanceof ApiError && error.code === 'VERSION_CONFLICT') refresh();
  };

  const transition = useMutation({
    mutationFn: (to: WorkOrderStatus) => api.post(`/work-orders/${wo.id}/transition`, { to, version: wo.version }),
    onSuccess: refresh,
    onError,
  });

  const issueInvoice = useMutation({
    mutationFn: () => api.post<InvoiceDetail>(`/work-orders/${wo.id}/invoice`),
    onSuccess: (invoice) => {
      refresh();
      queryClient.invalidateQueries({ queryKey: ['invoices'] });
      showSuccess(t('workOrder.invoiceIssued', { number: invoice.number }));
      navigate(`/invoices/${invoice.id}`);
    },
    onError,
  });

  const { data: invoices } = useQuery({
    queryKey: ['invoices', { workOrderId: wo.id }],
    queryFn: () => api.get<Page<Invoice>>(`/invoices${query({ workOrderId: wo.id })}`),
    enabled: can('owner', 'advisor') && (wo.status === 'invoiced' || wo.status === 'done'),
  });
  const liveInvoice = invoices?.items.find((i) => i.status !== 'void');

  return (
    <>
      <PageHeader
        title={
          <Group gap="sm">
            {t('workOrder.title', { number: wo.number })} <StatusBadge kind="workOrder" status={wo.status} />
          </Group>
        }
      >
        {ACTIONS[wo.status]
          .filter((a) => can(...a.roles))
          .map((a) => (
            <Button
              key={a.to}
              color={a.color}
              variant={a.color === 'red' ? 'light' : 'filled'}
              loading={transition.isPending && transition.variables === a.to}
              onClick={() => transition.mutate(a.to)}
            >
              {t(`workOrder.${a.label}`)}
            </Button>
          ))}
        {wo.status === 'done' && can('owner', 'advisor') && (
          <Button color="teal" loading={issueInvoice.isPending} onClick={() => issueInvoice.mutate()}>
            {t('workOrder.issueInvoice')}
          </Button>
        )}
        {liveInvoice && (
          <Button component={Link} to={`/invoices/${liveInvoice.id}`} variant="light">
            {t('workOrder.invoiceLink', { number: liveInvoice.number })}
          </Button>
        )}
      </PageHeader>

      <Grid>
        <Grid.Col span={{ base: 12, md: 4 }}>
          {/* Keyed by version: when the order changes (a save, or someone else's edit), the form starts over from the new values. */}
          <Details key={wo.version} wo={wo} editable={editable} onSaved={refresh} onError={onError} />
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 8 }}>
          <Stack>
            <LaborLines wo={wo} canEdit={canEditLines} onChanged={refresh} />
            <PartLines wo={wo} canEdit={canEditLines} onChanged={refresh} />
            <Totals wo={wo} />
          </Stack>
        </Grid.Col>
      </Grid>
    </>
  );
}

function Details({ wo, editable, onSaved, onError }: {
  wo: WorkOrderDetail;
  editable: boolean;
  onSaved: () => void;
  onError: (e: unknown) => void;
}) {
  const { t } = useTranslation();
  const { can } = useAuth();
  const [complaint, setComplaint] = useState(wo.complaint);
  const [diagnosis, setDiagnosis] = useState(wo.diagnosis ?? '');
  const [mileage, setMileage] = useState<number | string>(wo.mileageInKm ?? '');

  const save = useMutation({
    mutationFn: () =>
      api.patch(`/work-orders/${wo.id}`, {
        version: wo.version,
        ...(can('owner', 'advisor') && { complaint }),
        diagnosis: diagnosis.trim() || null,
        mileageInKm: mileage === '' ? null : Number(mileage),
      }),
    onSuccess: () => {
      onSaved();
      showSuccess(t('common.saved'));
    },
    onError,
  });

  const dirty = complaint !== wo.complaint || diagnosis !== (wo.diagnosis ?? '') || String(mileage) !== String(wo.mileageInKm ?? '');

  return (
    <Card withBorder>
      <Stack gap="sm">
        <div>
          <Text size="xs" c="dimmed">{t('fields.vehicle')}</Text>
          <Anchor component={Link} to={`/vehicles/${wo.vehicle.id}`} fw={600}>
            {wo.vehicle.plate} · {wo.vehicle.make} {wo.vehicle.model}
          </Anchor>
        </div>
        <Group grow>
          <div>
            <Text size="xs" c="dimmed">{t('workOrder.opened')}</Text>
            <Text size="sm">{formatDateTime(wo.openedAt)}</Text>
          </div>
          <div>
            <Text size="xs" c="dimmed">{t('workOrder.completed')}</Text>
            <Text size="sm">{wo.completedAt ? formatDateTime(wo.completedAt) : '—'}</Text>
          </div>
        </Group>
        <Divider />
        {editable ? (
          <>
            <Textarea label={t('workOrder.complaint')} autosize minRows={2} value={complaint} disabled={!can('owner', 'advisor')} onChange={(e) => setComplaint(e.currentTarget.value)} />
            <Textarea label={t('workOrder.diagnosis')} placeholder={t('workOrder.diagnosisPlaceholder')} autosize minRows={3} value={diagnosis} onChange={(e) => setDiagnosis(e.currentTarget.value)} />
            <NumberInput label={t('fields.mileageKm')} min={0} thousandSeparator=" " value={mileage} onChange={setMileage} />
            <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!dirty || !complaint.trim()}>
              {t('workOrder.saveDetails')}
            </Button>
          </>
        ) : (
          <>
            <Field label={t('workOrder.complaint')} value={wo.complaint} />
            <Field label={t('workOrder.diagnosis')} value={wo.diagnosis ?? '—'} />
            <Field label={t('fields.mileage')} value={formatKm(wo.mileageInKm)} />
          </>
        )}
      </Stack>
    </Card>
  );
}

const Field = ({ label, value }: { label: string; value: string }) => (
  <div>
    <Text size="xs" c="dimmed">{label}</Text>
    <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>{value}</Text>
  </div>
);

function LaborLines({ wo, canEdit, onChanged }: { wo: WorkOrderDetail; canEdit: boolean; onChanged: () => void }) {
  const { t } = useTranslation();
  const { nameOf } = useStaff();
  const [description, setDescription] = useState('');
  const [hours, setHours] = useState<number | string>(1);
  const [rate, setRate] = useState<number | string>(60);
  const [mechanicId, setMechanicId] = useState<string | null>(null);

  const add = useMutation({
    mutationFn: () =>
      api.post(`/work-orders/${wo.id}/labor-lines`, { description, hours: Number(hours), rateCents: toCents(Number(rate)), mechanicId }),
    onSuccess: () => {
      setDescription('');
      onChanged();
    },
    onError: showError,
  });
  const remove = useMutation({
    mutationFn: (lineId: string) => api.delete(`/work-orders/${wo.id}/labor-lines/${lineId}`),
    onSuccess: onChanged,
    onError: showError,
  });

  return (
    <Card withBorder>
      <Title order={5} mb="sm">{t('workOrder.labour')}</Title>
      <Table>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>{t('workOrder.work')}</Table.Th>
            <Table.Th>{t('fields.mechanic')}</Table.Th>
            <Table.Th ta="right">{t('workOrder.hours')}</Table.Th>
            <Table.Th ta="right">{t('workOrder.rate')}</Table.Th>
            <Table.Th ta="right">{t('common.net')}</Table.Th>
            {canEdit && <Table.Th />}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {wo.laborLines.map((l) => (
            <Table.Tr key={l.id}>
              <Table.Td>{l.description}</Table.Td>
              <Table.Td>{nameOf(l.mechanicId)}</Table.Td>
              <Table.Td ta="right">{l.hours}</Table.Td>
              <Table.Td ta="right">{formatMoney(l.rateCents)}</Table.Td>
              <Table.Td ta="right">{formatMoney(laborNetCents(l.hours, l.rateCents))}</Table.Td>
              {canEdit && (
                <Table.Td>
                  <ActionIcon variant="subtle" color="red" onClick={() => remove.mutate(l.id)} aria-label={t('common.removeLine')}>
                    <IconTrash size={16} />
                  </ActionIcon>
                </Table.Td>
              )}
            </Table.Tr>
          ))}
          {wo.laborLines.length === 0 && (
            <Table.Tr>
              <Table.Td colSpan={6} c="dimmed">{t('workOrder.noLabour')}</Table.Td>
            </Table.Tr>
          )}
        </Table.Tbody>
      </Table>
      {canEdit && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            add.mutate();
          }}
        >
          <Group mt="sm" align="end" wrap="wrap">
            <TextInput label={t('workOrder.work')} placeholder={t('workOrder.workPlaceholder')} required style={{ flex: 2, minWidth: 180 }} value={description} onChange={(e) => setDescription(e.currentTarget.value)} />
            <MechanicPicker value={mechanicId} onChange={setMechanicId} clearable style={{ flex: 1, minWidth: 150 }} />
            <NumberInput label={t('workOrder.hours')} min={0.01} step={0.25} decimalScale={2} w={90} value={hours} onChange={setHours} />
            <NumberInput label={t('workOrder.ratePerHour')} min={0} decimalScale={2} w={100} value={rate} onChange={setRate} />
            <Button type="submit" loading={add.isPending} disabled={!description.trim()}>
              {t('common.add')}
            </Button>
          </Group>
        </form>
      )}
    </Card>
  );
}

function PartLines({ wo, canEdit, onChanged }: { wo: WorkOrderDetail; canEdit: boolean; onChanged: () => void }) {
  const { t } = useTranslation();
  const [partId, setPartId] = useState<string | null>(null);
  const [qty, setQty] = useState<number | string>(1);

  const add = useMutation({
    mutationFn: () => api.post(`/work-orders/${wo.id}/part-lines`, { partId, qty: Number(qty) }),
    onSuccess: () => {
      setPartId(null);
      setQty(1);
      onChanged();
    },
    onError: showError,
  });
  const remove = useMutation({
    mutationFn: (lineId: string) => api.delete(`/work-orders/${wo.id}/part-lines/${lineId}`),
    onSuccess: onChanged,
    onError: showError,
  });

  return (
    <Card withBorder>
      <Title order={5} mb="sm">{t('workOrder.parts')}</Title>
      <Table>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>{t('workOrder.part')}</Table.Th>
            <Table.Th ta="right">{t('workOrder.qty')}</Table.Th>
            <Table.Th ta="right">{t('workOrder.unitPrice')}</Table.Th>
            <Table.Th ta="right">{t('common.net')}</Table.Th>
            {canEdit && <Table.Th />}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {wo.partLines.map((l) => (
            <Table.Tr key={l.id}>
              <Table.Td>
                {l.name} <Text span size="xs" c="dimmed">{l.sku}</Text>
              </Table.Td>
              <Table.Td ta="right">{l.qty}</Table.Td>
              <Table.Td ta="right">{formatMoney(l.unitPriceCents)}</Table.Td>
              <Table.Td ta="right">{formatMoney(l.qty * l.unitPriceCents)}</Table.Td>
              {canEdit && (
                <Table.Td>
                  <ActionIcon variant="subtle" color="red" onClick={() => remove.mutate(l.id)} aria-label={t('common.removeLine')}>
                    <IconTrash size={16} />
                  </ActionIcon>
                </Table.Td>
              )}
            </Table.Tr>
          ))}
          {wo.partLines.length === 0 && (
            <Table.Tr>
              <Table.Td colSpan={5} c="dimmed">{t('workOrder.noParts')}</Table.Td>
            </Table.Tr>
          )}
        </Table.Tbody>
      </Table>
      {canEdit && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            add.mutate();
          }}
        >
          <Group mt="sm" align="end" wrap="wrap">
            <PartPicker value={partId} onChange={setPartId} style={{ flex: 1, minWidth: 260 }} />
            <NumberInput label={t('workOrder.qty')} min={1} w={80} value={qty} onChange={setQty} />
            <Button type="submit" loading={add.isPending} disabled={!partId}>
              {t('common.add')}
            </Button>
          </Group>
        </form>
      )}
      {canEdit && (
        <Text size="xs" c="dimmed" mt="xs">
          {t('workOrder.stockNote')}
        </Text>
      )}
    </Card>
  );
}

/** A preview using the same rounding as the invoice; the issued invoice is the official figure. */
function Totals({ wo }: { wo: WorkOrderDetail }) {
  const { t } = useTranslation();
  const lines = [
    ...wo.laborLines.map((l) => ({ net: laborNetCents(l.hours, l.rateCents), vatBp: l.vatBp })),
    ...wo.partLines.map((l) => ({ net: l.qty * l.unitPriceCents, vatBp: l.vatBp })),
  ];
  const net = lines.reduce((s, l) => s + l.net, 0);
  const vat = lines.reduce((s, l) => s + lineVatCents(l.net, l.vatBp), 0);
  return (
    <Card withBorder>
      <Group justify="flex-end" gap="xl">
        <Text>{t('common.net')}: <b>{formatMoney(net)}</b></Text>
        <Text>{t('common.vat')}: <b>{formatMoney(vat)}</b></Text>
        <Text size="lg">{t('common.total')}: <b>{formatMoney(net + vat)}</b></Text>
      </Group>
    </Card>
  );
}
