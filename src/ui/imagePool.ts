import Phaser from 'phaser';
import { setArt } from '../art/sheet';

/** Reuses Images frame to frame: call begin(), get() for each thing drawn, then end() hides the rest. */
export class ImagePool {
  private readonly images: Phaser.GameObjects.Image[] = [];
  private used = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly texture: string,
    private readonly depth: number,
    private readonly blend: Phaser.BlendModes = Phaser.BlendModes.NORMAL,
  ) {}

  begin(): void {
    this.used = 0;
  }

  /** `texture`: a texture key or a frame in one of the sprite sheets. */
  get(texture?: string): Phaser.GameObjects.Image {
    let img = this.images[this.used];
    if (!img) {
      img = this.scene.add.image(0, 0, this.texture).setDepth(this.depth).setBlendMode(this.blend);
      this.images.push(img);
    }
    this.used++;
    if (texture) setArt(img, texture);
    img.setVisible(true).setAlpha(1).setScale(1).clearTint().setAngle(0).setFlipX(false);
    return img;
  }

  end(): void {
    for (let i = this.used; i < this.images.length; i++) this.images[i]!.setVisible(false);
  }

  get count(): number {
    return this.used;
  }
}
