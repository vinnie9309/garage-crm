import { Alert, Anchor, Button, PasswordInput, Stack, Text, TextInput } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate } from 'react-router';
import { ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { AuthCard } from '../components/AuthCard';
import { errorMessage } from '../lib/errors';

/** Creates a new shop with you as its owner, and logs you in. Staff are added later by the owner. */
export function RegisterPage() {
  const { t } = useTranslation();
  const { user, registerShop } = useAuth();
  const [form, setForm] = useState({ shopName: '', vatNumber: '', fullName: '', email: '', password: '' });
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const set = (field: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [field]: e.currentTarget.value });

  if (user) return <Navigate to="/" replace />;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await registerShop({ ...form, vatNumber: form.vatNumber.trim() || undefined });
    } catch (err) {
      setError(err instanceof ApiError && err.status === 409 ? t('register.emailTaken') : errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthCard subtitle={t('register.title')}>
      <form onSubmit={submit}>
        <Stack>
          {error && <Alert color="red" style={{ whiteSpace: 'pre-line' }}>{error}</Alert>}
          <TextInput label={t('register.shopName')} required autoFocus value={form.shopName} onChange={set('shopName')} />
          <TextInput label={t('register.vatNumber')} placeholder="BG123456789" value={form.vatNumber} onChange={set('vatNumber')} />
          <TextInput label={t('register.fullName')} required value={form.fullName} onChange={set('fullName')} />
          <TextInput label={t('login.email')} type="email" required value={form.email} onChange={set('email')} />
          <PasswordInput
            label={t('login.password')}
            description={t('register.passwordHint')}
            required
            minLength={10}
            value={form.password}
            onChange={set('password')}
          />
          <Button type="submit" loading={submitting}>
            {t('register.submit')}
          </Button>
          <Text size="sm" ta="center">
            {t('register.haveAccount')}{' '}
            <Anchor component={Link} to="/login">
              {t('register.loginLink')}
            </Anchor>
          </Text>
        </Stack>
      </form>
    </AuthCard>
  );
}
