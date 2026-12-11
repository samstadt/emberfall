/**
 * Player health (PROMPT.md §9). Amounts are in half hearts.
 *
 * Hearts sit in one row in display order: wax containers first, then ember and soot in the order gained,
 * then cracked hearts. Damage takes the last filled heart first, so ember and soot go before wax. Healing
 * only fills wax containers. A gilded rim sits on a filled heart and bursts into gears when that heart is lost.
 */
export type HeartKind = 'wax' | 'ember' | 'soot' | 'cracked';

export interface Heart {
  kind: HeartKind;
  /** 0–2. Wax containers can be empty; ember and soot leave the row when they reach 0; cracked is always 0. */
  halves: number;
  gilded: boolean;
}

/** Something that happened while taking damage, for the World to act on. */
export type HeartLoss = 'gilded' | 'soot';

export class Health {
  readonly hearts: Heart[] = [];
  /** Characters who can't have wax: wax containers become 2 ember hearts and wax pickups are ignored. */
  readonly noWax: boolean;
  /** What such a character gets instead of wax: ember (Spark, Ghostlight) or soot (Soot, who takes no ember either). */
  readonly only: 'ember' | 'soot' | null;

  constructor(
    readonly cap: number,
    start: { wax: number; ember: number; soot: number },
    only: 'ember' | 'soot' | boolean | null = null,
  ) {
    this.only = only === true ? 'ember' : only === false ? null : only;
    this.noWax = this.only !== null;
    for (let i = 0; i < start.wax; i++) this.addContainer(true);
    this.addEmber(start.ember * 2);
    this.addSoot(start.soot * 2);
  }

  get waxContainers(): number {
    return this.hearts.filter((h) => h.kind === 'wax').length;
  }

  get waxHalves(): number {
    return this.sum('wax');
  }

  get emberHalves(): number {
    return this.sum('ember');
  }

  get sootHalves(): number {
    return this.sum('soot');
  }

  /** Every half that can still be lost (cracked hearts hold nothing). */
  get totalHalves(): number {
    return this.hearts.reduce((a, h) => a + h.halves, 0);
  }

  get maxHalves(): number {
    return this.waxContainers * 2;
  }

  get isDead(): boolean {
    return this.totalHalves <= 0;
  }

  get isFull(): boolean {
    return this.hearts.length >= this.cap;
  }

  private sum(kind: HeartKind): number {
    return this.hearts.reduce((a, h) => a + (h.kind === kind ? h.halves : 0), 0);
  }

  /** Index where ember/soot go: after the last wax/ember/soot, before cracked hearts. */
  private extraIndex(): number {
    const i = this.hearts.findIndex((h) => h.kind === 'cracked');
    return i < 0 ? this.hearts.length : i;
  }

  /**
   * Removes up to `halves`, last filled heart first. Returns how many came off and what burst on the way
   * (a gilded rim, a soot heart).
   */
  damage(halves: number): { taken: number; losses: HeartLoss[] } {
    const losses: HeartLoss[] = [];
    let taken = 0;
    for (let n = 0; n < halves; n++) {
      let idx = -1;
      for (let i = this.hearts.length - 1; i >= 0; i--) {
        if (this.hearts[i]!.halves > 0) {
          idx = i;
          break;
        }
      }
      if (idx < 0) break;
      const h = this.hearts[idx]!;
      h.halves--;
      taken++;
      if (h.halves === 0) {
        if (h.gilded) {
          h.gilded = false;
          losses.push('gilded');
        }
        if (h.kind === 'soot') losses.push('soot');
        if (h.kind === 'ember' || h.kind === 'soot') this.hearts.splice(idx, 1);
      }
    }
    return { taken, losses };
  }

  /** Fills empty wax containers, left to right. Returns the halves actually healed. */
  heal(halves: number): number {
    if (this.noWax) return 0;
    let healed = 0;
    for (const h of this.hearts) {
      if (h.kind !== 'wax') continue;
      while (h.halves < 2 && healed < halves) {
        h.halves++;
        healed++;
      }
    }
    return healed;
  }

  get canHeal(): boolean {
    return !this.noWax && this.waxHalves < this.maxHalves;
  }

  /**
   * Adds a wax container (after the other wax). At the cap nothing happens and it returns false.
   * Zero-wax characters get 2 ember hearts instead.
   */
  addContainer(filled: boolean): boolean {
    if (this.only) return this.addExtra(this.only, 4) > 0;
    if (this.isFull) return false;
    let i = 0;
    while (i < this.hearts.length && this.hearts[i]!.kind === 'wax') i++;
    this.hearts.splice(i, 0, { kind: 'wax', halves: filled ? 2 : 0, gilded: false });
    return true;
  }

  /** Removes the last wax container (and what it held). Returns false if there is none. */
  removeContainer(): boolean {
    for (let i = this.hearts.length - 1; i >= 0; i--) {
      if (this.hearts[i]!.kind !== 'wax') continue;
      this.hearts.splice(i, 1);
      return true;
    }
    return false;
  }

  addEmber(halves: number): number {
    return this.addExtra(this.only === 'soot' ? 'soot' : 'ember', halves);
  }

  /**
   * Ember that must land (an extra life): if every heart slot is taken, the last empty heart (a burnt-out
   * container or a cracked heart) gives up its slot for it.
   */
  forceEmber(halves: number): number {
    if (this.isFull && !this.canAdd('ember')) {
      for (let i = this.hearts.length - 1; i >= 0; i--) {
        if (this.hearts[i]!.halves > 0) continue;
        this.hearts.splice(i, 1);
        break;
      }
    }
    return this.addEmber(halves);
  }

  addSoot(halves: number): number {
    return this.addExtra('soot', halves);
  }

  /** Ember and soot: top up a half heart of the same kind first, then add new hearts up to the cap. */
  private addExtra(kind: 'ember' | 'soot', halves: number): number {
    let added = 0;
    let left = halves;
    const last = this.hearts[this.extraIndex() - 1];
    if (left > 0 && last && last.kind === kind && last.halves === 1) {
      last.halves = 2;
      left--;
      added++;
    }
    while (left > 0 && !this.isFull) {
      const h = Math.min(2, left);
      this.hearts.splice(this.extraIndex(), 0, { kind, halves: h, gilded: false });
      left -= h;
      added += h;
    }
    return added;
  }

  /** Would an ember or soot pickup add anything? (Room for a new heart, or a half heart to top up.) */
  canAdd(kind: 'ember' | 'soot'): boolean {
    if (!this.isFull) return true;
    const last = this.hearts[this.extraIndex() - 1];
    return !!last && last.kind === kind && last.halves === 1;
  }

  get canGild(): boolean {
    return this.hearts.some((h) => h.halves > 0 && !h.gilded);
  }

  addCracked(): boolean {
    if (this.isFull) return false;
    this.hearts.push({ kind: 'cracked', halves: 0, gilded: false });
    return true;
  }

  /** Puts a gilded rim on the last filled heart that has none. Returns false if there's nowhere to put it. */
  gild(): boolean {
    for (let i = this.hearts.length - 1; i >= 0; i--) {
      const h = this.hearts[i]!;
      if (h.halves > 0 && !h.gilded) {
        h.gilded = true;
        return true;
      }
    }
    return false;
  }

  fill(): void {
    if (this.noWax) return;
    for (const h of this.hearts) if (h.kind === 'wax') h.halves = 2;
  }

  /** Takes `halves` from wax hearts only (Tallow Pact), last filled first. Returns false (and takes nothing) if short. */
  spendWax(halves: number): boolean {
    if (this.waxHalves < halves) return false;
    let left = halves;
    for (let i = this.hearts.length - 1; i >= 0 && left > 0; i--) {
      const h = this.hearts[i]!;
      if (h.kind !== 'wax') continue;
      const t = Math.min(h.halves, left);
      h.halves -= t;
      left -= t;
    }
    return true;
  }

  /** Takes `halves` from ember hearts only (an Alcove Bargain), last first; emptied ones leave the row. */
  spendEmber(halves: number): boolean {
    if (this.emberHalves < halves) return false;
    let left = halves;
    for (let i = this.hearts.length - 1; i >= 0 && left > 0; i--) {
      const h = this.hearts[i]!;
      if (h.kind !== 'ember') continue;
      const t = Math.min(h.halves, left);
      h.halves -= t;
      left -= t;
      if (h.halves === 0) this.hearts.splice(i, 1);
    }
    return true;
  }

  /** A copy of every heart (Pocket Sundial). */
  snapshot(): Heart[] {
    return this.hearts.map((h) => ({ ...h }));
  }
}
