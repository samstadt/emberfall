/**
 * Settings (§26): Audio, Video, Gameplay, Controls and Data. Every change applies at once and is saved.
 * Opened from the title screen or the pause menu; Back wakes the screen that opened it.
 */
import Phaser from 'phaser';
import { PALETTE } from '../art/palette';
import { BASE_HEIGHT, BASE_WIDTH } from '../config';
import { ACTIONS, defaultBindings, rebind, type Action, type Device } from '../core/input';
import { SaveError } from '../core/save';
import { adoptSettings, applySettings, copyBindings, SERVICES_KEY, type Services } from '../services';
import { keyName, Menu, padName, readNav, type MenuItem } from '../ui/menu';
import { FONT_KEY } from '../ui/pixelFont';
import { wrapText } from './Pause';

export interface SettingsData {
  /** The scene to wake on Back. */
  back: string;
}

type Page = 'main' | 'audio' | 'video' | 'gameplay' | 'controls' | 'data';

const PAGE_TITLE: Record<Page, string> = {
  main: 'SETTINGS',
  audio: 'AUDIO',
  video: 'VIDEO',
  gameplay: 'GAMEPLAY',
  controls: 'CONTROLS',
  data: 'DATA',
};

const ACTION_LABEL: Partial<Record<Action, string>> = {
  moveUp: 'Move up',
  moveDown: 'Move down',
  moveLeft: 'Move left',
  moveRight: 'Move right',
  shootUp: 'Shoot up',
  shootDown: 'Shoot down',
  shootLeft: 'Shoot left',
  shootRight: 'Shoot right',
  active: 'Use item',
  flare: 'Drop flare',
  consumable: 'Use consumable',
  swap: 'Swap consumable',
  map: 'Map',
  pause: 'Pause',
  restart: 'Restart (hold)',
};
const REBINDABLE = ACTIONS.filter((a) => ACTION_LABEL[a]);

/** How long a rebind waits for a press before giving up (ms). */
const REBIND_WAIT_MS = 5000;

const pct = (v: number): string => `${Math.round(v * 100)}%`;
const onOff = (v: boolean): string => (v ? 'ON' : 'OFF');
const step = (v: number, dir: number, by = 0.1, lo = 0, hi = 1): number =>
  Math.round(Math.max(lo, Math.min(hi, v + dir * by)) * 100) / 100;

export class SettingsScene extends Phaser.Scene {
  private services!: Services;
  private back = 'Title';
  private page: Page = 'main';
  private menu!: Menu;
  private title!: Phaser.GameObjects.BitmapText;
  private hintText!: Phaser.GameObjects.BitmapText;
  private message = '';
  private messageMs = 0;
  private device: Device = 'keyboard';
  /** The action waiting for a new key or button, and how long it has waited. */
  private waiting: Action | null = null;
  private waitMs = 0;
  /** Reset all progress asks twice. */
  private armed = false;
  /** Where the cursor was on the main page, to come back to. */
  private mainIndex = 0;

  constructor() {
    super('Settings');
  }

  create(data: SettingsData): void {
    this.services = this.registry.get(SERVICES_KEY) as Services;
    this.back = data.back;
    this.page = 'main';
    this.waiting = null;
    this.armed = false;
    this.message = '';
    this.mainIndex = 0;
    this.device = this.services.input.lastDevice;
    this.add.rectangle(0, 0, BASE_WIDTH, BASE_HEIGHT, PALETTE.void, 0.94).setOrigin(0);
    this.title = this.add
      .bitmapText(BASE_WIDTH / 2, 10, FONT_KEY, '')
      .setOrigin(0.5, 0)
      .setScale(2);
    this.title.setTint(PALETTE.amber);
    this.menu = new Menu(this, { x: 56, y: 36, width: 160, visibleRows: 12, rowHeight: 9 });
    this.hintText = this.add
      .bitmapText(BASE_WIDTH / 2, 151, FONT_KEY, '')
      .setOrigin(0.5, 0)
      .setCenterAlign()
      .setTint(PALETTE.stoneLight);
    this.add
      .bitmapText(BASE_WIDTH / 2, BASE_HEIGHT - 9, FONT_KEY, 'ENTER SELECT   LEFT/RIGHT CHANGE   ESC BACK')
      .setOrigin(0.5, 0)
      .setTint(PALETTE.stoneLight)
      .setAlpha(0.7);
    this.show('main');
    this.services.input.clearUi();
  }

  // ---------------------------------------------------------------- changing settings

  private change(fn: () => void): void {
    fn();
    applySettings(this.services);
    this.services.saves.saveSettings();
    this.services.synth.play('menuSelect');
  }

  private toggle(label: string, key: BoolSetting, hint: string): MenuItem {
    const st = (): Services['settings'] => this.services.settings;
    return {
      label,
      value: () => onOff(st()[key]),
      adjust: () => this.change(() => (st()[key] = !st()[key])),
      hint,
    };
  }

  private slider(label: string, key: NumSetting, hint: string): MenuItem {
    const st = (): Services['settings'] => this.services.settings;
    return {
      label,
      value: () => pct(st()[key]),
      adjust: (dir) => this.change(() => (st()[key] = step(st()[key], dir))),
      hint,
    };
  }

  private flash(text: string): void {
    this.message = text;
    this.messageMs = 3000;
  }

  // ---------------------------------------------------------------- pages

  private show(page: Page, index = 0): void {
    if (this.page === 'main' && page !== 'main') this.mainIndex = this.menu.index;
    this.page = page;
    this.armed = false;
    this.title.setText(PAGE_TITLE[page]);
    this.menu.setItems(this.items(page), page === 'main' ? this.mainIndex : index);
  }

  private items(page: Page): MenuItem[] {
    const s = this.services;
    const st = (): Services['settings'] => s.settings;
    const back: MenuItem = { label: 'Back', confirm: () => this.goBack() };
    switch (page) {
      case 'main':
        return [
          { label: 'Audio', confirm: () => this.show('audio'), hint: 'Volume and focus.' },
          { label: 'Video', confirm: () => this.show('video'), hint: 'Window, shake and flashes.' },
          {
            label: 'Gameplay',
            confirm: () => this.show('gameplay'),
            hint: 'What the HUD shows, and auto-fire.',
          },
          { label: 'Controls', confirm: () => this.show('controls'), hint: 'Rebind keys and buttons.' },
          { label: 'Data', confirm: () => this.show('data'), hint: 'Export, import or reset your save.' },
          back,
        ];
      case 'audio':
        return [
          this.slider('Master volume', 'masterVolume', 'Everything.'),
          this.slider('Music volume', 'musicVolume', 'The score under the game.'),
          this.slider('Effects volume', 'sfxVolume', 'Shots, hits and the rest.'),
          this.toggle('Mute when unfocused', 'muteUnfocused', 'Silence while another window has focus.'),
          back,
        ];
      case 'video':
        return [
          {
            label: 'Fullscreen',
            value: () => onOff(st().fullscreen),
            adjust: () => this.change(() => (st().fullscreen = !st().fullscreen)),
            hint: 'Some pages that embed the game do not allow it.',
          },
          {
            label: 'Scale',
            value: () => (st().scale < 0 ? 'FILL' : st().scale ? `${st().scale}X` : 'FIT'),
            adjust: (dir) => this.change(() => (st().scale = Math.max(-1, Math.min(8, st().scale + dir)))),
            hint: 'FILL: as big as it fits. FIT: whole sizes, sharpest.',
          },
          this.slider('Screen shake', 'screenShake', 'How hard hits and blasts shake the screen.'),
          this.toggle('Reduce flashes', 'reducedFlashes', 'No full-screen flashes.'),
          this.toggle('Damage numbers', 'damageNumbers', 'Numbers rise from enemies you hit.'),
          back,
        ];
      case 'gameplay':
        return [
          this.toggle('Show stats', 'showStats', 'Speed, damage and the rest on the left of the HUD.'),
          this.toggle('Show Alcove chance', 'showAlcoveChance', 'The chance of an Alcove after the boss.'),
          this.toggle(
            'Thick shot outlines',
            'thickEnemyShotOutlines',
            'Enemy shots get a heavier dark edge.',
          ),
          this.toggle('Auto-fire', 'autoFire', 'Tap a direction to keep firing; tap it again to stop.'),
          this.toggle(
            'Pause when unfocused',
            'pauseUnfocused',
            'Pause the run when another window takes focus.',
          ),
          back,
        ];
      case 'controls':
        return [
          {
            label: 'Device',
            value: () => this.device,
            adjust: () => {
              this.device = this.device === 'keyboard' ? 'gamepad' : 'keyboard';
              s.synth.play('menuSelect');
            },
            hint: 'Which bindings the rows below show.',
          },
          ...REBINDABLE.map((a): MenuItem => ({
            label: ACTION_LABEL[a]!,
            value: () => (this.waiting === a ? '...' : this.bindingName(a)),
            confirm: () => this.startRebind(a),
            hint: () =>
              this.device === 'keyboard'
                ? 'Enter, then press a key. Taken keys swap.'
                : 'Enter, then press a button. Taken buttons swap.',
          })),
          {
            label: 'Stick dead zone',
            value: () => pct(st().deadZone),
            adjust: (dir) => this.change(() => (st().deadZone = step(st().deadZone, dir, 0.05, 0.05, 0.6))),
            hint: 'How far the stick moves before it counts.',
          },
          {
            label: 'Reset controls',
            confirm: () =>
              this.change(() => {
                copyBindings(st().bindings, defaultBindings(), s.debugEnabled);
                st().deadZone = s.data.tuning.input.deadZone;
                this.flash('CONTROLS RESET.');
              }),
            hint: 'Every key and button back to the default.',
          },
          back,
        ];
      case 'data':
        return [
          {
            label: 'Export save',
            confirm: () => this.exportSave(),
            hint: 'Downloads your progress and settings as a file.',
          },
          {
            label: 'Export run stats',
            confirm: () => this.exportPlayLog(),
            hint: () =>
              `Your last ${this.services.saves.playLogCount()} runs as a file: fight times, hits, deaths.`,
          },
          {
            label: 'Import save',
            confirm: () => this.importSave(),
            hint: 'Replaces your progress and settings with a saved file.',
          },
          {
            label: () => (this.armed ? 'Really erase progress?' : 'Reset all progress'),
            confirm: () => {
              if (!this.armed) {
                this.armed = true;
                s.synth.play('menuSelect');
                return;
              }
              this.armed = false;
              s.saves.resetProgress();
              this.flash('PROGRESS ERASED. SETTINGS KEPT.');
              s.synth.play('menuSelect');
            },
            hint: () =>
              this.armed
                ? 'Press again to erase every unlock, mark and record.'
                : 'Unlocks, marks, history and any saved run. Settings stay.',
          },
          back,
        ];
    }
  }

  private bindingName(a: Action): string {
    const b = this.services.settings.bindings;
    const list = this.device === 'keyboard' ? b.keyboard[a].map(keyName) : b.gamepad[a].map(padName);
    return list.length ? list.join(' ') : '-';
  }

  private startRebind(a: Action): void {
    this.waiting = a;
    this.waitMs = 0;
    this.services.input.clearUi();
    this.services.synth.play('menuSelect');
  }

  private finishRebind(input: string | number): void {
    const a = this.waiting!;
    this.waiting = null;
    const st = this.services.settings;
    const r =
      this.device === 'keyboard'
        ? rebind(st.bindings, 'keyboard', a, input as string, true)
        : rebind(st.bindings, 'gamepad', a, input as number, true);
    this.change(() => undefined);
    const name = typeof input === 'string' ? keyName(input) : padName(input);
    this.flash(
      r.swapped && r.conflict
        ? `${name} SET. ${ACTION_LABEL[r.conflict]!.toUpperCase()} TOOK THE OLD ONE.`
        : `${name} SET.`,
    );
  }

  private exportSave(): void {
    const s = this.services;
    try {
      const text = s.saves.exportText();
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `emberfall-save-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.flash('SAVE EXPORTED.');
    } catch {
      this.flash('THE BROWSER WOULD NOT SAVE THE FILE.');
    }
  }

  private exportPlayLog(): void {
    const s = this.services;
    if (!s.saves.playLogCount()) {
      this.flash('NO RUNS RECORDED YET.');
      return;
    }
    try {
      const url = URL.createObjectURL(new Blob([s.saves.playLogText()], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `emberfall-runs-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.flash('RUN STATS EXPORTED.');
    } catch {
      this.flash('THE BROWSER WOULD NOT SAVE THE FILE.');
    }
  }

  private importSave(): void {
    const s = this.services;
    const picker = document.createElement('input');
    picker.type = 'file';
    picker.accept = '.json,application/json';
    picker.addEventListener('change', () => {
      const file = picker.files?.[0];
      if (!file) return;
      void file.text().then((text) => {
        try {
          s.saves.importText(text);
          adoptSettings(s, s.saves.settings);
          this.flash('SAVE IMPORTED.');
        } catch (err) {
          this.flash(err instanceof SaveError ? `NOT IMPORTED: ${err.message}` : 'NOT IMPORTED.');
        }
      });
    });
    picker.click();
  }

  private goBack(): void {
    if (this.page !== 'main') {
      this.show('main');
      this.services.synth.play('menuBack');
      return;
    }
    this.services.synth.play('menuBack');
    this.services.input.clearUi();
    this.scene.wake(this.back);
    this.scene.stop();
  }

  // ---------------------------------------------------------------- frame

  override update(_t: number, delta: number): void {
    const input = this.services.input;
    input.pollGamepad();
    if (this.messageMs > 0) this.messageMs -= delta;

    if (this.waiting) {
      this.waitMs += delta;
      if (this.device === 'keyboard') {
        const key = input.takeKey();
        // Escape cancels, except for Pause, which may want it back.
        if (key === 'Escape' && this.waiting !== 'pause') this.waiting = null;
        else if (key) this.finishRebind(key);
      } else {
        const b = input.takePadButton();
        if (b !== null) this.finishRebind(b);
        else if (input.consumeKey('Escape')) this.waiting = null;
      }
      if (this.waiting && this.waitMs > REBIND_WAIT_MS) this.waiting = null;
      input.clearUi();
      this.menu.draw();
      this.drawHint();
      return;
    }

    const nav = readNav(input);
    const before = this.menu.index;
    if (this.menu.handle(nav)) this.goBack();
    else if (this.menu.index !== before) {
      this.armed = false;
      this.services.synth.play('menuMove');
    }
    input.clearUi();
    this.drawHint();
  }

  private drawHint(): void {
    let text: string;
    if (this.waiting)
      text =
        this.device === 'keyboard'
          ? `PRESS A KEY FOR ${ACTION_LABEL[this.waiting]!.toUpperCase()}. ESC CANCELS.`
          : `PRESS A BUTTON FOR ${ACTION_LABEL[this.waiting]!.toUpperCase()}.`;
    else if (this.messageMs > 0) text = this.message;
    else if (this.page === 'data' && !this.services.saves.persistent)
      text = 'THIS BROWSER WILL NOT KEEP SAVES: PROGRESS LASTS UNTIL THE TAB CLOSES.';
    else text = this.menu.hint().toUpperCase();
    const wrapped = wrapText(text, 62).slice(0, 2).join('\n');
    if (this.hintText.text !== wrapped) this.hintText.setText(wrapped);
    this.hintText.setTint(this.waiting || this.messageMs > 0 ? PALETTE.yellow : PALETTE.stoneLight);
  }
}

type BoolSetting = {
  [K in keyof Services['settings']]: Services['settings'][K] extends boolean ? K : never;
}[keyof Services['settings']];
type NumSetting = {
  [K in keyof Services['settings']]: Services['settings'][K] extends number ? K : never;
}[keyof Services['settings']];
