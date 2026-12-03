import { ActionIcon, Badge, Button, Group, Modal, Stack, Switch, Table, Text } from '@mantine/core';
import { IconPencil } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, ApiError } from '../api/client';
import type { Role, User } from '../api/types';
import { AddButton, Form, PageHeader, QueryState, RemoveButton } from '../components/common';
import { PasswordInput, Select, TextInput } from '../components/inputs';
import { TableCard } from '../components/tables';
import { confirmDanger } from '../lib/confirm';
import { showError, showSuccess } from '../lib/errors';
import { useFields } from '../lib/useFields';
import { useUser } from '../stores/auth';

const ROLES: Role[] = ['advisor', 'mechanic', 'owner'];

/** The shop's people. Only owners see this page; the API allows only owners to add or change staff. */
export function StaffPage() {
  const { t } = useTranslation();
  const me = useUser();
  const [editing, setEditing] = useState<User | 'new' | null>(null);
  const { data, isLoading, error } = useQuery({ queryKey: ['users'], queryFn: () => api.get<User[]>('/users') });
  const staff = data?.filter((u) => !u.deleted); // deleted people stay in the data only for old records' names
  const remove = useDeleteStaff();

  return (
    <>
      <PageHeader title={t('staff.title')}>
        <AddButton onClick={() => setEditing('new')}>{t('staff.add')}</AddButton>
      </PageHeader>
      <QueryState isLoading={isLoading} error={error}>
        <TableCard minWidth={500}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('fields.name')}</Table.Th>
              <Table.Th>{t('fields.email')}</Table.Th>
              <Table.Th>{t('staff.role')}</Table.Th>
              <Table.Th>{t('fields.status')}</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {staff?.map((u) => (
              <Table.Tr key={u.id} c={u.active ? undefined : 'dimmed'}>
                <Table.Td fw={500}>
                  {u.fullName} {u.id === me.id && <Text span c="dimmed" size="sm">{t('staff.you')}</Text>}
                </Table.Td>
                <Table.Td>{u.email}</Table.Td>
                <Table.Td>{t(`roles.${u.role}`)}</Table.Td>
                <Table.Td>
                  <Badge variant="light" color={u.active ? 'green' : 'gray'}>
                    {u.active ? t('staff.active') : t('staff.inactive')}
                  </Badge>
                </Table.Td>
                <Table.Td w={80}>
                  <Group gap={4} wrap="nowrap" justify="flex-end">
                    <ActionIcon variant="subtle" onClick={() => setEditing(u)} aria-label={t('common.edit')}>
                      <IconPencil size={16} />
                    </ActionIcon>
                    {u.id !== me.id && (
                      <RemoveButton
                        label={t('staff.delete')}
                        loading={remove.isPending && remove.variables === u.id}
                        onClick={() =>
                          confirmDanger({
                            message: t('staff.confirmDelete', { name: u.fullName }),
                            confirmLabel: t('staff.delete'),
                            onConfirm: () => remove.mutate(u.id),
                          })
                        }
                      />
                    )}
                  </Group>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </TableCard>
      </QueryState>
      {editing === 'new' && <AddStaffModal onClose={() => setEditing(null)} />}
      {editing && editing !== 'new' && <EditStaffModal user={editing} isMe={editing.id === me.id} onClose={() => setEditing(null)} />}
    </>
  );
}

/** Deletes a person: they can't sign in and leave the list; their name stays on past work. */
function useDeleteStaff() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/users/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      showSuccess(t('staff.deleted'));
    },
    onError: showError,
  });
}

function useRoleOptions() {
  const { t } = useTranslation();
  return ROLES.map((r) => ({ value: r, label: t(`roles.${r}`) }));
}

function AddStaffModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const roles = useRoleOptions();
  const { values: form, setValues: setForm, bind } = useFields({ fullName: '', email: '', role: 'mechanic' as Role, password: '' });

  const add = useMutation({
    mutationFn: () => api.post<User>('/users', form),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      showSuccess(t('staff.added'));
      onClose();
    },
    // 409: the email belongs to someone already (in any shop)
    onError: (err) => showError(err instanceof ApiError && err.status === 409 ? new Error(t('staff.emailTaken')) : err),
  });

  return (
    <Modal opened onClose={onClose} title={t('staff.add')}>
      <Form onSubmit={() => add.mutate()}>
        <Stack>
          <TextInput label={t('fields.name')} required data-autofocus {...bind('fullName')} />
          <TextInput label={t('fields.email')} type="email" required {...bind('email')} />
          <Select label={t('staff.role')} data={roles} allowDeselect={false} value={form.role} onChange={(v) => v && setForm({ ...form, role: v as Role })} />
          <PasswordInput
            label={t('staff.password')}
            description={t('staff.passwordHint')}
            required
            minLength={10}
            {...bind('password')}
          />
          <Button type="submit" loading={add.isPending}>
            {t('staff.add')}
          </Button>
        </Stack>
      </Form>
    </Modal>
  );
}

function EditStaffModal({ user, isMe, onClose }: { user: User; isMe: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const roles = useRoleOptions();
  const [fullName, setFullName] = useState(user.fullName);
  const [role, setRole] = useState<Role>(user.role);
  const [active, setActive] = useState(user.active);

  const save = useMutation({
    // Your own role and active flag can't change (the API refuses), so they aren't sent.
    mutationFn: () => api.patch<User>(`/users/${user.id}`, isMe ? { fullName } : { fullName, role, active }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      showSuccess(t('staff.updated'));
      onClose();
    },
    onError: showError,
  });

  return (
    <Modal opened onClose={onClose} title={t('staff.editTitle')}>
      <Form onSubmit={() => save.mutate()}>
        <Stack>
          <TextInput label={t('fields.name')} required value={fullName} onChange={(e) => setFullName(e.currentTarget.value)} />
          <TextInput label={t('fields.email')} value={user.email} disabled />
          <Select label={t('staff.role')} data={roles} allowDeselect={false} disabled={isMe} value={role} onChange={(v) => v && setRole(v as Role)} />
          <Switch label={t('staff.active')} description={t('staff.activeHint')} disabled={isMe} checked={active} onChange={(e) => setActive(e.currentTarget.checked)} />
          {isMe && <Text size="xs" c="dimmed">{t('staff.selfHint')}</Text>}
          <Button type="submit" loading={save.isPending}>
            {t('common.save')}
          </Button>
        </Stack>
      </Form>
    </Modal>
  );
}
