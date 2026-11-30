/**
 * Derives a concise, readable idea title (<= 160 chars) from raw capture text.
 * Uses the first non-empty line and truncates at a word boundary when needed.
 */
export function deriveIdeaTitle(originalText: string): string {
  const firstLine =
    originalText
      .split(/\r?\n/)
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .find(Boolean) ?? '';
  if (firstLine.length <= 160) {
    return firstLine;
  }
  const sliced = firstLine.slice(0, 159).replace(/[\uD800-\uDBFF]$/, '');
  const lastSpace = sliced.lastIndexOf(' ');
  const trimmed = lastSpace >= 40 ? sliced.slice(0, lastSpace) : sliced;
  return `${trimmed.trimEnd()}…`;
}
