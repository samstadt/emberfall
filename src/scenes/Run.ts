/**
 * Gameplay scene. Owns the World (simulation), drives it at a fixed step, and draws it with
 * interpolation. Everything here is presentation: it reads world state and listens to events.
 */
import Phaser from 'phaser';
import { ATLAS_COUNT_KEY, ATLAS_MANIFEST, ATLAS_NAMES, downloadAtlases, exportAtlases } from '../art/atlas';
import { isPaletteKey, PALETTE } from '../art/palette';
import { mix } from '../art/pix';
import { addArt, hasArt, setArt } from '../art/sheet';
import { BOSS_DEATH_FRAMES } from '../art/sprites/bosses';
import { SPLATS } from '../art/sprites/effects';
import { DEATH_FRAMES } from '../art/sprites/enemies';
import { mul } from '../art/pix';
import { generateRoomTexture, SIDE_ANGLE } from '../art/placeholders';
import { emptyFrame, DIR_X, DIR_Y, type InputFrame } from '../core/input';
import { FixedStepLoop } from '../core/loop';
import { InputRecorder } from '../core/replay';
import { formatSeed, newSeedCode, parseSeed, type Rng } from '../core/rng';
import { OWNER_PLAYER, SHOT_TINT_CYAN, SHOT_TINT_VIOLET } from '../entities/projectile';
import { SERVICES_KEY, type Services } from '../services';
import { hasAllMarks, recordRun, startDaily } from '../meta/meta';
import { dailyScore } from '../meta/daily';
import { toCharacterSelect, type StoryData } from './Story';
import { earnUnlocks, lockedKeys } from '../meta/unlocks';
import type { RunSave } from '../systems/runSave';
import { SIDE_DX, SIDE_DY } from '../systems/floorGen';
import {
  TILE_BARREL,
  TILE_CRATE,
  TILE_FLOOR,
  TILE_FUNGUS,
  TILE_DEEP,
  TILE_LANTERN,
  TILE_MARKED,
  TILE_SHELF,
  TILE_URN,
} from '../systems/roomLoader';
import { edgeTiles } from '../systems/finale';
import { hazardPhase } from '../systems/terrain';
import { BASE_HEIGHT, BASE_WIDTH, GAME_VERSION } from '../config';
import { finishPlayLog } from '../meta/playlog';
import { World } from '../systems/world';
import type { GameOverData } from './GameOver';
import { buildSummary } from '../meta/summary';
import type { PauseData } from './Pause';

import { DebugOverlay } from '../ui/debugOverlay';
import { ImagePool } from '../ui/imagePool';
import { Particles } from '../ui/particles';
import { FONT_KEY } from '../ui/pixelFont';
import { formatBreakdown } from '../systems/stats';
import type { ChampionTrait, PickupKind, Side, StatusKind, WeaponKind } from '../schema/types';
import { CHAMPION_TRAITS } from '../schema/types';
import { isShrouded } from '../systems/champions';
import { WEAPON_KINDS, STATUS_KINDS } from '../schema/types';
import { beamChargeSteps } from '../systems/combat/beams';
import { mixColors } from '../systems/combat/volley';
import { consumableDescription, consumableName } from '../systems/consumables';
import { cupPosition } from '../systems/fixtures';
import { bargainLabel, graceLight } from '../systems/alcoves';
import type { Enemy } from '../entities/enemy';
import type { Projectile } from '../entities/projectile';
import { SFX_NAMES, type SfxName } from '../audio/synth';

/** Reuses bitmap texts frame to frame (shop prices). */
class TextPool {
  private readonly texts: Phaser.GameObjects.BitmapText[] = [];
  private used = 0;
  constructor(
    private readonly scene: Phaser.Scene,
    private readonly depth: number,
  ) {}
  begin(): void {
    this.used = 0;
  }
  get(text: string): Phaser.GameObjects.BitmapText {
    let t = this.texts[this.used];
    if (!t) {
      t = this.scene.add.bitmapText(0, 0, FONT_KEY, '').setOrigin(0.5, 0).setDepth(this.depth);
      this.texts.push(t);
    }
    this.used++;
    if (t.text !== text) t.setText(text);
    return t.setVisible(true).clearTint().setAlpha(1);
  }
  end(): void {
    for (let i = this.used; i < this.texts.length; i++) this.texts[i]!.setVisible(false);
  }
}

/** Champion tints (§18). */
const CHAMPION_TINT: Record<ChampionTrait, number> = {
  hardened: 0x9a9aa8,
  swift: PALETTE.cyan,
  volatile: PALETTE.orange,
  splitting: 0x7fd36a,
  shielded: PALETTE.slateBlue,
  leeching: PALETTE.violet,
  shrouded: 0x4a4058,
  gilded: PALETTE.amber,
};

/** Debris colour when an obstacle breaks, by tile code. */
const OBSTACLE_BITS: Partial<Record<number, number>> = {
  [TILE_MARKED]: PALETTE.amber,
  [TILE_CRATE]: PALETTE.rust,
  [TILE_URN]: PALETTE.teal,
  [TILE_BARREL]: PALETTE.ember,
  [TILE_SHELF]: PALETTE.cream,
};

/** How long a spent shot's sputter lasts, and how much of its speed it keeps. */
const FIZZLE_STEPS = 9;
const FIZZLE_DRIFT = 0.35;

const PICKUP_SFX: Record<PickupKind, SfxName> = {
  gear: 'pickupGear',
  flare: 'pickupFlare',
  key: 'pickupKey',
  wax: 'pickupHeart',
  ember: 'pickupHeart',
  soot: 'pickupHeart',
  gilded: 'pickupGear',
  oil: 'pickupOil',
  chest: 'chest',
  tincture: 'pickupItem',
  card: 'pickupItem',
  charm: 'pickupItem',
  note: 'pickup',
};

export interface RunData {
  /** A seed typed in (a seeded run: it goes in the history but doesn't count toward unlocks). */
  seed?: string;
  character?: string;
  /** Continue: the saved run. */
  resume?: RunSave;
  /**
   * 'easy', 'hard', 'daily', 'practice' (a Daily tried again), 'trial:<id>' (§24) or 'tutorial'. Left out: 'seeded' with a seed,
   * else 'normal'. A Daily or practice run also gives its seed and character.
   */
  mode?: string;
  /** A seeded run played on Hard or Easy (its mode stays 'seeded'). */
  hard?: boolean;
  easy?: boolean;
}

/** The tutorial floor (tutorial.json). It never counts as a run: no history, no unlocks, no save. */
export const TUTORIAL_MODE = 'tutorial';

/** The World options a run mode switches on. */
function modeOptions(
  mode: string,
  hard = false,
  easy = false,
): { hard?: boolean; easy?: boolean; trial?: string; tutorial?: boolean } {
  if (mode === TUTORIAL_MODE) return { tutorial: true };
  if (mode === 'hard' || hard) return { hard: true };
  if (mode === 'easy' || easy) return { easy: true };
  if (mode.startsWith('trial:')) return { trial: mode.slice('trial:'.length) };
  return {};
}

const SHOT_TEXTURES = ['spark', 'eshot_cyan', 'eshot_violet', 'eshot_white'];
/** Settings → Thick enemy-shot outlines. */
const THICK_SHOT_TEXTURES = ['spark', 'eshot_cyan_thick', 'eshot_violet_thick', 'eshot_white_thick'];
/** How long a damage number floats (steps). */
const DAMAGE_NUMBER_STEPS = 36;

/** Puddles (wet floor from leaks): steps to spread as the drop lands, and the last steps over which they dry. */
const PUDDLE_SPREAD_STEPS = 8;
const PUDDLE_DRY_STEPS = 40;
const RIPPLE_STEPS = 24;
const WADE_DROP_STEPS = 12;
const PUDDLE_RIM = mix(PALETTE.waterDeep, PALETTE.void, 0.45);
const PUDDLE_BODY = PALETTE.waterDeep;
const PUDDLE_DEEP = mix(PALETTE.waterDeep, PALETTE.waterLight, 0.45);
const PUDDLE_SHINE = mix(PALETTE.waterLight, PALETTE.silver, 0.55);

/** A fixed wobble in [-1, 1] for tile i (puddle shapes; looks only, so no seeded RNG is spent). */
function jitter(i: number, salt: number): number {
  let h = Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(salt + 7, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return (((h ^ (h >>> 12)) >>> 0) / 0xffffffff) * 2 - 1;
}

function shotTexture(s: Projectile): string {
  if (s.flask) return 'flask';
  if (s.weapon === 'lob') return 'lob';
  if (s.weapon === 'blade') return 'blade';
  return 'spark';
}

const STATUS_COLOR: Record<StatusKind, number> = {
  burn: PALETTE.orange,
  freeze: PALETTE.cyan,
  slow: PALETTE.slateBlue,
  fear: PALETTE.violetGray,
  charm: PALETTE.flareRed,
};

const AREA_COLOR: Record<string, number> = {
  fire: PALETTE.orange,
  oil: PALETTE.ember,
  embers: PALETTE.amber,
  soot: PALETTE.ink,
  trail: PALETTE.waterLight,
};

export class RunScene extends Phaser.Scene {
  world!: World;
  services!: Services;
  loop!: FixedStepLoop;
  recorder!: InputRecorder;
  /** How long R has been held (ms), for the HUD's restart bar. */
  restartHoldMs = 0;
  paused = false;
  /** 'normal' or 'seeded' for now (Hard, Daily and Trials come later). */
  mode = 'normal';

  private frame: InputFrame = emptyFrame();
  /** Debug commands run before this run started; any more and the run doesn't count. */
  private commandsAtStart = 0;
  /** A debug command was used earlier in this run (before a save and quit). */
  private cheated = false;
  private dmgTexts!: TextPool;
  private dmgNums: { x: number; y: number; text: string; t: number; big: boolean }[] = [];
  private cosmetic!: Rng;
  private particles!: Particles;
  private shadows!: ImagePool;
  private marks!: ImagePool;
  private enemySprites!: ImagePool;
  private rings!: ImagePool;
  private shotSprites!: ImagePool;
  private playerSprite!: Phaser.GameObjects.Image;
  private playerShadow!: Phaser.GameObjects.Image;
  /** The Pair's second flame (null for everyone else). */
  private twinSprite: Phaser.GameObjects.Image | null = null;
  private twinShadow: Phaser.GameObjects.Image | null = null;
  private twinArt = '';
  private light!: Phaser.GameObjects.Image;
  private darkness!: Phaser.GameObjects.Image;
  private hurtVignette!: Phaser.GameObjects.Image;
  private muzzle!: Phaser.GameObjects.Image;
  private overlay!: DebugOverlay;
  private shakeAmp = 0;
  private shakeSteps = 0;
  private hurtSteps = 0;
  /** The same for The Pair's second flame, so the flame that was hit is the one that flashes. */
  private twinHurtSteps = 0;
  private muzzleSteps = 0;
  private heartbeat = 0;
  /** The run is over: its ending's music plays and the rooms no longer choose the track. */
  private musicHeld = false;
  /** A boss changed phase: the camera leans toward it for a moment (§29). */
  private pushTo: { x: number; y: number; t: number } | null = null;
  /** Steps left of Wick's spin when he transforms (§29). */
  private spinSteps = 0;
  /** Shots that ran out of range: they sputter on a little way and drop (§29). */
  private fizzles: { x: number; y: number; vx: number; vy: number; t: number }[] = [];
  private fizzleSprites!: ImagePool;
  /** The last step a shot hit something (so other damage gets its own sound). */
  private lastShotHit = -1;
  private stepMs = 0;
  /** The room (floor and index) the floor marks and corpses belong to. */
  private shownRoom = '';
  private gameOverShown = false;
  private roomImage!: Phaser.GameObjects.Image;
  private prevRoomImage!: Phaser.GameObjects.Image;
  private doorLeaves: Phaser.GameObjects.Image[] = [];
  private padlocks: Phaser.GameObjects.Image[] = [];
  private pickupShadows!: ImagePool;
  private pickupSprites!: ImagePool;
  private pedestalSprites!: ImagePool;
  private itemSprites!: ImagePool;
  private flareSprites!: ImagePool;
  private prices!: TextPool;
  private priceIcons!: ImagePool;
  private statueSprite!: Phaser.GameObjects.Image;
  private fixtureSprites!: ImagePool;
  /** Wick's light radius in tiles on a dark floor (Gloom shrinks it). */
  private lightTiles = 6;
  private blasts!: ImagePool;
  /** Live explosions: centre, radius and steps left. */
  private blastList: { x: number; y: number; r: number; t: number }[] = [];
  // Milestone 4.
  private fxGfx!: Phaser.GameObjects.Graphics;
  /** Darkness (§27): a layer over the room with soft holes wherever there's light. */
  private darkLayer!: Phaser.GameObjects.RenderTexture;
  private lightBrush!: Phaser.GameObjects.Image;
  private dark = false;
  /** Fungus tiles in this room (centres), for their glow. */
  private fungus: { x: number; y: number }[] = [];
  /** Lantern tiles of this room, lit or not (unlit ones glint faintly so Wick can find them). */
  private lanterns: number[] = [];
  private groundGfx!: Phaser.GameObjects.Graphics;
  private patches!: ImagePool;
  private lobShadows!: ImagePool;
  private familiarSprites!: ImagePool;
  private costumes!: ImagePool;
  private statusIcons!: ImagePool;
  private waves: { x: number; y: number; r: number; t: number; color: number }[] = [];
  /** Ink-stained Wick's shots leave a harmless trail (the Archive, §2). */
  private inkDots: { x: number; y: number; t: number }[] = [];
  /** Enemies that just died: their death frames play where they fell, then the puddle fades (§29). */
  private corpses: { key: string; x: number; y: number; t: number; frames: number }[] = [];
  private corpseSprites!: ImagePool;
  /** Marks a fight leaves on the floor (splashes, burns); they fade slowly and go when Wick leaves. */
  private stains: {
    key: string;
    x: number;
    y: number;
    t: number;
    life: number;
    tint: number;
    flip: boolean;
  }[] = [];
  private markSprites!: ImagePool;
  /** Shots bursting where they ended (§27: a 4-frame burst). */
  private pops: { x: number; y: number; t: number; color: number }[] = [];
  /** Rings spreading where a leak's drop landed. */
  private ripples: { x: number; y: number; step: number }[] = [];
  /** Wick was in water on the last step drawn (for the splash stepping in). */
  private wasWading = false;
  private wadeStep = -1;
  private popSprites!: ImagePool;
  /** Step until which an enemy shows its attack frame, by enemy id. */
  private attackShow = new Map<number, number>();
  /** Wick holds a new item overhead for a moment (§29). */
  private holdSteps = 0;
  private holdItem!: Phaser.GameObjects.Image;
  /** The frame names of this run's flame (`char_<id>` or `char_<id>_alt`). */
  private charArt = 'char_wick';
  private zaps: { x1: number; y1: number; x2: number; y2: number; t: number }[] = [];
  private trapdoor!: Phaser.GameObjects.Image;
  /** The alternate path's hatch beside the trapdoor, and the name of where it goes. */
  private hatch!: Phaser.GameObjects.Image;
  private hatchLabel!: Phaser.GameObjects.BitmapText;
  /** Room textures made this run, by key → floor, so old floors can be thrown away. */
  private roomTextures = new Map<string, number>();
  /** Where the previous room sits (relative to the new one) during a slide. */
  private slideX = 0;
  private slideY = 0;
  private slideFrom: { doorX: number; doorY: number; side: Side; camX: number; camY: number } | null = null;
  private hazardGfx!: Phaser.GameObjects.Graphics;

  constructor() {
    super('Run');
  }

  create(data: RunData): void {
    this.services = this.registry.get(SERVICES_KEY) as Services;
    const s = this.services;
    s.focusLost = false; // a focus change on the menus before the run doesn't pause it
    s.screenCovered = false;
    const resume = data.resume;
    if (resume) {
      const locked = resume.options['locked'];
      this.mode = typeof resume.options['mode'] === 'string' ? resume.options['mode'] : 'normal';
      this.world = new World({
        seed: resume.seed,
        data: s.data,
        character: resume.character,
        resume: resume.checkpoint,
        locked: typeof locked === 'string' && locked ? locked.split('|') : [],
        ...modeOptions(this.mode, resume.options['hard'] === true, resume.options['easy'] === true),
      });
      this.cheated = resume.options['cheated'] === true;
    } else {
      this.mode = data.mode ?? (data.seed ? 'seeded' : 'normal');
      const daily = this.mode === 'daily' || this.mode === 'practice';
      const tutorial = this.mode === TUTORIAL_MODE;
      // Goals this save met before their unlock existed (the Chandlery came after the Gearwright was beaten):
      // open them now, so the new run has them. Only goals about the whole save; nothing about a single run.
      if (
        earnUnlocks(s.saves.meta, s.data.unlocks, {
          transformations: s.data.transformations.map((t) => t.id),
          lore: s.data.lore.map((l) => l.id),
        }).length
      )
        s.saves.saveMeta();
      this.world = new World({
        seed: tutorial ? 'TUTORIAL' : (data.seed ?? newSeedCode()),
        data: s.data,
        ...(data.character ? { character: data.character } : {}),
        // A Daily is the same tower for everyone (§24): nothing is locked in it, whatever this save has opened.
        locked: daily || tutorial ? [] : lockedKeys(s.saves.meta, s.data.unlocks),
        ...modeOptions(this.mode, data.hard, data.easy),
      });
      this.cheated = false;
      if (this.mode === 'daily') {
        // The first try is in the table from its first step (§24): another go today is practice.
        startDaily(s.saves.meta, this.world.seed.replace(/^DAILY-/, ''), this.world.character.id);
        s.saves.saveMeta();
      }
    }
    this.commandsAtStart = s.commands.execCount;
    this.dmgNums = [];
    s.input.stopAutoFire();
    this.loop = new FixedStepLoop(s.data.tuning.sim.hz, s.data.tuning.sim.maxCatchUpSteps);
    this.recorder = new InputRecorder();
    this.cosmetic = this.world.rng.get('cosmetic');
    s.synth.cosmetic = this.cosmetic;
    this.paused = false;
    this.restartHoldMs = 0;
    this.gameOverShown = false;
    this.shakeAmp =
      this.shakeSteps =
      this.hurtSteps =
      this.twinHurtSteps =
      this.muzzleSteps =
      this.heartbeat =
        0;
    this.cameras.main.setScroll(0, 0);

    this.roomTextures = new Map();
    this.prevRoomImage = this.add.image(0, 0, 'pixel').setOrigin(0).setDepth(0).setVisible(false);
    this.roomImage = this.add.image(0, 0, 'pixel').setOrigin(0).setDepth(0);
    this.trapdoor = this.add.image(0, 0, 'trapdoor').setDepth(1.5).setVisible(false);
    this.hatch = this.add.image(0, 0, 'hatch').setDepth(1.5).setVisible(false);
    this.hatchLabel = this.add
      .bitmapText(0, 0, FONT_KEY, '')
      .setOrigin(0.5, 1)
      .setDepth(9.7)
      .setTint(PALETTE.wax)
      .setVisible(false);
    this.doorLeaves = [];
    this.padlocks = [];
    for (let i = 0; i < 8; i++) {
      this.doorLeaves.push(this.add.image(0, 0, 'door_normal').setDepth(1.6).setVisible(false));
      this.padlocks.push(this.add.image(0, 0, 'padlock').setDepth(1.7).setVisible(false));
    }
    this.blastList = [];
    this.waves = [];
    this.zaps = [];
    this.groundGfx = this.add.graphics().setDepth(2.5);
    this.hazardGfx = this.add.graphics().setDepth(1.4);
    this.patches = new ImagePool(this, 'patch', 2.6);
    this.lobShadows = new ImagePool(this, 'shadow', 2.7);

    this.light = this.add
      .image(0, 0, 'light_warm')
      .setDepth(1)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.35);
    this.shadows = new ImagePool(this, 'shadow', 2);
    this.marks = new ImagePool(this, 'mark', 3);
    this.playerShadow = this.add.image(0, 0, 'shadow').setDepth(2);
    this.pickupShadows = new ImagePool(this, 'shadow', 2);
    this.pedestalSprites = new ImagePool(this, 'pedestal', 8);
    this.statueSprite = this.add.image(0, 0, 'statue').setDepth(8).setVisible(false);
    this.fixtureSprites = new ImagePool(this, 'pixel', 8.5);
    this.pickupSprites = new ImagePool(this, 'pixel', 9);
    this.itemSprites = new ImagePool(this, 'pixel', 9.5);
    this.flareSprites = new ImagePool(this, 'res_flare', 9.6);
    this.prices = new TextPool(this, 9.7);
    this.dmgTexts = new TextPool(this, 34);
    this.priceIcons = new ImagePool(this, 'res_gear', 9.7);
    this.enemySprites = new ImagePool(this, 'pixel', 10);
    this.rings = new ImagePool(this, 'ring', 11, Phaser.BlendModes.ADD);
    // The character's flame; its other colour once every completion mark is earned (§22).
    const ch = this.world.character.id;
    this.charArt = hasAllMarks(s.saves.meta, ch) ? `char_${ch}_alt` : `char_${ch}`;
    this.playerSprite = addArt(this, 0, 0, this.charArt).setDepth(12).setOrigin(0.5, 1);
    if (this.world.twin) {
      this.twinArt = hasAllMarks(s.saves.meta, ch) ? `char_${ch}_twin_alt` : `char_${ch}_twin`;
      this.twinShadow = this.add.image(0, 0, 'shadow').setDepth(2);
      this.twinSprite = addArt(this, 0, 0, this.twinArt).setDepth(12).setOrigin(0.5, 1);
    } else this.twinSprite = this.twinShadow = null;
    this.holdItem = this.add.image(0, 0, 'pixel').setDepth(12.2).setVisible(false);
    this.corpseSprites = new ImagePool(this, 'pixel', 6);
    this.corpses = [];
    this.markSprites = new ImagePool(this, 'pixel', 1.2);
    this.stains = [];
    this.popSprites = new ImagePool(this, 'pop_0', 31.5);
    this.fizzleSprites = new ImagePool(this, 'spark', 30);
    this.fizzles = [];
    this.shownRoom = '';
    this.pushTo = null;
    this.spinSteps = 0;
    this.lastShotHit = -1;
    this.pops = [];
    this.ripples = [];
    this.wasWading = false;
    this.wadeStep = -1;
    this.attackShow.clear();
    this.holdSteps = 0;
    this.costumes = new ImagePool(this, 'pixel', 12.1);
    this.familiarSprites = new ImagePool(this, 'fam_cog', 12.5);
    this.statusIcons = new ImagePool(this, 'star', 13);
    this.muzzle = this.add
      .image(0, 0, 'muzzle')
      .setDepth(31)
      .setVisible(false)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.shotSprites = new ImagePool(this, 'spark', 30);
    this.blasts = new ImagePool(this, 'blast', 33, Phaser.BlendModes.ADD);
    this.fxGfx = this.add.graphics().setDepth(29).setBlendMode(Phaser.BlendModes.ADD);
    // Under the shots and effects (they glow), over the room, enemies and Wick.
    this.darkLayer = this.add
      .renderTexture(0, 0, BASE_WIDTH, BASE_HEIGHT)
      .setOrigin(0)
      .setScrollFactor(0)
      .setDepth(28)
      .setVisible(false);
    this.lightBrush = this.make.image({ key: 'light_mask', add: false });
    this.particles = new Particles(this, this.cosmetic);
    this.darkness = this.add.image(0, 0, 'darkness').setDepth(45).setScale(4);
    this.hurtVignette = this.add
      .image(0, 0, 'vignette_red')
      .setOrigin(0)
      .setScale(2)
      .setDepth(46)
      .setAlpha(0);
    this.overlay = new DebugOverlay(this);

    this.bindEvents();
    this.registerCommands();

    this.scene.stop('Pause');
    this.scene.stop('GameOver');
    this.scene.stop('Story');
    this.scene.stop('Hud');
    this.scene.launch('Hud', { run: this });
    this.musicHeld = false;
    s.music.setDucked(false);
    // Closing the tab or the app window mid-run keeps the run, as Save and quit would.
    const onHide = (): void => this.saveRun();
    window.addEventListener('pagehide', onHide);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener('pagehide', onHide);
      s.music.setDucked(false);
      this.world.bus.clear();
      for (const key of this.roomTextures.keys()) if (this.textures.exists(key)) this.textures.remove(key);
      this.roomTextures.clear();
    });

    s.input.clearUi();
    this.world.start();
  }

  // ------------------------------------------------------------------ frame loop

  override update(_time: number, delta: number): void {
    const s = this.services;
    const input = s.input;
    input.pollGamepad();

    if (s.debugEnabled && input.consume('debugConsole')) s.console.toggle();
    if (s.debugEnabled && input.consume('debugOverlay')) this.overlay.setVisible(!this.overlay.visible);

    // Settings (opened from pause) owns every key while it's up.
    const inSettings = this.scene.isActive('Settings') || this.scene.isSleeping('Pause');
    if (!this.world.over && !inSettings) {
      // While paused, the pause screen reads the pause key (to resume).
      if (!s.console.isOpen && !this.paused && input.consume('pause')) this.setPaused(true);
      // Another window took focus: pause, so nothing hits Wick while the player is away.
      // A phone turned upright hides the game behind a cover: that pauses whatever the setting says.
      const away = s.screenCovered || (s.focusLost && s.settings.pauseUnfocused);
      if (away && !s.console.isOpen && !this.paused) this.setPaused(true);
      // After a restart, R must be released before a new hold can count (no back-to-back restarts).
      if (s.restartLock && !input.isHeld('restart')) s.restartLock = false;
      if (!s.console.isOpen && !s.restartLock && input.isHeld('restart')) {
        this.restartHoldMs += delta;
        if (this.restartHoldMs >= s.data.tuning.feel.restartHoldMs) {
          this.restart();
          return;
        }
      } else {
        this.restartHoldMs = 0;
      }
    } else {
      this.restartHoldMs = 0; // don't leave a half-full restart bar under the game-over screen
    }

    s.focusLost = false;
    s.screenCovered = false;
    this.loop.paused = this.paused || s.console.isOpen;
    const steps = this.loop.advance(delta);
    for (let i = 0; i < steps; i++) {
      const t0 = performance.now();
      input.sample(this.frame);
      this.recorder.record(this.frame);
      const frozen = this.world.hitStop > 0;
      this.world.update(this.frame);
      if (!frozen) this.stepCosmetics();
      this.stepMs = performance.now() - t0;
    }
    this.updateMusic();
    this.draw(this.loop.alpha);
  }

  /** Picks the track for where Wick is (§28), and brings the combat layer in while enemies are alive. */
  private updateMusic(): void {
    if (this.musicHeld) return;
    const w = this.world;
    const music = this.services.music;
    const fight = !w.roomState.cleared;
    const finale = w.floor >= this.services.data.tuning.rooms.finaleFloor;
    const boss = fight && !w.tutorial && w.roomIndex === w.layout.bossIndex;
    music.play(finale ? 'finale' : boss ? (w.floor % 2 === 0 ? 'boss' : 'miniboss') : w.layout.biome);
    music.setCombat(w.enemies.inUse > 0);
  }

  setPaused(p: boolean): void {
    this.paused = p;
    this.services.music.setDucked(p);
    if (p) {
      const w = this.world;
      const inv = w.inventory;
      const d: PauseData = {
        seed: w.seed,
        items: [...(inv.active ? [inv.active.item] : []), ...inv.items],
        notes: Object.fromEntries(w.loadout.notes),
        transformations: w.transformations.map((t) => t.name),
        extras: [
          ...inv.consumables.map((c) => ({
            texture:
              c.kind === 'tincture'
                ? `bottle_${w.tinctures.color.get(c.id) ?? 'amber'}`
                : `pickup_card_${c.id}`,
            name: consumableName(w, c.kind, c.id),
            description: consumableDescription(w, c.kind, c.id),
          })),
          ...inv.charms.map((c) => ({
            texture: `pickup_charm_${c.id}`,
            name: `${c.name} (charm)`,
            description: c.description,
          })),
          ...(w.omen
            ? [
                {
                  texture: `omen_${w.omen.id}`,
                  name: `Omen: ${w.omen.name}`,
                  description: w.omen.description,
                },
              ]
            : []),
        ],
      };
      this.scene.launch('Pause', d);
    } else this.scene.stop('Pause');
    this.services.synth.play(p ? 'menuSelect' : 'menuBack');
  }

  /**
   * A new run with the same character, in the same mode (and the given seed, if any). A Daily goes again as
   * practice, on the same seed; a seeded run keeps its seed.
   */
  restart(seed?: string): void {
    this.services.synth.play('menuSelect');
    this.services.restartLock = true;
    const w = this.world;
    const d: RunData = { character: w.character.id };
    if (seed) {
      d.seed = seed;
      if (w.hard) d.hard = true;
      if (w.easy) d.easy = true;
    } else if (this.mode === 'daily' || this.mode === 'practice') {
      d.seed = w.seed;
      d.mode = 'practice';
    } else if (
      this.mode === 'hard' ||
      this.mode === 'easy' ||
      this.mode === TUTORIAL_MODE ||
      this.mode.startsWith('trial:')
    )
      d.mode = this.mode;
    else if (w.hard) d.mode = 'hard';
    else if (w.easy) d.mode = 'easy';
    this.scene.restart(d);
  }

  /** True if a debug command was used in this run (it still goes in the history, but unlocks ignore it). */
  private get usedCommands(): boolean {
    return this.cheated || this.services.commands.execCount !== this.commandsAtStart;
  }

  /** Writes the run save from the last room-entry checkpoint, if a run that counts is still going. */
  private saveRun(): void {
    const w = this.world;
    if (w.over || !w.lastCheckpoint || this.mode === TUTORIAL_MODE) return;
    this.services.saves.saveRun({
      seed: w.seed,
      character: w.character.id,
      savedAt: new Date().toISOString(),
      floorName: w.floorName(w.floor),
      checkpoint: w.lastCheckpoint,
      options: {
        mode: this.mode,
        hard: w.hard,
        easy: w.easy,
        cheated: this.usedCommands,
        locked: [...w.locked].join('|'),
      },
    });
  }

  /**
   * Back to the title screen. A run still going is saved first (save and quit, §30): it picks up as Wick
   * enters the room he's in. 'CharacterSelect' goes on to a new run instead (through the intro the first
   * time), unless a saved run is waiting.
   */
  quitToTitle(to: 'Title' | 'CharacterSelect' = 'Title'): void {
    const s = this.services;
    this.saveRun();
    s.synth.play('menuSelect');
    s.input.clearUi();
    for (const k of ['Pause', 'GameOver', 'Story', 'Hud', 'Settings']) this.scene.stop(k);
    // A saved run is only ever given up at the title, which asks first.
    if (to === 'Title' || s.saves.hasRun()) this.scene.start('Title');
    else toCharacterSelect(this, s);
  }

  /** A camera flash, unless Settings → Reduce flashes is on. */
  private flash(ms: number, r: number, g: number, b: number): void {
    if (this.services.settings.reducedFlashes) return;
    this.cameras.main.flash(ms, r, g, b);
  }

  /** The §24 Daily score of a finished Daily or practice run (0 for other modes). */
  private score(e: { won: boolean; steps: number; floor: number }): number {
    if (this.mode !== 'daily' && this.mode !== 'practice') return 0;
    const w = this.world;
    const t = this.services.data.tuning;
    return dailyScore(
      {
        floor: e.floor,
        bosses: w.tally.bosses.length,
        gears: w.tally.gearsGained,
        damageHalves: w.tally.damageHalves,
        seconds: Math.floor(e.steps / t.sim.hz),
        won: e.won,
      },
      t.modes,
    );
  }

  /** Adds the finished run to the history, the Journal and the lifetime totals, and saves them. */
  private recordEnd(e: { won: boolean; cause: string; ending: string; steps: number; floor: number }): {
    unlocks: { name: string; reward: string }[];
    marks: string[];
    newMarks: string[];
    score: number;
  } {
    const s = this.services;
    const w = this.world;
    const inv = w.inventory;
    const marksBefore = [...(s.saves.meta.marks[w.character.id] ?? [])];
    const summary = {
      record: {
        date: new Date().toISOString(),
        seed: w.seed,
        character: w.character.id,
        mode: this.mode,
        floor: e.floor,
        floorName: w.floorName(e.floor),
        won: e.won,
        ending: e.ending,
        cause: e.won ? '' : e.cause,
        seconds: Math.floor(e.steps / s.data.tuning.sim.hz),
        items: [...(inv.active ? [inv.active.item.id] : []), ...inv.items.map((i) => i.id)],
        score: this.score(e),
      },
      tally: w.tally,
      lore: w.loreFound,
      debt: w.debt,
      grace: w.grace,
      // Seeded runs and Daily practice don't count (§24): their tower is known in advance.
      counts: this.mode !== 'seeded' && this.mode !== 'practice' && !this.usedCommands,
    };
    recordRun(s.saves.meta, summary);
    // Run stats for balance work (Settings → Data → Export run stats).
    s.saves.addPlayLog(
      finishPlayLog(w, {
        game: GAME_VERSION,
        date: summary.record.date,
        mode: this.mode,
        won: e.won,
        ending: e.ending,
        cause: summary.record.cause,
        floor: e.floor,
        seconds: summary.record.seconds,
        cheated: this.usedCommands,
      }),
    );
    const fresh = earnUnlocks(
      s.saves.meta,
      s.data.unlocks,
      { transformations: s.data.transformations.map((t) => t.id), lore: s.data.lore.map((l) => l.id) },
      summary,
    );
    s.saves.saveMeta();
    s.saves.clearRun();
    const marks = [...(s.saves.meta.marks[w.character.id] ?? [])];
    return {
      unlocks: fresh.map((u) => ({ name: u.name, reward: u.reward })),
      marks,
      newMarks: marks.filter((m) => !marksBefore.includes(m)),
      score: summary.record.score,
    };
  }

  // ------------------------------------------------------------------ events → juice and sound

  private bindEvents(): void {
    const bus = this.world.bus;
    const sfx = this.services.synth;
    const fx = this.particles;
    const feel = this.services.data.tuning.feel;

    bus.on('shotFired', (e) => {
      if (e.owner === 'player') {
        sfx.play('shoot');
        this.muzzle.setPosition(Math.round(e.x + e.dirX * 2), Math.round(e.y + e.dirY * 2 - 4));
        this.muzzleSteps = 2;
      } else {
        sfx.play('enemyShoot');
      }
    });
    bus.on('shotHit', (e) => {
      if (e.owner === 'player') {
        this.lastShotHit = this.world.step;
        sfx.play('hitEnemy');
        fx.burst(e.x, e.y - 3, feel.hitParticles, PALETTE.amber, 0.4, 1.4, 8);
      } else {
        fx.burst(e.x, e.y, 4, PALETTE.cyan, 0.3, 1.0, 8);
      }
    });
    bus.on('shotExpired', (e) => {
      const fizzle = e.owner === 'player' && !e.wall;
      if (fizzle) {
        // Out of range: the spark sputters on a little way and drops.
        if (this.fizzles.length < 40) this.fizzles.push({ x: e.x, y: e.y - 3, vx: e.vx, vy: e.vy, t: 0 });
      } else if (this.pops.length < 40)
        this.pops.push({
          x: e.x,
          y: e.y - (e.owner === 'player' ? 3 : 0),
          t: 0,
          color: e.owner === 'player' ? PALETTE.amber : PALETTE.cyan,
        });
      if (e.owner === 'player') {
        if (e.wall) {
          sfx.play('hitWall');
          fx.burst(e.x, e.y - 3, 4, PALETTE.amber, 0.3, 1.0, 7);
        }
      } else {
        fx.burst(e.x, e.y, 3, PALETTE.violet, 0.2, 0.8, 7);
      }
    });
    bus.on('enemyKilled', (e) => {
      sfx.play(e.big ? 'enemyDeathBig' : 'enemyDeath');
      this.attackShow.delete(e.id);
      const key = `enemy_${e.defId}`;
      if (hasArt(this, `${key}.death_0`)) {
        const def = this.services.data.enemies.get(e.defId);
        const frames = hasArt(this, `${key}.death_${BOSS_DEATH_FRAMES - 1}`)
          ? BOSS_DEATH_FRAMES
          : DEATH_FRAMES;
        this.corpses.push({ key, x: e.x, y: e.y + (def?.radius ?? 6) + 2, t: 0, frames });
        if (this.corpses.length > feel.corpseMax) this.corpses.shift();
      }
      const reach = (this.services.data.enemies.get(e.defId)?.radius ?? 6) + 5;
      for (let i = e.big ? feel.splatsPerBigKill : feel.splatsPerKill; i > 0; i--)
        this.addMark(
          `splat_${this.cosmetic.int(0, SPLATS - 1)}`,
          e.x + this.cosmetic.range(-reach, reach),
          e.y + this.cosmetic.range(-reach, reach) * 0.7 + 3,
          mul(e.color, 0.55),
        );
      fx.burst(e.x, e.y, feel.deathParticles + (e.big ? 8 : 0), e.color, 0.5, 2.2, 18, 0.04, 2);
      fx.burst(e.x, e.y, 4, PALETTE.white, 0.3, 1.2, 8);
      this.shake(feel.shakeEnemyDeathPx, feel.shakeEnemyDeathSteps);
    });
    bus.on('enemyTell', (e) => {
      if (e.kind === 'glow') sfx.play('tellGlow');
      else if (e.kind === 'crouch') sfx.play('tellCrouch');
      else if (e.kind === 'wobble') sfx.play('split');
    });
    bus.on('enemyAttack', (e) => {
      if (e.kind === 'hop') sfx.play('hop');
      this.attackShow.set(e.id, this.world.step + feel.attackPoseSteps);
    });
    bus.on('enemyLanded', (e) => {
      sfx.play('land');
      fx.burst(e.x, e.y + 4, 8, PALETTE.waterLight, 0.4, 1.2, 12);
    });
    bus.on('enemySpawned', (e) => {
      sfx.play('spawn');
      fx.burst(e.x, e.y, 6, PALETTE.seafoam, 0.2, 0.8, 16, -0.02);
    });
    bus.on('playerHurt', (e) => {
      sfx.play('playerHurt');
      this.shake(feel.shakePlayerHurtPx, feel.shakePlayerHurtSteps);
      if (e.twin) this.twinHurtSteps = feel.hurtVignetteSteps;
      else this.hurtSteps = feel.hurtVignetteSteps;
      fx.burst(e.x, e.y, 10, PALETTE.orange, 0.6, 1.8, 14, 0.03);
    });
    bus.on('playerDied', () => sfx.play('playerDeath'));
    bus.on('roomTransition', (e) => {
      // The room being left stays on screen beside the new one while the camera slides across.
      const key = this.roomImage.texture.key;
      this.prevRoomImage.setTexture(key).setVisible(true);
      const room = this.world.room;
      const t = room.slotTile(e.slot);
      this.slideFrom = {
        doorX: t.tx * room.tile,
        doorY: t.ty * room.tile,
        side: e.side,
        camX: this.cameras.main.scrollX,
        camY: this.cameras.main.scrollY,
      };
      this.particles.clear();
    });
    bus.on('roomEntered', () => {
      // Line the old room up so its door meets the new room's door, and slide from where the camera was.
      const w = this.world;
      const from = this.slideFrom;
      this.slideFrom = null;
      if (from && w.entrySlot !== null) {
        const T = w.room.tile;
        const t = w.room.slotTile(w.entrySlot);
        const ox = t.tx * T - from.doorX + SIDE_DX[from.side] * T;
        const oy = t.ty * T - from.doorY + SIDE_DY[from.side] * T;
        this.prevRoomImage.setPosition(ox, oy);
        this.slideX = from.camX + ox;
        this.slideY = from.camY + oy;
      }
      this.showRoom();
    });
    bus.on('consumableGained', (e) => {
      if (e.kind === 'charm') this.showRoom();
    });
    bus.on('doorsChanged', (e) => {
      sfx.play(e.open ? 'doorOpen' : 'doorClose');
      this.animateDoors(e.open);
    });
    bus.on('roomCleared', (e) => {
      if (e.type === 'boss' && e.first) {
        sfx.play('bossDeath');
        this.shake(feel.shakeBossDeathPx, feel.shakeBossDeathSteps);
      } else {
        sfx.play('roomClear');
      }
    });
    bus.on('bossIntro', () => sfx.play('bossIntro'));
    bus.on('trapdoorOpened', (e) => {
      sfx.play('trapdoor');
      this.trapdoor.setVisible(true).setScale(0.2);
      this.tweens.add({ targets: this.trapdoor, scale: 1, duration: 250, ease: 'Back.Out' });
      fx.burst(e.x, e.y, 14, PALETTE.amber, 0.4, 1.6, 20, -0.02);
      if (e.hatch) {
        this.placeHatch(e.hatch.x, e.hatch.y, e.hatch.biome);
        this.hatch.setScale(0.2);
        this.tweens.add({ targets: this.hatch, scale: 1, duration: 250, delay: 120, ease: 'Back.Out' });
        fx.burst(e.hatch.x, e.hatch.y, 14, PALETTE.wax, 0.4, 1.6, 20, -0.02);
      }
    });
    bus.on('trapdoorEntered', () => sfx.play('floorDrop'));

    // Economy (milestone 3).
    bus.on('pickupCollected', (e) => {
      sfx.play(PICKUP_SFX[e.kind as PickupKind] ?? 'pickup');
      fx.burst(e.x, e.y - 3, 6, PALETTE.yellow, 0.3, 1.0, 10, -0.02);
    });
    bus.on('itemGained', (e) => {
      sfx.play('itemFanfare');
      if (this.textures.exists(`item_${e.id}`)) {
        this.holdSteps = feel.itemHoldSteps;
        this.holdItem.setTexture(`item_${e.id}`);
      }
      const p = this.world.player;
      fx.burst(p.x, p.y - 8, 16, PALETTE.yellow, 0.4, 1.6, 24, -0.03);
    });
    bus.on('consumableUsed', (e) => {
      sfx.play(e.kind === 'tincture' ? 'pickupHeart' : 'activeUse');
      const p = this.world.player;
      fx.burst(p.x, p.y - 6, 12, e.kind === 'tincture' ? PALETTE.cyan : PALETTE.amber, 0.3, 1.2, 20, -0.03);
    });
    bus.on('consumableFailed', () => sfx.play('deny'));
    bus.on('timeStopped', () => {
      sfx.play('freeze');
      this.flash(200, 111, 242, 255);
    });
    bus.on('criticalHit', (e) => fx.burst(e.x, e.y - 4, 6, PALETTE.white, 0.4, 1.2, 10, 0));
    bus.on('sealBroke', (e) => {
      sfx.play('chest');
      fx.burst(e.x, e.y - 4, 14, PALETTE.wax, 0.5, 1.6, 20, -0.02);
    });
    bus.on('keySaved', (e) => fx.burst(e.x, e.y - 6, 6, PALETTE.brass, 0.3, 1.0, 14, -0.03));
    bus.on('pedestalSpawned', (e) => {
      if (!e.itemId) return;
      fx.burst(e.x, e.y - 6, 10, PALETTE.wax, 0.2, 1.0, 20, -0.03);
    });
    bus.on('gildedBurst', (e) => {
      sfx.play('pickupGear');
      fx.burst(e.x, e.y - 4, 14, PALETTE.yellow, 0.5, 1.8, 18, 0.04);
    });
    bus.on('sootBurst', (e) => {
      sfx.play('explosion');
      fx.burst(e.x, e.y - 4, 18, PALETTE.ink, 0.5, 2.0, 30, -0.01, 2);
    });
    bus.on('cantAfford', () => sfx.play('deny'));
    bus.on('chestLocked', () => sfx.play('doorLocked'));
    bus.on('doorLocked', () => sfx.play('doorLocked'));
    bus.on('purchased', (e) => {
      sfx.play('buy');
      fx.burst(e.x, e.y, 8, PALETTE.yellow, 0.3, 1.2, 14, -0.02);
    });
    bus.on('chestOpened', (e) => {
      sfx.play('chest');
      fx.burst(e.x, e.y - 3, 10, e.mimic ? PALETTE.flareRed : PALETTE.brass, 0.4, 1.4, 14, 0.03);
    });
    bus.on('doorUnlocked', (e) => {
      sfx.play('unlock');
      this.unlockDoorLeaf(e.slot);
    });
    bus.on('teleported', () => {
      sfx.play('trapdoor');
      this.particles.clear();
    });
    bus.on('flareDropped', () => sfx.play('flareDrop'));
    bus.on('flareExploded', (e) => {
      sfx.play('explosion');
      this.shake(feel.shakeFlarePx, feel.shakeFlareSteps);
      this.blastList.push({ x: e.x, y: e.y, r: e.radius, t: 0 });
      this.addMark('scorch', e.x, e.y + 2, 0xffffff, feel.scorchSteps);
      this.flash(feel.flareFlashMs, 255, 255, 255);
      fx.burst(e.x, e.y, 18, PALETTE.orange, 0.8, 2.6, 18, 0.02, 2);
      fx.burst(e.x, e.y, 10, PALETTE.stoneLight, 0.3, 1.2, 36, -0.015, 2);
    });
    bus.on('rockBroken', (e) => fx.burst(e.x, e.y, 8, PALETTE.stone, 0.4, 1.6, 18, 0.05, 2));
    // Milestone 5: obstacles and hazards.
    bus.on('obstacleBroken', (e) => {
      sfx.play('hitWall');
      fx.burst(e.x, e.y, 10, OBSTACLE_BITS[e.tile] ?? PALETTE.stone, 0.4, 1.6, 18, 0.05, 2);
    });
    bus.on('obstacleHit', (e) => fx.burst(e.x, e.y, 3, PALETTE.rust, 0.3, 1, 10, 0.05));
    bus.on('lanternLit', (e) => {
      sfx.play('tellGlow');
      fx.burst(e.x, e.y, 10, PALETTE.yellow, 0.4, 1.4, 20, -0.02, 1);
    });
    bus.on('waterRose', () => {
      sfx.play('whoosh');
      this.shake(feel.shakeFlarePx, feel.shakeFlareSteps);
    });
    bus.on('handRose', (e) => {
      sfx.play('land');
      fx.burst(e.x, e.y, 10, PALETTE.waterLight, 0.5, 1.8, 18, 0.05, 1);
    });
    bus.on('greatLanternLit', (e) => {
      sfx.play('transform');
      this.flash(400, 255, 193, 77);
      this.waves.push({ x: e.x, y: e.y, r: 0, t: 0, color: PALETTE.amber });
      fx.burst(e.x, e.y - 8, 40, PALETTE.amber, 0.7, 2.6, 34, -0.03, 2);
    });
    bus.on('finaleEnding', () => {
      const at = this.world.finale.lantern ?? { x: this.world.room.width / 2, y: this.world.room.height / 2 };
      sfx.play('bossDeath');
      this.flash(700, 255, 242, 209);
      this.waves.push({ x: at.x, y: at.y, r: 0, t: 0, color: PALETTE.yellow });
      fx.burst(at.x, at.y - 8, 60, PALETTE.yellow, 0.8, 3, 50, -0.04, 2);
    });
    bus.on('lanternsDoused', () => {
      sfx.play('whoosh');
      this.flash(250, 0, 0, 0);
    });
    bus.on('shieldBlock', (e) => {
      sfx.play('hitWall');
      fx.burst(e.x, e.y, 5, PALETTE.brass, 0.3, 1.2, 10, 0.03);
    });
    bus.on('enemyVanish', (e) => fx.burst(e.x, e.y, 12, PALETTE.cream, 0.5, 1.4, 24, 0.02, 2));
    bus.on('bellTileRung', (e) => {
      sfx.play('tellGlow');
      this.waves.push({ x: e.x, y: e.y, r: 0, t: 0, color: PALETTE.amber });
    });
    bus.on('pistonSlam', (e) => {
      sfx.play('land');
      fx.burst(e.x, e.y, 6, PALETTE.silver, 0.3, 1.2, 12, 0.04);
    });
    bus.on('steamBurst', (e) => fx.burst(e.x, e.y, 14, PALETTE.cream, 0.2, 1.2, 30, -0.03, 2));
    bus.on('leakDrip', (e) => {
      fx.burst(e.x, e.y, 6, PALETTE.waterLight, 0.3, 1.1, 14, 0.04);
      this.ripples.push({ x: e.x, y: e.y, step: this.world.step });
    });
    bus.on('enemyHealed', (e) => fx.burst(e.x, e.y - 4, 2, PALETTE.violet, 0.2, 0.6, 14, -0.03));
    bus.on('bossPhase', (e) => {
      sfx.play('bossPhase');
      this.pushTo = { x: e.x, y: e.y, t: 0 };
      this.shake(feel.shakeFlarePx, feel.shakeFlareSteps);
      this.flash(150, 255, 242, 209);
      this.waves.push({ x: e.x, y: e.y, r: 0, t: 0, color: PALETTE.cream });
      fx.burst(e.x, e.y, 24, PALETTE.cream, 0.6, 2.4, 24, 0.02, 2);
    });
    bus.on('wallOpened', () => sfx.play('secretReveal'));
    bus.on('statueDestroyed', (e) => fx.burst(e.x, e.y - 6, 16, PALETTE.stoneLight, 0.5, 2.0, 22, 0.05, 2));
    bus.on('machineBroken', (e) => fx.burst(e.x, e.y - 6, 14, PALETTE.stoneLight, 0.5, 2.0, 22, 0.05, 2));
    // Gore is OK (ART_GUIDE "Look and feel"): a beggar caught by a flare leaves a dark splash.
    bus.on('npcKilled', (e) => fx.burst(e.x, e.y - 4, 18, PALETTE.hurtRed, 0.4, 1.8, 26, 0.06, 2));
    bus.on('npcLeft', (e) => fx.burst(e.x, e.y - 6, 10, PALETTE.wax, 0.3, 1.2, 18, -0.03));
    bus.on('npcUsed', (e) => {
      const machine = this.services.data.npcs.get(e.id)?.kind === 'machine';
      sfx.play(machine ? 'machineSpin' : e.paid ? 'payout' : 'pickup');
      if (e.paid) fx.burst(e.x, e.y - 8, 6, PALETTE.yellow, 0.3, 1.0, 10, -0.02);
    });
    bus.on('altarUsed', (e) => {
      sfx.play('playerHurt');
      fx.burst(e.x, e.y - 6, 8, PALETTE.hurtRed, 0.3, 1.2, 16, 0.05);
    });
    bus.on('cupsResult', (e) => sfx.play(e.won ? 'pickupKey' : 'pickup'));
    bus.on('pedestalCrumbled', (e) => fx.burst(e.x, e.y - 6, 14, PALETTE.stoneLight, 0.5, 1.6, 22, 0.05, 2));
    bus.on('graceLightHit', (e) => fx.burst(e.x, e.y, 8, PALETTE.cream, 0.3, 1.2, 14, -0.02));
    bus.on('alcoveRolled', (e) => {
      if (e.opened) sfx.play('alcoveAppear');
    });
    bus.on('revived', (e) => {
      this.flash(300, 255, 242, 209);
      fx.burst(e.x, e.y - 4, 20, PALETTE.yellow, 0.5, 2.0, 24, -0.03);
    });
    bus.on('roomChanged', () => this.showRoom());
    // Synergies (milestone 4).
    bus.on('shotExploded', (e) => {
      sfx.play('blast');
      this.blastList.push({ x: e.x, y: e.y, r: e.radius, t: 0 });
      fx.burst(e.x, e.y, 8, PALETTE.orange, 0.5, 1.8, 14, 0.02);
    });
    bus.on('shotBounced', (e) => fx.burst(e.x, e.y - 3, 3, PALETTE.teal, 0.2, 0.8, 6));
    bus.on('shotBlocked', (e) => fx.burst(e.x, e.y, 4, PALETTE.brass, 0.3, 1.0, 8));
    bus.on('chainZap', (e) => {
      sfx.play('zap');
      this.zaps.push({ ...e, t: 0 });
    });
    bus.on('ringWave', (e) => {
      sfx.play('bell');
      this.waves.push({ x: e.x, y: e.y, r: e.radius, t: 0, color: PALETTE.brass });
      this.shake(1, 4);
    });
    bus.on('bellRung', (e) => {
      sfx.play('bell');
      this.waves.push({ x: e.x, y: e.y, r: 200, t: 0, color: PALETTE.brass });
    });
    bus.on('snuffed', (e) => {
      sfx.play('activeUse');
      this.waves.push({ x: e.x, y: e.y, r: 200, t: 0, color: PALETTE.ink });
    });
    bus.on('statusApplied', (e) => {
      if (e.effect === 'freeze') sfx.play('freeze');
      const c = STATUS_COLOR[e.effect as StatusKind] ?? PALETTE.white;
      fx.burst(e.x, e.y - 4, 6, c, 0.3, 1.0, 12, -0.02);
    });
    bus.on('enemyShattered', (e) => {
      sfx.play('freeze');
      fx.burst(e.x, e.y, 14, PALETTE.cyan, 0.6, 2.0, 16, 0.03);
    });
    bus.on('flaskBurst', (e) => {
      sfx.play('blast');
      fx.burst(e.x, e.y, 16, PALETTE.orange, 0.6, 2.0, 18, -0.02);
    });
    bus.on('sootCloud', (e) => fx.burst(e.x, e.y, 18, PALETTE.ink, 0.5, 1.6, 30, -0.01, 2));
    bus.on('mothSpawned', (e) => fx.burst(e.x, e.y - 6, 8, PALETTE.violetGray, 0.4, 1.2, 14, -0.02));
    bus.on('timeSlow', (e) => {
      sfx.play('chargeFull');
      const p = this.world.player;
      this.waves.push({ x: p.x, y: p.y, r: e.radius, t: 0, color: PALETTE.brass });
    });
    bus.on('beamCharged', () => sfx.play('beamReady'));
    bus.on('beamFired', () => {
      sfx.play('beam');
      this.shake(1, 6);
    });
    bus.on('bladeCaught', () => sfx.play('whoosh'));
    bus.on('activeUsed', () => sfx.play('activeUse'));
    bus.on('activeFailed', () => sfx.play('deny'));
    bus.on('activeCharged', (e) => {
      if (e.full) sfx.play('chargeFull');
    });
    bus.on('dashed', (e) => {
      sfx.play('dash');
      fx.burst(e.x, e.y, 10, PALETTE.cream, 0.4, 1.4, 10);
    });
    bus.on('jarCaptured', (e) => {
      if (e.gears) sfx.play('pickupGear');
    });
    bus.on('rewound', () => {
      sfx.play('trapdoor');
      this.particles.clear();
    });
    bus.on('transformed', () => {
      sfx.play('transform');
      this.spinSteps = feel.transformSpinSteps;
      const p = this.world.player;
      fx.burst(p.x, p.y - 6, 30, PALETTE.yellow, 0.6, 2.4, 30, -0.03, 2);
      this.waves.push({ x: p.x, y: p.y, r: 48, t: 0, color: PALETTE.yellow });
    });
    bus.on('enemyHurt', (e) => {
      // Burns, blasts and the like have no shot behind them: give them their own sound.
      if (e.damage > 0 && this.lastShotHit !== this.world.step) sfx.play('enemyHurt');
      if (!this.services.settings.damageNumbers || e.damage <= 0) return;
      const v = Math.round(e.damage * 10) / 10;
      // Jitter so a stream of hits doesn't stack into one number.
      const jx = this.cosmetic.range(-4, 4);
      this.dmgNums.push({ x: e.x + jx, y: e.y - 8, text: String(v), t: 0, big: e.damage >= e.maxHp * 0.25 });
      if (this.dmgNums.length > 40) this.dmgNums.shift();
    });
    bus.on('runEnded', (e) => {
      if (this.gameOverShown) return;
      this.gameOverShown = true;
      // The tutorial is practice: nothing is recorded, earned or saved.
      const end =
        this.mode === TUTORIAL_MODE ? { unlocks: [], marks: [], newMarks: [], score: 0 } : this.recordEnd(e);
      const inv = this.world.inventory;
      const d: GameOverData = {
        unlocks: end.unlocks,
        mode: this.mode,
        score: end.score,
        marks: end.marks,
        newMarks: end.newMarks,
        ending: e.ending,
        character: this.world.character.id,
        items: [...(inv.active ? [inv.active.item] : []), ...inv.items].map((i) => `item_${i.id}`),
        won: e.won,
        cause: e.cause,
        steps: e.steps,
        floor: e.floor,
        floorName: this.world.floorName(e.floor),
        kills: e.kills,
        seed: this.world.seed,
        summary: buildSummary(this.world),
      };
      // The run's music gives way to the ending's.
      this.musicHeld = true;
      this.services.music.setCombat(false);
      // Finishing the tutorial isn't a death: it gets the title's tune, which carries on into the menus.
      this.services.music.play(e.won ? 'victory' : e.ending === 'tutorial' ? 'title' : 'gameover');
      // A win plays its ending's panels first (§2), then the victory screen.
      const panels = e.won ? this.services.data.story.endings[e.ending] : undefined;
      if (panels?.length) {
        const story: StoryData = { panels, then: { scene: 'GameOver', data: d } };
        this.scene.launch('Story', story);
      } else this.scene.launch('GameOver', d);
    });
  }

  /** Draws the live room: background (made once per room), door leaves and trapdoor. */
  private showRoom(): void {
    const w = this.world;
    const room = w.room;
    // Broken rocks and opened walls change the picture, so they're part of the key.
    const base = `room_${w.seed}_${w.floor}_${w.roomIndex}_`;
    // The tutorial's floor writing names buttons, so it follows the device in hand when the room is drawn.
    const lesson = w.tutorial?.rooms[w.roomIndex];
    const padHint = this.services.input.lastDevice === 'gamepad' ? lesson?.hintPad : undefined;
    const first = w.floor === 1 && w.roomIndex === w.layout.startIndex;
    // The first room's floor writing names thumbs or keys by the last thing used, as the HUD's hint line does.
    const thumbs = first && this.services.input.usingTouch;
    const key = `${base}${w.roomState.brokenTiles.length}_${room.doors.length}_${room.revealed ? 1 : 0}${room.chalked ? 'c' : ''}${padHint ? 'p' : ''}${thumbs ? 't' : ''}`;
    if (!this.roomTextures.has(key)) {
      generateRoomTexture(
        this,
        key,
        room,
        w.tutorial
          ? (padHint ?? lesson?.hint ?? [])
          : first
            ? thumbs
              ? ['LEFT THUMB  MOVE', 'RIGHT THUMB  SHOOT', 'FLARE  BUTTON']
              : ['WASD  MOVE', 'ARROWS  SHOOT', 'E  FLARE', 'TAB  MAP']
            : [],
        w.layout.biome,
      );
      this.roomTextures.set(key, w.floor);
    }
    // Throw away the previous floor's rooms (none of them is on screen any more).
    // …and this room's older pictures.
    for (const [k, floor] of this.roomTextures) {
      if (k === key || k === this.prevRoomImage.texture.key) continue;
      if (floor === w.floor && !k.startsWith(base)) continue;
      if (this.textures.exists(k)) this.textures.remove(k);
      this.roomTextures.delete(k);
    }
    if (w.cutscene !== 'transition') this.prevRoomImage.setVisible(false);
    this.roomImage.setTexture(key);
    const biomeDark = !!this.services.data.biomes.find((b) => b.id === w.layout.biome)?.dark;
    // Gloom (§17) darkens any floor, and shrinks Wick's light further on one that's dark already.
    const gloom = w.omen?.id === 'gloom';
    this.dark = biomeDark || gloom;
    const om = this.services.data.tuning.omens;
    this.lightTiles = gloom
      ? biomeDark
        ? om.gloomLightTilesDark
        : om.gloomLightTiles
      : this.services.data.tuning.darkness.lightRadiusTiles;
    this.fungus = [];
    // What a fight leaves on the floor goes when Wick leaves the room, not when the room's picture is redrawn
    // (a rock breaking, a wall opening, the Alcove's door appearing).
    const here = `${w.floor}_${w.roomIndex}`;
    if (here !== this.shownRoom) {
      this.shownRoom = here;
      this.inkDots.length = 0;
      this.corpses.length = 0;
      this.fizzles.length = 0;
      this.stains.length = 0;
      this.pops.length = 0;
      this.ripples.length = 0;
      this.attackShow.clear();
    }
    this.lanterns = [];
    for (let i = 0; i < room.tiles.length; i++)
      if (room.tiles[i] === TILE_LANTERN) this.lanterns.push(i);
      else if (room.tiles[i] === TILE_FUNGUS)
        this.fungus.push({
          x: ((i % room.cols) + 0.5) * room.tile,
          y: (Math.floor(i / room.cols) + 0.5) * room.tile,
        });
    const T = room.tile;
    this.doorLeaves.forEach((img, i) => {
      const d = room.doors[i];
      this.tweens.killTweensOf(img);
      if (!d) {
        img.setVisible(false);
        return;
      }
      const t = room.slotTile(d.slot);
      img
        .setTexture(`door_${d.style}`)
        .setPosition((t.tx + 0.5) * T, (t.ty + 0.5) * T)
        .setRotation(SIDE_ANGLE[d.side])
        .setScale(1)
        .setAlpha(1)
        .setVisible(!room.doorsOpen || !!d.locked);
      const lock = this.padlocks[i]!;
      this.tweens.killTweensOf(lock);
      lock
        .setPosition((t.tx + 0.5) * T, (t.ty + 0.5) * T)
        .setAlpha(1)
        .setScale(1)
        .setVisible(!!d.locked);
    });
    for (let i = room.doors.length; i < this.padlocks.length; i++) this.padlocks[i]!.setVisible(false);
    this.tweens.killTweensOf(this.trapdoor);
    if (room.trapdoor) this.trapdoor.setPosition((room.trapdoor.tx + 0.5) * T, (room.trapdoor.ty + 0.5) * T);
    this.trapdoor.setScale(1).setVisible(room.trapdoorOpen);
    this.tweens.killTweensOf(this.hatch);
    this.hatch.setScale(1).setVisible(false);
    this.hatchLabel.setVisible(false);
    if (room.hatch && room.trapdoorOpen)
      this.placeHatch((room.hatch.tx + 0.5) * T, (room.hatch.ty + 0.5) * T, room.hatch.biome);
  }

  /** Shows the hatch to an alternate path, with the name of the biome below it. */
  private placeHatch(x: number, y: number, biome: string): void {
    const name = this.services.data.biomes.find((b) => b.id === biome)?.name ?? biome;
    this.hatch.setPosition(x, y).setVisible(true);
    this.hatchLabel
      .setText(name.replace(/^The /, '').toUpperCase())
      .setPosition(Math.round(x), Math.round(y - 10))
      .setVisible(true);
  }

  private animateDoors(open: boolean): void {
    const doors = this.world.room.doors;
    this.doorLeaves.forEach((img, i) => {
      if (!doors[i] || doors[i].locked) return;
      this.tweens.killTweensOf(img);
      img.setVisible(true);
      // Leaves swing in from (or out to) the wall: squash along the door's depth.
      img.setScale(1, open ? 1 : 0.1).setAlpha(open ? 1 : 0.4);
      this.tweens.add({
        targets: img,
        scaleY: open ? 0.1 : 1,
        alpha: open ? 0 : 1,
        duration: open ? 220 : 120,
        ease: open ? 'Quad.In' : 'Quad.Out',
        onComplete: () => img.setVisible(!open).setScale(1).setAlpha(1),
      });
    });
  }

  /** A key opened a locked door: the padlock pops off and the leaf swings open. */
  private unlockDoorLeaf(slot: number): void {
    const i = this.world.room.doors.findIndex((d) => d.slot === slot);
    const img = this.doorLeaves[i];
    const lock = this.padlocks[i];
    if (!img || !lock) return;
    this.tweens.killTweensOf(lock);
    this.tweens.add({
      targets: lock,
      y: lock.y - 8,
      alpha: 0,
      duration: 300,
      ease: 'Quad.Out',
      onComplete: () => lock.setVisible(false),
    });
    if (!this.world.room.doorsOpen) return;
    this.tweens.killTweensOf(img);
    this.tweens.add({
      targets: img,
      scaleY: 0.1,
      alpha: 0,
      duration: 220,
      ease: 'Quad.In',
      onComplete: () => img.setVisible(false).setScale(1).setAlpha(1),
    });
  }

  private shake(px: number, steps: number): void {
    if (px >= this.shakeAmp || this.shakeSteps <= 0) {
      this.shakeAmp = px;
      this.shakeSteps = steps;
    }
  }

  /** Cosmetic per-step updates (skipped during hit-stop so the freeze reads). */
  private stepCosmetics(): void {
    this.particles.step();
    if (this.shakeSteps > 0) this.shakeSteps--;
    if (this.hurtSteps > 0) this.hurtSteps--;
    if (this.twinHurtSteps > 0) this.twinHurtSteps--;
    if (this.holdSteps > 0) this.holdSteps--;
    for (const c of this.corpses) c.t++;
    for (const m of this.stains) m.t++;
    for (const o of this.pops) o.t++;
    for (const f of this.fizzles) {
      f.t++;
      f.x += (f.vx / this.loop.hz) * FIZZLE_DRIFT;
      f.y += (f.vy / this.loop.hz) * FIZZLE_DRIFT;
    }
    while (this.fizzles.length && this.fizzles[0]!.t >= FIZZLE_STEPS) this.fizzles.shift();
    if (this.spinSteps > 0) this.spinSteps--;
    if (this.pushTo && ++this.pushTo.t >= this.services.data.tuning.feel.phasePushSteps) this.pushTo = null;
    while (this.pops.length && this.pops[0]!.t >= 8) this.pops.shift();
    if (this.muzzleSteps > 0) this.muzzleSteps--;
    for (const b of this.blastList) b.t++;
    this.blastList = this.blastList.filter((b) => b.t < 14);
    for (const v of this.waves) v.t++;
    this.waves = this.waves.filter((v) => v.t < 16);
    for (const z of this.zaps) z.t++;
    this.zaps = this.zaps.filter((z) => z.t < 6);
    for (const n of this.dmgNums) n.t++;
    if (this.dmgNums.length && this.dmgNums[0]!.t >= DAMAGE_NUMBER_STEPS)
      this.dmgNums = this.dmgNums.filter((n) => n.t < DAMAGE_NUMBER_STEPS);
    // Burning enemies and fire patches give off embers.
    const w = this.world;
    if (w.step % 5 === 0) {
      for (const e of w.enemies.items)
        if (e.active && e.burn > 0)
          this.particles.spawn(
            e.x + this.cosmetic.range(-3, 3),
            e.y - 6,
            0,
            -0.5,
            14,
            PALETTE.orange,
            -0.01,
            1,
          );
      for (const a of w.areas)
        if (a.kind !== 'trail' && a.kind !== 'soot')
          this.particles.spawn(
            a.x + this.cosmetic.range(-a.radius, a.radius) * 0.7,
            a.y + this.cosmetic.range(-a.radius, a.radius) * 0.5,
            0,
            -0.4,
            16,
            a.kind === 'fire' ? PALETTE.amber : PALETTE.orange,
            -0.01,
            1,
          );
    }
    for (const f of this.world.flares)
      if (this.world.step % 4 === 0)
        this.particles.spawn(
          f.x + 2,
          f.y - 9,
          this.cosmetic.range(-0.3, 0.3),
          -0.6,
          10,
          PALETTE.yellow,
          0.03,
          1,
        );
    const p = this.world.player;
    const feel = this.services.data.tuning.feel;
    if (p.state === 'alive' && p.health.totalHalves <= feel.lowHealthHalves) {
      if (this.heartbeat <= 0) {
        this.services.synth.play('heartbeat');
        this.heartbeat = feel.heartbeatSteps;
      }
      this.heartbeat--;
    }
    if (p.state === 'dying' && this.world.step % 3 === 0) {
      this.particles.spawn(
        p.x + this.cosmetic.range(-2, 2),
        p.y - 6,
        this.cosmetic.range(-0.2, 0.2),
        -0.5,
        30,
        PALETTE.stoneLight,
        -0.01,
        2,
      );
    }
  }

  // ------------------------------------------------------------------ drawing

  /**
   * Floor a leak has wet, drawn as puddles: a blob on each wet tile, joined to wet neighbours, with a dark rim, a
   * shine and a glint now and then. They spread for a moment as the drop lands and shrink as they dry. Shapes are
   * drawn opaque in layers so overlapping blobs don't stack into darker seams.
   */
  private drawPuddles(g: Phaser.GameObjects.Graphics): void {
    const w = this.world;
    const room = w.room;
    const T = room.tile;
    const wetSteps = w.tuning.hazards.leak.wetSteps;
    const cols = room.cols;
    const radius = (i: number): number => {
      const left = room.wet[i]!;
      if (left === 0 || room.tiles[i] !== TILE_FLOOR) return 0;
      const spread = Math.min(1, (wetSteps - left + 1) / PUDDLE_SPREAD_STEPS);
      const dry = Math.min(1, left / PUDDLE_DRY_STEPS);
      return (T / 2 - 1.5 + jitter(i, 0) * 1.2) * Math.min(spread, dry);
    };
    const wet: { i: number; x: number; y: number; r: number }[] = [];
    for (let i = 0; i < room.wet.length; i++) {
      const r = radius(i);
      if (r < 1) continue;
      const tx = i % cols;
      const ty = (i - tx) / cols;
      wet.push({ i, x: tx * T + T / 2 + jitter(i, 1), y: ty * T + T / 2 + jitter(i, 2), r });
    }
    if (wet.length === 0) return;
    const layer = (color: number, grow: number): void => {
      g.fillStyle(color, 1);
      for (const p of wet) {
        g.fillCircle(p.x, p.y, p.r + grow);
        // Joined to the wet tile to the right and below: a band as wide as the smaller blob.
        const tx = p.i % cols;
        const right = tx + 1 < cols ? radius(p.i + 1) : 0;
        const down = radius(p.i + cols);
        if (right >= 1) {
          const h = Math.min(p.r, right) * 0.8 + grow;
          g.fillRect(p.x, p.y - h, T + jitter(p.i + 1, 1) - jitter(p.i, 1), h * 2);
        }
        if (down >= 1) {
          const h = Math.min(p.r, down) * 0.8 + grow;
          g.fillRect(p.x - h, p.y, h * 2, T + jitter(p.i + cols, 2) - jitter(p.i, 2));
        }
        // Four wet tiles round a corner: fill the middle, or it shows as a dry hole.
        if (right >= 1 && down >= 1 && radius(p.i + cols + 1) >= 1) g.fillRect(p.x, p.y, T, T);
        // Lumps on the edges that face dry floor, so the outline isn't a plain circle.
        for (let d = 0; d < 4; d++) {
          const n = p.i + [1, cols, -1, -cols][d]!;
          if (n >= 0 && n < room.wet.length && radius(n) >= 1) continue;
          const lump = p.r * (0.42 + 0.18 * jitter(p.i, 3 + d));
          const out = p.r * (0.55 + 0.15 * jitter(p.i, 7 + d));
          const side = jitter(p.i, 11 + d) * p.r * 0.45;
          const dx = d === 0 ? 1 : d === 2 ? -1 : 0;
          const dy = d === 1 ? 1 : d === 3 ? -1 : 0;
          g.fillCircle(p.x + dx * out - dy * side, p.y + dy * out + dx * side, lump + grow);
        }
      }
    };
    layer(PUDDLE_RIM, 1);
    layer(PUDDLE_BODY, 0);
    layer(PUDDLE_DEEP, -3);
    // Shine: a short streak up and to the left of each blob, and a glint that comes and goes.
    for (const p of wet) {
      // Not every tile, and not in the same spot, or the streaks line up in a grid.
      if (p.r < 4 || jitter(p.i, 5) < -0.25) continue;
      const sx = Math.round(p.x - p.r * (0.45 + 0.3 * jitter(p.i, 6)));
      const sy = Math.round(p.y - p.r * (0.4 + 0.3 * jitter(p.i, 7)));
      g.fillStyle(PUDDLE_SHINE, 0.9).fillRect(sx, sy, 3, 1);
      g.fillStyle(PUDDLE_SHINE, 0.6).fillRect(sx + 4, sy, 1, 1);
      if ((w.step + p.i * 13) % 80 < 10) g.fillStyle(PALETTE.silver, 0.9).fillRect(sx + 1, sy - 1, 1, 1);
    }
    // Rings where the drop just landed.
    for (const r of this.ripples) {
      const age = w.step - r.step;
      if (age < 0 || age >= RIPPLE_STEPS) continue;
      const f = age / RIPPLE_STEPS;
      g.lineStyle(1, PUDDLE_SHINE, 0.7 * (1 - f)).strokeCircle(r.x, r.y, 2 + f * T * 1.2);
    }
    this.ripples = this.ripples.filter((r) => w.step - r.step < RIPPLE_STEPS);
  }

  /** Little splashes at Wick's feet: a bigger one stepping into water, then drops as he wades. */
  private splashWade(): void {
    const w = this.world;
    const p = w.player;
    if (w.step === this.wadeStep) return;
    this.wadeStep = w.step;
    const wading = p.onWater && p.state !== 'dead';
    if (wading && !this.wasWading) {
      this.particles.burst(p.x, p.y + 4, 7, PALETTE.waterLight, 0.4, 1.3, 12, 0.06);
      this.particles.burst(p.x, p.y + 4, 3, PALETTE.silver, 0.3, 0.9, 10, 0.06);
      this.services.synth.play('splash');
    } else if (wading && Math.hypot(p.vx, p.vy) > 0.2 && w.step % WADE_DROP_STEPS === 0)
      this.particles.burst(p.x, p.y + 5, 2, PALETTE.waterLight, 0.2, 0.7, 10, 0.05);
    this.wasWading = wading;
  }

  /** Live hazards over the room picture: wet floor, pistons, steam and drips. */
  private drawHazards(): void {
    const w = this.world;
    const g = this.hazardGfx;
    g.clear();
    const room = w.room;
    const T = room.tile;
    this.drawPuddles(g);
    // Ink trails (Inkblots, ink waves), fading as they dry. Wax in the Chandlery (the biome's trailColor).
    const tc = w.biomeAt().trailColor;
    const trailColor = tc && isPaletteKey(tc) ? PALETTE[tc] : PALETTE.ink;
    const trailAlpha = trailColor === PALETTE.ink ? 0.5 : 0.32;
    for (let i = 0; i < room.inked.length; i++) {
      const left = room.inked[i]!;
      if (left === 0) continue;
      const tx = i % room.cols;
      const ty = (i - tx) / room.cols;
      g.fillStyle(trailColor, 0.35 * (trailAlpha / 0.5) + trailAlpha * Math.min(1, left / 60));
      g.fillRoundedRect(tx * T + 1, ty * T + 1, T - 2, T - 2, 4);
    }
    // Lit lanterns burn; unlit ones glint now and then.
    for (let i = 0; i < room.tiles.length; i++) {
      if (room.tiles[i] !== TILE_LANTERN) continue;
      const x = ((i % room.cols) + 0.5) * T;
      const y = (Math.floor(i / room.cols) + 0.5) * T;
      if (room.lit.has(i)) {
        const f = 0.8 + 0.2 * Math.sin(w.step * 0.4 + i);
        g.fillStyle(PALETTE.orange, 0.9).fillRect(x - 2, y - 2, 4, 5);
        g.fillStyle(PALETTE.yellow, f).fillRect(x - 1, y - 1, 2, 3);
      } else if ((w.step + i * 7) % 90 < 6) g.fillStyle(PALETTE.silver, 0.6).fillRect(x + 1, y - 3, 1, 1);
    }
    // Glowing shots lit the floor where they landed.
    for (const l of w.lightSpots) {
      g.fillStyle(PALETTE.cyan, 0.18 * (l.t / l.total));
      g.fillCircle(l.x, l.y, 6);
    }
    const pulse = 0.5 + 0.5 * Math.sin(w.step * 0.6);
    // Matron Cistern's ripples: where the water is about to come.
    const fw = w.floodWarning;
    if (fw) {
      const k = 1 - fw.steps / fw.total;
      g.lineStyle(1, PALETTE.waterLight, 0.35 + 0.4 * pulse);
      for (let y = T * 1.5; y < room.height - T; y += T)
        for (let x = fw.x0 + T / 2; x < fw.x1; x += T) g.strokeCircle(x, y, 2 + k * 5);
    }
    for (const h of w.hazards) {
      const phase = hazardPhase(w, h);
      const x0 = h.tx * T;
      const y0 = h.ty * T;
      if (h.kind === 'piston' && h.manual && phase === 'idle') {
        // A boss's pistons have no plate in the room picture: draw it.
        g.fillStyle(PALETTE.outline, 1).fillRect(x0 + 1, y0 + 1, T - 2, T - 2);
        g.fillStyle(PALETTE.slate, 1).fillRect(x0 + 2, y0 + 2, T - 4, T - 4);
      }
      if (h.kind === 'piston') {
        if (phase === 'tell') {
          g.lineStyle(1, PALETTE.amber, 0.5 + 0.5 * pulse);
          g.strokeRect(x0 + 1.5, y0 + 1.5, T - 3, T - 3);
        } else if (phase === 'active') {
          g.fillStyle(PALETTE.outline, 1).fillRect(x0 + 1, y0 - 3, T - 2, T + 2);
          g.fillStyle(PALETTE.silver, 1).fillRect(x0 + 2, y0 - 2, T - 4, T - 2);
          g.fillStyle(PALETTE.white, 1).fillRect(x0 + 2, y0 - 2, T - 4, 2);
        }
      } else if (h.kind === 'steam_vent') {
        if (phase === 'tell') {
          g.fillStyle(PALETTE.cream, 0.25 + 0.25 * pulse);
          g.fillCircle(h.x, h.y - 2, 3 + pulse * 2);
        } else if (phase === 'active') {
          const r = w.tuning.hazards.steamVent.radiusTiles * T;
          g.fillStyle(PALETTE.cream, 0.35).fillCircle(h.x, h.y, r);
          g.fillStyle(PALETTE.white, 0.25).fillCircle(h.x, h.y - 3, r * 0.6);
        }
      } else if (h.kind === 'leak' && phase === 'tell') {
        // The drop falls from the ceiling onto the leak.
        const l = w.tuning.hazards.leak;
        const t = (h.t % h.period) - (h.period - l.dripSteps);
        const fall = (t / l.dripSteps) * 40;
        g.fillStyle(PALETTE.waterLight, 0.9).fillRect(h.x - 1, h.y - 40 + fall, 2, 3);
      }
    }
  }

  private draw(alpha: number): void {
    const w = this.world;
    const lerp = (a: number, b: number): number => a + (b - a) * alpha;
    const cam = this.cameras.main;
    // Big rooms are bigger than the screen: the camera follows Wick, kept inside the room.
    const fp = w.player;
    let followX = Math.max(0, Math.min(w.room.width - BASE_WIDTH, lerp(fp.px, fp.x) - BASE_WIDTH / 2));
    let followY = Math.max(0, Math.min(w.room.height - BASE_HEIGHT, lerp(fp.py, fp.y) - BASE_HEIGHT / 2));
    if (this.pushTo) {
      // A boss's new phase: lean toward it, out and back.
      const pf = this.services.data.tuning.feel;
      const k = Math.sin(Math.PI * Math.min(1, this.pushTo.t / pf.phasePushSteps)) * pf.phasePushPx;
      const dx = this.pushTo.x - (followX + BASE_WIDTH / 2);
      const dy = this.pushTo.y - (followY + BASE_HEIGHT / 2);
      const d = Math.hypot(dx, dy);
      if (d > 1) {
        followX += (dx / d) * k;
        followY += (dy / d) * k;
      }
    }
    if (w.cutscene === 'transition') {
      // Slide from the old room to the new one (eased).
      const t = Math.min(1, (w.cutsceneTotal - w.cutsceneSteps + alpha) / w.cutsceneTotal);
      const k = 1 - t * t * (3 - 2 * t);
      cam.setScroll(
        Math.round(followX + (this.slideX - followX) * k),
        Math.round(followY + (this.slideY - followY) * k),
      );
      this.prevRoomImage.setVisible(true);
    } else if (this.shakeSteps > 0) {
      this.prevRoomImage.setVisible(false);
      const amp = this.shakeAmp * this.services.settings.screenShake;
      cam.setScroll(
        Math.round(followX + this.cosmetic.range(-amp, amp)),
        Math.round(followY + this.cosmetic.range(-amp, amp)),
      );
    } else {
      this.prevRoomImage.setVisible(false);
      cam.setScroll(Math.round(followX), Math.round(followY));
    }
    this.drawHazards();
    this.splashWade();

    // Player
    const p = w.player;
    const tp = this.services.data.tuning.player;
    let x = lerp(p.px, p.x);
    let y = lerp(p.py, p.y);
    this.playerShadow.setPosition(Math.round(x), Math.round(y + 5));
    if (p.recoil > 0) {
      x -= DIR_X[p.recoilDir] ?? 0;
      y -= DIR_Y[p.recoilDir] ?? 0;
    }
    const feel = this.services.data.tuning.feel;
    const lowHealth = p.health.totalHalves <= feel.lowHealthHalves;
    const flicker = 1 + Math.sin(w.step * 0.3) * 0.03 + this.cosmetic.range(-0.02, 0.02);
    // A flame low on wax burns small.
    const scale = p.state === 'dead' ? 0 : lowHealth ? 0.84 : 1;
    // Which frame: dying, hurt, holding an item up, the kick of a shot, walking or idling.
    const dir = 'durdl'[p.shooting || p.facing] ?? 'd';
    let frame: string;
    if (p.state === 'dying') {
      const t = 1 - p.deathTimer / tp.deathSteps;
      frame = `death_${Math.max(0, Math.min(7, Math.floor(t * 8)))}`;
    } else if (this.hurtSteps > 0) frame = `hurt_${Math.floor(this.hurtSteps / 4) % 2}`;
    else if (this.holdSteps > 0) frame = 'hold';
    else if (p.recoil > 0) frame = `shoot_${dir}_${p.recoil > 1 ? 0 : 1}`;
    else if (Math.hypot(p.vx, p.vy) > 12)
      frame = `walk_${dir}_${Math.floor(w.runSteps / feel.walkFrameSteps) % 4}`;
    else frame = `idle_${dir}_${Math.floor(w.step / feel.idleFrameSteps) % 4}`;
    setArt(this.playerSprite, `${this.charArt}.${frame}`);
    this.playerSprite.setPosition(Math.round(x), Math.round(y + 6));
    // Transforming: he spins (the sprite turns edge-on and back, twice).
    const spin =
      this.spinSteps > 0 ? Math.cos((1 - this.spinSteps / feel.transformSpinSteps) * Math.PI * 4) : 1;
    this.playerSprite.setScale(scale * spin, scale);
    const flickerPeriod = Math.max(1, Math.round(this.loop.hz / (2 * tp.flickerHz)));
    const blink = p.invuln > 0 && p.state === 'alive' && Math.floor(p.invuln / flickerPeriod) % 2 === 1;
    this.playerSprite.setAlpha(blink ? 0.25 : 1);
    if (this.hurtSteps > feel.hurtVignetteSteps - 4) this.playerSprite.setTintFill(PALETTE.white);
    else if (w.inkStain > 0) this.playerSprite.setTint(0x9a90c8);
    else this.playerSprite.clearTint();
    this.holdItem.setVisible(this.holdSteps > 0 && p.state === 'alive');
    if (this.holdSteps > 0) {
      const rise = Math.min(1, (feel.itemHoldSteps - this.holdSteps) / 5);
      this.holdItem.setPosition(Math.round(x), Math.round(y - 14 - rise * 8));
    }
    this.playerShadow.setVisible(p.state !== 'dead');
    this.drawTwin(lerp);
    this.light
      .setPosition(Math.round(x), Math.round(y - 4))
      .setAlpha((lowHealth ? 0.22 : 0.35) * flicker * scale);
    this.darkness.setPosition(Math.round(x), Math.round(y));
    this.muzzle.setVisible(this.muzzleSteps > 0);
    this.costumes.begin();
    if (p.state !== 'dead')
      for (const t of w.transformations) {
        const c = this.costumes.get(`costume_${t.id}`);
        c.setOrigin(0.5, 1)
          .setPosition(Math.round(x), Math.round(y + 6))
          .setScale(scale)
          .setAlpha(blink || p.state === 'dying' ? 0.25 : 1);
      }
    this.costumes.end();

    // Marks on the floor
    this.markSprites.begin();
    for (const m of this.stains) {
      const left = m.life - m.t;
      if (left <= 0) continue;
      const img = this.markSprites.get(m.key).setPosition(Math.round(m.x), Math.round(m.y));
      img.setTint(m.tint).setFlipX(m.flip);
      img.setAlpha(feel.markAlpha * Math.min(1, left / Math.min(feel.markFadeSteps, m.life), (m.t + 2) / 8));
    }
    this.markSprites.end();
    for (let i = this.stains.length - 1; i >= 0; i--)
      if (this.stains[i]!.t >= this.stains[i]!.life) this.stains.splice(i, 1);

    // What the fallen leave behind
    this.corpseSprites.begin();
    for (const c of this.corpses) {
      const playing = Math.floor(c.t / feel.deathFrameSteps);
      const left = feel.corpseSteps - c.t;
      if (left <= 0) continue;
      const img = this.corpseSprites.get(`${c.key}.death_${Math.min(c.frames - 1, playing)}`);
      img.setOrigin(0.5, 1).setPosition(Math.round(c.x), Math.round(c.y));
      // Above the others while it bursts; on the floor once it's a puddle.
      img.setDepth(playing < c.frames ? 10 + c.y * 0.001 : 6);
      img.setAlpha(playing < c.frames ? 1 : Math.min(0.8, left / 200));
    }
    this.corpseSprites.end();
    while (this.corpses.length && this.corpses[0]!.t >= feel.corpseSteps) this.corpses.shift();

    // Enemies
    this.shadows.begin();
    this.marks.begin();
    this.enemySprites.begin();
    this.rings.begin();
    this.statusIcons.begin();
    for (const e of w.enemies.items) {
      if (!e.active) continue;
      const ex = lerp(e.px, e.x);
      const ey = lerp(e.py, e.y);
      if (e.hidden) {
        // Underground: only the dust ring where it will come up.
        if (e.hasMark) {
          const m = this.marks.get();
          m.setPosition(Math.round(e.markX), Math.round(e.markY + e.radius - 1));
          m.setAlpha(0.45 + 0.35 * Math.sin(w.step * 0.5));
          m.setScale((e.radius * 2) / 16);
        }
        continue;
      }
      const sh = this.shadows.get();
      sh.setPosition(Math.round(ex), Math.round(ey + e.radius - 1));
      sh.setScale(((e.radius * 2) / 14) * (1 - e.z / 30), 1);
      if (e.hasMark) {
        const m = this.marks.get();
        m.setPosition(Math.round(e.markX), Math.round(e.markY + e.radius - 1));
        m.setAlpha(0.45 + 0.35 * Math.sin(w.step * 0.5));
        m.setScale((e.radius * 2) / 16);
      }
      // Which frame: winding up, attacking, moving or idling (sprites without frames show their one picture).
      const art = `enemy_${e.def.id}`;
      let pose = '';
      if (hasArt(this, `${art}.tell`)) {
        if (e.tell && e.busy !== 0) pose = '.tell';
        else if ((this.attackShow.get(e.id) ?? 0) > w.step || e.airborne) pose = '.attack';
        else if (Math.abs(e.x - e.px) + Math.abs(e.y - e.py) > 0.2)
          pose = `.move_${Math.floor((w.step + e.id * 3) / 8) % 2}`;
        else pose = `.idle_${Math.floor((w.step + e.id * 5) / 16) % 2}`;
      }
      const img = this.enemySprites.get(art + pose);
      const drawn = pose !== '';
      let sx = 1;
      let sy = 1;
      let ox = 0;
      if (e.tell === 'crouch') {
        sx = 1 + 0.25 * e.tellProgress;
        sy = 1 - 0.3 * e.tellProgress;
      } else if (e.tell === 'wobble') {
        ox = Math.sin(w.step * 1.3) * 2 * (0.4 + e.tellProgress);
        sx = 1 + Math.sin(w.step * 0.9) * 0.15 + e.tellProgress * 0.2;
        sy = 1 - Math.sin(w.step * 0.9) * 0.15;
      } else if (e.tell === 'rumble') {
        ox = Math.sin(w.step * 2.1) * 1.5;
      } else if (e.tell === 'flap') {
        // Hovering, wings beating fast.
        sx = 1 + Math.sin(w.step * 2.4) * 0.3;
      } else if (e.tell === 'rear') {
        sx = 1 - 0.2 * e.tellProgress;
        sy = 1 + 0.3 * e.tellProgress;
      } else if (e.tell === 'bulge') {
        sx = sy = 1 + 0.35 * e.tellProgress + Math.sin(w.step * 0.8) * 0.05;
      } else if (e.tell === 'hiss') {
        ox = Math.sin(w.step * 1.7) * 0.8;
      } else if (e.tell === 'flutter') {
        // Pages rustling.
        ox = Math.sin(w.step * 2.2) * 1.5;
        sy = 1 + Math.sin(w.step * 1.7) * 0.15;
      } else if (e.tell === 'sing') {
        sy = 1 + 0.15 * e.tellProgress;
      } else if (e.tell === 'surge') {
        // The wave rears up before it breaks.
        sy = 1 + 0.25 * e.tellProgress;
        sx = 1 - 0.1 * e.tellProgress;
      } else if (e.tell === 'swirl') {
        ox = Math.sin(w.step * 0.6) * 2;
        sx = 1 + Math.sin(w.step * 0.6) * 0.08;
      }
      // Split champions' copies are smaller.
      const size = e.radius / e.def.radius;
      sx *= size;
      sy *= size;
      const h = drawn ? img.height - 6 : e.def.look.size;
      // Anchor at the feet so squash happens toward the ground.
      img.setOrigin(0.5, 1);
      img.setPosition(
        Math.round(ex + ox),
        Math.round(drawn ? ey + e.radius * size + 2 - e.z : ey + h / 2 - e.z),
      );
      // Drawn sprites face left; turn them toward where they're going or who they're after.
      if (drawn && !e.def.anchored) img.setFlipX((Math.abs(e.x - e.px) > 0.05 ? e.x - e.px : fp.x - e.x) > 0);
      img.setScale(sx, sy);
      img.setDepth(10 + ey * 0.001);
      if (e.flash > 0) img.setTintFill(PALETTE.white);
      else if (e.tell === 'glow') {
        // Glow: the Bellhop brightens and a ring tightens around it.
        const t = e.tellProgress;
        const pulse = Math.floor(w.step / 4) % 2 === 0;
        img.setTint(pulse ? 0xffffff : 0xd8c8ff);
        const ring = this.rings.get();
        ring.setPosition(Math.round(ex), Math.round(ey));
        ring.setScale(1.3 - 0.75 * t);
        ring.setTint(PALETTE.violet);
        ring.setAlpha(0.35 + 0.65 * t);
      }
      if (e.freeze > 0) {
        const t = 1 - e.freeze / Math.max(1, e.freezeTotal);
        img.setAlpha(Math.floor(w.step / 3) % 2 === 0 ? 0.3 + 0.7 * t : 0.15 + 0.5 * t);
      }
      if (e.flash <= 0) {
        if (e.tell === 'rear') img.setTint(0xff9090);
        else if (e.tell === 'hiss') img.setTint(Math.floor(w.step / 3) % 2 ? 0xffb070 : 0xffffff);
        else if (e.champion) img.setTint(CHAMPION_TINT[e.champion]);
        this.statusLook(e, img, ex, ey - h - 2);
      }
      if (e.champion) {
        // A faint aura in the trait's colour.
        const ring = this.rings.get();
        ring.setPosition(Math.round(ex), Math.round(ey));
        ring.setScale(((e.radius * 2 + 6) / 24) * (1 + 0.05 * Math.sin(w.step * 0.2)));
        ring.setTint(CHAMPION_TINT[e.champion]);
        ring.setAlpha(this.services.data.tuning.champions.auraAlpha);
        if (isShrouded(w, e)) {
          img.setAlpha(0.12);
          ring.setAlpha(0.1);
        }
      }
      if (e.invuln > 0 && e.champion === 'shielded' && Math.floor(w.step / 3) % 2 === 0)
        img.setTint(PALETTE.cyan);
      if (e.flash <= 0 && e.tell === 'brighten')
        img.setTint(Math.floor(w.step / 3) % 2 ? 0xffffd0 : 0xffffff);
      // Ghosts fading, the Librarian between lecterns.
      if (e.fade < 1) {
        img.setAlpha(0.08 + 0.92 * e.fade);
        sh.setAlpha(e.fade);
      } else sh.setAlpha(1);
    }
    this.shadows.end();
    this.marks.end();
    this.enemySprites.end();
    this.rings.end();
    this.statusIcons.end();

    this.drawEconomy(lerp);

    // Shots
    this.shotSprites.begin();
    const thickShots = this.services.settings.thickEnemyShotOutlines;
    const baseR = this.services.data.tuning.shots.baseRadius;
    const esR = this.services.data.tuning.enemyShots.radius;
    this.lobShadows.begin();
    for (const s of w.shots.items) {
      if (!s.active) continue;
      // Two frames of shimmer, out of step from shot to shot.
      const shimmer = Math.floor((w.step + s.poolIndex * 3) / 5) % 2 === 1;
      let tex =
        s.owner === OWNER_PLAYER
          ? shotTexture(s)
          : ((thickShots ? THICK_SHOT_TEXTURES : SHOT_TEXTURES)[s.tint] ?? 'spark');
      if (shimmer && (s.owner !== OWNER_PLAYER || tex === 'spark')) tex += '_b';
      const img = this.shotSprites.get(tex);
      const sx = Math.round(lerp(s.px, s.x));
      const sy = Math.round(lerp(s.py, s.y));
      img.setPosition(sx, sy - Math.round(s.z));
      if (s.owner === OWNER_PLAYER) {
        img.setScale(s.flask ? 1 : (s.radius / baseR) * (tex.startsWith('spark') ? 0.84 : 0.9));
        img.setDepth(30);
        if (s.color >= 0) img.setTint(s.color);
        if (s.weapon === 'blade') img.setAngle((w.step * 40) % 360);
        if (s.weapon === 'lob') {
          // A shadow on the ground shows where it will land.
          const sh = this.lobShadows.get();
          sh.setPosition(sx, sy + 2)
            .setScale(0.6 + 0.2 * (1 - s.z / 30), 0.7)
            .setAlpha(0.6);
        }
      } else {
        // The Hollow Wick's copies of Wick's shots keep his shot size.
        img.setScale(s.radius / esR);
        img.setDepth(32); // enemy shots always on top so they read
        if (s.rewind === 2)
          // The Keeper's shots hang still before they run back: they pulse.
          img.setScale(1 + 0.25 * Math.abs(Math.sin(w.step * 0.25)));
        if (s.tint === SHOT_TINT_CYAN || s.tint === SHOT_TINT_VIOLET)
          img.setAlpha(Math.floor(w.step / 4) % 2 === 0 ? 1 : 0.85);
        else img.setAlpha(1);
      }
    }
    this.shotSprites.end();
    this.lobShadows.end();
    this.popSprites.begin();
    for (const o of this.pops) {
      if (o.t >= 8) continue;
      const img = this.popSprites.get(`pop_${Math.min(3, o.t >> 1)}`);
      img.setPosition(Math.round(o.x), Math.round(o.y)).setTint(o.color);
    }
    this.popSprites.end();
    this.fizzleSprites.begin();
    for (const f of this.fizzles) {
      const k = f.t / FIZZLE_STEPS;
      const img = this.fizzleSprites.get(f.t & 2 ? 'spark_b' : 'spark');
      // A short arc down, shrinking and dimming as it goes.
      img.setPosition(Math.round(f.x), Math.round(f.y + 7 * k * k));
      img.setScale(0.7 * (1 - k * 0.7)).setAlpha(1 - k * 0.6);
    }
    this.fizzleSprites.end();
    this.drawSynergies(lerp);
    this.drawFinale();
    this.drawInkTrails();
    this.drawEnemyMarks(lerp);
    this.drawDarkness(lerp);

    this.particles.draw();

    this.blasts.begin();
    for (const b of this.blastList) {
      const t = b.t / 14;
      const img = this.blasts.get();
      img.setPosition(Math.round(b.x), Math.round(b.y));
      img.setScale(((b.r * 2) / 32) * (0.5 + 0.6 * Math.sqrt(t)));
      img.setAlpha(1 - t);
    }
    this.blasts.end();

    // Hurt / low-health vignette
    const hurt = Math.max(this.hurtSteps, this.twinHurtSteps);
    let v = hurt > 0 ? (hurt / this.services.data.tuning.feel.hurtVignetteSteps) * 0.8 : 0;
    if (lowHealth && p.state === 'alive') v = Math.max(v, 0.15 + 0.12 * Math.sin(w.step * 0.105));
    this.hurtVignette.setAlpha(v);
    this.hurtVignette.setPosition(cam.scrollX, cam.scrollY);

    this.overlay.draw(
      w,
      {
        fps: this.game.loop.actualFps,
        stepMs: this.stepMs,
        particles: this.particles.live,
        speed: this.loop.speed,
      },
      alpha,
    );
  }

  /** While Wick is stained with ink, his shots leave a harmless trail that fades in 3 s. */
  private drawInkTrails(): void {
    const w = this.world;
    const life = w.tuning.terrain.inkTrailSteps;
    if (w.inkStain > 0 && w.step % 3 === 0)
      for (const s of w.shots.items)
        if (s.active && s.owner === 0 && this.inkDots.length < 400)
          this.inkDots.push({ x: s.x, y: s.y, t: life });
    const g = this.hazardGfx;
    let n = 0;
    for (const d of this.inkDots) {
      if (--d.t <= 0) continue;
      g.fillStyle(PALETTE.ink, 0.6 * (d.t / life)).fillCircle(d.x, d.y, 1.5);
      this.inkDots[n++] = d;
    }
    this.inkDots.length = n;
  }

  /**
   * The finale: risen water, the Great Lantern and its progress ring, water hands, whirlpools, the warning
   * for the next wave and the foam over its gap. The water and the Lantern go under the dark; the rest over it.
   */
  private drawFinale(): void {
    const w = this.world;
    const f = w.finale;
    const room = w.room;
    const T = room.tile;
    const g = this.fxGfx;
    const hg = this.hazardGfx;
    for (let i = 0; i < room.tiles.length; i++) {
      if (room.tiles[i] !== TILE_DEEP) continue;
      const tx = i % room.cols;
      const ty = (i - tx) / room.cols;
      hg.fillStyle(PALETTE.waterDeep, 0.95).fillRect(tx * T, ty * T, T, T);
      const k = (w.step * 0.05 + tx * 0.7 + ty * 1.3) % 1;
      hg.fillStyle(PALETTE.waterLight, 0.6).fillRect(tx * T + 2, ty * T + 4 + k * 8, T - 4, 1);
      // The waterline glows faintly, so the new edge of the arena shows in the dark.
      const shine = 0.3 + Math.sin(w.step * 0.1 + tx + ty) * 0.1;
      g.lineStyle(1, PALETTE.cyan, shine);
      if (room.isOpenFloor(tx, ty - 1)) g.lineBetween(tx * T, ty * T + 0.5, tx * T + T, ty * T + 0.5);
      if (room.isOpenFloor(tx, ty + 1)) g.lineBetween(tx * T, ty * T + T - 0.5, tx * T + T, ty * T + T - 0.5);
      if (room.isOpenFloor(tx - 1, ty)) g.lineBetween(tx * T + 0.5, ty * T, tx * T + 0.5, ty * T + T);
      if (room.isOpenFloor(tx + 1, ty)) g.lineBetween(tx * T + T - 0.5, ty * T, tx * T + T - 0.5, ty * T + T);
    }
    if (f.riseWarning) {
      const left = f.riseWarning.steps / f.riseWarning.total;
      for (const i of edgeTiles(w, f.riseWarning.side)) {
        const tx = i % room.cols;
        const ty = (i - tx) / room.cols;
        const r = 3 + ((w.step * 0.2 + tx + ty) % 5);
        g.lineStyle(1, PALETTE.waterLight, 0.4 + 0.5 * (1 - left)).strokeCircle(
          (tx + 0.5) * T,
          (ty + 0.5) * T,
          r,
        );
      }
    }
    if (f.lantern) {
      const { x, y } = f.lantern;
      const lit = f.lit || w.cutscene === 'ending';
      // The base Wick stands on, then the lantern itself, rising out of it.
      hg.fillStyle(PALETTE.stoneDark, 1).fillCircle(x, y, T * 1.1);
      hg.lineStyle(2, lit ? PALETTE.amber : PALETTE.brass, lit ? 1 : 0.6).strokeCircle(x, y, T * 1.1);
      hg.fillStyle(PALETTE.outline, 1).fillRect(x - 7, y - 20, 14, 18);
      hg.fillStyle(lit ? PALETTE.amber : PALETTE.stone, 1).fillRect(x - 5, y - 18, 10, 14);
      hg.fillStyle(PALETTE.brass, 1)
        .fillRect(x - 8, y - 22, 16, 3)
        .fillRect(x - 8, y - 4, 16, 3);
      if (lit) {
        const fl = 1 + Math.sin(w.step * 0.4) * 0.15;
        hg.fillStyle(PALETTE.orange, 1).fillEllipse(x, y - 11, 6 * fl, 10 * fl);
        hg.fillStyle(PALETTE.yellow, 1).fillEllipse(x, y - 10, 3 * fl, 5 * fl);
        g.fillStyle(PALETTE.amber, 0.12).fillCircle(x, y - 10, 26 * fl);
      } else if (f.goal > 0) {
        // How long Wick has stood on it: a ring that fills.
        const t = f.progress / f.goal;
        g.lineStyle(2, PALETTE.amber, 0.25).strokeCircle(x, y, T * 1.4);
        if (t > 0) {
          g.lineStyle(3, PALETTE.amber, 0.9);
          g.beginPath();
          g.arc(x, y, T * 1.4, -Math.PI / 2, -Math.PI / 2 + t * Math.PI * 2, false);
          g.strokePath();
          if (t > 0.2) hg.fillStyle(PALETTE.ember, t).fillEllipse(x, y - 11, 4 * t, 6 * t);
        }
      }
    }
    for (const h of f.hands) {
      if (h.ripple > 0) {
        const t = 1 - h.ripple / h.rippleTotal;
        for (let k = 0; k < 3; k++) {
          const r = h.r * (0.4 + ((t * 2 + k / 3) % 1) * 0.9);
          g.lineStyle(1, PALETTE.cyan, 0.25 + t * 0.5).strokeCircle(h.x, h.y, r);
        }
      } else {
        // The hand: a palm and fingers of water reaching up.
        g.fillStyle(PALETTE.waterLight, 0.9).fillCircle(h.x, h.y, h.r * 0.75);
        g.fillStyle(PALETTE.cyan, 0.7);
        for (let k = -2; k <= 2; k++) g.fillRect(h.x + k * 3 - 1, h.y - h.r * 1.6, 2, h.r * 1.1);
      }
    }
    for (const wp of f.whirls) {
      const fade = Math.min(1, (wp.total - wp.life) / 20, wp.life / 20);
      const spin = w.step * 0.12;
      for (let k = 0; k < 4; k++) {
        g.lineStyle(1, k === 0 ? PALETTE.cyan : PALETTE.waterLight, 0.6 * fade);
        g.beginPath();
        g.arc(wp.x, wp.y, wp.r * (0.25 + k * 0.22), spin + k, spin + k + Math.PI * 1.2, false);
        g.strokePath();
      }
      g.fillStyle(PALETTE.cyan, 0.5 * fade).fillCircle(wp.x, wp.y, w.tuning.finale.eyeTiles * T);
    }
    // The next wave: spray along its edge, with foam where the gap will be.
    if (f.wave) {
      const wv = f.wave;
      const horizontal = wv.side === 'W' || wv.side === 'E';
      const edge =
        wv.side === 'W' || wv.side === 'N' ? T * 1.5 : (horizontal ? room.width : room.height) - T * 1.5;
      const along = horizontal ? room.height : room.width;
      const a = 0.3 + 0.6 * (1 - wv.steps / wv.total);
      for (let k = T * 1.25; k < along - T; k += 6) {
        const inGap = Math.abs(k - wv.at) < wv.half;
        const px = horizontal ? edge : k;
        const py = horizontal ? k : edge;
        g.fillStyle(inGap ? PALETTE.white : PALETTE.cyan, inGap ? a : a * 0.6).fillCircle(
          px,
          py,
          inGap ? 2 : 1.5,
        );
      }
    }
    for (const fm of f.foam) {
      const horizontal = fm.vx !== 0;
      for (let k = -fm.half + 3; k <= fm.half - 3; k += 5) {
        const jitter = Math.sin(w.step * 0.5 + k) * 1.5;
        g.fillStyle(PALETTE.white, 0.7).fillCircle(
          fm.x + (horizontal ? jitter : k),
          fm.y + (horizontal ? k : jitter),
          w.tuning.finale.foamTiles * T * 0.4,
        );
      }
    }
  }

  /** Over the dark: Lampjack's shield, the Glowmaw's lure and jaw, and the Hollow Choir's rising note. */
  private drawEnemyMarks(lerp: (a: number, b: number) => number): void {
    const w = this.world;
    const g = this.fxGfx;
    for (const e of w.enemies.items) {
      if (!e.active || e.hidden || e.dying >= 0) continue;
      const ex = lerp(e.px, e.x);
      const ey = lerp(e.py, e.y);
      const shield = e.behaviors.find((b) => b.kind === 'frontShield');
      if (shield && shield.kind === 'frontShield') {
        const half = (shield.arcDeg * Math.PI) / 180 / 2;
        g.lineStyle(3, PALETTE.brass, e.tell === 'brighten' ? 0.95 : 0.6);
        g.beginPath();
        g.arc(ex, ey, e.radius + 3, e.face - half, e.face + half);
        g.strokePath();
      }
      if (e.lureR > 0) {
        const f = 0.75 + 0.25 * Math.sin(w.step * 0.25);
        g.fillStyle(PALETTE.cyan, 0.5 * f).fillCircle(e.lureX, e.lureY, 4);
        g.fillStyle(PALETTE.white, f).fillCircle(e.lureX, e.lureY, 1.5);
      }
      if (e.tell === 'jaw') {
        // The jaw's outline flashes along the line it will lunge.
        const on = Math.floor(w.step / 4) % 2 === 0;
        const a = Math.atan2(e.aimY, e.aimX);
        g.lineStyle(2, PALETTE.cyan, on ? 0.9 : 0.35);
        g.beginPath();
        g.arc(ex, ey, e.radius + 4, a - 1.1, a + 1.1);
        g.strokePath();
        g.beginPath();
        g.arc(ex, ey, e.radius + 4, a + Math.PI - 1.4, a + Math.PI + 1.4);
        g.strokePath();
        for (let k = -2; k <= 2; k++) {
          const t = a + k * 0.35;
          const r = e.radius + 4;
          g.lineBetween(
            ex + Math.cos(t) * r,
            ey + Math.sin(t) * r,
            ex + Math.cos(t) * (r - 4),
            ey + Math.sin(t) * (r - 4),
          );
        }
      }
      if (e.tell === 'sing') {
        // A rising note.
        const k = e.tellProgress;
        g.fillStyle(PALETTE.violet, 0.4 + 0.6 * k);
        g.fillCircle(ex + 3, ey - e.radius - 3 - k * 8, 1.5 + k);
        g.fillRect(ex + 4 + k, ey - e.radius - 9 - k * 8, 1, 6);
      }
      if (e.tell === 'brighten' && e.def.lightTiles === undefined) {
        g.fillStyle(PALETTE.violet, 0.3 * (0.5 + 0.5 * Math.sin(w.step * 0.8)));
        g.fillCircle(ex, ey, e.radius + 4);
      }
    }
  }

  /** The Pair's second flame: the same frames as the first, in its own colours. */
  private drawTwin(lerp: (a: number, b: number) => number): void {
    const t = this.world.twin;
    const sp = this.twinSprite;
    const sh = this.twinShadow;
    if (!t || !sp || !sh) return;
    const w = this.world;
    const tp = this.services.data.tuning.player;
    const feel = this.services.data.tuning.feel;
    let x = lerp(t.px, t.x);
    let y = lerp(t.py, t.y);
    sh.setPosition(Math.round(x), Math.round(y + 5)).setVisible(t.state !== 'dead');
    if (t.recoil > 0) {
      x -= DIR_X[t.recoilDir] ?? 0;
      y -= DIR_Y[t.recoilDir] ?? 0;
    }
    const dir = 'durdl'[t.shooting || t.facing] ?? 'd';
    let frame: string;
    if (t.state === 'dying') {
      const k = 1 - t.deathTimer / tp.deathSteps;
      frame = `death_${Math.max(0, Math.min(7, Math.floor(k * 8)))}`;
    } else if (this.twinHurtSteps > 0) frame = `hurt_${Math.floor(this.twinHurtSteps / 4) % 2}`;
    else if (t.recoil > 0) frame = `shoot_${dir}_${t.recoil > 1 ? 0 : 1}`;
    else if (Math.hypot(t.vx, t.vy) > 12)
      frame = `walk_${dir}_${Math.floor(w.runSteps / feel.walkFrameSteps) % 4}`;
    else frame = `idle_${dir}_${Math.floor(w.step / feel.idleFrameSteps) % 4}`;
    setArt(sp, `${this.twinArt}.${frame}`);
    sp.setPosition(Math.round(x), Math.round(y + 6));
    const low = t.health.totalHalves <= feel.lowHealthHalves;
    const scale = t.state === 'dead' ? 0 : low ? 0.84 : 1;
    sp.setScale(scale, scale);
    const flickerPeriod = Math.max(1, Math.round(this.loop.hz / (2 * tp.flickerHz)));
    const blink = t.invuln > 0 && t.state === 'alive' && Math.floor(t.invuln / flickerPeriod) % 2 === 1;
    sp.setAlpha(blink ? 0.25 : 1);
    if (this.twinHurtSteps > feel.hurtVignetteSteps - 4) sp.setTintFill(PALETTE.white);
    else sp.clearTint();
  }

  /** The dark (Lantern Well, and later Gloom): light around Wick, lit lanterns, shots, fungus and fire. */
  private drawDarkness(lerp: (a: number, b: number) => number): void {
    const rt = this.darkLayer;
    if (!this.dark || this.world.finale.lit || this.world.cutscene === 'ending') {
      rt.setVisible(false);
      return;
    }
    const w = this.world;
    const dk = this.services.data.tuning.darkness;
    const T = w.room.tile;
    const cam = this.cameras.main;
    const sx = cam.scrollX;
    const sy = cam.scrollY;
    const brush = this.lightBrush;
    rt.setVisible(true);
    rt.clear();
    rt.fill(PALETTE.void, dk.shade);
    // Every light goes into one batch that is cut out of the shade in a single pass. One erase() call per
    // light meant a framebuffer switch and a full blit for each: a hundred a frame with a screen full of shots.
    // The Canvas renderer (no WebGL) can't cut a batch out, and an erase there is cheap: it keeps erase().
    const batched = this.game.renderer.type !== Phaser.CANVAS;
    if (batched) rt.beginDraw();
    let n = 0;
    const light = (x: number, y: number, tiles: number): void => {
      const r = tiles * T;
      if (r <= 0 || n >= 96) return;
      if (x + r < sx || y + r < sy || x - r > sx + BASE_WIDTH || y - r > sy + BASE_HEIGHT) return;
      brush.setScale((r * 2) / 64);
      if (batched) rt.batchDraw(brush, Math.round(x - sx), Math.round(y - sy));
      else rt.erase(brush, Math.round(x - sx), Math.round(y - sy));
      n++;
    };
    const p = w.player;
    if (p.state !== 'dead') {
      const flicker = 1 + Math.sin(w.step * 0.3) * 0.03;
      light(lerp(p.px, p.x), lerp(p.py, p.y) - 4, this.lightTiles * flicker);
    }
    const tw = w.twin;
    if (tw && tw.state !== 'dead') light(lerp(tw.px, tw.x), lerp(tw.py, tw.y) - 4, this.lightTiles);
    const room = w.room;
    for (const i of this.lanterns) {
      const lit = room.lit.has(i);
      const tiles = lit ? dk.lanternTiles : room.doused ? 0 : dk.unlitLanternTiles;
      light(((i % room.cols) + 0.5) * T, (Math.floor(i / room.cols) + 0.5) * T, tiles);
    }
    for (const f of this.fungus) light(f.x, f.y, dk.fungusTiles);
    const gl = w.finale.lantern;
    if (gl)
      light(
        gl.x,
        gl.y - 6,
        dk.unlitLanternTiles * 1.6 + (w.finale.progress / Math.max(1, w.finale.goal)) * 2,
      );
    for (const l of w.lightSpots) light(l.x, l.y, dk.glowSpotTiles * Math.min(1, (l.t / l.total) * 2));
    for (const e of w.enemies.items) {
      if (!e.active || e.hidden) continue;
      const ex = lerp(e.px, e.x);
      const ey = lerp(e.py, e.y);
      if (e.def.lightTiles) light(ex, ey, e.def.lightTiles * (e.tell === 'brighten' ? 1.35 : 1));
      if (e.burn > 0) light(ex, ey, dk.fireTiles);
      if (e.lureR > 0) light(e.lureX, e.lureY, dk.lureTiles);
    }
    for (const s of w.shots.items) {
      if (!s.active) continue;
      light(lerp(s.px, s.x), lerp(s.py, s.y), s.glow ? dk.glowShotTiles : dk.shotTiles);
    }
    for (const f of w.flares) light(f.x, f.y, dk.fireTiles);
    for (const a of w.areas) if (a.kind === 'fire') light(a.x, a.y, dk.fireTiles);
    for (const b of this.blastList) light(b.x, b.y, ((b.r / T) * (14 - b.t)) / 14);
    if (batched) rt.endDraw(true);
  }

  /** Tints and marks for status effects. */
  private statusLook(e: Enemy, img: Phaser.GameObjects.Image, x: number, top: number): void {
    const w = this.world;
    if (e.frozen > 0) img.setTint(0x9fefff);
    else if (e.stun > 0) img.setTint(0xfff2a0);
    else if (e.charm > 0) img.setTint(0xffa0c8);
    else if (e.fear > 0) img.setTint(0xb8a8d8);
    else if (e.burn > 0) img.setTint(Math.floor(w.step / 4) % 2 ? 0xffb070 : 0xffffff);
    else if (e.slow > 0) img.setTint(0x9fb4e8);
    if (e.stun > 0 || e.charm > 0) {
      // Little stars (stunned) or a heart-ish blink (charmed) above the head.
      const st = this.statusIcons.get();
      const a = w.step * 0.15;
      st.setPosition(Math.round(x + Math.cos(a) * 4), Math.round(top));
      st.setTint(e.charm > 0 ? 0xffa0c8 : PALETTE.yellow);
    }
  }

  /** Beams, ground patches, familiars, waves, zaps, the time bubble and the beam charge meter. */
  private drawSynergies(lerp: (a: number, b: number) => number): void {
    const w = this.world;
    const g = this.fxGfx;
    g.clear();
    // Beams: a wide glow, then a bright core.
    for (const b of w.beams) {
      if (b.n < 2) continue;
      const fade = Math.min(1, b.steps / 6);
      // Item tints are mixed with ember orange so additive blending doesn't wash them out to white.
      const color = b.color >= 0 ? mixColors([b.color, PALETTE.orange]) : PALETTE.orange;
      for (const [width, c, a] of [
        [b.width + 4, PALETTE.ember, 0.3 * fade],
        [b.width, color, 0.7 * fade],
        [Math.max(1, b.width - 2), PALETTE.cream, 0.7 * fade],
      ] as const) {
        g.lineStyle(width, c, a);
        g.beginPath();
        g.moveTo(b.pts[0]!, b.pts[1]! - 4);
        for (let i = 1; i < b.n; i++) g.lineTo(b.pts[i * 2]!, b.pts[i * 2 + 1]! - 4);
        g.strokePath();
      }
    }
    for (const z of this.zaps) {
      g.lineStyle(1, PALETTE.cyan, 1 - z.t / 6);
      g.lineBetween(z.x1, z.y1 - 4, (z.x1 + z.x2) / 2 + this.cosmetic.range(-3, 3), (z.y1 + z.y2) / 2 - 4);
      g.lineBetween((z.x1 + z.x2) / 2, (z.y1 + z.y2) / 2 - 4, z.x2, z.y2 - 4);
    }
    for (const v of this.waves) {
      const t = v.t / 16;
      g.lineStyle(2, v.color, 1 - t);
      g.strokeCircle(v.x, v.y, v.r * (0.3 + 0.7 * Math.sqrt(t)));
    }
    const p = w.player;
    const px = lerp(p.px, p.x);
    const py = lerp(p.py, p.y);
    if (w.timeSlowActive) {
      const r = w.tuning.transformations.timeSlow.radiusTiles * w.tuning.tileSize;
      g.lineStyle(1, PALETTE.brass, 0.5);
      g.strokeCircle(px, py, r);
      g.fillStyle(PALETTE.brass, 0.06);
      g.fillCircle(px, py, r);
    }
    // Beam charge: an arc filling around Wick; full blinks.
    if (w.loadout.weapon === 'beam' && p.charge > 0) {
      const f = Math.min(1, p.charge / beamChargeSteps(w));
      const full = f >= 1;
      g.lineStyle(2, full && Math.floor(w.step / 4) % 2 ? PALETTE.white : PALETTE.orange, 0.9);
      g.beginPath();
      g.arc(px, py - 4, 10, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2);
      g.strokePath();
    }
    // Ground patches.
    this.patches.begin();
    for (const a of w.areas) {
      const img = this.patches.get();
      const life = Math.min(1, a.steps / 20);
      img.setPosition(Math.round(a.x), Math.round(a.y));
      img.setScale((a.radius * 2) / 32, (a.radius * 2 * 0.75) / 32);
      img.setTint(AREA_COLOR[a.kind] ?? PALETTE.orange);
      const flick = a.kind === 'trail' ? 1 : 0.85 + 0.15 * Math.sin((w.step + a.x) * 0.4);
      img.setAlpha((a.kind === 'trail' ? 0.35 : a.kind === 'soot' ? 0.7 : 0.5) * life * flick);
    }
    this.patches.end();
    // Familiars.
    this.familiarSprites.begin();
    for (const f of w.familiars) {
      const img = this.familiarSprites.get(`fam_${f.kind}`);
      const fx = Math.round(lerp(f.px, f.x));
      const fy = Math.round(lerp(f.py, f.y));
      if (f.kind === 'cog') img.setPosition(fx, fy - 3).setAngle((w.step * 6) % 360);
      else if (f.kind === 'moth')
        img
          .setPosition(fx, fy - 8 + Math.round(Math.sin(w.step * 0.5 + f.x) * 2))
          .setScale(1, 0.7 + 0.3 * Math.abs(Math.sin(w.step * 0.6)));
      else img.setPosition(fx, fy - 10 + Math.round(Math.sin(w.step * 0.07) * 2)).setAlpha(0.85);
      img.setDepth(12.5 + fy * 0.001);
    }
    this.familiarSprites.end();
  }

  /** Pickups, chests, pedestals and their prices, the shop statue and lit flares. */
  private drawEconomy(lerp: (a: number, b: number) => number): void {
    const w = this.world;
    this.pickupShadows.begin();
    this.pickupSprites.begin();
    this.pedestalSprites.begin();
    this.itemSprites.begin();
    this.flareSprites.begin();
    this.prices.begin();
    this.priceIcons.begin();
    for (const pk of w.pickups.items) {
      if (!pk.active) continue;
      const x = Math.round(lerp(pk.px, pk.x));
      const y = Math.round(lerp(pk.py, pk.y));
      const sh = this.pickupShadows.get();
      sh.setPosition(x, y + 4).setScale(0.8 * (1 - Math.min(0.6, pk.z / 30)), 0.8);
      // A tincture shows its bottle colour for this run.
      const tex =
        pk.def.kind === 'tincture'
          ? `bottle_${w.tinctures.color.get(pk.def.consumable ?? '') ?? 'amber'}`
          : `pickup_${pk.def.id}`;
      const img = this.pickupSprites.get(tex);
      img.setPosition(x, Math.round(y - pk.z)).setDepth(9 + y * 0.001);
      if (pk.delay > 0 && Math.floor(w.step / 3) % 2 === 0) img.setAlpha(0.7);
      if (pk.price > 0) this.drawPrice(w.price(pk.price), x, y + 7, pk.deny > 0);
    }
    for (const pd of w.pedestals) {
      const ped = this.pedestalSprites.get();
      ped.setPosition(Math.round(pd.x), Math.round(pd.y + 3));
      if (!pd.itemId) continue;
      const bob = Math.round(Math.sin(w.step * 0.08) * 1.5);
      // Shuffled Hands (§17): items show as "?" until taken.
      const it = this.itemSprites.get(w.omen?.id === 'shuffled_hands' ? 'item_unknown' : `item_${pd.itemId}`);
      if (pd.alcove === 'grace') {
        const l = graceLight(w, pd);
        const glow = this.itemSprites.get('grace_light');
        glow
          .setPosition(Math.round(l.x), Math.round(l.y + bob * 0.5))
          .setAlpha(0.6 + 0.2 * Math.sin(w.step * 0.05));
      } else if (pd.alcove === 'bargain') {
        const item = w.data.items.get(pd.itemId);
        this.itemSprites.get('bargain_candle').setPosition(Math.round(pd.x - 9), Math.round(pd.y - 2));
        this.itemSprites.get('bargain_candle').setPosition(Math.round(pd.x + 9), Math.round(pd.y - 2));
        if (item) {
          const t = this.prices.get(bargainLabel(w, item));
          t.setOrigin(0.5, 0)
            .setPosition(Math.round(pd.x), Math.round(pd.y + 10))
            .setTint(pd.deny > 0 ? PALETTE.flareRed : PALETTE.hurtRed);
        }
      }
      it.setPosition(Math.round(pd.x), Math.round(pd.y - 8 + bob));
      if (pd.price > 0)
        this.drawPrice(w.price(pd.price), Math.round(pd.x), Math.round(pd.y + 10), pd.deny > 0);
    }
    this.drawFixtures();
    const s = w.statue;
    this.statueSprite.setVisible(!!s?.alive);
    if (s?.alive) this.statueSprite.setPosition(Math.round(s.x), Math.round(s.y - 4));
    const fuse = this.services.data.tuning.flares.fuseSteps;
    for (const f of w.flares) {
      const img = this.flareSprites.get();
      img.setPosition(Math.round(f.x), Math.round(f.y - 4));
      // Blinks faster as the fuse burns down.
      const left = Math.min(1, f.fuse / fuse);
      const period = Math.max(2, Math.round(left * 10));
      if (Math.floor(f.fuse / period) % 2 === 0) img.setTintFill(PALETTE.white);
      img.setScale(1 + 0.15 * (1 - left));
    }
    this.pickupShadows.end();
    this.pickupSprites.end();
    this.pedestalSprites.end();
    this.itemSprites.end();
    this.flareSprites.end();
    this.prices.end();
    // Damage numbers (Settings → Video).
    this.dmgTexts.begin();
    for (const n of this.dmgNums) {
      const k = n.t / DAMAGE_NUMBER_STEPS;
      this.dmgTexts
        .get(n.text)
        .setPosition(Math.round(n.x), Math.round(n.y - n.t * 0.5))
        .setTint(n.big ? PALETTE.yellow : PALETTE.cream)
        .setAlpha(k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4);
    }
    this.dmgTexts.end();
    this.priceIcons.end();
  }

  /** Beggars, machines, the altar and Shell Swap's cups (with the spark while it's shown or revealed). */
  private drawFixtures(): void {
    const w = this.world;
    const pool = this.fixtureSprites;
    pool.begin();
    for (const f of w.fixtures) {
      if (!f.alive) continue;
      const tex = f.kind === 'altar' ? 'altar' : f.broken ? `npc_${f.id}_broken` : `npc_${f.id}`;
      // Beggars sway a little; a machine shudders for a moment when used.
      const sway = f.kind === 'npc' && !f.broken ? Math.round(Math.sin(w.step * 0.05 + f.x) * 0.6) : 0;
      const jolt = f.cooldown > w.tuning.npcs.useCooldownSteps - 6 ? (w.step % 2 ? 1 : -1) : 0;
      pool
        .get(tex)
        .setPosition(Math.round(f.x) + sway + jolt, Math.round(f.y - 4))
        .setDepth(8.5 + f.y * 0.001);
      const g = f.game;
      if (!g) continue;
      const showBall = g.phase === 'show' || g.phase === 'reveal';
      for (let i = 0; i < 3; i++) {
        cupPosition(w, f, i, this.tmpCup);
        const lift = showBall && (i === g.ball || i === g.picked) ? 6 : 0;
        if (showBall && i === g.ball)
          pool
            .get('cup_spark')
            .setPosition(Math.round(this.tmpCup.x), Math.round(this.tmpCup.y))
            .setDepth(8.6);
        pool
          .get('cup')
          .setPosition(Math.round(this.tmpCup.x), Math.round(this.tmpCup.y - 2 - lift))
          .setDepth(8.7 + this.tmpCup.y * 0.001);
      }
    }
    pool.end();
  }

  private readonly tmpCup = { x: 0, y: 0 };

  /** "15" and a gear, centred under a shop slot; red while a failed purchase flashes. */
  private drawPrice(price: number, x: number, y: number, deny: boolean): void {
    const label = String(price);
    const w = label.length * 4 - 1;
    const left = Math.round(x - (w + 8) / 2);
    const t = this.prices.get(label).setOrigin(0, 0).setPosition(left, y);
    const icon = this.priceIcons
      .get()
      .setPosition(left + w + 5, y + 2)
      .setScale(0.8);
    if (deny) {
      t.setTint(PALETTE.flareRed);
      icon.setTint(PALETTE.flareRed);
    }
  }

  /** Leaves a mark on the floor, if that spot is floor. */
  private addMark(key: string, x: number, y: number, tint: number, life?: number): void {
    const room = this.world.room;
    if (x < 0 || y < 0 || x >= room.width || y >= room.height) return;
    if (room.tiles[Math.floor(y / room.tile) * room.cols + Math.floor(x / room.tile)] !== TILE_FLOOR) return;
    const feel = this.services.data.tuning.feel;
    this.stains.push({
      key,
      x,
      y,
      t: 0,
      life: life ?? feel.markSteps,
      tint,
      flip: this.cosmetic.chance(0.5),
    });
    if (this.stains.length > feel.markMax) this.stains.shift();
  }

  // ------------------------------------------------------------------ debug commands

  private registerCommands(): void {
    const c = this.services.commands;
    const w = (): World => this.world;
    c.register('atlas', 'atlas [export [name]]: frames loaded from files, or save the drawn art', (args) => {
      if (args[0] !== 'export') {
        const n = Number(this.registry.get(ATLAS_COUNT_KEY) ?? 0);
        return `${n} frames from files (${ATLAS_MANIFEST}). atlas export [${ATLAS_NAMES.join('|')}] saves the art`;
      }
      if (args[1] && !(ATLAS_NAMES as readonly string[]).includes(args[1]))
        return `unknown atlas "${args[1]}". names: ${ATLAS_NAMES.join(', ')}`;
      const files = exportAtlases(this, args[1]);
      downloadAtlases(files);
      return `saving ${files.map((f) => `${f.name} (${f.frames})`).join(', ')}`;
    });
    c.register(
      'music',
      'music <track|auto|off|list>: play a track, or let the rooms choose again',
      (args) => {
        const m = this.services.music;
        const id = args[0] ?? 'list';
        if (id === 'list') return `tracks: ${m.trackIds.join(', ')}. now: ${m.track ?? 'none'}`;
        this.musicHeld = id !== 'auto';
        if (id === 'auto') return 'the rooms choose the music again';
        if (id !== 'off' && !m.trackIds.includes(id))
          return `unknown track "${id}". tracks: ${m.trackIds.join(', ')}`;
        m.play(id === 'off' ? null : id);
        m.setCombat(args[1] === 'combat');
        return id === 'off'
          ? 'music off'
          : `playing ${id}${args[1] === 'combat' ? ' with its combat layer' : ''}`;
      },
    );
    c.register('sfx', 'sfx <name|list>: play one sound', (args) => {
      const name = args[0] ?? 'list';
      if (!(SFX_NAMES as string[]).includes(name)) return `sounds: ${SFX_NAMES.join(', ')}`;
      this.services.synth.play(name as SfxName);
      return `played ${name}`;
    });
    c.register('spawn', 'spawn <enemyId> [count]', (args) => {
      const id = args[0];
      if (!id) return `usage: spawn <id> [count]. ids: ${[...this.services.data.enemies.keys()].join(', ')}`;
      const n = w().debugSpawn(id, Math.max(1, Math.min(50, Number(args[1] ?? 1) || 1)));
      return n
        ? `spawned ${n} ${id}`
        : `unknown enemy "${id}". ids: ${[...this.services.data.enemies.keys()].join(', ')}`;
    });
    c.register('unlock', 'unlock <id|all|list>: earn an unlock now (§23)', (args) => {
      const s = this.services;
      const defs = s.data.unlocks;
      const id = args[0];
      if (!id || id === 'list')
        return defs.map((u) => `${s.saves.meta.unlocks.includes(u.id) ? '*' : ' '} ${u.id}`).join('\n');
      const pick = id === 'all' ? defs : defs.filter((u) => u.id === id);
      if (!pick.length) return `unknown unlock "${id}". Try: unlock list`;
      for (const u of pick) if (!s.saves.meta.unlocks.includes(u.id)) s.saves.meta.unlocks.push(u.id);
      s.saves.saveMeta();
      return `unlocked ${pick.length === 1 ? pick[0]!.name : `all ${pick.length}`} (new runs see it)`;
    });
    c.register('meta', 'meta [reset]: lifetime totals, or erase progress', (args) => {
      const saves = this.services.saves;
      if (args[0] === 'reset') {
        saves.resetProgress();
        return 'progress erased (settings kept)';
      }
      const st = saves.meta.stats;
      return `runs ${st.runs}, wins ${st.wins}, deaths ${st.deaths}, kills ${st.kills}, history ${saves.meta.history.length}`;
    });
    c.register('god', 'toggle invulnerability', () => {
      w().god = !w().god;
      return `god ${w().god ? 'on' : 'off'}`;
    });
    c.register('heal', 'refill hearts', () => {
      w().debugHeal();
      return 'healed';
    });
    c.register('kill', 'kill all enemies', () => `killed ${w().debugKillAll()}`);
    c.register('speed', 'speed <multiplier> (0.1–5)', (args) => {
      const m = Number(args[0]);
      if (!Number.isFinite(m) || m <= 0) return `speed is ${this.loop.speed}. usage: speed 0.5`;
      this.loop.speed = Math.min(5, Math.max(0.1, m));
      return `speed ${this.loop.speed}`;
    });
    c.register('seed', 'seed [code]: show the seed, or restart with one', (args) => {
      if (!args.length) return `seed ${formatSeed(w().seed)}`;
      const code = parseSeed(args.join(''));
      if (!code) return 'seeds are 8 characters from A–Z and 2–9 (no 0, O, 1, I or L)';
      this.services.console.setOpen(false);
      this.restart(code);
      return `restarting with ${formatSeed(code)}`;
    });
    const ended = 'the run is over. press R for a new one';
    c.register('champion', 'champion <trait> [enemyId]: spawn a champion', (args) => {
      const trait = args[0] as ChampionTrait;
      if (!(CHAMPION_TRAITS as readonly string[]).includes(trait))
        return `usage: champion <${CHAMPION_TRAITS.join('|')}> [enemyId]`;
      const pool = w().biomeAt().enemyPool;
      const id = args[1] ?? pool[0]!;
      return w().debugChampion(trait, id) ? `spawned a ${trait} ${id}` : `can't spawn "${id}" here`;
    });
    c.register('bosshp', 'bosshp <0-1>: set the boss to that much of its HP (tests phases)', (args) => {
      const f = Number(args[0]);
      if (!Number.isFinite(f)) return 'usage: bosshp 0.5';
      return w().debugBossHp(f) ? `boss at ${Math.round(f * 100)}%` : 'no boss here';
    });
    c.register(
      'floor',
      `floor <n>: start floor n (1–${this.services.data.tuning.rooms.finaleFloor}; the last is the finale) from its start room`,
      (args) => {
        if (w().over) return ended;
        const n = Number(args[0]);
        if (!w().debugFloor(n)) return `usage: floor <1-${this.services.data.tuning.rooms.finaleFloor}>`;
        return `floor ${n}: ${w().layout.rooms.length} rooms`;
      },
    );
    c.register('omen', 'omen <id|off>: that omen on the next floors (floor N to start one)', (args) => {
      const id = args[0] ?? '';
      const omens = this.services.data.omens;
      if (id === 'off') {
        w().debugOmen = null;
        return 'omens rolled as usual from the next floor';
      }
      const o = omens.find((x) => x.id === id);
      if (!o) return `usage: omen <${omens.map((x) => x.id).join('|')}|off>. now: ${w().omen?.id ?? 'none'}`;
      w().debugOmen = o;
      return `${o.name} on the next floors (floor ${w().floor} to restart this one with it)`;
    });
    c.register('path', 'path <keeper|hollow|none|auto>: which finale follows the Undertow', (args) => {
      const id = args[0] ?? '';
      if (id === 'keeper' || id === 'hollow') w().debugPath = id;
      else if (id === 'none') w().debugPath = null;
      else if (id === 'auto') w().debugPath = undefined;
      else {
        const due = w().finalePathDue();
        return `usage: path <keeper|hollow|none|auto>. now: ${due ?? 'none'} (grace ${w().grace}, debt ${w().debt})`;
      }
      return `after the Undertow: ${w().finalePathDue() ?? 'the ending'} (floor ${this.services.data.tuning.rooms.finaleFloor} to go there)`;
    });
    c.register('alcove', 'alcove: open an Alcove off the boss room (stand in it)', () => {
      if (w().over) return ended;
      return w().debugAlcove() ? 'an Alcove opens' : 'stand in the boss room, with a free wall';
    });
    c.register('npc', 'npc <id|altar>: a beggar, machine or altar beside you', (args) => {
      const id = args[0] ?? '';
      if (w().over) return ended;
      if (!w().debugFixture(id))
        return `usage: npc <id>. ids: altar, ${[...this.services.data.npcs.keys()].join(', ')}`;
      return `${id} placed`;
    });
    c.register(
      'special',
      'special <roomType>: this floor again, with that room (if the floor allows it)',
      (args) => {
        const id = args[0] ?? '';
        const t = this.services.data.roomTypes.find((r) => r.id === id && r.placement === 'optional');
        if (!t)
          return `usage: special <${this.services.data.roomTypes
            .filter((r) => r.placement === 'optional')
            .map((r) => r.id)
            .join('|')}>`;
        if (w().over) return ended;
        w().debugChances = { [id]: 1 };
        w().debugFloor(w().floor);
        w().debugChances = {};
        const r = w().layout.rooms.find((x) => x.type === id);
        return r
          ? `${id} is room ${r.index} (room ${id} to jump there)`
          : `no ${id} on floor ${w().floor} (floors ${t.minFloor}–${t.maxFloor})`;
      },
    );
    c.register('room', 'room <index|type|start|boss|list>: jump to a room on this floor', (args) => {
      const l = w().layout;
      const a = args[0] ?? 'list';
      if (a !== 'list' && w().over) return ended;
      if (a === 'list')
        return l.rooms.map((r) => `${r.index}:${r.type}${r.hidden ? '(hidden)' : ''}`).join(' ');
      const byType = l.rooms.find((r) => r.type === a);
      const index =
        a === 'start' ? l.startIndex : a === 'boss' ? l.bossIndex : byType ? byType.index : Number(a);
      if (!w().debugGoto(index)) return `no room ${a}. try: room list`;
      return `room ${index} (${w().currentRoom.type}, ${w().currentRoom.templateId})`;
    });
    c.register('boss', 'jump to the boss room', () => {
      if (w().over) return ended;
      const i = w().layout.bossIndex;
      return w().debugGoto(i) ? `room ${i} (boss)` : 'no boss room on this floor';
    });
    c.register('reveal', 'toggle showing the whole floor on the map', () => {
      w().revealed = !w().revealed;
      return `map reveal ${w().revealed ? 'on' : 'off'}`;
    });
    c.register('stats', 'print each stat and where it comes from', () => {
      const s = w().stats;
      return `${formatBreakdown(w().statBreakdown)}\nDPS ${(s.damage * s.fireRate).toFixed(2)}`;
    });
    const items = this.services.data.items;
    c.register('give', 'give <itemId>: put an item in the inventory', (args) => {
      const id = args[0];
      if (!id || !items.has(id)) return `usage: give <id>. ids: ${[...items.keys()].join(', ')}`;
      if (w().over) return ended;
      if (w().inventory.has(id)) return `already holding ${items.get(id)!.name}`;
      w().debugGive(id);
      return `gave ${items.get(id)!.name}`;
    });
    c.register('take', 'take <itemId>: remove a held item', (args) => {
      const id = args[0] ?? '';
      if (w().over) return ended;
      return w().removeItem(id) ? `took ${items.get(id)?.name ?? id}` : `not held: "${id}". try: items`;
    });
    c.register('items', 'list held items', () => {
      const inv = w().inventory;
      const ids = inv.items.map((i) => i.id);
      if (inv.active) ids.push(`${inv.active.item.id} (active)`);
      return ids.length ? ids.join(', ') : 'no items';
    });
    c.register('weapon', 'weapon <spark|beam|lob|orbit|blade|off>: force a weapon type', (args) => {
      const a = args[0];
      if (w().over) return ended;
      if (a === 'off') {
        w().debugWeapon(null);
        return `weapon back to ${w().loadout.weapon}`;
      }
      if (!a || !(WEAPON_KINDS as readonly string[]).includes(a))
        return `weapon is ${w().loadout.weapon}. usage: weapon <${WEAPON_KINDS.join('|')}|off>`;
      w().debugWeapon(a as WeaponKind);
      return `weapon ${a}`;
    });
    c.register('status', 'status <burn|freeze|slow|fear|charm>: apply to every enemy here', (args) => {
      const a = args[0];
      if (!a || !(STATUS_KINDS as readonly string[]).includes(a))
        return `usage: status <${STATUS_KINDS.join('|')}>`;
      return `${a} on ${w().debugStatus(a as StatusKind)} enemies`;
    });
    c.register('charge', 'charge [n]: fill the active item (or add n charges)', (args) => {
      const slot = w().inventory.active;
      if (!slot) return 'no active item';
      if (args.length) w().chargeActive(Number(args[0]) || 0);
      else w().chargeActive(99);
      return `${slot.item.name}: ${slot.charge}`;
    });
    c.register('shots', 'shots <n>: fire n sparks in a ring (performance test)', (args) => {
      const n = Math.max(1, Math.min(500, Number(args[0]) || 150));
      return `fired ${w().debugShotRing(n)} shots`;
    });
    for (const r of ['gears', 'flares', 'keys'] as const) {
      c.register(r, `${r} <n>: set ${r} (0–99)`, (args) => {
        const n = Number(args[0]);
        if (!args.length || !Number.isFinite(n)) return `${r} ${w().inventory[r]}`;
        w().debugSetResource(r, n);
        return `${r} ${w().inventory[r]}`;
      });
    }
    const cons = this.services.data;
    const lists = { tincture: cons.tinctures, card: cons.cards, charm: cons.charms } as const;
    for (const kind of ['tincture', 'card', 'charm'] as const) {
      c.register(kind, `${kind} <id>: put a ${kind} in its slot`, (args) => {
        const id = args[0];
        const list = lists[kind];
        if (!id || !list.has(id)) return `usage: ${kind} <id>. ids: ${[...list.keys()].join(', ')}`;
        if (w().over) return ended;
        w().debugConsumable(kind, id);
        return `${kind} ${list.get(id)!.name}`;
      });
    }
    const pickups = this.services.data.pickups;
    c.register('drop', 'drop <pickupId>: a pickup or chest at your feet', (args) => {
      const id = args[0];
      if (!id || !pickups.has(id)) return `usage: drop <id>. ids: ${[...pickups.keys()].join(', ')}`;
      if (w().over) return ended;
      return w().debugDrop(id) ? `dropped ${id}` : 'too many pickups in this room';
    });
  }
}
