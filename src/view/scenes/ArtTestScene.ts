// 연출 시험 화면: 머리 없는 몸 + 머리 부품을 랜덤 조합해 용병 얼굴이 다르게 나오는지 확인한다.
// 시제품 확인용이며 게임 규칙과는 무관하다.
import Phaser from 'phaser';
import { C, T, W, setupCamera, txt } from '../theme';
import { makeButton } from '../ui';
import { headFor } from '../../core/appearance';
import { animFor, drawModular, HEAD_COUNT, makePuppet, preloadModular, type ModularChar } from '../modular';

const BODIES = ['warrior', 'tank', 'spearman', 'rogue', 'archer', 'mage', 'healer'];
import { idx, session } from '../context';

export class ArtTestScene extends Phaser.Scene {
  private chars: ModularChar[] = [];
  private labels: Phaser.GameObjects.Text[] = [];
  private worldSeed = 1;
  constructor() {
    super('ArtTest');
  }

  preload(): void {
    preloadModular(this);
  }

  create(): void {
    this.chars = [];
    this.labels = [];
    setupCamera(this);
    txt(this, 12, 8, '용병 얼굴 조합 시험', 16, T.accent);
    makeButton(this, W - 12 - 64, 6, 64, 22, '돌아가기', () => this.scene.start('Formation'), { size: 11 });
    this.add.rectangle(0, 70, W, 330, 0x241f1b).setOrigin(0, 0);
    this.add.rectangle(0, 330, W, 120, 0x3b4a33).setOrigin(0, 0);
    this.build();
    makeButton(this, 12, 438, W - 24, 32, '탱커 공격 동작 보기', () => this.showAttack(), { size: 13 });
    makeButton(this, 12, 478, W - 24, 36, '다시 뽑기 (새 얼굴)', () => {
      this.worldSeed = Math.floor(Math.random() * 1e6);
      this.build();
    }, { fill: C.accent, color: '#1a1208', size: 14 });
    txt(this, 12, 526, `머리 부품 ${HEAD_COUNT}종, 몸 7종(클래스별)을 용병 id와 시드로 조합합니다. 같은 시드에서는 같은 용병이 항상 같은 얼굴입니다. 지금은 부품이 적어 겹치는 얼굴이 나옵니다.`, 10, T.dim, { wordWrap: { width: W - 24 } });
  }

  /** 이어진 공격 동작을 크게 반복 재생한다 (돌진 없이 제자리에서) */
  private showAttack(): void {
    this.chars.forEach((c) => c.destroy());
    this.labels.forEach((l) => l.destroy());
    this.chars = [];
    this.labels = [];
    const anim = animFor('tank', 'attack')!;
    const pup = makePuppet(this, 'tank', 1, 260, false);
    const box = this.add.container(W / 2, 360, [pup.puppet]);
    const seq = [...anim.windup, ...anim.strike, ...anim.recover];
    let i = 0;
    this.time.addEvent({
      delay: 120,
      loop: true,
      callback: () => {
        pup.setFrame('attack', seq[i % seq.length]);
        i++;
      },
    });
    this.labels.push(txt(this, W / 2, 380, '탱커 공격 동작 (프레임 반복)', 11, T.dim).setOrigin(0.5, 0));
    void box;
  }

  private build(): void {
    this.chars.forEach((c) => c.destroy());
    this.labels.forEach((l) => l.destroy());
    this.chars = [];
    this.labels = [];
    // 현재 편성의 앞 용병 최대 6명을 보여 준다
    const ids: string[] = [];
    for (const s of session.formation) for (const m of s.members) ids.push(m.merc);
    const list = (ids.length ? ids : ['leon', 'borg', 'rusk', 'kei', 'mira', 'elda']).slice(0, 6);
    list.forEach((id, i) => {
      const x = 64 + (i % 3) * 116;
      const y = 200 + Math.floor(i / 3) * 190;
      let name = id;
      let body = 'warrior';
      try {
        const def = idx.merc(id);
        name = def.name;
        if (BODIES.includes(def.classId)) body = def.classId;
      } catch {
        // 이름을 못 찾으면 id 그대로 쓴다
      }
      const c = drawModular(this, body, headFor(id, this.worldSeed, HEAD_COUNT), x, y, 132);
      this.chars.push(c);
      this.labels.push(txt(this, x, y + 8, name, 11, T.text).setOrigin(0.5, 0));
    });
  }
}
