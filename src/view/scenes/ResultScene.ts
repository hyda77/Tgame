// 결과 화면: 승패, 턴 수, 용병별 활약
import Phaser from 'phaser';
import { C, H, T, W, setupCamera, txt } from '../theme';
import { makeButton } from '../ui';

export interface ResultRow {
  name: string;
  isHero: boolean;
  damage: number;
  taken: number;
  healed: number;
  wounded: boolean;
}

export interface ResultData {
  victory: boolean;
  turns: number;
  enemyDown: number;
  enemyTotal: number;
  rows: ResultRow[];
}

export class ResultScene extends Phaser.Scene {
  constructor() {
    super('Result');
  }

  create(res: ResultData): void {
    setupCamera(this);
    txt(this, W / 2, 26, res.victory ? '승리!' : '패배...', 30, res.victory ? T.good : T.bad, { fontStyle: 'bold' }).setOrigin(0.5, 0);
    txt(this, W / 2, 72, res.victory ? '적 부대를 모두 물리쳤습니다.' : '주인공 부대가 무너졌습니다.', 13, T.dim).setOrigin(0.5, 0);
    txt(this, W / 2, 96, `${res.turns}턴 · 적 용병 중상 ${res.enemyDown}/${res.enemyTotal}`, 12, T.text).setOrigin(0.5, 0);

    const y0 = 132;
    txt(this, 12, y0, '이름', 11, T.dim);
    txt(this, 160, y0, '준 피해', 11, T.dim).setOrigin(1, 0);
    txt(this, 226, y0, '받은 피해', 11, T.dim).setOrigin(1, 0);
    txt(this, 284, y0, '치유', 11, T.dim).setOrigin(1, 0);
    txt(this, 348, y0, '상태', 11, T.dim).setOrigin(1, 0);
    this.add.rectangle(12, y0 + 18, W - 24, 1, C.line).setOrigin(0, 0);
    res.rows.forEach((r, i) => {
      const y = y0 + 26 + i * 24;
      txt(this, 12, y, `${r.isHero ? '★' : ''}${r.name}`, 13, r.wounded ? T.dim : T.text);
      txt(this, 160, y, String(r.damage), 13).setOrigin(1, 0);
      txt(this, 226, y, String(r.taken), 13).setOrigin(1, 0);
      txt(this, 284, y, String(r.healed), 13, r.healed > 0 ? T.good : T.dim).setOrigin(1, 0);
      txt(this, 348, y, r.wounded ? '중상' : '무사', 12, r.wounded ? T.bad : T.good).setOrigin(1, 0);
    });
    txt(this, 12, H - 112, '※ 중상 입은 용병은 시제품 1차에서는 표시만 합니다. (사망·휴식은 2차 이후)', 10, T.dim, { wordWrap: { width: W - 24 } });

    const again = makeButton(this, 12, H - 84, W - 24, 34, '같은 편성으로 다시 하기', () => {
      this.scene.start('Battle');
    }, { fill: C.accent, color: '#1a1208', size: 14 });
    const edit = makeButton(this, 12, H - 44, W - 24, 34, '편성 고치기', () => this.scene.start('Formation'), { size: 14 });
    void again;
    void edit;
  }
}
