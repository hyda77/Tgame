// 시작 화면: 이번 판의 세계(왕국 이름·성향·군주·장군·수도)를 뽑고, 마음에 들 때까지 다시 뽑는다.
// 한 번 시작하면 저장되어 한 판 안에서는 바뀌지 않는다. 이미 정해져 있으면 바로 편성 화면으로 간다.
import Phaser from 'phaser';
import { STANCE_BEATS, STANCE_NAME, generalLabel, lordLabel, rollWorld } from '../../core/world';
import type { Stance } from '../../core/types';
import { data, save, session, setWorld } from '../context';
import { heroLine } from '../../core/world';
import { C, H, T, W, setupCamera, txt } from '../theme';
import { makeButton } from '../ui';

const STANCE_COLOR: Record<Stance, string> = { phalanx: '#7fb2e5', charge: '#e58a6a', barrage: '#a5d67a' };

export class WorldScene extends Phaser.Scene {
  private layer!: Phaser.GameObjects.Container;
  private draft = rollWorld(data.world, Math.floor(Math.random() * 1_000_000));

  constructor() {
    super('World');
  }

  create(): void {
    if (session.world) {
      this.scene.start(session.hero ? 'Formation' : 'Hero');
      return;
    }
    setupCamera(this);
    txt(this, W / 2, 18, '세계 설정', 22, T.accent, { fontStyle: 'bold' }).setOrigin(0.5, 0);
    txt(this, W / 2, 50, '이번 판의 왕국들입니다. 마음에 들 때까지 다시 뽑을 수 있고,\n시작하면 한 판 동안 바뀌지 않습니다.', 11, T.dim, { align: 'center' }).setOrigin(0.5, 0);
    this.layer = this.add.container(0, 0);
    makeButton(this, 12, H - 56, 150, 44, '다시 뽑기', () => this.reroll());
    makeButton(this, 174, H - 56, 174, 44, '이 세계로 시작', () => this.begin(), { fill: C.accent, size: 14 });
    this.render();
  }

  private reroll(): void {
    this.draft = rollWorld(data.world, Math.floor(Math.random() * 1_000_000));
    this.render();
  }

  private begin(): void {
    setWorld(this.draft);
    save();
    this.scene.start('Hero');
  }

  private render(): void {
    this.layer.removeAll(true);
    const add = (o: Phaser.GameObjects.GameObject) => this.layer.add(o);
    this.draft.kingdoms.forEach((k, i) => {
      const y = 92 + i * 128;
      add(this.add.rectangle(12, y, W - 24, 120, C.panel).setOrigin(0, 0).setStrokeStyle(1, C.line));
      add(txt(this, 22, y + 8, k.name, 17, T.text, { fontStyle: 'bold' }));
      add(txt(this, W - 22, y + 11, `${STANCE_NAME[k.stance]} 성향`, 12, STANCE_COLOR[k.stance]).setOrigin(1, 0));
      add(txt(this, 22, y + 38, `수도  ${k.capital}`, 12, T.dim));
      add(txt(this, 22, y + 62, `군주  ${lordLabel(k.lord)}`, 12));
      add(txt(this, 22, y + 86, `장군  ${generalLabel(k.general)}`, 12));
    });
    const chain = `${STANCE_NAME.phalanx} → ${STANCE_NAME[STANCE_BEATS.phalanx]} → ${STANCE_NAME[STANCE_BEATS[STANCE_BEATS.phalanx]]} → ${STANCE_NAME.phalanx}`;
    const heroes = this.draft.heroes ?? [];
    heroes.forEach((h, i) => add(txt(this, 22, 504 + i * 36, heroLine(data, this.draft, h), 11, T.text, { wordWrap: { width: W - 44 }, lineSpacing: 2 })));
    add(txt(this, W / 2, 480, `상성: ${chain} (화살표는 이기는 쪽)`, 11, T.dim).setOrigin(0.5, 0));
  }
}
