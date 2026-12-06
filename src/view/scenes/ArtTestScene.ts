// 연출 시험 화면: 부품을 따로 움직이는 전사(리깅)로 횡스크롤 전투 연출을 확인한다.
// 시제품 확인용이며 게임 규칙과는 무관하다.
import Phaser from 'phaser';
import { C, T, W, setupCamera, txt } from '../theme';
import { makeButton } from '../ui';
import { preloadRig, Rig } from '../rig';

const SIZE = 132; // 화면에서 보이는 캐릭터 키
const FOE = 0xd8a8a8;

export class ArtTestScene extends Phaser.Scene {
  private busy = false;
  constructor() {
    super('ArtTest');
  }

  preload(): void {
    preloadRig(this, 'warrior');
  }

  create(): void {
    setupCamera(this);
    txt(this, 12, 8, '연출 시험 (전사 리깅)', 16, T.accent);
    makeButton(this, W - 12 - 64, 6, 64, 22, '돌아가기', () => this.scene.start('Formation'), { size: 11 });

    const floorY = 340;
    this.add.rectangle(0, 110, W, floorY - 110, 0x241f1b).setOrigin(0, 0);
    this.add.rectangle(0, floorY, W, 160, 0x3b4a33).setOrigin(0, 0);
    this.add.rectangle(0, floorY, W, 2, C.line).setOrigin(0, 0);

    const ally = [0, 1].map((i) => new Rig(this, 'warrior', 78 + i * 62, floorY + 40 - i * 26, SIZE));
    const foe = [0, 1].map((i) => {
      const r = new Rig(this, 'warrior', W - 78 - i * 62, floorY + 40 - i * 26, SIZE);
      r.setFlip(true);
      r.tint(FOE);
      return r;
    });
    if (import.meta.env.DEV && location.hash === '#big') {
      const big = new Rig(this, 'warrior', W / 2 - 30, 500, 300);
      big.setDepth(99);
      (window as unknown as { __rig: Rig }).__rig = big;
    }
    ally.forEach((r, i) => r.setDepth(10 - i));
    foe.forEach((r, i) => r.setDepth(10 - i));

    txt(this, W / 2, 452, '버튼을 눌러 보세요', 12, T.dim).setOrigin(0.5);
    makeButton(this, 12, 478, W - 24, 36, '아군 전사 공격', () => this.fight(ally[0], foe[0], 1), { fill: C.accent, color: '#1a1208', size: 14 });
    makeButton(this, 12, 522, W - 24, 36, '적 전사 반격', () => this.fight(foe[0], ally[0], -1), { size: 14 });
    txt(this, 12, 572, '머리·몸통·팔·검·방패·망토·다리를 따로 움직이는 시험입니다. 평소에는 숨쉬듯 흔들립니다.', 10, T.dim, { wordWrap: { width: W - 24 } });
  }

  private async fight(a: Rig, d: Rig, dir: number): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const ax = a.x;
    const dx = d.x;
    const depth = a.depth;
    a.setDepth(50);
    await a.dashTo(dx - dir * 62, 280);
    const back = d === a ? null : d;
    await a.attack(() => {
      back?.flash(90, back.flip ? FOE : null);
      this.cameras.main.shake(140, 0.008);
      this.tweens.timeScale = 0.08;
      window.setTimeout(() => (this.tweens.timeScale = 1), 70);
      void back?.hit();
    });
    await new Promise<void>((res) => {
      this.tweens.add({ targets: a.root, x: ax, duration: 320, ease: 'Sine.easeOut', onComplete: () => res() });
    });
    a.setDepth(depth);
    this.busy = false;
  }
}
