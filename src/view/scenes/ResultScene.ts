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
  /** 전투 뒤 레벨 */
  level: number;
  /** 이번 전투에서 얻은 경험치 */
  xp: number;
}

export interface LevelUpRow {
  name: string;
  from: number;
  to: number;
  /** 전직 선택을 기다리게 된 단계 (0=1차, 1=성장 2단계) */
  promotion: number | null;
}

export interface ResultData {
  victory: boolean;
  turns: number;
  enemyDown: number;
  enemyTotal: number;
  rows: ResultRow[];
  levelUps: LevelUpRow[];
  /** 이번 전투에서 유니크로 각성한 용병 */
  awakened?: { name: string; jobName: string }[];
  /** 이번 전투에서 단계가 오른 레전더리 장비 */
  /** 이번 전투에서 얻은 레전더리 장비 이름 */
  legendaryDrop?: string;
  /** 이번 전투에서 얻은 일반 장비 이름 */
  gearDrops?: string[];
  /** 이번 전투의 돈: 보수, 급여, 실제로 낸 급여, 못 낸 급여, 전투 뒤 가진 돈 */
  money?: { reward: number; payroll: number; paid: number; short: number; total: number };
  legendaryGrown?: { mercName: string; legendaryName: string; from: number; to: number }[];
}

export class ResultScene extends Phaser.Scene {
  constructor() {
    super('Result');
  }

  create(res: ResultData): void {
    setupCamera(this);
    txt(this, W / 2, 26, res.victory ? '승리!' : '패배...', 30, res.victory ? T.good : T.bad, { fontStyle: 'bold' }).setOrigin(0.5, 0);
    txt(this, W / 2, 72, res.victory ? '적 부대를 모두 물리쳤습니다.' : '주인공이 쓰러졌습니다.', 13, T.dim).setOrigin(0.5, 0);
    txt(this, W / 2, 94, `${res.turns}턴 · 적 용병 중상 ${res.enemyDown}/${res.enemyTotal}`, 12, T.text).setOrigin(0.5, 0);

    const y0 = 126;
    txt(this, 12, y0, '이름', 11, T.dim);
    txt(this, 150, y0, '레벨', 11, T.dim).setOrigin(1, 0);
    txt(this, 208, y0, '준 피해', 11, T.dim).setOrigin(1, 0);
    txt(this, 262, y0, '받은', 11, T.dim).setOrigin(1, 0);
    txt(this, 300, y0, '치유', 11, T.dim).setOrigin(1, 0);
    txt(this, 348, y0, '경험치', 11, T.dim).setOrigin(1, 0);
    this.add.rectangle(12, y0 + 18, W - 24, 1, C.line).setOrigin(0, 0);
    const leveled = new Map(res.levelUps.map((l) => [l.name, l]));
    res.rows.forEach((r, i) => {
      const y = y0 + 24 + i * 22;
      txt(this, 12, y, `${r.isHero ? '★' : ''}${r.name}${r.wounded ? ' (중상)' : ''}`, 12, r.wounded ? T.dim : T.text);
      txt(this, 150, y, `Lv${r.level}`, 12, leveled.has(r.name) ? T.accent : T.text).setOrigin(1, 0);
      txt(this, 208, y, String(r.damage), 12).setOrigin(1, 0);
      txt(this, 262, y, String(r.taken), 12).setOrigin(1, 0);
      txt(this, 300, y, String(r.healed), 12, r.healed > 0 ? T.good : T.dim).setOrigin(1, 0);
      txt(this, 348, y, `+${r.xp}`, 12, T.good).setOrigin(1, 0);
    });
    const ly = y0 + 24 + res.rows.length * 22 + 10;
    const awakeLines = (res.awakened ?? []).map((a) => `★ ${a.name}이(가) 유니크 직업 「${a.jobName}」으로 각성했습니다!`);
    const gearLines = (res.gearDrops ?? []).map((n) => `◆ 장비 「${n}」을(를) 얻었습니다! (상점 > 끼우기)`);
    const dropLines = gearLines.concat(res.legendaryDrop ? [`★★ 레전더리 「${res.legendaryDrop}」을(를) 얻었습니다! (용병 정보에서 끼울 수 있습니다)`] : []);
    const legendLines = dropLines.concat((res.legendaryGrown ?? []).map((g) => `✦ ${g.mercName}의 「${g.legendaryName}」이(가) ${g.from}단계 → ${g.to}단계로 자랐습니다!`));
    if (res.levelUps.length > 0 || awakeLines.length > 0 || legendLines.length > 0) {
      const lines = awakeLines.concat(legendLines).concat(res.levelUps.map((l) => `${l.name} 레벨업! Lv${l.from} → Lv${l.to}${l.promotion !== null ? (l.promotion === 0 ? '  · 전직 가능' : '  · 성장 2단계 가능') : ''}`));
      txt(this, 12, ly, lines.join('\n'), 12, T.accent, { lineSpacing: 3, wordWrap: { width: W - 24 } });
    } else {
      txt(this, 12, ly, '이번 전투에서는 레벨업이 없었습니다.', 11, T.dim);
    }
    if (res.money) {
      const m = res.money;
      txt(this, 12, H - 136, `보수 +${m.reward}G · 급여 −${m.paid}G${m.short > 0 ? ` (${m.short}G 못 냄)` : ''} · 가진 돈 ${m.total}G`, 12, m.short > 0 ? T.bad : T.good, { wordWrap: { width: W - 24 } });
    }
    txt(this, 12, H - 112, '※ 중상 입은 용병은 시제품에서는 표시만 합니다. (사망·휴식은 2차 이후) 경험치는 승패와 관계없이 전투에 나온 용병이 받습니다.', 10, T.dim, { wordWrap: { width: W - 24 } });

    const again = makeButton(this, 12, H - 84, W - 24, 34, '같은 편성으로 다시 하기', () => {
      this.scene.start('Battle');
    }, { fill: C.accent, color: '#1a1208', size: 14 });
    const edit = makeButton(this, 12, H - 44, W - 24, 34, '편성 고치기', () => this.scene.start('Formation'), { size: 14 });
    void again;
    void edit;
  }
}
