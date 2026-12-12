/** HUD overlay. Reads world state and listens to events; never changes the simulation. */
import Phaser from 'phaser';
import { PALETTE } from '../art/palette';
import { BASE_HEIGHT, BASE_WIDTH } from '../config';
import { SERVICES_KEY, type Services } from '../services';
import type { FloorRoom } from '../systems/floorGen';
import { linkKey } from '../systems/floorGen';
import { STAT_NAMES, type StatName } from '../systems/stats';
import type { World } from '../systems/world';
import { FONT_KEY } from '../ui/pixelFont';
import { alcoveChance } from '../systems/alcoves';
import { ImagePool } from '../ui/imagePool';
import { previewLines } from '../ui/preview';
import type { RunScene } from './Run';
import { OWNER_PLAYER } from '../entities/projectile';
import type { Pedestal } from '../entities/pickup';

const HEARTS_PER_ROW = 6;
/** The Pair's second row of hearts starts here. */
const TWIN_HEARTS_X = 70;
/** Minimap: a 5 × 5 cell window centred on the current room, top right. */
const MINI_CELLS = 5;
const MINI_W = 8;
const MINI_H = 6;
const MINI_X = BASE_WIDTH - 4 - MINI_CELLS * (MINI_W + 1);
const MINI_Y = 3;
/** Full map (hold Tab). */
const BIG_W = 12;
const BIG_H = 8;
const BOSS_BAR_W = 120;

/** 'revealed': shown only because of the debug `reveal` command. */
type MapLook = 'current' | 'visited' | 'known' | 'revealed';

/** Resources stack down the left wall under the hearts; stats sit below the west door. */
/** Active item slot: left of the minimap, with its charge bar to the right of the card. */
const ACT_X = MINI_X - 26;
const ACT_Y = 3;
const RES_X = 3;
const RES_Y = 22;
const RES_H = 10;
const SLOT_X = BASE_WIDTH - 36;
const SLOT_Y = BASE_HEIGHT - 16;
const STAT_X = 2;
const STAT_Y = 104;
const STAT_LABEL: Record<StatName, string> = {
  speed: 'SPD',
  fireRate: 'FIR',
  damage: 'DMG',
  range: 'RNG',
  shotSpeed: 'SHT',
  luck: 'LCK',
};

interface Popup {
  text: Phaser.GameObjects.BitmapText;
  steps: number;
}

/**
 * Characters per line in the item banner and the preview: narrow enough to stay clear of the counters on the left
 * and the minimap on the right.
 */
const BANNER_CHARS = 40;

/** Splits a long line in two at the space nearest its middle (lore notes, fortunes). */
export function wrapLine(text: string, max: number): string {
  if (text.length <= max) return text;
  const mid = text.length >> 1;
  let best = -1;
  for (let i = 0; i < text.length; i++)
    if (text[i] === ' ' && (best < 0 || Math.abs(i - mid) < Math.abs(best - mid))) best = i;
  return best < 0 ? text : `${text.slice(0, best)}\n${text.slice(best + 1)}`;
}

export class HudScene extends Phaser.Scene {
  private run!: RunScene;
  private services!: Services;
  private hearts: Phaser.GameObjects.Image[] = [];
  /** The Pair: the second flame's hearts, right of the first's (empty for everyone else). */
  private twinHearts: Phaser.GameObjects.Image[] = [];
  private rims: Phaser.GameObjects.Image[] = [];
  private crackSteps: number[] = [];
  /** Each slot's halves last frame, to crack the one that just lost some. */
  private lastHalves: number[] = [];
  private resIcons: Phaser.GameObjects.Image[] = [];
  private resTexts: Phaser.GameObjects.BitmapText[] = [];
  private statTexts: Phaser.GameObjects.BitmapText[] = [];
  private alcoveIcon!: Phaser.GameObjects.Image;
  private alcoveText!: Phaser.GameObjects.BitmapText;
  private omenIcon!: Phaser.GameObjects.Image;
  private omenText!: Phaser.GameObjects.BitmapText;
  private statArrows!: Phaser.GameObjects.Graphics;
  /** Per stat: +1 went up, -1 went down, and how long the arrow stays. */
  private statDir: number[] = [];
  private statSteps: number[] = [];
  private itemBand!: Phaser.GameObjects.Rectangle;
  private itemName!: Phaser.GameObjects.BitmapText;
  private itemTag!: Phaser.GameObjects.BitmapText;
  /** What the item Wick stands next to is, before he takes or buys it. */
  private previewBand!: Phaser.GameObjects.Rectangle;
  private previewName!: Phaser.GameObjects.BitmapText;
  private previewText!: Phaser.GameObjects.BitmapText;
  /** 0..1: the stat panel dims while something is under it. */
  private statFade = 1;
  private itemSteps = 0;
  private popups: Popup[] = [];
  private soot!: Phaser.GameObjects.Rectangle;
  private sootSteps = 0;
  private sootTotal = 1;
  private hint!: Phaser.GameObjects.BitmapText;
  private banner!: Phaser.GameObjects.BitmapText;
  private godText!: Phaser.GameObjects.BitmapText;
  private restartBar!: Phaser.GameObjects.Rectangle;
  private restartLabel!: Phaser.GameObjects.BitmapText;
  private mini!: Phaser.GameObjects.Graphics;
  private miniIcons!: ImagePool;
  private bigDim!: Phaser.GameObjects.Rectangle;
  private big!: Phaser.GameObjects.Graphics;
  private bigIcons!: ImagePool;
  private bigTitle!: Phaser.GameObjects.BitmapText;
  private cardBand!: Phaser.GameObjects.Rectangle;
  private cardTitle!: Phaser.GameObjects.BitmapText;
  private cardSub!: Phaser.GameObjects.BitmapText;
  private bossName!: Phaser.GameObjects.BitmapText;
  private bossBar!: Phaser.GameObjects.Graphics;
  /** Cards count simulation steps, so they match the world's freeze, pause with it and follow `speed`. */
  private cardSteps = 0;
  private cardTotal = 0;
  private lastStep = 0;
  /** The banner counts simulation steps too. */
  private bannerSteps = 0;
  private lastHint = '';
  private icons = new Map<string, string>();
  private activeIcon!: Phaser.GameObjects.Image;
  private activeBar!: Phaser.GameObjects.Graphics;
  private activeKey!: Phaser.GameObjects.BitmapText;
  private activeFlash = 0;
  private slotIcons: Phaser.GameObjects.Image[] = [];
  private slotKey!: Phaser.GameObjects.BitmapText;

  constructor() {
    super('Hud');
  }

  create(data: { run: RunScene }): void {
    this.run = data.run;
    this.services = this.registry.get(SERVICES_KEY) as Services;
    this.hearts = [];
    this.twinHearts = [];
    this.rims = [];
    this.crackSteps = [];
    this.lastHalves = [];
    this.resIcons = [];
    this.resTexts = [];
    this.statTexts = [];
    this.popups = [];
    this.itemSteps = this.sootSteps = 0;
    const w = this.run.world;
    this.icons = new Map(this.services.data.roomTypes.filter((t) => t.mapIcon).map((t) => [t.id, t.mapIcon]));
    for (let i = 0; i < w.player.health.cap; i++) {
      const x = 4 + (i % HEARTS_PER_ROW) * 10;
      const y = 3 + Math.floor(i / HEARTS_PER_ROW) * 8;
      this.hearts.push(this.add.image(x, y, 'heart_wax_full').setOrigin(0));
      this.rims.push(this.add.image(x, y, 'heart_gilded_rim').setOrigin(0).setVisible(false));
      this.crackSteps.push(0);
      this.lastHalves.push(0);
    }
    if (w.twin)
      for (let i = 0; i < w.twin.health.cap; i++)
        this.twinHearts.push(
          this.add
            .image(
              TWIN_HEARTS_X + (i % HEARTS_PER_ROW) * 10,
              3 + Math.floor(i / HEARTS_PER_ROW) * 8,
              'heart_wax_full',
            )
            .setOrigin(0),
        );
    ['res_gear', 'res_flare', 'res_key'].forEach((tex, i) => {
      const y = RES_Y + i * RES_H;
      this.resIcons.push(this.add.image(RES_X + 6, y + 3, tex).setOrigin(0.5));
      this.resTexts.push(this.add.bitmapText(RES_X + 13, y + 1, FONT_KEY, '0').setTint(PALETTE.wax));
    });
    STAT_NAMES.forEach((_, i) => {
      this.statTexts.push(
        this.add
          .bitmapText(STAT_X, STAT_Y + i * 8, FONT_KEY, '')
          .setTint(PALETTE.stoneLight)
          .setAlpha(0.85),
      );
    });
    // The Alcove chance (§16), under the stats with a small lantern.
    const ay = STAT_Y + STAT_NAMES.length * 8 + 2;
    this.alcoveIcon = this.add.image(STAT_X + 2, ay + 3, 'alcove_lantern').setAlpha(0.85);
    this.alcoveText = this.add
      .bitmapText(STAT_X + 7, ay, FONT_KEY, '')
      .setTint(PALETTE.violet)
      .setAlpha(0.85);
    // The floor's omen (§17), under the minimap.
    const oy = MINI_Y + MINI_CELLS * (MINI_H + 1) + 5;
    this.omenIcon = this.add.image(MINI_X + 3, oy + 3, 'omen_gloom').setVisible(false);
    this.omenText = this.add.bitmapText(MINI_X + 9, oy, FONT_KEY, '').setTint(PALETTE.stoneLight);
    this.statDir = STAT_NAMES.map(() => 0);
    this.statSteps = STAT_NAMES.map(() => 0);
    this.statArrows = this.add.graphics();
    this.godText = this.add
      .bitmapText(TWIN_HEARTS_X + 64, 3, FONT_KEY, 'GOD')
      .setTint(PALETTE.flareRed)
      .setVisible(false);
    // The bands sit under the rest of the HUD, so the counters and minimap stay readable on top of them.
    this.itemBand = this.add
      .rectangle(0, 24, BASE_WIDTH, 28, PALETTE.void, 0.75)
      .setOrigin(0)
      .setAlpha(0)
      .setDepth(-0.5);
    this.itemName = this.add
      .bitmapText(BASE_WIDTH / 2, 32, FONT_KEY, '')
      .setOrigin(0.5)
      .setScale(2)
      .setTint(PALETTE.amber)
      .setAlpha(0);
    this.itemTag = this.add
      .bitmapText(BASE_WIDTH / 2, 45, FONT_KEY, '')
      .setOrigin(0.5)
      .setTint(PALETTE.wax)
      .setAlpha(0);
    this.previewBand = this.add
      .rectangle(0, 24, BASE_WIDTH, 10, PALETTE.void, 0.8)
      .setOrigin(0)
      .setVisible(false)
      .setDepth(-0.5);
    this.previewName = this.add
      .bitmapText(BASE_WIDTH / 2, 27, FONT_KEY, '')
      .setOrigin(0.5, 0)
      .setTint(PALETTE.amber)
      .setVisible(false);
    this.previewText = this.add
      .bitmapText(BASE_WIDTH / 2, 36, FONT_KEY, '')
      .setOrigin(0.5, 0)
      .setCenterAlign()
      .setTint(PALETTE.wax)
      .setVisible(false);
    this.soot = this.add
      .rectangle(0, 0, BASE_WIDTH, BASE_HEIGHT, PALETTE.void, 1)
      .setOrigin(0)
      .setAlpha(0)
      .setDepth(-1);
    this.hint = this.add
      .bitmapText(BASE_WIDTH / 2, BASE_HEIGHT - 10, FONT_KEY, '')
      .setOrigin(0.5, 0)
      .setTint(PALETTE.stoneLight);
    this.banner = this.add
      .bitmapText(BASE_WIDTH / 2, 30, FONT_KEY, '')
      .setOrigin(0.5)
      .setScale(2)
      .setTint(PALETTE.amber)
      .setAlpha(0);
    this.restartBar = this.add.rectangle(4, 13, 0, 2, PALETTE.amber).setOrigin(0).setVisible(false);
    this.restartLabel = this.add
      .bitmapText(4, 16, FONT_KEY, 'RESTARTING')
      .setTint(PALETTE.amber)
      .setVisible(false);

    this.activeIcon = this.add.image(ACT_X + 7, ACT_Y + 7, 'pixel').setVisible(false);
    this.activeBar = this.add.graphics();
    this.activeKey = this.add
      .bitmapText(ACT_X + 7, ACT_Y + 16, FONT_KEY, '')
      .setOrigin(0.5, 0)
      .setTint(PALETTE.stoneLight);
    this.activeFlash = 0;
    // Bottom right: the consumable slot, then the charm slot (§25).
    this.slotIcons = [SLOT_X, SLOT_X + 17].map((x) =>
      this.add.image(x + 7, SLOT_Y + 6, 'pixel').setVisible(false),
    );
    this.slotKey = this.add
      .bitmapText(SLOT_X + 7, SLOT_Y - 7, FONT_KEY, '')
      .setOrigin(0.5, 0)
      .setTint(PALETTE.stoneLight);

    this.mini = this.add.graphics();
    this.miniIcons = new ImagePool(this, 'icon_skull', 1);

    this.bossName = this.add
      .bitmapText(BASE_WIDTH / 2, BASE_HEIGHT - 15, FONT_KEY, '')
      .setOrigin(0.5, 0)
      .setTint(PALETTE.wax)
      .setVisible(false);
    this.bossBar = this.add.graphics();

    this.cardBand = this.add.rectangle(0, 58, BASE_WIDTH, 50, PALETTE.void, 0.85).setOrigin(0).setDepth(5);
    this.cardTitle = this.add
      .bitmapText(BASE_WIDTH / 2, 72, FONT_KEY, '')
      .setOrigin(0.5)
      .setScale(2)
      .setTint(PALETTE.amber)
      .setDepth(5);
    this.cardSub = this.add
      .bitmapText(BASE_WIDTH / 2, 92, FONT_KEY, '')
      .setOrigin(0.5)
      .setTint(PALETTE.wax)
      .setDepth(5);

    this.bigDim = this.add
      .rectangle(0, 0, BASE_WIDTH, BASE_HEIGHT, PALETTE.void, 0.7)
      .setOrigin(0)
      .setDepth(10);
    this.big = this.add.graphics().setDepth(10);
    this.bigIcons = new ImagePool(this, 'icon_skull', 11);
    this.bigTitle = this.add
      .bitmapText(BASE_WIDTH / 2, 20, FONT_KEY, '')
      .setOrigin(0.5)
      .setTint(PALETTE.amber)
      .setDepth(10);
    this.setCard(0);
    this.cardSteps = 0;
    this.lastStep = w.step;
    this.bannerSteps = 0;
    this.lastHint = '';

    // The run's first floor card was sent before this scene started: show it now.
    if (w.floorInfo && w.runSteps === 0)
      this.showCard(
        w.floorInfo.name.toUpperCase(),
        w.floorInfo.whisper.toUpperCase(),
        this.services.data.tuning.rooms.floorCardSteps,
      );

    const bus = w.bus;
    bus.on('itemGained', (e) => {
      this.itemName.setText(e.name.toUpperCase());
      this.itemTag.setText(wrapLine(e.tagline.toUpperCase(), BANNER_CHARS));
      this.itemSteps = this.services.data.tuning.hud.itemBannerSteps;
    });
    bus.on('statsChanged', (e) => {
      STAT_NAMES.forEach((n, i) => {
        const d = (e.after[n] ?? 0) - (e.before[n] ?? 0);
        if (Math.abs(d) < 1e-6) return;
        this.statDir[i] = Math.sign(d);
        this.statSteps[i] = this.services.data.tuning.hud.statArrowSteps;
      });
    });
    bus.on('transformed', (e) => {
      this.itemName.setText(e.name.toUpperCase());
      this.itemTag.setText(wrapLine(e.tagline.toUpperCase(), BANNER_CHARS));
      this.itemSteps = this.services.data.tuning.transformations.bannerSteps;
    });
    bus.on('activeFailed', (e) => {
      const p = w.player;
      this.popup(e.reason.toUpperCase(), p.x, p.y, PALETTE.stoneLight);
    });
    const banner = (name: string, line: string): void => {
      this.itemName.setText(name.toUpperCase());
      this.itemTag.setText(wrapLine(line.toUpperCase(), BANNER_CHARS));
      this.itemSteps = this.services.data.tuning.hud.itemBannerSteps;
    };
    bus.on('consumableGained', (e) => banner(e.name, e.description));
    bus.on('consumableUsed', (e) => banner(e.name, e.description));
    bus.on('consumableFailed', (e) => {
      const p = w.player;
      this.popup(e.reason.toUpperCase(), p.x, p.y, PALETTE.stoneLight);
    });
    bus.on('sealBroke', (e) => this.popup('SEALED', e.x, e.y, PALETTE.wax));
    const npcName = (id: string): string => this.services.data.npcs.get(id)?.name ?? '';
    bus.on('npcRefused', (e) =>
      this.popup(
        e.id === 'altar'
          ? 'NOT ENOUGH'
          : this.services.data.npcs.get(e.id)?.cost.gears
            ? 'NO GEARS'
            : 'NOT ENOUGH',
        e.x,
        e.y,
        PALETTE.flareRed,
      ),
    );
    bus.on('npcUsed', (e) => {
      if (!e.paid && this.services.data.npcs.get(e.id)?.kind === 'beggar')
        this.popup('...', e.x, e.y, PALETTE.stoneLight);
    });
    bus.on('npcLeft', (e) => banner(npcName(e.id), 'Took its leave.'));
    bus.on('npcKilled', (e) => this.popup('ALCOVE -10%', e.x, e.y, PALETTE.flareRed));
    bus.on('fortune', (e) => banner('Fortune', e.text));
    bus.on('loreFound', (e) => banner(`Lore note ${e.count}`, e.text));
    bus.on('cupsResult', (e) =>
      this.popup(e.won ? 'FOUND IT' : 'EMPTY', e.x, e.y, e.won ? PALETTE.yellow : PALETTE.stoneLight),
    );
    bus.on('challengeWave', (e) => banner('Challenge', `Wave ${e.wave} of ${e.of}`));
    bus.on('doorBarred', () => {
      const p = w.player;
      this.popup('FULL HEALTH ONLY', p.x, p.y, PALETTE.flareRed);
    });
    bus.on('keySaved', (e) => this.popup('KEY KEPT', e.x, e.y, PALETTE.brass));
    bus.on('activeCharged', (e) => {
      if (e.full) this.activeFlash = 20;
    });
    bus.on('activeUsed', () => (this.activeFlash = 10));
    bus.on('heartsFull', (e) => this.popup('FULL', e.x, e.y, PALETTE.wax));
    bus.on('doorLocked', (e) => this.popup('NEED KEY', e.x, e.y, PALETTE.brass));
    bus.on('chestLocked', (e) =>
      this.popup(e.needs === 'key' ? 'NEED KEY' : 'NEED FLARES', e.x, e.y, PALETTE.brass),
    );
    bus.on('cantAfford', (e) => this.popup('NOT ENOUGH', e.x, e.y, PALETTE.flareRed));
    bus.on('sootBurst', (e) => {
      this.sootSteps = this.sootTotal = Math.max(1, e.steps);
    });
    bus.on('floorStarted', (e) => {
      // An omen takes the whisper's place on the floor card.
      const omen = this.run.world.omen;
      this.showCard(
        e.name.toUpperCase(),
        (omen ? `${omen.name}. ${omen.description}` : e.whisper).toUpperCase(),
        this.services.data.tuning.rooms.floorCardSteps,
      );
    });
    bus.on('alcoveRolled', (e) => {
      if (e.opened) this.showBanner('AN ALCOVE OPENS');
    });
    bus.on('bargainRefused', (e) => this.popup('NOT ENOUGH HEALTH', e.x, e.y, PALETTE.flareRed));
    bus.on('revived', (e) => banner(e.name, 'Not out yet.'));
    bus.on('omenRedirect', () => {
      const p = w.player;
      this.popup('THE DOOR WANDERED', p.x, p.y, PALETTE.brass);
    });
    bus.on('bossIntro', (e) => this.showCard(e.name.toUpperCase(), e.line.toUpperCase(), e.steps));
    bus.on('roomCleared', (e) => {
      if (e.type === 'boss' && e.first) this.showBanner('SILENCED');
    });
  }

  private showCard(title: string, sub: string, steps: number): void {
    this.cardTitle.setText(title);
    this.cardSub.setText(sub);
    this.cardTotal = this.cardSteps = steps;
  }

  private setCard(alpha: number): void {
    this.cardBand.setAlpha(alpha * 0.85);
    this.cardTitle.setAlpha(alpha);
    this.cardSub.setAlpha(alpha);
  }

  /** A word that floats up from a spot in the room (the HUD camera lines up with the room's). */
  private popup(text: string, x: number, y: number, tint: number): void {
    const half = (text.length * 4 - 1) / 2;
    const px = Math.round(Math.max(half + 2, Math.min(BASE_WIDTH - half - 2, x)));
    const t = this.add
      .bitmapText(px, Math.round(Math.max(20, y - 14)), FONT_KEY, text)
      .setOrigin(0.5)
      .setTint(tint)
      .setDepth(4);
    this.popups.push({ text: t, steps: this.services.data.tuning.hud.popupSteps });
    while (this.popups.length > 4) this.popups.shift()!.text.destroy();
  }

  /** The active item card and its charge bar: segments for room charges, a smooth fill for timed ones. */
  private drawActive(stepped: number): void {
    const w = this.run.world;
    const slot = w.inventory.active;
    const g = this.activeBar;
    g.clear();
    this.activeIcon.setVisible(!!slot);
    this.activeKey.setVisible(!!slot);
    if (!slot) return;
    this.activeFlash = Math.max(0, this.activeFlash - stepped);
    this.activeIcon.setTexture(`item_${slot.item.id}`);
    const a = slot.item.active!;
    const cap = a.charge === 'timed' ? Math.round(a.max * w.hz) : a.max;
    const ready = a.charge === 'none' || slot.charge >= cap;
    this.activeIcon.setAlpha(ready ? 1 : 0.55);
    if (this.activeFlash > 0 && Math.floor(this.activeFlash / 3) % 2 === 0)
      this.activeIcon.setTintFill(PALETTE.white);
    else this.activeIcon.clearTint();
    this.activeKey.setText(this.services.input.lastDevice === 'gamepad' ? 'RT' : 'SPACE');
    if (a.charge === 'none') return;
    const bx = ACT_X + 16;
    const by = ACT_Y;
    const bh = 14;
    g.fillStyle(PALETTE.outline, 1);
    g.fillRect(bx, by, 5, bh + 2);
    g.fillStyle(PALETTE.stoneDark, 1);
    g.fillRect(bx + 1, by + 1, 3, bh);
    const fill = ready ? PALETTE.yellow : PALETTE.amber;
    if (a.charge === 'timed' || a.charge === 'single') {
      const h = Math.round((Math.min(cap, slot.charge) / Math.max(1, cap)) * bh);
      g.fillStyle(fill, 1);
      g.fillRect(bx + 1, by + 1 + bh - h, 3, h);
      return;
    }
    // Room charges: one segment each (gaps between when they fit).
    const seg = bh / cap;
    for (let i = 0; i < cap; i++) {
      const y0 = by + 1 + bh - Math.round((i + 1) * seg);
      const y1 = by + 1 + bh - Math.round(i * seg);
      const gap = seg >= 3 ? 1 : 0;
      g.fillStyle(i < slot.charge ? fill : PALETTE.stoneDark, 1);
      g.fillRect(bx + 1, y0 + gap, 3, Math.max(1, y1 - y0 - gap));
    }
  }

  /** The consumable and charm slots. A tincture shows its bottle colour, named or not. */
  private drawSlots(w: World): void {
    const inv = w.inventory;
    const held = inv.consumables[0];
    const charm = inv.charms[0];
    const [ci, hi] = this.slotIcons as [Phaser.GameObjects.Image, Phaser.GameObjects.Image];
    ci.setVisible(!!held);
    if (held)
      ci.setTexture(
        held.kind === 'tincture'
          ? `bottle_${w.tinctures.color.get(held.id) ?? 'amber'}`
          : `pickup_card_${held.id}`,
      );
    hi.setVisible(!!charm);
    if (charm) hi.setTexture(`pickup_charm_${charm.id}`);
    const key = held ? (this.services.input.lastDevice === 'gamepad' ? 'RB' : 'Q') : '';
    if (this.slotKey.text !== key) this.slotKey.setText(key);
  }

  private showBanner(text: string): void {
    this.banner.setText(text);
    this.bannerSteps = this.services.data.tuning.feel.bannerSteps;
  }

  override update(time: number): void {
    const w = this.run.world;
    const stepped = w.step - this.lastStep;
    this.lastStep = w.step;
    const hearts = w.player.health.hearts;
    // Veiled Wax (§17): every heart shows as "?".
    const veiled = w.omen?.id === 'veiled_wax';
    for (let i = 0; i < this.hearts.length; i++) {
      const img = this.hearts[i]!;
      const h = hearts[i];
      const rim = this.rims[i]!;
      if (!h) {
        // An ember or soot heart that just ran out leaves the row: let it crack in place first.
        if ((this.lastHalves[i] ?? 0) > 0) this.crackSteps[i] = 24;
        this.lastHalves[i] = 0;
        rim.setVisible(false);
        const left = this.crackSteps[i] ?? 0;
        if (left > 0) {
          this.crackSteps[i] = left - 1;
          img.setVisible(true).setX(4 + (i % HEARTS_PER_ROW) * 10 + (left % 4 < 2 ? 1 : -1));
          img.setTintFill(left % 6 < 3 ? PALETTE.hurtRed : PALETTE.white).setAlpha(left / 24);
        } else {
          img.setVisible(false).setAlpha(1);
        }
        continue;
      }
      if (h.halves < (this.lastHalves[i] ?? 0)) this.crackSteps[i] = 24;
      this.lastHalves[i] = h.halves;
      img
        .setVisible(true)
        .setAlpha(1)
        .setTexture(
          veiled
            ? 'heart_veiled'
            : h.kind === 'cracked'
              ? 'heart_cracked'
              : h.halves >= 2
                ? `heart_${h.kind}_full`
                : h.halves === 1
                  ? `heart_${h.kind}_half`
                  : 'heart_wax_empty',
        );
      rim.setVisible(h.gilded);
      const crack = this.crackSteps[i] ?? 0;
      const baseX = 4 + (i % HEARTS_PER_ROW) * 10;
      if (crack > 0) {
        this.crackSteps[i] = crack - 1;
        img.setX(baseX + (crack % 4 < 2 ? 1 : -1));
        img.setTintFill(crack % 6 < 3 ? PALETTE.hurtRed : PALETTE.white);
      } else {
        img.setX(baseX).clearTint();
      }
    }
    if (w.twin) {
      const th = w.twin.health.hearts;
      for (let i = 0; i < this.twinHearts.length; i++) {
        const h = th[i];
        const img = this.twinHearts[i]!;
        img.setVisible(!!h);
        if (h) img.setTexture(veiled ? 'heart_veiled' : heartTexture(h));
      }
    }
    this.godText.setVisible(w.god);

    // The Alcove chance and the omen.
    const chance = alcoveChance(w);
    const showChance =
      this.services.settings.showAlcoveChance &&
      w.floor >= w.tuning.alcoves.fromFloor &&
      w.floor <= w.tuning.alcoves.toFloor &&
      !w.alcoveRolled;
    this.alcoveIcon.setVisible(showChance);
    this.alcoveText.setVisible(showChance);
    const pct = `${Math.round(chance * 100)}%`;
    if (showChance && this.alcoveText.text !== pct) this.alcoveText.setText(pct);
    const omen = w.omen;
    this.omenIcon.setVisible(!!omen);
    if (omen) {
      this.omenIcon.setTexture(`omen_${omen.id}`);
      const label = omen.name.toUpperCase();
      if (this.omenText.text !== label) this.omenText.setText(label);
      // Right-aligned under the minimap.
      this.omenText.setX(BASE_WIDTH - 3 - label.length * 4);
      this.omenIcon.setX(BASE_WIDTH - 3 - label.length * 4 - 6);
    } else if (this.omenText.text) this.omenText.setText('');

    // Gears, flares, keys (gold icons when a golden one makes them free).
    const inv = w.inventory;
    const res = [inv.gears, inv.flares, inv.keys];
    this.resIcons[1]!.setTexture(inv.goldenFlare ? 'res_flare_gold' : 'res_flare');
    this.resIcons[2]!.setTexture(inv.goldenKey ? 'res_key_gold' : 'res_key');
    res.forEach((n, i) => {
      const label = String(n).padStart(2, '0');
      if (this.resTexts[i]!.text !== label) this.resTexts[i]!.setText(label);
    });

    // Stats, with an arrow for a while after one changes.
    const g = this.statArrows;
    g.clear();
    const showStats = this.services.settings.showStats;
    this.statFade = this.fadeStats(w, stepped);
    g.setAlpha(this.statFade);
    STAT_NAMES.forEach((n, i) => {
      const v = w.stats[n];
      const label = `${STAT_LABEL[n]} ${n === 'luck' ? String(v) : v.toFixed(2)}`;
      const t = this.statTexts[i]!;
      t.setVisible(showStats).setAlpha(this.statFade);
      if (!showStats) return;
      if (t.text !== label) t.setText(label);
      this.statSteps[i] = Math.max(0, (this.statSteps[i] ?? 0) - stepped);
      if (!this.statSteps[i]) return;
      const up = (this.statDir[i] ?? 0) > 0;
      const ax = STAT_X + label.length * 4 + 3;
      const ay = STAT_Y + i * 8;
      g.fillStyle(up ? PALETTE.seafoam : PALETTE.flareRed, 1);
      if (up) g.fillTriangle(ax, ay + 4, ax + 4, ay + 4, ax + 2, ay);
      else g.fillTriangle(ax, ay, ax + 4, ay, ax + 2, ay + 4);
    });

    // Item banner.
    this.itemSteps = Math.max(0, this.itemSteps - stepped);
    const ia = Math.min(1, this.itemSteps / Math.max(1, this.services.data.tuning.feel.bannerFadeSteps));
    this.itemBand.setAlpha(ia * 0.75);
    if (ia > 0) this.itemBand.setSize(BASE_WIDTH, this.itemTag.text.includes('\n') ? 36 : 28);
    this.itemName.setAlpha(ia);
    this.itemTag.setAlpha(ia);
    this.drawPreview(w, ia > 0);

    this.drawActive(stepped);
    this.drawSlots(w);

    // Floating words.
    const total = this.services.data.tuning.hud.popupSteps;
    for (const p of this.popups) {
      p.steps -= stepped;
      p.text.setY(p.text.y - stepped * 0.25);
      p.text.setAlpha(Math.min(1, (p.steps / total) * 3));
    }
    for (const p of this.popups.filter((q) => q.steps <= 0)) p.text.destroy();
    this.popups = this.popups.filter((q) => q.steps > 0);

    // A soot heart bursting darkens the room for a moment.
    this.sootSteps = Math.max(0, this.sootSteps - stepped);
    this.soot.setAlpha((this.sootSteps / this.sootTotal) * 0.6);

    // Control hints, only in the very first room.
    const device = this.services.input.lastDevice;
    const showHint = w.floor === 1 && w.roomIndex === w.layout.startIndex;
    const hint = !showHint
      ? ''
      : this.services.input.usingTouch
        ? 'LEFT THUMB MOVES  RIGHT THUMB SHOOTS'
        : device === 'gamepad'
          ? 'L-STICK MOVE  R-STICK SHOOT  LT FLARE  RB USE'
          : // The floor shows move, shoot, flare and map; this line has to clear the slots at the right.
            'SPACE ITEM  Q USE  ESC PAUSE  HOLD R RESTART';
    if (hint !== this.lastHint) {
      this.lastHint = hint;
      this.hint.setText(hint);
    }

    const hold = this.run.restartHoldMs;
    const holdTotal = this.services.data.tuning.feel.restartHoldMs;
    this.restartBar.setVisible(hold > 0).setSize(Math.min(1, hold / holdTotal) * 58, 2);
    this.restartLabel.setVisible(hold > 0);

    // Floor and boss cards: fade in over 9 steps, hold, fade out over the last 18. While the world is frozen
    // for one, follow its cutscene exactly; the run's first card doesn't freeze anything and counts on its own.
    // The banner fades over its last few steps, and holds while the game is paused.
    this.bannerSteps = Math.max(0, this.bannerSteps - stepped);
    const fade = Math.max(1, this.services.data.tuning.feel.bannerFadeSteps);
    this.banner.setAlpha(Math.min(1, this.bannerSteps / fade));
    let left: number;
    let cardTotal: number;
    if (w.cutscene === 'floorCard' || w.cutscene === 'bossIntro') {
      left = w.cutsceneSteps;
      cardTotal = w.cutsceneTotal;
      this.cardSteps = 0;
    } else {
      this.cardSteps = Math.max(0, this.cardSteps - stepped);
      left = this.cardSteps;
      cardTotal = this.cardTotal;
    }
    if (left > 0) this.setCard(Math.max(0, Math.min(1, (cardTotal - left) / 9, left / 18)));
    else this.setCard(0);

    this.drawBossBar(w);
    // Fog of Hours (§17) takes the whole map away, the big one included.
    const fog = w.omen?.id === 'fog_of_hours';
    const showBig = this.services.input.isHeld('map') && !w.over && !this.run.paused && !fog;
    this.drawMinimap(w, !showBig && !fog);
    this.bigDim.setVisible(showBig);
    this.bigTitle.setVisible(showBig);
    this.big.clear();
    this.bigIcons.begin();
    if (showBig) this.drawBigMap(w, time);
    this.bigIcons.end();
  }

  /**
   * The stat panel sits over the room's west edge: it fades while Wick, an enemy or an enemy shot is under it,
   * and comes back once the spot is clear.
   */
  private fadeStats(w: World, stepped: number): number {
    const h = this.services.data.tuning.hud;
    const x1 = STAT_X + 36 + h.statClearPx;
    const y0 = STAT_Y - h.statClearPx;
    const y1 = STAT_Y + STAT_NAMES.length * 8 + h.statClearPx;
    // Anything whose body reaches into the panel counts, not just its centre (big enemies, wide shots).
    const under = (x: number, y: number, r: number): boolean => x - r < x1 && y + r > y0 && y - r < y1;
    const p = w.player;
    let busy = under(p.x, p.y, p.radius);
    for (const e of w.enemies.items)
      if (!busy && e.active && e.dying < 0 && under(e.x, e.y, e.radius)) busy = true;
    for (const sh of w.shots.items)
      if (!busy && sh.active && sh.owner !== OWNER_PLAYER && under(sh.x, sh.y, sh.radius)) busy = true;
    const target = busy ? h.statFadeAlpha : 1;
    const k = Math.min(1, stepped / Math.max(1, h.statFadeSteps));
    return this.statFade + (target - this.statFade) * k;
  }

  /**
   * Item preview: standing next to a treasure or shop item shows its name, price and what it does, in the band
   * the pickup banner uses (hidden while that banner shows). Shuffled Hands (§17) keeps the item a mystery.
   */
  private drawPreview(w: World, bannerUp: boolean): void {
    const p = w.player;
    const reach = this.services.data.tuning.hud.previewTiles * w.tuning.tileSize;
    let best: Pedestal | undefined;
    let bestD = reach;
    for (const pd of w.pedestals) {
      if (!pd.itemId) continue;
      const d = Math.hypot(pd.x - p.x, pd.y - p.y);
      if (d < bestD) {
        bestD = d;
        best = pd;
      }
    }
    const item = best?.itemId ? w.data.items.get(best.itemId) : undefined;
    const show = !!best && !!item && !bannerUp && !w.over && w.cutscene === null;
    this.previewBand.setVisible(show);
    this.previewName.setVisible(show);
    this.previewText.setVisible(show);
    if (!show || !best || !item) return;
    const hidden = w.omen?.id === 'shuffled_hands';
    const cost = best.price > 0 ? w.price(best.price) : 0;
    const name =
      (hidden ? '???' : item.name.toUpperCase()) +
      (item.type === 'active' && !hidden ? ' (ACTIVE)' : '') +
      (cost > 0 ? `  ${cost} GEARS` : '');
    const text = previewLines(hidden ? 'Take it to find out.' : item.description, BANNER_CHARS);
    if (this.previewName.text !== name) this.previewName.setText(name);
    if (this.previewText.text !== text) this.previewText.setText(text);
    const lines = text.split('\n').length;
    this.previewBand.setSize(BASE_WIDTH, 14 + lines * 8);
    this.previewName.setTint(cost > w.inventory.gears ? PALETTE.flareRed : PALETTE.amber);
  }

  private drawBossBar(w: World): void {
    let hp = 0;
    let max = 0;
    let name = '';
    for (const e of w.enemies.items) {
      if (!e.active || !e.def.boss) continue;
      hp += Math.max(0, e.dying >= 0 ? 0 : e.hp);
      max += e.maxHp;
      name = e.def.name;
    }
    const g = this.bossBar;
    g.clear();
    // Hidden during the room slide and the name card, so it appears once, when the fight starts.
    const show = max > 0 && w.cutscene === null && !w.over;
    this.bossName.setVisible(show);
    if (!show) return;
    this.bossName.setText(name.toUpperCase());
    const x = (BASE_WIDTH - BOSS_BAR_W) / 2;
    const y = BASE_HEIGHT - 8;
    g.fillStyle(PALETTE.outline, 1).fillRect(x - 1, y - 1, BOSS_BAR_W + 2, 6);
    g.fillStyle(PALETTE.stoneDark, 1).fillRect(x, y, BOSS_BAR_W, 4);
    g.fillStyle(PALETTE.ember, 1).fillRect(x, y, Math.round((BOSS_BAR_W * hp) / max), 4);
    g.fillStyle(PALETTE.orange, 1).fillRect(x, y, Math.round((BOSS_BAR_W * hp) / max), 1);
  }

  /** How a room shows on the map, or null if Wick doesn't know about it yet. */
  private look(w: World, r: FloorRoom): MapLook | null {
    if (r.index === w.roomIndex) return 'current';
    if (w.onMap(r.index)) return 'visited';
    if (w.mapKnown.has(r.index)) return 'known';
    // Rooms next to a visited room are known (outlined); a hidden room only once its wall is open.
    for (const n of r.links) {
      if (n < 0 || !w.onMap(n)) continue;
      const hiddenLink = r.hidden || w.layout.rooms[n]!.hidden;
      if (!hiddenLink || w.openedLinks.has(linkKey(r.index, n))) return 'known';
    }
    return w.revealed ? 'revealed' : null;
  }

  private drawCell(
    g: Phaser.GameObjects.Graphics,
    icons: ImagePool,
    x: number,
    y: number,
    cw: number,
    ch: number,
    look: MapLook,
    r: FloorRoom,
    blink: boolean,
  ): void {
    if (look === 'current') {
      g.fillStyle(blink ? PALETTE.amber : PALETTE.wax, 1).fillRect(x, y, cw, ch);
    } else if (look === 'visited') {
      g.fillStyle(PALETTE.stoneLight, 1).fillRect(x, y, cw, ch);
    } else {
      g.fillStyle(PALETTE.ink, 1).fillRect(x, y, cw, ch);
      // A secret room the debug reveal is showing (not one Wick found) gets a darker outline.
      g.lineStyle(1, look === 'revealed' && r.hidden ? PALETTE.violetGray : PALETTE.stoneLight, 1).strokeRect(
        x + 0.5,
        y + 0.5,
        cw - 1,
        ch - 1,
      );
    }
    const icon = this.icons.get(r.type);
    if (icon) icons.get(`icon_${icon}`).setPosition(Math.round(x + cw / 2), Math.round(y + ch / 2));
  }

  /** The minimap steps aside only while the full map is actually showing. */
  private drawMinimap(w: World, show: boolean): void {
    const g = this.mini;
    g.clear();
    this.miniIcons.begin();
    if (show) {
      const cur = w.currentRoom;
      // Centred on the cell Wick is in (big rooms take several).
      const T = w.room.tile;
      const curX = cur.cx + Math.min(cur.cw - 1, Math.floor(w.player.x / (17 * T)));
      const curY = cur.cy + Math.min(cur.ch - 1, Math.floor(w.player.y / (11 * T)));
      const half = Math.floor(MINI_CELLS / 2);
      g.fillStyle(PALETTE.void, 0.6).fillRect(
        MINI_X - 2,
        MINI_Y - 2,
        MINI_CELLS * (MINI_W + 1) + 3,
        MINI_CELLS * (MINI_H + 1) + 3,
      );
      for (const r of w.layout.rooms) {
        // The part of the room inside the minimap window, in cells.
        const ax = Math.max(0, r.cx - curX + half);
        const ay = Math.max(0, r.cy - curY + half);
        const bx = Math.min(MINI_CELLS - 1, r.cx + r.cw - 1 - curX + half);
        const by = Math.min(MINI_CELLS - 1, r.cy + r.ch - 1 - curY + half);
        if (ax > bx || ay > by) continue;
        const look = this.look(w, r);
        if (!look) continue;
        this.drawCell(
          g,
          this.miniIcons,
          MINI_X + ax * (MINI_W + 1),
          MINI_Y + ay * (MINI_H + 1),
          (bx - ax + 1) * (MINI_W + 1) - 1,
          (by - ay + 1) * (MINI_H + 1) - 1,
          look,
          r,
          false,
        );
      }
    }
    this.miniIcons.end();
  }

  private drawBigMap(w: World, time: number): void {
    const L = w.layout;
    this.bigTitle.setText(w.floorName().toUpperCase());
    const x0 = Math.round((BASE_WIDTH - L.width * (BIG_W + 2)) / 2);
    const y0 = Math.round((BASE_HEIGHT - L.height * (BIG_H + 2)) / 2) + 4;
    const blink = Math.floor(time / 300) % 2 === 0;
    for (const r of L.rooms) {
      const look = this.look(w, r);
      if (!look) continue;
      this.drawCell(
        this.big,
        this.bigIcons,
        x0 + r.cx * (BIG_W + 2),
        y0 + r.cy * (BIG_H + 2),
        r.cw * (BIG_W + 2) - 2,
        r.ch * (BIG_H + 2) - 2,
        look,
        r,
        blink,
      );
    }
  }
}

/** The picture for one heart (not veiled). */
function heartTexture(h: { kind: string; halves: number }): string {
  if (h.kind === 'cracked') return 'heart_cracked';
  if (h.halves >= 2) return `heart_${h.kind}_full`;
  if (h.halves === 1) return `heart_${h.kind}_half`;
  return 'heart_wax_empty';
}
