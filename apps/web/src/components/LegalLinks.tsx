import { Anchor, Group, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { LEGAL_PAGES } from '../lib/legal';

/** Small links to the terms, privacy policy and data processing agreement. */
export function LegalLinks() {
  const { t } = useTranslation();
  return (
    <Group gap="xs" justify="center">
      {LEGAL_PAGES.map((page, i) => (
        <Text key={page} size="xs" c="dimmed">
          {i > 0 && '· '}
          <Anchor component={Link} to={`/${page}`} size="xs" c="dimmed">
            {t(`legal.${page}`)}
          </Anchor>
        </Text>
      ))}
    </Group>
  );
}
