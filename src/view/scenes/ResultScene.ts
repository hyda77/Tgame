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
  /** 길 위 습격이었다면: 이동이 끝나 도착한 마을과 뺏긴 돈 */
  ambush?: { arrived: string; lost: number };
  legendaryGrown?: { mercName: string; legendaryName: string; from: number; to: number }[];
}

export class ResultScene extends Phaser.Scene {
  constructor() {
    super('Result');
  }

  create(res: ResultData): void {
    setupCamera(this);
    // 왼쪽: 승패와 용병별 활약 / 오른쪽: 얻은 것과 돈, 버튼
    txt(this, 16, 10, res.victory ? '승리!' : '패배...', 26, res.victory ? T.good : T.bad, { fontStyle: 'bold' });
    txt(this, 130, 14, res.victory ? '적 부대를 모두 물리쳤습니다.' : '주인공이 쓰러졌습니다.', 12, T.dim);
    txt(this, 130, 32, `${res.turns}턴 · 적 용병 중상 ${res.enemyDown}/${res.enemyTotal}`, 11, T.text);

    const LW = 360;
    const y0 = 56;
    txt(this, 12, y0, '이름', 11, T.dim);
    txt(this, 176, y0, '레벨', 11, T.dim).setOrigin(1, 0);
    txt(this, 232, y0, '준 피해', 11, T.dim).setOrigin(1, 0);
    txt(this, 284, y0, '받은', 11, T.dim).setOrigin(1, 0);
    txt(this, 322, y0, '치유', 11, T.dim).setOrigin(1, 0);
    txt(this, 356, y0, '경험', 11, T.dim).setOrigin(1, 0);
    this.add.rectangle(12, y0 + 16, LW - 12, 1, C.line).setOrigin(0, 0);
    const leveled = new Map(res.levelUps.map((l) => [l.name, l]));
    const step = Math.min(20, Math.floor((H - 12 - (y0 + 22)) / Math.max(1, res.rows.length)));
    res.rows.forEach((r, i) => {
      const y = y0 + 22 + i * step;
      txt(this, 12, y, `${r.isHero ? '★' : ''}${r.name}${r.wounded ? ' (중상)' : ''}`, 11, r.wounded ? T.dim : T.text);
      txt(this, 176, y, `Lv${r.level}`, 11, leveled.has(r.name) ? T.accent : T.text).setOrigin(1, 0);
      txt(this, 232, y, String(r.damage), 11).setOrigin(1, 0);
      txt(this, 284, y, String(r.taken), 11).setOrigin(1, 0);
      txt(this, 322, y, String(r.healed), 11, r.healed > 0 ? T.good : T.dim).setOrigin(1, 0);
      txt(this, 356, y, `+${r.xp}`, 11, T.good).setOrigin(1, 0);
    });

    const RX = LW + 16;
    const RW = W - RX - 12;
    this.add.rectangle(RX - 8, 8, 1, H - 16, C.line).setOrigin(0, 0);
    const awakeLines = (res.awakened ?? []).map((a) => `★ ${a.name}이(가) 유니크 직업 「${a.jobName}」으로 각성했습니다!`);
    const gearLines = (res.gearDrops ?? []).map((n) => `◆ 장비 「${n}」을(를) 얻었습니다! (상점 > 끼우기)`);
    const dropLines = gearLines.concat(res.legendaryDrop ? [`★★ 레전더리 「${res.legendaryDrop}」을(를) 얻었습니다! (용병 정보에서 끼울 수 있습니다)`] : []);
    const legendLines = dropLines.concat((res.legendaryGrown ?? []).map((g) => `✦ ${g.mercName}의 「${g.legendaryName}」이(가) ${g.from}단계 → ${g.to}단계로 자랐습니다!`));
    if (res.levelUps.length > 0 || awakeLines.length > 0 || legendLines.length > 0) {
      const lines = awakeLines.concat(legendLines).concat(res.levelUps.map((l) => `${l.name} 레벨업! Lv${l.from} → Lv${l.to}${l.promotion !== null ? (l.promotion === 0 ? '  · 전직 가능' : '  · 성장 2단계 가능') : ''}`));
      txt(this, RX, 12, lines.join('\n'), 11, T.accent, { lineSpacing: 3, wordWrap: { width: RW } });
    } else {
      txt(this, RX, 12, '이번 전투에서는 레벨업이 없었습니다.', 11, T.dim);
    }
    if (res.money) {
      const m = res.money;
      txt(this, RX, H - 196, `보수 +${m.reward}G · 급여 −${m.paid}G${m.short > 0 ? ` (${m.short}G 못 냄)` : ''} · 가진 돈 ${m.total}G`, 11, m.short > 0 ? T.bad : T.good, { wordWrap: { width: RW } });
    }
    txt(this, RX, H - 164, '※ 중상 입은 용병은 시제품에서는 표시만 합니다. 경험치는 승패와 관계없이 전투에 나온 용병이 받습니다.', 9, T.dim, { wordWrap: { width: RW } });

    if (res.ambush) {
      txt(this, RX, H - 120, `${res.victory ? '습격을 물리쳤습니다.' : `습격에 졌습니다. 돈 ${res.ambush.lost}G를 뺏겼습니다.`}\n${res.ambush.arrived}에 도착했습니다.`, 11, res.victory ? T.good : T.bad, { wordWrap: { width: RW } });
      makeButton(this, RX, H - 46, RW, 36, '큰 지도로', () => this.scene.start('WorldMap'), { fill: C.accent, color: '#1a1208', size: 13 });
      return;
    }
    makeButton(this, RX, H - 130, RW, 36, '큰 지도로', () => this.scene.start('WorldMap'), { size: 13 });
    makeButton(this, RX, H - 88, RW, 36, '같은 편성으로 다시 하기', () => {
      this.scene.start('Battle');
    }, { fill: C.accent, color: '#1a1208', size: 13 });
    makeButton(this, RX, H - 46, RW, 36, '편성 고치기', () => this.scene.start('Formation'), { size: 13 });
  }
}
