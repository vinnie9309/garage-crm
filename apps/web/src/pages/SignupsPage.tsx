import { Button, Group, Table, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router';
import { PageHeader, QueryState } from '../components/common';
import { TableCard } from '../components/tables';
import { confirmDanger } from '../lib/confirm';
import { showSuccess } from '../lib/errors';
import { formatDateTime } from '../lib/format';
import { useDecideSignup, usePendingSignups } from '../lib/useSignups';
import { useUser } from '../stores/auth';

/** For the operator only: new shops that wait for approval before they can log in. */
export function SignupsPage() {
  const { t } = useTranslation();
  const user = useUser();
  const { data, isLoading, error } = usePendingSignups();
  const decide = useDecideSignup((decision, signup) =>
    showSuccess(t(decision === 'approve' ? 'signups.approved' : 'signups.rejected', { shop: signup.shopName })),
  );

  if (!user.isAdmin) return <Navigate to="/" replace />;

  return (
    <>
      <PageHeader title={t('signups.title')} />
      <QueryState isLoading={isLoading} error={error}>
        <TableCard minWidth={720} empty={data?.length === 0 && t('signups.empty')}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('signups.shop')}</Table.Th>
              <Table.Th>{t('signups.owner')}</Table.Th>
              <Table.Th>{t('fields.email')}</Table.Th>
              <Table.Th>{t('signups.requested')}</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {data?.map((s) => (
              <Table.Tr key={s.shopId}>
                <Table.Td>
                  <Text size="sm" fw={600}>{s.shopName}</Text>
                  {s.vatNumber && <Text size="xs" c="dimmed">{s.vatNumber}</Text>}
                </Table.Td>
                <Table.Td>{s.ownerName}</Table.Td>
                <Table.Td>{s.ownerEmail}</Table.Td>
                <Table.Td c="dimmed">{formatDateTime(s.createdAt)}</Table.Td>
                <Table.Td>
                  <Group gap="xs" justify="flex-end" wrap="nowrap">
                    <Button size="xs" color="green" loading={decide.isPending && decide.variables?.signup === s && decide.variables.decision === 'approve'} onClick={() => decide.mutate({ decision: 'approve', signup: s })}>
                      {t('signups.approve')}
                    </Button>
                    <Button
                      size="xs"
                      variant="subtle"
                      color="red"
                      onClick={() =>
                        confirmDanger({
                          message: t('signups.rejectConfirm', { shop: s.shopName }),
                          confirmLabel: t('signups.reject'),
                          onConfirm: () => decide.mutate({ decision: 'reject', signup: s }),
                        })
                      }
                    >
                      {t('signups.reject')}
                    </Button>
                  </Group>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </TableCard>
      </QueryState>
    </>
  );
}
