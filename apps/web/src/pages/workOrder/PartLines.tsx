import { Button, Card, Group, SegmentedControl, Table, Text, Title } from '@mantine/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Fragment, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../api/client';
import type { WorkOrderDetail } from '../../api/types';
import { Form, RemoveButton } from '../../components/common';
import { NumberInput, TextInput } from '../../components/inputs';
import { ExpectedDateInput, OrderButton, OrderFormRow, OrderStatus, PartName, ReceivedButton, SupplierInput } from '../../components/partOrders';
import { PartNameInput, PartPicker } from '../../components/pickers';
import { ScrollTable, TextCell } from '../../components/tables';
import { confirmDanger } from '../../lib/confirm';
import { showError } from '../../lib/errors';
import { formatMoney, toCents } from '../../lib/format';
import { useFields } from '../../lib/useFields';
import { useKeepsStock } from '../../lib/useShop';

type PartLine = WorkOrderDetail['partLines'][number];

/**
 * The parts, priced. Once the customer has approved, each part also shows
 * whether it still needs ordering, is on its way, or has arrived.
 */
export function PartLines({ wo, canEdit, isOffer, onChanged }: { wo: WorkOrderDetail; canEdit: boolean; isOffer: boolean; onChanged: () => void }) {
  const { t } = useTranslation();
  const [ordering, setOrdering] = useState<string | null>(null);
  // Ordering starts once the customer has approved; the offer only prices the parts.
  const showOrders = !isOffer;
  const columns = 4 + (showOrders ? 1 : 0) + (canEdit ? 1 : 0);
  const remove = useMutation({
    mutationFn: (lineId: string) => api.delete(`/work-orders/${wo.id}/part-lines/${lineId}`),
    onSuccess: onChanged,
    onError: showError,
  });

  return (
    <Card withBorder>
      <Title order={5} mb="sm">{isOffer ? t('workOrder.offerParts') : t('workOrder.parts')}</Title>
      <ScrollTable minWidth={600}>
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
                <TextCell><PartName name={l.name} sku={l.sku} /></TextCell>
                <Table.Td ta="right">{l.qty}</Table.Td>
                <Table.Td ta="right">{formatMoney(l.unitPriceCents)}</Table.Td>
                <Table.Td ta="right">{formatMoney(l.qty * l.unitPriceCents)}</Table.Td>
                {showOrders && (
                  <Table.Td>
                    <OrderCell workOrderId={wo.id} line={l} canEdit={canEdit} ordering={ordering === l.id} onOrder={() => setOrdering(l.id)} />
                  </Table.Td>
                )}
                {canEdit && (
                  <Table.Td>
                    <RemoveButton
                      onClick={() =>
                        confirmDanger({
                          message: t('workOrder.confirmRemoveLine', { name: l.name }),
                          confirmLabel: t('common.removeLine'),
                          onConfirm: () => remove.mutate(l.id),
                        })
                      }
                    />
                  </Table.Td>
                )}
              </Table.Tr>
              {ordering === l.id && <OrderFormRow workOrderId={wo.id} line={l} columns={columns} onDone={() => setOrdering(null)} />}
            </Fragment>
          ))}
          {wo.partLines.length === 0 && (
            <Table.Tr>
              <Table.Td colSpan={columns} c="dimmed">{t('workOrder.noParts')}</Table.Td>
            </Table.Tr>
          )}
        </Table.Tbody>
      </ScrollTable>
      {canEdit && <AddPartForm workOrderId={wo.id} withOrder={showOrders} onAdded={onChanged} />}
    </Card>
  );
}

/** Where the part is, with the next step: order it, or mark it arrived. */
function OrderCell({ workOrderId, line, canEdit, ordering, onOrder }: { workOrderId: string; line: PartLine; canEdit: boolean; ordering: boolean; onOrder: () => void }) {
  return (
    <Group gap="xs" wrap="nowrap">
      <OrderStatus line={line} />
      {canEdit && line.orderStatus === 'needed' && !ordering && <OrderButton onClick={onOrder} />}
      {canEdit && line.orderStatus === 'ordered' && <ReceivedButton workOrderId={workOrderId} lineId={line.id} />}
    </Group>
  );
}

const EMPTY = { name: '', sku: '', supplier: '' };

/**
 * Adds a part: typed in (the name suggests parts used before), or, where the shop
 * keeps stock, from the stock catalogue. In the repair step a typed-in part can be
 * recorded as ordered right away.
 */
function AddPartForm({ workOrderId, withOrder: orderStep, onAdded }: { workOrderId: string; withOrder: boolean; onAdded: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const keepsStock = useKeepsStock();
  const [chosenSource, setSource] = useState<'typed' | 'stock'>('typed');
  const source = keepsStock ? chosenSource : 'typed';
  const [partId, setPartId] = useState<string | null>(null);
  const { values: text, setValues: setText, bind } = useFields(EMPTY);
  const [price, setPrice] = useState<number | string>('');
  const [qty, setQty] = useState<number | string>(1);
  const [expectedOn, setExpectedOn] = useState<string | null>(null);
  const withOrder = orderStep && source === 'typed';
  const ready = source === 'stock' ? !!partId : !!text.name.trim() && price !== '';

  function reset() {
    setPartId(null);
    setText(EMPTY);
    setPrice('');
    setQty(1);
    setExpectedOn(null);
  }

  const add = useMutation({
    mutationFn: (orderStatus?: 'needed' | 'ordered') =>
      api.post(
        `/work-orders/${workOrderId}/part-lines`,
        source === 'stock'
          ? { partId, qty: Number(qty) }
          : {
              name: text.name.trim(),
              sku: text.sku.trim() || null,
              qty: Number(qty),
              unitPriceCents: toCents(Number(price)),
              ...(withOrder && { orderStatus, supplierName: text.supplier.trim() || null, expectedOn }),
            },
      ),
    onSuccess: () => {
      reset();
      queryClient.invalidateQueries({ queryKey: ['part-orders'] });
      queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      onAdded();
    },
    onError: showError,
  });

  return (
    <>
      <Form onSubmit={() => add.mutate(withOrder ? 'ordered' : undefined)}>
        {keepsStock && (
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
        )}
        <Group mt={keepsStock ? 'sm' : 'md'} align="end" wrap="wrap">
          {source === 'stock' ? (
            <PartPicker value={partId} onChange={setPartId} style={{ flex: 1, minWidth: 260 }} />
          ) : (
            <>
              <PartNameInput
                label={t('workOrder.part')}
                placeholder={t('workOrder.partNamePlaceholder')}
                maxLength={200}
                style={{ flex: 1, minWidth: 180 }}
                value={text.name}
                onChange={(name) => setText((v) => ({ ...v, name }))}
                onPick={(part) => {
                  setText((v) => ({ ...v, sku: part.sku ?? '' }));
                  setPrice(part.priceCents / 100);
                }}
              />
              <TextInput label={t('workOrder.skuOptional')} maxLength={60} w={150} {...bind('sku')} />
            </>
          )}
          <NumberInput label={t('workOrder.qty')} min={1} w={80} value={qty} onChange={setQty} />
          {source === 'typed' && <NumberInput label={t('workOrder.priceEur')} min={0} decimalScale={2} w={110} value={price} onChange={setPrice} />}
          {!withOrder && (
            <Button type="submit" loading={add.isPending} disabled={!ready}>
              {t('common.add')}
            </Button>
          )}
        </Group>
        {withOrder && (
          <Group mt="sm" align="end" wrap="wrap">
            <SupplierInput value={text.supplier} onChange={(supplier) => setText((v) => ({ ...v, supplier }))} style={{ flex: 1, minWidth: 180 }} />
            <ExpectedDateInput value={expectedOn} onChange={setExpectedOn} w={170} />
            <Button type="submit" loading={add.isPending && add.variables === 'ordered'} disabled={!ready}>
              {t('partOrder.markOrdered')}
            </Button>
            <Button variant="default" loading={add.isPending && add.variables === 'needed'} disabled={!ready} onClick={() => add.mutate('needed')}>
              {t('workOrder.addToOrder')}
            </Button>
          </Group>
        )}
      </Form>
      {source === 'stock' && (
        <Text size="xs" c="dimmed" mt="xs">
          {t('workOrder.stockNote')}
        </Text>
      )}
    </>
  );
}
