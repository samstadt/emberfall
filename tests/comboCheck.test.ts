import { expect, it } from 'vitest';
import { runCombo } from '../scripts/combo-harness';
import { data } from './combatKit';

/** The quick version of `npm run combo-check`: 200 random 5-item combinations, 10 s of firing each. */
it('200 random 5-item combinations fire for 10 s without errors', () => {
  const failures: string[] = [];
  for (let i = 0; i < 200; i++) {
    const r = runCombo(data, i);
    if (r.error)
      failures.push(`#${i} ${r.items.join(', ')}${r.weapon ? ` (weapon ${r.weapon})` : ''}: ${r.error}`);
  }
  expect(failures).toEqual([]);
});
