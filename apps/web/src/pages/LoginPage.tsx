import { Alert, Anchor, Button, Divider, PasswordInput, Stack, Text, TextInput } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate } from 'react-router';
import { ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { AuthCard } from '../components/AuthCard';
import { errorMessage } from '../lib/errors';

/**
 * The demo shop's owner, created by the seed script (apps/api/seed.ts). These
 * are public on purpose: anyone can look around. Re-running the seed resets the data.
 */
const DEMO = { email: 'owner@lozenets.test', password: 'password123' };

export function LoginPage() {
  const { t } = useTranslation();
  const { user, login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<'form' | 'demo' | null>(null);

  if (user) return <Navigate to="/" replace />;

  async function signIn(which: 'form' | 'demo') {
    setError(null);
    setSubmitting(which);
    try {
      if (which === 'demo') await login(DEMO.email, DEMO.password);
      else await login(email, password);
    } catch (err) {
      const wrong = err instanceof ApiError && err.status === 401;
      setError(wrong ? t(which === 'demo' ? 'login.demoUnavailable' : 'login.wrong') : errorMessage(err));
    } finally {
      setSubmitting(null);
    }
  }

  return (
    <AuthCard subtitle={t('login.subtitle')}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void signIn('form');
        }}
      >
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
      </form>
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
