import { Alert, Anchor, Button, Divider, Stack, Text } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate } from 'react-router';
import { ApiError } from '../api/client';
import { AuthCard } from '../components/AuthCard';
import { Form } from '../components/common';
import { PasswordInput, TextInput } from '../components/inputs';
import { errorMessage } from '../lib/errors';
import { login, startDemo, useAuthStore } from '../stores/auth';

export function LoginPage() {
  const { t } = useTranslation();
  const user = useAuthStore((s) => s.user);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<'form' | 'demo' | null>(null);

  if (user) return <Navigate to="/" replace />;

  async function signIn(which: 'form' | 'demo') {
    setError(null);
    setSubmitting(which);
    try {
      if (which === 'demo') await startDemo();
      else await login(email, password);
    } catch (err) {
      if (which === 'demo') setError(t('login.demoUnavailable'));
      else setError(err instanceof ApiError && err.status === 401 ? t('login.wrong') : errorMessage(err));
    } finally {
      setSubmitting(null);
    }
  }

  return (
    <AuthCard subtitle={t('login.subtitle')}>
      <Form onSubmit={() => void signIn('form')}>
        <Stack>
          {error && <Alert color="red">{error}</Alert>}
          <TextInput label={t('login.email')} type="email" required autoFocus value={email} onChange={(e) => setEmail(e.currentTarget.value)} />
          <PasswordInput label={t('login.password')} required value={password} onChange={(e) => setPassword(e.currentTarget.value)} />
          <Button type="submit" loading={submitting === 'form'}>
            {t('login.submit')}
          </Button>
          <Text size="sm" ta="center">
            {t('login.noAccount')}{' '}
            <Anchor component={Link} to="/register">
              {t('login.registerLink')}
            </Anchor>
          </Text>
        </Stack>
      </Form>
      <Divider label={t('login.or')} />
      <Button variant="default" loading={submitting === 'demo'} onClick={() => void signIn('demo')}>
        {t('login.demo')}
      </Button>
      <Text size="xs" c="dimmed" ta="center">
        {t('login.demoHint')}
      </Text>
    </AuthCard>
  );
}
