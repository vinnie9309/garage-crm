import { useDebouncedValue } from '@mantine/hooks';
import { useState } from 'react';

/** What's typed in a search box, and the trimmed text to search for once typing pauses. */
export function useSearch() {
  const [search, setSearch] = useState('');
  const [q] = useDebouncedValue(search.trim(), 250);
  return { search, setSearch, q };
}
