import { Button, Card, Divider, Group, Stack, Text, Title } from '@mantine/core';
import { IconArrowLeft, IconPrinter } from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import type { WorkOrderDetail } from '../api/types';
import { Field, PageHeader, QueryState } from '../components/common';
import { DocumentLinesTable, DocumentTotals, Party } from '../components/documents';
import { offerLines } from '../lib/documents';
import { carName, formatDate, orderTotals } from '../lib/format';
import { useWorkOrder } from '../lib/useWorkOrders';

/** What the work will cost, printed (or saved as PDF) for the customer to approve. */
export function OfferPage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const { data: wo, isLoading, error } = useWorkOrder(id);

  return (
    <QueryState isLoading={isLoading} error={error}>
      {wo && (
        <>
          <div className="no-print">
            <PageHeader title={t('offer.title')}>
              <Button variant="default" leftSection={<IconArrowLeft size={16} />} component={Link} to={`/work-orders/${wo.id}`}>
                {t('offer.back')}
              </Button>
              <Button leftSection={<IconPrinter size={16} />} onClick={() => window.print()}>
                {t('invoice.print')}
              </Button>
            </PageHeader>
          </div>
          <OfferDocument wo={wo} />
        </>
      )}
    </QueryState>
  );
}

function OfferDocument({ wo }: { wo: WorkOrderDetail }) {
  const { t } = useTranslation();
  const [today] = useState(() => new Date().toISOString());

  return (
    <Card withBorder p="xl" maw={900}>
      <Group justify="space-between" align="start">
        <div>
          <Title order={2}>{t('offer.title')}</Title>
          <Text c="dimmed">{t('offer.forOrder', { number: wo.number })}</Text>
        </div>
        <Text size="sm">{t('offer.date')}: <b>{formatDate(today)}</b></Text>
      </Group>
      <Divider my="md" />
      <Group grow align="start">
        <Party label={t('offer.from')} name={wo.shop.name}>
          {wo.shop.vatNumber && <Text size="sm">{t('invoice.vatNo', { number: wo.shop.vatNumber })}</Text>}
        </Party>
        <Party label={t('offer.customer')} name={wo.customer.name}>
          {wo.customer.phone && <Text size="sm">{wo.customer.phone}</Text>}
        </Party>
        <Field label={t('offer.vehicle')}>
          {wo.vehicle.plate && <Text fw={600}>{wo.vehicle.plate}</Text>}
          <Text size="sm">{carName(wo.vehicle)}</Text>
        </Field>
      </Group>
      {(wo.complaint || wo.diagnosis) && (
        <Stack gap="xs" mt="lg">
          {wo.complaint && <Text size="sm"><b>{t('workOrder.complaint')}:</b> {wo.complaint}</Text>}
          {wo.diagnosis && <Text size="sm"><b>{t('workOrder.diagnosis')}:</b> {wo.diagnosis}</Text>}
        </Stack>
      )}
      <DocumentLinesTable lines={offerLines(wo)} />
      <DocumentTotals {...orderTotals(wo)} />
    </Card>
  );
}
