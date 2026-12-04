import { describe, expect, it } from 'vitest';
import { plateText } from './plate';

describe('plateText', () => {
  it('spaces the letter and digit groups', () => {
    expect(plateText('CA4640PP')).toBe('CA 4640 PP');
    expect(plateText('В4567КМ')).toBe('В 4567 КМ');
  });
  it('keeps spacing that was already typed, without doubling it', () => {
    expect(plateText(' СА  1234 ВХ ')).toBe('СА 1234 ВХ');
  });
  it('leaves plates with no letter-digit change alone', () => {
    expect(plateText('ABCDEF')).toBe('ABCDEF');
  });
});
