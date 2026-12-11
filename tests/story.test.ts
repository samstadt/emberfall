/** The story (§2): the intro, the goal on the first floor's card, and the intro shown again when rewritten. */
import { describe, expect, it } from 'vitest';
import { checkMeta, freshMeta } from '../src/meta/meta';
import { validateStory } from '../src/schema/validate';
import { STORY_ARTS } from '../src/schema/types';
import { World } from '../src/systems/world';
import { data } from './combatKit';

const story = data.story;

describe('the story (§2)', () => {
  it('the intro sets up the goal and every picture it names can be drawn', () => {
    expect(validateStory(story, STORY_ARTS)).toEqual([]);
    expect(story.intro.length).toBeGreaterThanOrEqual(4);
    const all = story.intro.map((p) => p.text).join(' ');
    expect(all).toMatch(/Great Lantern/);
    expect(all).toMatch(/Wick/);
    expect(story.intro.at(-1)!.text).toMatch(/Light it again/);
  });

  it('checks the goal line and the intro version', () => {
    const bad = { ...story, goal: 'x'.repeat(59), introVersion: 0 };
    const errors = validateStory(bad, STORY_ARTS).join('\n');
    expect(errors).toMatch(/goal/);
    expect(errors).toMatch(/introVersion/);
  });

  it("the first floor's card gives the goal; later floors and the tutorial get a whisper", () => {
    const w = new World({ seed: 'STORYGOAL', data });
    w.start();
    expect(w.floorInfo?.whisper).toBe(story.goal);
    w.debugFloor(2);
    expect(data.whispers).toContain(w.floorInfo?.whisper);
    const t = new World({ seed: 'STORYGOAL', data, tutorial: true });
    t.start();
    expect(t.floorInfo?.whisper).not.toBe(story.goal);
  });

  it('a save that saw the old intro is shown the rewritten one once', () => {
    expect(freshMeta().introSeen).toBe(0);
    const old = { ...freshMeta(), introSeen: true };
    expect(checkMeta(old).introSeen).toBe(1);
    expect(checkMeta(old).introSeen).toBeLessThan(story.introVersion);
    expect(checkMeta({ ...freshMeta(), introSeen: story.introVersion }).introSeen).toBe(story.introVersion);
  });
});
