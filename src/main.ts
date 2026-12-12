import Phaser from 'phaser';
import { BASE_HEIGHT, BASE_WIDTH, computeZoom } from './config';
import { loadGameData, type GameData } from './schema';
import { createServices, onVideoChange, SERVICES_KEY } from './services';
import type { Settings } from './core/settings';
import { BootScene } from './scenes/Boot';
import { RunScene } from './scenes/Run';
import { HudScene } from './scenes/Hud';
import { PauseScene } from './scenes/Pause';
import { GameOverScene } from './scenes/GameOver';
import { TitleScene } from './scenes/Title';
import { SettingsScene } from './scenes/Settings';
import { CharacterSelectScene } from './scenes/CharacterSelect';
import { JournalScene } from './scenes/Journal';
import { StoryScene } from './scenes/Story';
import { DailyScene } from './scenes/Daily';
import { TrialsScene } from './scenes/Trials';
import { TouchControls, touchWanted, type TouchLayout } from './ui/touch';

function showBootError(err: unknown): void {
  const el = document.createElement('pre');
  el.id = 'boot-error';
  el.textContent = err instanceof Error ? err.message : String(err);
  document.getElementById('game')?.appendChild(el);
}

let data: GameData | null = null;
try {
  data = loadGameData();
} catch (err) {
  showBootError(err);
}

if (data) {
  const services = createServices(data);
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    width: BASE_WIDTH,
    height: BASE_HEIGHT,
    zoom: computeZoom(services.settings.scale),
    pixelArt: true,
    roundPixels: true,
    antialias: false,
    backgroundColor: '#0b0a12',
    banner: false,
    // Input and audio are handled by our own systems (src/core/input.ts, src/audio/synth.ts).
    input: { keyboard: false, mouse: false, touch: false, gamepad: false },
    audio: { noAudio: true },
    scene: [
      BootScene,
      TitleScene,
      CharacterSelectScene,
      JournalScene,
      RunScene,
      HudScene,
      PauseScene,
      GameOverScene,
      SettingsScene,
      StoryScene,
      DailyScene,
      TrialsScene,
    ],
  });
  game.registry.set(SERVICES_KEY, services);
  // Handy for poking at the game from the browser console while debugging.
  if (services.debugEnabled) (globalThis as unknown as { emberfall: Phaser.Game }).emberfall = game;
  window.addEventListener('resize', () => game.scale.setZoom(computeZoom(services.settings.scale)));
  // Phones and tablets: on-screen sticks in a run, menu keys everywhere else.
  if (touchWanted()) {
    services.touch = true;
    const on = (key: string): boolean => game.scene.isActive(key);
    new TouchControls(
      services.input,
      (): TouchLayout | null => {
        if (services.console.isOpen) return null;
        // The ending's story panels and the game-over screen sit over a run that is still running.
        const menuUp =
          on('Pause') || on('GameOver') || on('Story') || on('Settings') || game.scene.isSleeping('Pause');
        return on('Run') && !menuUp ? 'run' : 'menu';
      },
      () => {
        if (on('Run')) services.screenCovered = true;
      },
    );
  }
  // Settings → Video: scale and fullscreen.
  const video = (st: Settings): void => {
    game.scale.setZoom(computeZoom(st.scale));
    const on = !!document.fullscreenElement;
    if (st.fullscreen && !on) {
      // Needs a recent key press or click; refused inside some embedding pages.
      document.documentElement.requestFullscreen?.().catch(() => {
        st.fullscreen = false;
      });
    } else if (!st.fullscreen && on) void document.exitFullscreen?.();
  };
  onVideoChange(video);
  const fullChange = (): void => {
    // Escape or the browser's own control can leave fullscreen; keep the setting honest.
    const doc = document as Document & { webkitFullscreenElement?: Element };
    const on = !!(doc.fullscreenElement ?? doc.webkitFullscreenElement);
    if (services.settings.fullscreen !== on) {
      services.settings.fullscreen = on;
      services.saves.saveSettings();
    }
    game.scale.setZoom(computeZoom(services.settings.scale));
  };
  document.addEventListener('fullscreenchange', fullChange);
  // Older Safari (iPad) names the event with a prefix.
  document.addEventListener('webkitfullscreenchange', fullChange);
}
