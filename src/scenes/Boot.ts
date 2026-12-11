import Phaser from 'phaser';
import { ATLAS_COUNT_KEY, loadAtlases, queueManifest } from '../art/atlas';
import { generatePlaceholders } from '../art/placeholders';
import { addPixTexture, addSheet } from '../art/sheet';
import { costumeFrames } from '../art/sprites/costumes';
import { effectFrames } from '../art/sprites/effects';
import { itemFrames } from '../art/sprites/items';
import { bossFrames } from '../art/sprites/bosses';
import { characterFrames } from '../art/sprites/characters';
import { enemyFrames } from '../art/sprites/enemies';
import { SERVICES_KEY, type Services } from '../services';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  preload(): void {
    queueManifest(this);
  }

  create(): void {
    const services = this.registry.get(SERVICES_KEY) as Services;
    const d = services.data;
    generatePlaceholders(
      this,
      d.enemies.values(),
      d.pickups.values(),
      d.items.values(),
      d.consumables,
      d.npcs.values(),
      d.omens,
    );
    // The drawn sprites, packed into sheets like the atlases an artist would export (ART_GUIDE.md).
    addSheet(this, 'player', characterFrames(d.characters.values()));
    addSheet(this, 'enemies', enemyFrames(d.enemies.values()));
    addSheet(this, 'bosses', bossFrames(d.enemies.values()));
    for (const [key, pix] of effectFrames()) addPixTexture(this, key, pix);
    for (const [key, pix] of costumeFrames(d.transformations)) addPixTexture(this, key, pix);
    for (const [key, pix] of itemFrames(d.items.values()).frames) addPixTexture(this, key, pix);
    // Art from files takes the place of the drawn art, frame by frame (atlas.ts).
    loadAtlases(this, (replaced) => {
      this.registry.set(ATLAS_COUNT_KEY, replaced);
      // Playtest builds can skip the title with ?run in the address.
      const skip = services.debugEnabled && new URLSearchParams(location.search).has('run');
      this.scene.start(skip ? 'Run' : 'Title', {});
    });
  }
}
