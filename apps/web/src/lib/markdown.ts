export type Block = { kind: 'h1' | 'h2' | 'h3'; text: string } | { kind: 'p'; text: string } | { kind: 'ul'; items: string[] };

const HEADINGS = ['h1', 'h2', 'h3'] as const;

/**
 * The small Markdown subset the legal pages are written in: `#` headings,
 * `- ` lists and paragraphs, separated by blank lines. Kept as Markdown so the
 * documents stay easy for a lawyer to read and edit.
 */
export function parseMarkdown(md: string): Block[] {
  return md
    .split(/\n\s*\n/)
    .map((chunk) => chunk.split('\n').map((line) => line.trim()).filter(Boolean))
    .filter((lines) => lines.length > 0)
    .map(toBlock);
}

function toBlock(lines: string[]): Block {
  const heading = /^(#{1,3})\s+(.*)$/.exec(lines[0]);
  if (heading) return { kind: HEADINGS[heading[1].length - 1], text: heading[2] };
  if (lines.every((line) => line.startsWith('- '))) return { kind: 'ul', items: lines.map((line) => line.slice(2)) };
  return { kind: 'p', text: lines.join(' ') };
}
