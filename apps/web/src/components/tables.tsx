import { Card, Table, type TableProps, type TableTdProps, type TableTrProps, Text } from '@mantine/core';
import type { ReactNode } from 'react';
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
