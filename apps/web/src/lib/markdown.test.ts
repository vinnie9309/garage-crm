import { describe, expect, it } from 'vitest';
import { parseMarkdown } from './markdown';

describe('parseMarkdown', () => {
  it('reads headings, lists and paragraphs separated by blank lines', () => {
    const md = '# Title\n\nFirst line\nwraps on.\n\n## 1. Section\n\n- one;\n- two.\n';
    expect(parseMarkdown(md)).toEqual([
      { kind: 'h1', text: 'Title' },
      { kind: 'p', text: 'First line wraps on.' },
      { kind: 'h2', text: '1. Section' },
      { kind: 'ul', items: ['one;', 'two.'] },
    ]);
  });
  it('ignores extra blank lines and surrounding spaces', () => {
    expect(parseMarkdown('\n\n  ### Small  \n\n\n  text  \n\n')).toEqual([
      { kind: 'h3', text: 'Small' },
      { kind: 'p', text: 'text' },
    ]);
  });
});
