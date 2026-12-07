// 시작 설문: 주인공의 출신·시작 이유·이름·성별·성향 5문항. 답은 저장된다.
// (선택지별 효과는 아직 연결 전이다: TODO(기획 미정), 08-world.md)
import Phaser from 'phaser';
import { cleanHeroName } from '../../core/hero';
import type { HeroChoice } from '../../core/types';
import { data, save, session, setHero } from '../context';
import { C, H, T, W, setupCamera, txt } from '../theme';
import { makeButton } from '../ui';

type Step = { kind: 'choice'; title: string; key: 'origin' | 'reason' | 'style'; items: HeroChoice[] } | { kind: 'name' } | { kind: 'gender' };

export class HeroScene extends Phaser.Scene {
  private layer!: Phaser.GameObjects.Container;
  private step = 0;
  private answers: { origin?: string; reason?: string; style?: string; name?: string; female?: boolean } = {};
  private steps: Step[] = [];

  constructor() {
    super('Hero');
  }

  create(): void {
    if (session.hero) {
      this.scene.start('Formation');
      return;
    }
    setupCamera(this);
    const h = data.hero;
    this.steps = [
      { kind: 'choice', title: '당신의 출신은?', key: 'origin', items: h.origins },
      { kind: 'choice', title: '용병단을 시작한 이유는?', key: 'reason', items: h.reasons },
      { kind: 'name' },
      { kind: 'gender' },
      { kind: 'choice', title: '용병단의 스타일은?', key: 'style', items: h.styles },
    ];
    this.layer = this.add.container(0, 0);
    this.render();
  }

  private next(): void {
    if (this.step + 1 < this.steps.length) {
      this.step++;
      this.render();
      return;
    }
    const a = this.answers;
    const female = a.female ?? false;
    setHero({
      origin: a.origin!,
      reason: a.reason!,
      style: a.style!,
      female,
      name: cleanHeroName(data.hero, a.name ?? '', female),
    });
    save();
    this.scene.start('Formation');
  }

  private render(): void {
    this.layer.removeAll(true);
    const add = <T extends Phaser.GameObjects.GameObject>(o: T): T => {
      this.layer.add(o);
      return o;
    };
    add(txt(this, W / 2, 10, '주인공 설정', 20, T.accent, { fontStyle: 'bold' }).setOrigin(0.5, 0));
    add(txt(this, W - 16, 16, `${this.step + 1} / ${this.steps.length}`, 12, T.dim).setOrigin(1, 0));
    const s = this.steps[this.step];
    const btn = (y: number, label: string, onClick: () => void, size = 13, hh = 52) => {
      const b = makeButton(this, W / 2 - 120, y, 240, hh, label, onClick, { size });
      add(b.box);
      add(b.label);
    };
    if (s.kind === 'choice') {
      add(txt(this, W / 2, 48, s.title, 17, T.text, { fontStyle: 'bold' }).setOrigin(0.5, 0));
      const cw = (W - 44) / 2;
      s.items.forEach((it, i) => {
        const x = 16 + (i % 2) * (cw + 12);
        const y = 84 + Math.floor(i / 2) * 124;
        add(this.add.rectangle(x, y, cw, 112, C.panel2).setOrigin(0, 0).setStrokeStyle(1, C.line).setInteractive({ useHandCursor: true }).on('pointerdown', () => {
          this.answers[s.key] = it.id;
          this.next();
        }));
        add(txt(this, x + 14, y + 14, it.name, 15, T.text, { fontStyle: 'bold' }));
        add(txt(this, x + 14, y + 48, it.desc, 12, T.dim, { wordWrap: { width: cw - 28 } }));
      });
    } else if (s.kind === 'name') {
      add(txt(this, W / 2, 56, '이름을 정해 주세요', 17, T.text, { fontStyle: 'bold' }).setOrigin(0.5, 0));
      add(txt(this, W / 2, 100, this.answers.name || '(아직 입력 안 함)', 20, this.answers.name ? T.accent : T.dim).setOrigin(0.5, 0));
      btn(146, '이름 입력하기', () => {
        const raw = typeof window !== 'undefined' && window.prompt ? window.prompt(`주인공 이름 (최대 ${data.hero.maxNameLength}자)`, this.answers.name ?? '') : null;
        if (raw !== null) {
          this.answers.name = cleanHeroName(data.hero, raw, false);
          this.render();
        }
      });
      add(txt(this, W / 2, 208, `입력하지 않으면 기본 이름(${data.hero.defaultNames.male}/${data.hero.defaultNames.female})이 쓰입니다.`, 11, T.dim).setOrigin(0.5, 0));
      makeButton(this, W / 2 - 120, H - 56, 240, 44, '다음', () => this.next(), { fill: C.accent, size: 14 });
    } else {
      add(txt(this, W / 2, 56, '성별을 골라 주세요', 17, T.text, { fontStyle: 'bold' }).setOrigin(0.5, 0));
      btn(110, '남성', () => {
        this.answers.female = false;
        this.next();
      }, 15, 64);
      btn(196, '여성', () => {
        this.answers.female = true;
        this.next();
      }, 15, 64);
    }
  }
}
