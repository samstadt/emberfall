/**
 * The Daily Run (§24): the seed is the UTC date, so everyone gets the same tower on the same day, and the
 * character is picked from the date too. The first try each day counts; later tries are practice.
 */
import { Rng } from '../core/rng';

/** One Daily's first try, as the Daily table shows it. */
export interface DailyEntry {
  /** The UTC date (YYYY-MM-DD). */
  date: string;
  character: string;
  score: number;
  floor: number;
  won: boolean;
  seconds: number;
}

/** How many past Dailies the table keeps. */
export const DAILY_MAX = 60;

/** The UTC date of `now` as YYYY-MM-DD. */
export function utcDate(now: Date): string {
  return now.toISOString().slice(0, 10);
}

export function dailySeed(date: string): string {
  return `DAILY-${date}`;
}

/** The day's character, from every character there is (locked ones too: a Daily is a way to try one). */
export function dailyCharacter(date: string, characterIds: readonly string[]): string {
  if (!characterIds.length) throw new Error('No characters');
  return Rng.fromString(`daily|${date}`).pick(characterIds);
}

export interface DailyParts {
  floor: number;
  bosses: number;
  gears: number;
  /** Half hearts of damage taken. */
  damageHalves: number;
  seconds: number;
  won: boolean;
}

export interface DailyScoring {
  dailyPerFloor: number;
  dailyPerBoss: number;
  dailyPerGear: number;
  dailyPerHalfHeart: number;
  dailyTimeBonusPerSecond: number;
  dailyTimeBonusSeconds: number;
}

/**
 * §24: floors × 1,000 + bosses × 500 + gears × 10 + time bonus − damage × 50. The time bonus is for a won run
 * only (2 points a second under 30 minutes, in tuning), so dying early never pays. Never below 0.
 */
export function dailyScore(p: DailyParts, t: DailyScoring): number {
  const bonus = p.won
    ? Math.max(0, Math.floor(t.dailyTimeBonusSeconds - p.seconds)) * t.dailyTimeBonusPerSecond
    : 0;
  const score =
    p.floor * t.dailyPerFloor +
    p.bosses * t.dailyPerBoss +
    p.gears * t.dailyPerGear +
    bonus -
    p.damageHalves * t.dailyPerHalfHeart;
  return Math.max(0, Math.round(score));
}
