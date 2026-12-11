/** Text helpers for the item preview band in the HUD (kept free of Phaser so tests can use them). */

/** Greedy word wrap at `max` characters. */
function wrapAt(words: string[], max: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    if (line && line.length + 1 + word.length > max) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Word-wraps an item description for the preview band: upper case, at most three lines, and as even as it can
 * be (so a last word doesn't sit alone on its own line).
 */
export function previewLines(text: string, max: number): string {
  const words = text.toUpperCase().split(/\s+/).filter(Boolean);
  let lines = wrapAt(words, max);
  const n = lines.length;
  const total = words.join(' ').length;
  for (let w = Math.ceil(total / n); w < max; w++) {
    const even = wrapAt(words, w);
    if (even.length <= n) {
      lines = even;
      break;
    }
  }
  if (lines.length > 3) {
    lines.length = 3;
    lines[2] = `${lines[2]!.slice(0, max - 3)}...`;
  }
  return lines.join('\n');
}
