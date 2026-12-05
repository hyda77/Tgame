// 연출 시험 화면: 전사 그림(대기·공격)으로 횡스크롤 전투 연출이 어떻게 보이는지 확인한다.
// 시제품 확인용이며 게임 규칙과는 무관하다.
import Phaser from 'phaser';
import { C, H, T, W, setupCamera, txt } from '../theme';
import { makeButton } from '../ui';

const IDLE = 'warrior_idle';
const ATTACK = 'warrior_attack';
const SIZE = 112; // 화면에서 보이는 그림 크기

export class ArtTestScene extends Phaser.Scene {
  private busy = false;
  constructor() {
    super('ArtTest');
  }

  preload(): void {
    this.load.image(IDLE, 'art/unit_warrior_idle.png');
    this.load.image(ATTACK, 'art/unit_warrior_attack.png');
  }

  create(): void {
    setupCamera(this);
    txt(this, 12, 8, '연출 시험 (전사)', 16, T.accent);
    makeButton(this, W - 12 - 64, 6, 64, 22, '돌아가기', () => this.scene.start('Formation'), { size: 11 });

    // 바닥선과 배경
    const floorY = 360;
    this.add.rectangle(0, 120, W, floorY - 120, 0x241f1b).setOrigin(0, 0);
    this.add.rectangle(0, floorY, W, 140, 0x3b4a33).setOrigin(0, 0);
    this.add.rectangle(0, floorY, W, 2, C.line).setOrigin(0, 0);

    // 아군 3명(왼쪽, 오른쪽을 봄) / 적 3명(오른쪽, 왼쪽을 봄, 좌우 뒤집기)
    const ally = [0, 1, 2].map((i) => this.add.image(50 + i * 52, floorY + 12 - i * 6, IDLE).setDisplaySize(SIZE, SIZE).setOrigin(0.5, 1));
    const foe = [0, 1, 2].map((i) =>
      this.add.image(W - 50 - i * 52, floorY + 12 - i * 6, IDLE).setDisplaySize(SIZE, SIZE).setOrigin(0.5, 1).setFlipX(true).setTint(0xc9a0a0),
    );
    // 앞줄이 위에 보이도록
    ally.forEach((a, i) => a.setDepth(10 - i));
    foe.forEach((f, i) => f.setDepth(10 - i));

    // 대기 숨쉬기
    [...ally, ...foe].forEach((o, i) => {
      this.tweens.add({ targets: o, scaleY: o.scaleY * 1.02, duration: 900 + i * 60, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    });

    txt(this, W / 2, 440, '버튼을 눌러 보세요', 12, T.dim).setOrigin(0.5);
    makeButton(this, 12, 470, W - 24, 36, '아군 전사 공격', () => this.attack(ally[0], foe[0], 1), { fill: C.accent, color: '#1a1208', size: 14 });
    makeButton(this, 12, 514, W - 24, 36, '적 전사 반격', () => this.attack(foe[0], ally[0], -1), { size: 14 });
    txt(this, 12, 566, '대기·공격 두 장을 번갈아 보여 주고 앞으로 달려드는 움직임, 맞는 쪽의 흔들림과 번쩍임을 코드로 만든 시험입니다.', 10, T.dim, { wordWrap: { width: W - 24 } });
    void H;
  }

  private attack(a: Phaser.GameObjects.Image, d: Phaser.GameObjects.Image, dir: number): void {
    if (this.busy) return;
    this.busy = true;
    const ax = a.x;
    const dx = d.x;
    const target = dx - dir * 56;
    const depth = a.depth;
    a.setDepth(50);
    this.tweens.add({
      targets: a,
      x: target,
      duration: 260,
      ease: 'Cubic.easeIn',
      onComplete: () => {
        a.setTexture(ATTACK);
        // 맞는 쪽: 번쩍 + 뒤로 밀렸다 돌아옴
        d.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
        this.cameras.main.shake(120, 0.004);
        this.tweens.add({ targets: d, x: dx + dir * 14, duration: 70, yoyo: true });
        this.time.delayedCall(90, () => {
          d.setTintMode(Phaser.TintModes.MULTIPLY);
          if (d.flipX) d.setTint(0xc9a0a0);
          else d.clearTint();
        });
        this.time.delayedCall(260, () => {
          a.setTexture(IDLE);
          this.tweens.add({
            targets: a,
            x: ax,
            duration: 300,
            ease: 'Sine.easeOut',
            onComplete: () => {
              a.setDepth(depth);
              this.busy = false;
            },
          });
        });
      },
    });
  }
}
