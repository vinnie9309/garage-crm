import { Alert, Anchor, Center, Group, List, Paper, Stack, Text, Title } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { LegalLinks } from '../components/LegalLinks';
import { ColorSchemeToggle, LanguageSwitch, Wordmark } from '../components/common';
import dpa from '../legal/dpa.bg.md?raw';
import privacy from '../legal/privacy.bg.md?raw';
import terms from '../legal/terms.bg.md?raw';
import type { LegalPageName } from '../lib/legal';
import { type Block, parseMarkdown } from '../lib/markdown';

const TEXTS: Record<LegalPageName, string> = { terms, privacy, dpa };

/** A public legal document: the terms, the privacy policy or the data processing agreement. In Bulgarian only. */
export function LegalPage({ page }: { page: LegalPageName }) {
  const { t, i18n } = useTranslation();
  return (
    <Center bg="var(--carm-page)" p="md" mih="100vh" style={{ alignItems: 'flex-start' }}>
      <Paper withBorder p="xl" w="100%" maw={760}>
        <Stack>
          <Group justify="space-between">
            <Anchor component={Link} to="/" underline="never">
              <Wordmark order={4} />
            </Anchor>
            <Group gap="xs">
              <LanguageSwitch />
              <ColorSchemeToggle />
            </Group>
          </Group>
          {i18n.language !== 'bg' && <Alert color="gray">{t('legal.bulgarianOnly')}</Alert>}
          {parseMarkdown(TEXTS[page]).map((block, i) => (
            <BlockView key={i} block={block} />
          ))}
          <LegalLinks />
        </Stack>
      </Paper>
    </Center>
  );
}

function BlockView({ block }: { block: Block }) {
  switch (block.kind) {
    case 'h1':
      return <Title order={1} size="h2">{block.text}</Title>;
    case 'h2':
      return <Title order={2} size="h4" mt="sm">{block.text}</Title>;
    case 'h3':
      return <Title order={3} size="h5">{block.text}</Title>;
    case 'ul':
      return (
        <List size="sm" spacing={4}>
          {block.items.map((item) => <List.Item key={item}>{item}</List.Item>)}
        </List>
      );
    case 'p':
      return <Text size="sm">{block.text}</Text>;
  }
}
