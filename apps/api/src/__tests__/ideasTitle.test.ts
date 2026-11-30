import { deriveIdeaTitle } from '@goal-tracker/shared';

describe('deriveIdeaTitle', () => {
  it('uses the first non-empty line and collapses extra whitespace', () => {
    const text =
      '\n\n  Idea   Tracker pilot  \n\nUse the Idea Tracker itself as the first trial. Take this idea through the full lifecycle.';
    expect(deriveIdeaTitle(text)).toBe('Idea Tracker pilot');
  });

  it('truncates long single-line ideas at a word boundary within 160 characters', () => {
    const text =
      'Build a reliable cross-session capture flow that keeps ideas separate from daily task lists until they are intentionally reviewed and committed into active planning';
    const title = deriveIdeaTitle(text);
    expect(title.length).toBeLessThanOrEqual(160);
    expect(title.endsWith('…')).toBe(true);
    expect(title).not.toMatch(/\s…$/);
    expect(text.startsWith(title.slice(0, -1))).toBe(true);
  });

  it('hard-truncates a single unbroken token longer than 160 characters', () => {
    const token = 'a'.repeat(200);
    const title = deriveIdeaTitle(token);
    expect(title.length).toBe(160);
    expect(title.endsWith('…')).toBe(true);
  });
});
