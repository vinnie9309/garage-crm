import { Anchor, Button, Card, Divider, Group, Stack, Text } from '@mantine/core';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { api } from '../../api/client';
import type { WorkOrderDetail } from '../../api/types';
import { CarLabel, Field, InfoField } from '../../components/common';
import { NumberInput, Textarea } from '../../components/inputs';
import { showSuccess } from '../../lib/errors';
import { formatDateTime, formatKm } from '../../lib/format';
import { useCan } from '../../stores/auth';

/** The car, the dates, and what is wrong with it: editable until the work is done. */
export function Details({ wo, editable, onSaved, onError }: { wo: WorkOrderDetail; editable: boolean; onSaved: () => void; onError: (e: unknown) => void }) {
  const { t } = useTranslation();
  return (
    <Card withBorder>
      <Stack gap="sm">
        <Field label={t('fields.vehicle')}>
          <Anchor component={Link} to={`/vehicles/${wo.vehicle.id}`} fw={600}>
            <CarLabel car={wo.vehicle} />
          </Anchor>
        </Field>
        <Group grow>
          <Field label={t('workOrder.opened')}>
            <Text size="sm">{formatDateTime(wo.openedAt)}</Text>
          </Field>
          <Field label={t('workOrder.completed')}>
            <Text size="sm">{wo.completedAt ? formatDateTime(wo.completedAt) : '—'}</Text>
          </Field>
        </Group>
        <Divider />
        {editable ? (
          <DetailsForm wo={wo} onSaved={onSaved} onError={onError} />
        ) : (
          <>
            <InfoField label={t('workOrder.complaint')} value={wo.complaint} />
            <InfoField label={t('workOrder.diagnosis')} value={wo.diagnosis} />
            <InfoField label={t('fields.mileage')} value={formatKm(wo.mileageInKm)} />
          </>
        )}
      </Stack>
    </Card>
  );
}

/** Only owners and advisors change the complaint; mechanics write the diagnosis. */
function DetailsForm({ wo, onSaved, onError }: { wo: WorkOrderDetail; onSaved: () => void; onError: (e: unknown) => void }) {
  const { t } = useTranslation();
  const can = useCan();
  const [complaint, setComplaint] = useState(wo.complaint);
  const [diagnosis, setDiagnosis] = useState(wo.diagnosis ?? '');
  const [mileage, setMileage] = useState<number | string>(wo.mileageInKm ?? '');
  const dirty = complaint !== wo.complaint || diagnosis !== (wo.diagnosis ?? '') || String(mileage) !== String(wo.mileageInKm ?? '');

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

  return (
    <>
      <Textarea label={t('workOrder.complaint')} autosize minRows={2} value={complaint} disabled={!can('owner', 'advisor')} onChange={(e) => setComplaint(e.currentTarget.value)} />
      <Textarea label={t('workOrder.diagnosis')} placeholder={t('workOrder.diagnosisPlaceholder')} autosize minRows={3} value={diagnosis} onChange={(e) => setDiagnosis(e.currentTarget.value)} />
      <NumberInput label={t('fields.mileageKm')} min={0} thousandSeparator=" " value={mileage} onChange={setMileage} />
      <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!dirty}>
        {t('workOrder.saveDetails')}
      </Button>
    </>
  );
}
