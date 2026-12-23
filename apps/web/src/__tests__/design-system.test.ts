import { describe, expect, it } from 'vitest';
import tokens from '../styles/design-system.css?raw';
import workspace from '../styles/workspace.css?raw';

const components = import.meta.glob<string>('../{components,contexts,pages}/**/*.tsx', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const sources = { ...components, 'workspace.css': workspace };

describe('Web design tokens', () => {
  it('keeps color literals and workspace radii in the design system', () => {
    expect(Object.keys(components).length).toBeGreaterThan(0);
    const color = /#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})\b|\b(?:rgba?|hsla?|oklch)\(/i;
    for (const [file, source] of Object.entries(sources)) {
      expect(source.match(color)?.[0], file).toBeUndefined();
    }
    expect(workspace).not.toMatch(/border[\w-]*radius:[^;]*\d+(?:px|rem|%)/);
  });

  it('defines the custom properties used by the UI', () => {
    const css = tokens + workspace;
    const definitions = new Set(Array.from(css.matchAll(/(--[\w-]+)\s*:/g), (m) => m[1]));
    for (const [file, source] of Object.entries({ ...sources, 'design-system.css': tokens })) {
      for (const [, name] of source.matchAll(/var\((--[\w-]+)/g)) {
        if (!name.startsWith('--radix-')) expect(definitions, file).toContain(name);
      }
    }
  });
});
