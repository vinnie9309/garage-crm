import { Alert, Card, Grid, Group, Stack, Stepper, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import type { WorkOrderDetail, WorkOrderStatus } from '../../api/types';
import { PageHeader, QueryState, StatusBadge } from '../../components/common';
import { formatMoney, orderTotals } from '../../lib/format';
import { useWorkOrder, useWorkOrderSync } from '../../lib/useWorkOrders';
import { flowStep, isEditable } from '../../lib/workOrderFlow';
import { useCan } from '../../stores/auth';
import { Details } from './Details';
import { LaborLines } from './LaborLines';
import { PartLines } from './PartLines';
import { WorkOrderActions } from './WorkOrderActions';

export function WorkOrderPage() {
  const { id = '' } = useParams();
  const { data: wo, isLoading, error } = useWorkOrder(id);
  return (
    <QueryState isLoading={isLoading} error={error}>
      {wo && <WorkOrderView wo={wo} />}
    </QueryState>
  );
}

function WorkOrderView({ wo }: { wo: WorkOrderDetail }) {
  const { t } = useTranslation();
  const can = useCan();
  const { refresh, onError } = useWorkOrderSync(wo.id);
  const editable = isEditable(wo.status);
  const canEditLines = editable && can('owner', 'advisor');
  // Before the customer approves, the lines are the offer; mechanics come in afterwards.
  const isOffer = wo.status === 'draft';

  return (
    <>
      <PageHeader
        title={
          <Group gap="sm">
            {t('workOrder.title', { number: wo.number })} <StatusBadge kind="workOrder" status={wo.status} />
          </Group>
        }
      >
        <WorkOrderActions wo={wo} onChanged={refresh} onError={onError} />
      </PageHeader>
      <FlowStepper status={wo.status} />
      <Grid>
        <Grid.Col span={{ base: 12, md: 4 }}>
          {/* Keyed by version: when the order changes (a save, or someone else's edit), the form starts over from the new values. */}
          <Details key={wo.version} wo={wo} editable={editable} onSaved={refresh} onError={onError} />
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 8 }}>
          <Stack>
            <Notices wo={wo} />
            <LaborLines wo={wo} canEdit={canEditLines} isOffer={isOffer} onChanged={refresh} onError={onError} />
            <PartLines wo={wo} canEdit={canEditLines} isOffer={isOffer} onChanged={refresh} />
            <Totals wo={wo} />
          </Stack>
        </Grid.Col>
      </Grid>
    </>
  );
}

/** Offer → repair → invoice. Hidden for a cancelled order. */
function FlowStepper({ status }: { status: WorkOrderStatus }) {
  const { t } = useTranslation();
  const step = flowStep(status);
  if (step < 0) return null;
  return (
    <Stepper active={step} size="sm" mb="lg" allowNextStepsSelect={false}>
      <Stepper.Step label={t('workOrder.stepOffer')} />
      <Stepper.Step label={t('workOrder.stepRepair')} />
      <Stepper.Step label={t('workOrder.stepInvoice')} />
    </Stepper>
  );
}

/** What the repair waits for, and a warning when the price moved since the customer approved it. */
function Notices({ wo }: { wo: WorkOrderDetail }) {
  const { t } = useTranslation();
  const total = orderTotals(wo).totalCents;
  const totalChanged = isEditable(wo.status) && wo.approvedTotalCents !== null && wo.approvedTotalCents !== total;
  return (
    <>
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
    </>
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
