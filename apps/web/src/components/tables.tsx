import { Card, Table, type TableProps, type TableTdProps, type TableTrProps, Text, UnstyledButton } from '@mantine/core';
import { IconChevronDown, IconChevronUp, IconSelector } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import type { Sort } from '../lib/sort';
import { useNavigate } from 'react-router';

/** A table that scrolls sideways on screens narrower than `minWidth`, instead of being cut off. */
export function ScrollTable({ minWidth, mt, ...props }: TableProps & { minWidth: number }) {
  return (
    <Table.ScrollContainer minWidth={minWidth} mt={mt}>
      <Table {...props} />
    </Table.ScrollContainer>
  );
}

/** A full-width scrolling table in a card; when `empty` is given, that message shows under the header. */
export function TableCard({ minWidth, empty, highlightOnHover, children }: {
  minWidth: number;
  empty?: ReactNode;
  highlightOnHover?: boolean;
  children: ReactNode;
}) {
  return (
    <Card withBorder p={0}>
      <ScrollTable minWidth={minWidth} highlightOnHover={highlightOnHover}>
        {children}
      </ScrollTable>
      {empty && (
        <Text c="dimmed" ta="center" py="lg">
          {empty}
        </Text>
      )}
    </Card>
  );
}

/**
 * A cell for free text, such as a job, a part name or a complaint. Unlike other
 * cells it wraps, between words only, and is wide enough that most text fits on two lines.
 */
export function TextCell(props: TableTdProps) {
  return <Table.Td miw={220} style={{ whiteSpace: 'normal' }} {...props} />;
}

/** A table row that opens `to` when clicked. */
export function LinkRow({ to, ...props }: TableTrProps & { to: string }) {
  const navigate = useNavigate();
  return <Table.Tr style={{ cursor: 'pointer' }} onClick={() => navigate(to)} {...props} />;
}

/**
 * A column header that sorts the table by `column` when clicked. The arrow shows
 * the direction; unsorted columns show a faint up-down mark.
 */
export function SortTh<K extends string>({ column, sort, onSort, ta, children }: {
  column: K;
  sort: Sort<K> | null;
  onSort: (column: K) => void;
  ta?: 'right';
  children: ReactNode;
}) {
  const dir = sort?.key === column ? sort.dir : undefined;
  const Icon = !dir ? IconSelector : dir === 'asc' ? IconChevronUp : IconChevronDown;
  return (
    <Table.Th ta={ta} aria-sort={dir ? (dir === 'asc' ? 'ascending' : 'descending') : undefined}>
      <UnstyledButton className="carm-sort" data-align={ta} onClick={() => onSort(column)}>
        {children}
        <Icon size={14} opacity={dir ? 1 : 0.4} aria-hidden />
      </UnstyledButton>
    </Table.Th>
  );
}
