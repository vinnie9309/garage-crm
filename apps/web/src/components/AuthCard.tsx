import { Center, Group, Paper, Stack, Text } from '@mantine/core';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ColorSchemeToggle, LanguageSwitch, Wordmark } from './common';

/** The centred card used by the login and register pages. */
export function AuthCard({ subtitle, children }: { subtitle: string; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <Center mih="100vh" bg="var(--carm-page)" p="md">
      <Paper withBorder shadow="sm" p="xl" w={400}>
        <Stack>
          <Group justify="space-between">
            <div>
              <Wordmark order={2} />
              <Text c="dimmed" size="sm">
                {t('app.tagline')}
              </Text>
            </div>
            <Group gap="xs">
              <LanguageSwitch />
              <ColorSchemeToggle />
            </Group>
          </Group>
          <Text c="dimmed" size="sm">
            {subtitle}
          </Text>
          {children}
        </Stack>
      </Paper>
    </Center>
  );
}
