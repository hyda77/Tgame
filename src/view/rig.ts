// 부품 리깅: 머리·몸통·팔·검·방패 등 따로 그린 그림을 관절처럼 움직인다.
// 좌표는 rigs.json의 캔버스 좌표(원본 크기 기준)이고, 파일은 texScale만큼 작게 저장되어 있다.
import Phaser from 'phaser';
import rigData from '../data/rigs.json';

interface PartDef {
  file: string;
  pivot: number[] | null;
  at: number[];
  rot: number;
  parent?: string;
}
interface RigDef {
  texScale: number;
  feet: number[];
  height: number;
  hip: number[];
  order: string[];
  upper: string[];
  parts: Record<string, PartDef>;
}

type Pose = Record<string, number>;
const RAD = Math.PI / 180;

function rigDef(id: string): RigDef {
  const d = (rigData.rigs as Record<string, RigDef>)[id];
  if (!d) throw new Error(`리그 없음: ${id}`);
  return d;
}

export function preloadRig(scene: Phaser.Scene, id: string): void {
  const d = rigDef(id);
  void d;
  scene.load.atlas(`rig:${id}`, `art/rig/${id}.png`, `art/rig/${id}.json`);
}

/** 쉬는 자세의 기준 값 */
const REST: Pose = { lean: 0, x: 0, y: 0, armSword: 0, sword: 38, armShield: 0, head: 0, cape: 0, scarf: 0, legFront: 0, legBack: 0 };

export class Rig {
  /** 위치·크기·방향 (컨테이너 대신 직접 계산한다) */
  readonly root = { x: 0, y: 0, depth: 0, k: 1, flip: false };
  private d: RigDef;
  private imgs: Record<string, Phaser.GameObjects.Image> = {};
  private pose: Pose = { ...REST };
  private phase = Math.random() * 6;
  private idleOn = true;
  private flipped = false;
  private scene: Phaser.Scene;

  constructor(scene: Phaser.Scene, id: string, x: number, y: number, displayHeight: number) {
    this.scene = scene;
    this.d = rigDef(id);
    const d = this.d;
    this.root.x = x;
    this.root.y = y;
    this.root.k = displayHeight / d.height;
    for (const name of d.order) {
      const p = d.parts[name];
      const tex = scene.textures.getFrame(`rig:${id}`, name);
      const w = tex.realWidth / d.texScale;
      const h = tex.realHeight / d.texScale;
      const pv = p.pivot ?? [w / 2, h / 2];
      const im = scene.add.image(0, 0, `rig:${id}`, name).setOrigin(pv[0] / w, pv[1] / h);
      this.imgs[name] = im;
    }
    this.setDepth(0);
    this.apply(0);
    scene.events.on('update', this.onUpdate, this);
    scene.events.once('shutdown', () => scene.events.off('update', this.onUpdate, this));
  }

  setFlip(on: boolean): void {
    this.flipped = on;
    this.root.flip = on;
    for (const im of Object.values(this.imgs)) im.setFlipX(on);
  }

  get x(): number {
    return this.root.x;
  }
  get flip(): boolean {
    return this.flipped;
  }
  get depth(): number {
    return this.root.depth;
  }

  setDepth(n: number): void {
    this.root.depth = n;
    this.d.order.forEach((name, i) => this.imgs[name].setDepth(n * 100 + i));
  }

  tint(c: number | null): void {
    for (const im of Object.values(this.imgs)) {
      im.setTintMode(Phaser.TintModes.MULTIPLY);
      if (c === null) im.clearTint();
      else im.setTint(c);
    }
  }

  /** 맞았을 때 하얗게 번쩍 */
  flash(ms = 90, restore: number | null = null): void {
    for (const im of Object.values(this.imgs)) im.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
    this.scene.time.delayedCall(ms, () => this.tint(restore));
  }

  private onUpdate(time: number): void {
    this.apply(time);
  }

  /** 포즈 값을 부품 위치·각도로 바꿔 그린다 */
  private apply(time: number): void {
    const d = this.d;
    const t = time / 1000 + this.phase;
    const idle = this.idleOn ? 1 : 0;
    const s = Math.sin(t * 2.4) * idle;
    const s2 = Math.sin(t * 2.4 - 0.8) * idle;
    const P = this.pose;
    const lean = P.lean + s * 0.8;
    const fx = d.feet[0];
    const fy = d.feet[1];
    const hip = d.hip;
    const place = (name: string): { x: number; y: number; rot: number } => {
      const p = d.parts[name];
      let x = p.at[0];
      let y = p.at[1];
      let rot = p.rot;
      const own = this.own(name, s, s2);
      if (p.parent) {
        const par = place(p.parent);
        const pp = d.parts[p.parent];
        const vx = x - pp.at[0];
        const vy = y - pp.at[1];
        const a = (par.rot - pp.rot) * RAD;
        x = par.x + vx * Math.cos(a) - vy * Math.sin(a);
        y = par.y + vx * Math.sin(a) + vy * Math.cos(a);
        rot = par.rot + (p.rot - pp.rot) + own.rot;
        return { x: x + own.dx, y: y + own.dy, rot };
      }
      rot += own.rot;
      x += own.dx;
      y += own.dy;
      if (d.upper.includes(name)) {
        const a = lean * RAD;
        const vx = x - hip[0];
        const vy = y - hip[1];
        x = hip[0] + vx * Math.cos(a) - vy * Math.sin(a);
        y = hip[1] + vx * Math.sin(a) + vy * Math.cos(a);
        rot += lean;
      }
      return { x, y, rot };
    };
    for (const name of d.order) {
      const r = place(name);
      const im = this.imgs[name];
      const R = this.root;
      const sx = R.flip ? -1 : 1;
      im.setPosition(R.x + (r.x - fx + P.x) * R.k * sx, R.y + (r.y - fy + P.y) * R.k);
      im.setRotation(r.rot * RAD * sx);
      const base = R.k / d.texScale;
      im.setScale(base, name === 'torso' ? base * (1 + s * 0.008) : base);
    }
  }

  /** 부품마다 포즈에서 오는 개별 움직임 */
  private own(name: string, s: number, s2: number): { dx: number; dy: number; rot: number } {
    const P = this.pose;
    switch (name) {
      case 'head':
        return { dx: 0, dy: s2 * 3, rot: P.head + s2 * 0.8 };
      case 'arm_sword':
        return { dx: 0, dy: 0, rot: P.armSword + s2 * 1.2 };
      case 'sword':
        return { dx: 0, dy: 0, rot: P.sword - 38 + 0 };
      case 'arm_shield':
        return { dx: 0, dy: 0, rot: P.armShield + s * 1.2 };
      case 'cape':
        return { dx: 0, dy: 0, rot: P.cape + s2 * 2.5 };
      case 'scarf':
        return { dx: 0, dy: 0, rot: P.scarf + s2 * 1.5 };
      case 'leg_front':
        return { dx: 0, dy: 0, rot: P.legFront };
      case 'leg_back':
        return { dx: 0, dy: 0, rot: P.legBack };
      default:
        return { dx: 0, dy: 0, rot: 0 };
    }
  }

  /** 포즈 값을 목표로 부드럽게 바꾼다 */
  private to(target: Pose, ms: number, ease: string): Promise<void> {
    return new Promise((res) => {
      this.scene.tweens.add({ targets: this.pose, ...target, duration: ms, ease, onComplete: () => res() });
    });
  }

  private wait(ms: number): Promise<void> {
    return new Promise((res) => this.scene.time.delayedCall(ms, () => res()));
  }

  /** 공격: 뒤로 젖혔다가 앞으로 휘두르고 돌아온다. 휘두르는 순간(hit)에 콜백이 불린다 */
  async attack(onHit?: () => void): Promise<void> {
    const dir = this.flipped ? -1 : 1;
    void dir;
    await this.to({ lean: -7, x: -28, armSword: 78, sword: -130, armShield: 10, head: -3, cape: 8 }, 230, 'Sine.easeOut');
    await this.wait(40);
    const strike = this.to({ lean: 10, x: 40, armSword: -62, sword: 12, armShield: -14, head: 5, cape: -10 }, 120, 'Cubic.easeIn');
    this.scene.time.delayedCall(80, () => onHit?.());
    await strike;
    await this.wait(110);
    await this.to({ ...REST }, 340, 'Sine.easeInOut');
  }

  /** 맞았을 때 움찔 */
  async hit(): Promise<void> {
    await this.to({ lean: -10, x: -22, head: -9, cape: 12, armSword: 8, armShield: 6 }, 90, 'Sine.easeOut');
    await this.to({ ...REST }, 260, 'Sine.easeOut');
  }

  /** 앞으로 이동(걷기 달리기) */
  async dashTo(x: number, ms: number): Promise<void> {
    await new Promise<void>((res) => {
      this.scene.tweens.add({ targets: this.root, x, duration: ms, ease: 'Cubic.easeIn', onComplete: () => res() });
    });
  }
}
