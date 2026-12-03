import { Button, Modal, Stack } from '@mantine/core';
import { IconArrowBackUp, IconPrinter } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { api, query } from '../../api/client';
import type { Invoice, InvoiceDetail, Page, WorkOrderAction, WorkOrderDetail } from '../../api/types';
import { Form } from '../../components/common';
import { TextInput } from '../../components/inputs';
import { confirmDanger } from '../../lib/confirm';
import { showSuccess } from '../../lib/errors';
import { arrangeActions, type FlowAction } from '../../lib/workOrderFlow';
import { useCan } from '../../stores/auth';

/**
 * The header buttons: a step back, move the order along (pausing first asks what
 * it waits for), send the offer, issue the invoice, and open it once issued.
 */
export function WorkOrderActions({ wo, onChanged, onError }: { wo: WorkOrderDetail; onChanged: () => void; onError: (e: unknown) => void }) {
  const { t } = useTranslation();
  const can = useCan();
  const staff = can('owner', 'advisor');
  const [pausing, setPausing] = useState(false);
  const { back, others, main } = arrangeActions(wo.actions);

  const act = useMutation({
    mutationFn: ({ action, reason }: { action: WorkOrderAction; reason?: string }) =>
      api.post(`/work-orders/${wo.id}/actions`, { action, reason, version: wo.version }),
    onSuccess: () => {
      setPausing(false);
      onChanged();
    },
    onError,
  });

  const run = ({ action }: FlowAction) => {
    if (action === 'pause') return setPausing(true);
    if (action !== 'cancel') return act.mutate({ action });
    confirmDanger({ message: t('workOrder.confirmCancel'), confirmLabel: t('workOrder.cancel'), onConfirm: () => act.mutate({ action }) });
  };

  const actionButton = (a: FlowAction) => (
    <Button
      key={a.action}
      color={a === back ? 'gray' : a.color}
      variant={a.variant}
      leftSection={a === back ? <IconArrowBackUp size={16} /> : undefined}
      loading={act.isPending && act.variables.action === a.action}
      onClick={() => run(a)}
    >
      {t(`workOrder.${a.action}`)}
    </Button>
  );

  return (
    <>
      {back && actionButton(back)}
      {others.map(actionButton)}
      {/* "Send offer" sits just before the main action. */}
      {wo.status === 'draft' && staff && main && (
        <Button variant="default" leftSection={<IconPrinter size={16} />} component={Link} to={`/work-orders/${wo.id}/offer`}>
          {t('workOrder.sendOffer')}
        </Button>
      )}
      {main && actionButton(main)}
      {wo.status === 'done' && staff && <IssueInvoiceButton wo={wo} onChanged={onChanged} onError={onError} />}
      {staff && <InvoiceLink wo={wo} />}
      {pausing && <PauseModal loading={act.isPending} onPause={(reason) => act.mutate({ action: 'pause', reason })} onClose={() => setPausing(false)} />}
    </>
  );
}

function IssueInvoiceButton({ wo, onChanged, onError }: { wo: WorkOrderDetail; onChanged: () => void; onError: (e: unknown) => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const issue = useMutation({
    mutationFn: () => api.post<InvoiceDetail>(`/work-orders/${wo.id}/invoice`),
    onSuccess: (invoice) => {
      onChanged();
      queryClient.invalidateQueries({ queryKey: ['invoices'] });
      showSuccess(t('workOrder.invoiceIssued', { number: invoice.number }));
      navigate(`/invoices/${invoice.id}`);
    },
    onError,
  });
  return (
    <Button color="teal" loading={issue.isPending} onClick={() => issue.mutate()}>
      {t('workOrder.issueInvoice')}
    </Button>
  );
}

/** A link to the order's invoice, once one has been issued (and not voided). */
function InvoiceLink({ wo }: { wo: WorkOrderDetail }) {
  const { t } = useTranslation();
  const { data } = useQuery({
    queryKey: ['invoices', { workOrderId: wo.id }],
    queryFn: () => api.get<Page<Invoice>>(`/invoices${query({ workOrderId: wo.id })}`),
    enabled: wo.status === 'invoiced' || wo.status === 'done',
  });
  const invoice = data?.items.find((i) => i.status !== 'void');
  if (!invoice) return null;
  return (
    <Button component={Link} to={`/invoices/${invoice.id}`} variant="light">
      {t('workOrder.invoiceLink', { number: invoice.number })}
    </Button>
  );
}

/** Asks what a paused repair is waiting for. The answer is optional. */
function PauseModal({ loading, onPause, onClose }: { loading: boolean; onPause: (reason: string) => void; onClose: () => void }) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  return (
    <Modal opened onClose={onClose} title={t('workOrder.pauseTitle')}>
      <Form onSubmit={() => onPause(reason.trim())}>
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
      </Form>
    </Modal>
  );
}
