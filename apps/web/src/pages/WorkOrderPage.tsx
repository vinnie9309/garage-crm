import {
  ActionIcon,
  Alert,
  Anchor,
  Autocomplete,
  Button,
  Card,
  Divider,
  Grid,
  Group,
  Modal,
  NumberInput,
  SegmentedControl,
  Select,
  Stack,
  Stepper,
  Table,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core';
import { DateInput } from '@mantine/dates';
import { IconPrinter, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Fragment, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { api, ApiError, query } from '../api/client';
import type { Invoice, InvoiceDetail, Page, Role, WorkOrderDetail, WorkOrderStatus } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { PageHeader, QueryState, StatusBadge } from '../components/common';
import { OrderForm, OrderStatus, ReceivedButton, useSupplierNames } from '../components/partOrders';
import { MechanicPicker, PartPicker, useStaff } from '../components/pickers';
import { showError, showSuccess } from '../lib/errors';
import { carLabel, formatDateTime, formatKm, formatMoney, laborNetCents, orderTotals, toCents } from '../lib/format';

/** The buttons for each status. Mirrors the API's state machine; the API has the final say. */
const ACTIONS: Record<WorkOrderStatus, { to: WorkOrderStatus; label: 'approve' | 'start' | 'pause' | 'resume' | 'markDone' | 'cancel'; color?: string; roles: Role[] }[]> = {
  draft: [
    { to: 'cancelled', label: 'cancel', color: 'red', roles: ['owner', 'advisor'] },
    { to: 'approved', label: 'approve', roles: ['owner', 'advisor'] },
  ],
  approved: [
    { to: 'cancelled', label: 'cancel', color: 'red', roles: ['owner', 'advisor'] },
    { to: 'in_progress', label: 'start', roles: ['owner', 'advisor', 'mechanic'] },
  ],
  in_progress: [
    { to: 'waiting', label: 'pause', roles: ['owner', 'advisor', 'mechanic'] },
    { to: 'done', label: 'markDone', color: 'green', roles: ['owner', 'advisor', 'mechanic'] },
  ],
  waiting: [{ to: 'in_progress', label: 'resume', roles: ['owner', 'advisor', 'mechanic'] }],
  done: [],
  invoiced: [],
  cancelled: [],
};

const EDITABLE: WorkOrderStatus[] = ['draft', 'approved', 'in_progress', 'waiting'];

/** Offer → repair → invoice. A step is done once the order has moved past it. */
const STEP: Record<WorkOrderStatus, number> = { draft: 0, approved: 1, in_progress: 1, waiting: 1, done: 2, invoiced: 3, cancelled: -1 };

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
  // Before the customer approves, the lines are the offer; mechanics come in afterwards.
  const isOffer = wo.status === 'draft';
  const total = orderTotals(wo).totalCents;
  const totalChanged = editable && wo.approvedTotalCents !== null && wo.approvedTotalCents !== total;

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

  const [pausing, setPausing] = useState(false);
  const transition = useMutation({
    mutationFn: ({ to, reason }: { to: WorkOrderStatus; reason?: string }) =>
      api.post(`/work-orders/${wo.id}/transition`, { to, reason, version: wo.version }),
    onSuccess: () => {
      setPausing(false);
      refresh();
    },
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
              variant={a.color === 'red' ? 'subtle' : a.to === 'waiting' ? 'default' : 'filled'}
              loading={transition.isPending && transition.variables.to === a.to}
              // Pausing first asks what the repair waits for.
              onClick={() => (a.to === 'waiting' ? setPausing(true) : transition.mutate({ to: a.to }))}
            >
              {t(`workOrder.${a.label}`)}
            </Button>
          ))
          // "Send offer" sits just before the main action.
          .flatMap((button, i, all) =>
            isOffer && can('owner', 'advisor') && i === all.length - 1
              ? [
                  <Button key="offer" variant="default" leftSection={<IconPrinter size={16} />} component={Link} to={`/work-orders/${wo.id}/offer`}>
                    {t('workOrder.sendOffer')}
                  </Button>,
                  button,
                ]
              : [button],
          )}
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

      {pausing && <PauseModal loading={transition.isPending} onPause={(reason) => transition.mutate({ to: 'waiting', reason })} onClose={() => setPausing(false)} />}

      {STEP[wo.status] >= 0 && (
        <Stepper active={STEP[wo.status]} size="sm" mb="lg" allowNextStepsSelect={false}>
          <Stepper.Step label={t('workOrder.stepOffer')} />
          <Stepper.Step label={t('workOrder.stepRepair')} />
          <Stepper.Step label={t('workOrder.stepInvoice')} />
        </Stepper>
      )}

      <Grid>
        <Grid.Col span={{ base: 12, md: 4 }}>
          {/* Keyed by version: when the order changes (a save, or someone else's edit), the form starts over from the new values. */}
          <Details key={wo.version} wo={wo} editable={editable} onSaved={refresh} onError={onError} />
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 8 }}>
          <Stack>
            {wo.status === 'waiting' && (
              <Alert color="yellow" variant="light">
                {wo.waitingReason ? t('workOrder.waitingNote', { reason: wo.waitingReason }) : t('workOrder.waitingNoReason')}
              </Alert>
            )}
            {totalChanged && (
              <Alert color="yellow" variant="light">
                {t('workOrder.totalChanged', { approved: formatMoney(wo.approvedTotalCents!), now: formatMoney(total) })}
              </Alert>
            )}
            <LaborLines wo={wo} canEdit={canEditLines} isOffer={isOffer} onChanged={refresh} onError={onError} />
            <PartLines wo={wo} canEdit={canEditLines} isOffer={isOffer} onChanged={refresh} />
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
            {carLabel(wo.vehicle)}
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
            <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!dirty}>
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

function LaborLines({ wo, canEdit, isOffer, onChanged, onError }: {
  wo: WorkOrderDetail;
  canEdit: boolean;
  isOffer: boolean;
  onChanged: () => void;
  onError: (e: unknown) => void;
}) {
  const { t } = useTranslation();
  const { nameOf, mechanics } = useStaff();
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
  const assign = useMutation({
    mutationFn: ({ lineId, mechanicId }: { lineId: string; mechanicId: string | null }) =>
      api.patch(`/work-orders/${wo.id}/labor-lines/${lineId}`, { mechanicId }),
    onSuccess: onChanged,
    onError,
  });

  return (
    <Card withBorder>
      <Title order={5} mb="sm">{isOffer ? t('workOrder.offerLabour') : t('workOrder.labour')}</Title>
      <Table.ScrollContainer minWidth={560}>
        <Table>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('workOrder.work')}</Table.Th>
              {!isOffer && <Table.Th>{t('fields.mechanic')}</Table.Th>}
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
                {!isOffer && (
                  <Table.Td>
                    {canEdit ? (
                      <Select
                        size="xs"
                        placeholder={t('mechanic.placeholder')}
                        data={mechanics.map((m) => ({ value: m.id, label: m.fullName }))}
                        value={l.mechanicId}
                        onChange={(mechanicId) => assign.mutate({ lineId: l.id, mechanicId })}
                        clearable
                        w={170}
                      />
                    ) : (
                      nameOf(l.mechanicId)
                    )}
                  </Table.Td>
                )}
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
      </Table.ScrollContainer>
      {canEdit && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            add.mutate();
          }}
        >
          <Group mt="sm" align="end" wrap="wrap">
            <TextInput label={t('workOrder.work')} placeholder={t('workOrder.workPlaceholder')} required style={{ flex: 2, minWidth: 180 }} value={description} onChange={(e) => setDescription(e.currentTarget.value)} />
            {!isOffer && <MechanicPicker value={mechanicId} onChange={setMechanicId} clearable style={{ flex: 1, minWidth: 150 }} />}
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

function PartLines({ wo, canEdit, isOffer, onChanged }: { wo: WorkOrderDetail; canEdit: boolean; isOffer: boolean; onChanged: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  // Most shops type the part in; the catalogue is for those who keep stock.
  const [source, setSource] = useState<'typed' | 'stock'>('typed');
  const [partId, setPartId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [price, setPrice] = useState<number | string>('');
  const [qty, setQty] = useState<number | string>(1);
  const [supplier, setSupplier] = useState('');
  const [expectedOn, setExpectedOn] = useState<string | null>(null);
  const [ordering, setOrdering] = useState<string | null>(null);
  const suppliers = useSupplierNames();
  // Ordering starts once the customer has approved; the offer only prices the parts.
  const showOrders = !isOffer;
  // In the repair step a typed-in part can be recorded as ordered right away.
  const withOrder = showOrders && source === 'typed';
  const columns = 4 + (showOrders ? 1 : 0) + (canEdit ? 1 : 0);

  const add = useMutation({
    mutationFn: (orderStatus?: 'needed' | 'ordered') =>
      api.post(
        `/work-orders/${wo.id}/part-lines`,
        source === 'stock'
          ? { partId, qty: Number(qty) }
          : {
              name: name.trim(),
              sku: sku.trim() || null,
              qty: Number(qty),
              unitPriceCents: toCents(Number(price)),
              ...(withOrder && { orderStatus, supplierName: supplier.trim() || null, expectedOn }),
            },
      ),
    onSuccess: () => {
      setPartId(null);
      setName('');
      setSku('');
      setPrice('');
      setQty(1);
      setSupplier('');
      setExpectedOn(null);
      queryClient.invalidateQueries({ queryKey: ['part-orders'] });
      queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      onChanged();
    },
    onError: showError,
  });
  const remove = useMutation({
    mutationFn: (lineId: string) => api.delete(`/work-orders/${wo.id}/part-lines/${lineId}`),
    onSuccess: onChanged,
    onError: showError,
  });
  const ready = source === 'stock' ? !!partId : !!name.trim() && price !== '';

  return (
    <Card withBorder>
      <Title order={5} mb="sm">{isOffer ? t('workOrder.offerParts') : t('workOrder.parts')}</Title>
      <Table.ScrollContainer minWidth={600}>
        <Table>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('workOrder.part')}</Table.Th>
              <Table.Th ta="right">{t('workOrder.qty')}</Table.Th>
              <Table.Th ta="right">{t('workOrder.unitPrice')}</Table.Th>
              <Table.Th ta="right">{t('common.net')}</Table.Th>
              {showOrders && <Table.Th>{t('workOrder.order')}</Table.Th>}
              {canEdit && <Table.Th />}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {wo.partLines.map((l) => (
              <Fragment key={l.id}>
                <Table.Tr>
                  <Table.Td>
                    {l.name} {l.sku && <Text span size="xs" c="dimmed">{l.sku}</Text>}
                  </Table.Td>
                  <Table.Td ta="right">{l.qty}</Table.Td>
                  <Table.Td ta="right">{formatMoney(l.unitPriceCents)}</Table.Td>
                  <Table.Td ta="right">{formatMoney(l.qty * l.unitPriceCents)}</Table.Td>
                  {showOrders && (
                    <Table.Td>
                      <Group gap="xs" wrap="nowrap">
                        <OrderStatus line={l} />
                        {canEdit && l.orderStatus === 'needed' && ordering !== l.id && (
                          <Button size="xs" variant="default" onClick={() => setOrdering(l.id)}>
                            {t('partOrder.order')}
                          </Button>
                        )}
                        {canEdit && l.orderStatus === 'ordered' && <ReceivedButton workOrderId={wo.id} lineId={l.id} />}
                      </Group>
                    </Table.Td>
                  )}
                  {canEdit && (
                    <Table.Td>
                      <ActionIcon variant="subtle" color="red" onClick={() => remove.mutate(l.id)} aria-label={t('common.removeLine')}>
                        <IconTrash size={16} />
                      </ActionIcon>
                    </Table.Td>
                  )}
                </Table.Tr>
                {ordering === l.id && (
                  <Table.Tr bg="var(--mantine-color-gray-0)">
                    <Table.Td colSpan={columns}>
                      <OrderForm workOrderId={wo.id} line={l} onDone={() => setOrdering(null)} />
                    </Table.Td>
                  </Table.Tr>
                )}
              </Fragment>
            ))}
            {wo.partLines.length === 0 && (
              <Table.Tr>
                <Table.Td colSpan={columns} c="dimmed">{t('workOrder.noParts')}</Table.Td>
              </Table.Tr>
            )}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      {canEdit && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            add.mutate(withOrder ? 'ordered' : undefined);
          }}
        >
          <SegmentedControl
            mt="md"
            size="xs"
            value={source}
            onChange={(v) => setSource(v as typeof source)}
            data={[
              { value: 'typed', label: t('workOrder.newPart') },
              { value: 'stock', label: t('workOrder.fromStock') },
            ]}
          />
          <Group mt="sm" align="end" wrap="wrap">
            {source === 'stock' ? (
              <PartPicker value={partId} onChange={setPartId} style={{ flex: 1, minWidth: 260 }} />
            ) : (
              <>
                <TextInput
                  label={t('workOrder.part')}
                  placeholder={t('workOrder.partNamePlaceholder')}
                  maxLength={200}
                  value={name}
                  onChange={(e) => setName(e.currentTarget.value)}
                  style={{ flex: 1, minWidth: 180 }}
                />
                <TextInput label={t('workOrder.skuOptional')} maxLength={60} w={150} value={sku} onChange={(e) => setSku(e.currentTarget.value)} />
              </>
            )}
            <NumberInput label={t('workOrder.qty')} min={1} w={80} value={qty} onChange={setQty} />
            {source === 'typed' && (
              <NumberInput label={t('workOrder.priceEur')} min={0} decimalScale={2} w={110} value={price} onChange={setPrice} />
            )}
            {!withOrder && (
              <Button type="submit" loading={add.isPending} disabled={!ready}>
                {t('common.add')}
              </Button>
            )}
          </Group>
          {withOrder && (
            <Group mt="sm" align="end" wrap="wrap">
              <Autocomplete
                label={t('partOrder.supplier')}
                placeholder={t('partOrder.supplierPlaceholder')}
                data={suppliers}
                maxLength={200}
                value={supplier}
                onChange={setSupplier}
                style={{ flex: 1, minWidth: 180 }}
              />
              <DateInput label={t('partOrder.expectedOptional')} value={expectedOn} onChange={setExpectedOn} valueFormat="DD MMM YYYY" clearable w={170} />
              <Button type="submit" loading={add.isPending && add.variables === 'ordered'} disabled={!ready}>
                {t('partOrder.markOrdered')}
              </Button>
              <Button variant="default" loading={add.isPending && add.variables === 'needed'} disabled={!ready} onClick={() => add.mutate('needed')}>
                {t('workOrder.addToOrder')}
              </Button>
            </Group>
          )}
        </form>
      )}
      {canEdit && source === 'stock' && (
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
  const { netCents, vatCents, totalCents } = orderTotals(wo);
  return (
    <Card withBorder>
      <Group justify="flex-end" gap="xl">
        <Text>{t('common.net')}: <b>{formatMoney(netCents)}</b></Text>
        <Text>{t('common.vat')}: <b>{formatMoney(vatCents)}</b></Text>
        <Text size="lg">{t('common.total')}: <b>{formatMoney(totalCents)}</b></Text>
      </Group>
    </Card>
  );
}

/** Asks what a paused repair is waiting for. The answer is optional. */
function PauseModal({ loading, onPause, onClose }: { loading: boolean; onPause: (reason: string) => void; onClose: () => void }) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  return (
    <Modal opened onClose={onClose} title={t('workOrder.pauseTitle')}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onPause(reason.trim());
        }}
      >
        <Stack>
          <TextInput
            label={t('workOrder.waitingFor')}
            placeholder={t('workOrder.waitingPlaceholder')}
            maxLength={200}
            data-autofocus
            value={reason}
            onChange={(e) => setReason(e.currentTarget.value)}
          />
          <Button type="submit" loading={loading}>
            {t('workOrder.pause')}
          </Button>
        </Stack>
      </form>
    </Modal>
  );
}
