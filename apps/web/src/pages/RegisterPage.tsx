import { Alert, Anchor, Button, Stack, Text } from '@mantine/core';
import { type ReactNode, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link, Navigate } from 'react-router';
import { ApiError } from '../api/client';
import { AuthCard } from '../components/AuthCard';
import { Form } from '../components/common';
import { Checkbox, PasswordInput, TextInput } from '../components/inputs';
import i18n from '../i18n';
import { errorMessage } from '../lib/errors';
import { useFields } from '../lib/useFields';
import { registerShop, useAuthStore } from '../stores/auth';

/**
 * Creates a new shop with you as its owner. It then waits for the operator's
 * approval; staff are added later by the owner.
 */
export function RegisterPage() {
  const { t } = useTranslation();
  const user = useAuthStore((s) => s.user);
  const { values: form, bind } = useFields({ shopName: '', vatNumber: '', fullName: '', email: '', password: '', website: '' });
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  if (user) return <Navigate to="/" replace />;
  if (sent) return <RequestSent email={form.email} />;

  async function submit() {
    setError(null);
    setSubmitting(true);
    try {
      const result = await registerShop({ ...form, vatNumber: form.vatNumber.trim() || undefined, acceptTerms });
      if (result === 'pending') setSent(true);
    } catch (err) {
      setError(registerError(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthCard subtitle={t('register.title')}>
      <Form onSubmit={() => void submit()}>
        <Stack>
          <Text size="sm" c="dimmed">{t('register.intro')}</Text>
          {error && <Alert color="red" style={{ whiteSpace: 'pre-line' }}>{error}</Alert>}
          {/* Off screen and skipped by Tab: only bots fill it in, and the API drops their sign-up. */}
          <div aria-hidden style={{ position: 'absolute', left: -10_000 }}>
            <input name="website" tabIndex={-1} autoComplete="off" {...bind('website')} />
          </div>
          <TextInput label={t('register.shopName')} required autoFocus {...bind('shopName')} />
          <TextInput label={t('register.vatNumber')} placeholder="BG123456789" {...bind('vatNumber')} />
          <TextInput label={t('register.fullName')} required {...bind('fullName')} />
          <TextInput label={t('login.email')} type="email" required {...bind('email')} />
          <PasswordInput
            label={t('login.password')}
            description={t('register.passwordHint')}
            required
            minLength={10}
            {...bind('password')}
          />
          <Checkbox
            required
            checked={acceptTerms}
            onChange={(e) => setAcceptTerms(e.currentTarget.checked)}
            label={<Trans i18nKey="register.acceptTerms" components={{ terms: <DocLink to="/terms" />, dpa: <DocLink to="/dpa" />, privacy: <DocLink to="/privacy" /> }} />}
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
      </Form>
    </AuthCard>
  );
}

/** What a new shop sees after signing up: it waits for approval. */
function RequestSent({ email }: { email: string }) {
  const { t } = useTranslation();
  return (
    <AuthCard subtitle={t('register.sentTitle')}>
      <Stack>
        <Text size="sm">{t('register.sentText', { email })}</Text>
        <Button component={Link} to="/login" variant="default">
          {t('register.backToLogin')}
        </Button>
      </Stack>
    </AuthCard>
  );
}

function registerError(err: unknown) {
  if (err instanceof ApiError && err.status === 409) return i18n.t('register.emailTaken');
  if (err instanceof ApiError && err.status === 429) return i18n.t('register.tooMany');
  return errorMessage(err);
}

/** Opens a legal document in a new tab, so the half-filled form stays as it is. */
function DocLink({ to, children }: { to: string; children?: ReactNode }) {
  return (
    <Anchor href={to} target="_blank" rel="noopener" inherit underline="always">
      {children}
    </Anchor>
  );
}
