import { Button, Card, Group, Table, Title } from '@mantine/core';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../api/client';
import type { WorkOrderDetail } from '../../api/types';
import { Form, RemoveButton } from '../../components/common';
import { NumberInput, TextInput } from '../../components/inputs';
import { MechanicPicker, useStaff } from '../../components/pickers';
import { ScrollTable, TextCell } from '../../components/tables';
import { confirmDanger } from '../../lib/confirm';
import { showError } from '../../lib/errors';
import { formatMoney, laborNetCents, toCents } from '../../lib/format';
import { workLabel } from '../../lib/workOrderFlow';

type LaborLine = WorkOrderDetail['laborLines'][number];

interface Props {
  wo: WorkOrderDetail;
  canEdit: boolean;
  isOffer: boolean;
  onChanged: () => void;
  onError: (e: unknown) => void;
}

/** The work to do, with who does it once the repair has started. */
export function LaborLines({ wo, canEdit, isOffer, onChanged, onError }: Props) {
  const { t } = useTranslation();
  const work = t(`workOrder.${workLabel(wo.status)}`);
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
      <ScrollTable minWidth={560}>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>{work}</Table.Th>
            {!isOffer && <Table.Th>{t('fields.mechanic')}</Table.Th>}
            <Table.Th ta="right">{t('workOrder.hours')}</Table.Th>
            <Table.Th ta="right">{t('workOrder.rate')}</Table.Th>
            <Table.Th ta="right">{t('common.net')}</Table.Th>
            {canEdit && <Table.Th />}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {wo.laborLines.map((l) => (
            <LaborLineRow
              key={l.id}
              line={l}
              canEdit={canEdit}
              showMechanic={!isOffer}
              onAssign={(mechanicId) => assign.mutate({ lineId: l.id, mechanicId })}
              onRemove={() =>
                confirmDanger({
                  message: t('workOrder.confirmRemoveLine', { name: l.description }),
                  confirmLabel: t('common.removeLine'),
                  onConfirm: () => remove.mutate(l.id),
                })
              }
            />
          ))}
          {wo.laborLines.length === 0 && (
            <Table.Tr>
              <Table.Td colSpan={6} c="dimmed">{t('workOrder.noLabour')}</Table.Td>
            </Table.Tr>
          )}
        </Table.Tbody>
      </ScrollTable>
      {canEdit && <AddLaborForm workOrderId={wo.id} label={work} withMechanic={!isOffer} onAdded={onChanged} />}
    </Card>
  );
}

function LaborLineRow({ line, canEdit, showMechanic, onAssign, onRemove }: {
  line: LaborLine;
  canEdit: boolean;
  showMechanic: boolean;
  onAssign: (mechanicId: string | null) => void;
  onRemove: () => void;
}) {
  const { nameOf } = useStaff();
  return (
    <Table.Tr>
      <TextCell>{line.description}</TextCell>
      {showMechanic && (
        <Table.Td>
          {canEdit ? <MechanicPicker size="xs" label={undefined} clearable w={170} value={line.mechanicId} onChange={onAssign} /> : nameOf(line.mechanicId)}
        </Table.Td>
      )}
      <Table.Td ta="right">{line.hours}</Table.Td>
      <Table.Td ta="right">{formatMoney(line.rateCents)}</Table.Td>
      <Table.Td ta="right">{formatMoney(laborNetCents(line.hours, line.rateCents))}</Table.Td>
      {canEdit && (
        <Table.Td>
          <RemoveButton onClick={onRemove} />
        </Table.Td>
      )}
    </Table.Tr>
  );
}

function AddLaborForm({ workOrderId, label, withMechanic, onAdded }: { workOrderId: string; label: string; withMechanic: boolean; onAdded: () => void }) {
  const { t } = useTranslation();
  const [description, setDescription] = useState('');
  const [hours, setHours] = useState<number | string>(1);
  const [rate, setRate] = useState<number | string>(60);
  const [mechanicId, setMechanicId] = useState<string | null>(null);

  const add = useMutation({
    mutationFn: () =>
      api.post(`/work-orders/${workOrderId}/labor-lines`, { description, hours: Number(hours), rateCents: toCents(Number(rate)), mechanicId }),
    onSuccess: () => {
      setDescription('');
      onAdded();
    },
    onError: showError,
  });

  return (
    <Form onSubmit={() => add.mutate()}>
      <Group mt="sm" align="end" wrap="wrap">
        <TextInput label={label} placeholder={t('workOrder.workPlaceholder')} required style={{ flex: 2, minWidth: 180 }} value={description} onChange={(e) => setDescription(e.currentTarget.value)} />
        {withMechanic && <MechanicPicker value={mechanicId} onChange={setMechanicId} clearable style={{ flex: 1, minWidth: 150 }} />}
        <NumberInput label={t('workOrder.hours')} min={0.01} step={0.25} decimalScale={2} w={90} value={hours} onChange={setHours} />
        <NumberInput label={t('workOrder.ratePerHour')} min={0} decimalScale={2} w={100} value={rate} onChange={setRate} />
        <Button type="submit" loading={add.isPending} disabled={!description.trim()}>
          {t('common.add')}
        </Button>
      </Group>
    </Form>
  );
}
