import { Button, Center, Stack, Text, Title } from '@mantine/core';
import * as Sentry from '@sentry/react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * Catches a crash in the part of the page below it, reports it, and shows a
 * calm message with a reload button instead of a blank screen.
 */
export function CrashBoundary({ children }: { children: ReactNode }) {
  return <Sentry.ErrorBoundary fallback={<CrashMessage />}>{children}</Sentry.ErrorBoundary>;
}

function CrashMessage() {
  const { t } = useTranslation();
  return (
    <Center mih="60vh">
      <Stack align="center" gap="xs" maw={360} ta="center">
        <Title order={3}>{t('crash.title')}</Title>
        <Text c="dimmed">{t('crash.text')}</Text>
        <Button mt="sm" onClick={() => window.location.reload()}>
          {t('crash.reload')}
        </Button>
      </Stack>
    </Center>
  );
}
