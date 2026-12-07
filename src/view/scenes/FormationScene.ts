// 편성 화면: 3개 부대에 용병을 배치하고, 용병마다 전술을 고른다.
import Phaser from 'phaser';
import {
  costCap,
  cycleTactic,
  findMerc,
  memberAt,
  placeMerc,
  removeAt,
  squadCost,
  validateFormation,
  type SlotRef,
} from '../../core/formation';
import { battlePayroll } from '../../core/money';
import { statsAtLevel, pendingPromotion } from '../../core/progression';
import { winRateRange } from '../../core/briefing';
import { runSimulation } from '../../core/simulate';
import { newSaveData } from '../../state/gameState';
import { drawArt } from '../art';
import { openClassGuide } from '../ClassGuide';
import { openMercInfo } from '../MercInfo';
import { data, idx, save, session } from '../context';
import { C, H, T, W, setupCamera, txt } from '../theme';
import { makeButton } from '../ui';
import { openStageSelect } from '../StageSelect';

// 가로 화면(640x360): 왼쪽 칸은 부대·자리·상세, 오른쪽 칸은 용병 목록
const CELL_W = 96;
const CELL_H = 54;
const GRID_X = 40;
const GRID_Y = 64;
const LEFT_W = 328;
const RIGHT_X = 350;

export class FormationScene extends Phaser.Scene {
  private dyn!: Phaser.GameObjects.Container;
  private squadIdx = 0;
  private sel: { row: number; col: number } | null = null;
  private message = '';
  /** '진행 초기화'를 한 번 눌러 확인을 기다리는 중인지 */
  private resetArmed = false;
  /** 예상 승률 결과 (편성이 바뀌면 지운다) */
  private pred: { key: string; text: string } | null = null;

  constructor() {
    super('Formation');
  }

  create(): void {
    setupCamera(this);
    if (session.note) {
      this.message = session.note;
      session.note = null;
    }
    this.refresh();
  }

  private add_<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.dyn.add(o);
    return o;
  }

  private slotRef(): SlotRef | null {
    return this.sel ? { squad: this.squadIdx, row: this.sel.row, col: this.sel.col } : null;
  }

  private refresh(): void {
    this.dyn?.destroy();
    this.dyn = this.add.container(0, 0);
    const f = session.formation;
    const cap = costCap(idx, f);
    const errors = validateFormation(idx, f);

    this.add_(txt(this, 12, 8, '부대 편성', 16, T.accent));
    this.add_(txt(this, 96, 12, `코스트 ${cap} · ${session.money}G`, 11, T.dim));
    const guideBtn = makeButton(this, RIGHT_X, 6, 40, 22, '도감', () => {
      const at = this.slotRef();
      const m = at ? memberAt(session.formation, at) : null;
      openClassGuide(this, m ? idx.merc(m.merc).classId : undefined);
    }, { size: 11 });
    this.add_(guideBtn.box);
    this.add_(guideBtn.label);
    const shopBtn = makeButton(this, RIGHT_X + 44, 6, 40, 22, '상점', () => this.scene.start('Shop'), { size: 11 });
    this.add_(shopBtn.box);
    this.add_(shopBtn.label);
    const mapBtn = makeButton(this, RIGHT_X + 88, 6, 40, 22, '지도', () => this.scene.start('WorldMap'), { size: 11 });
    this.add_(mapBtn.box);
    this.add_(mapBtn.label);
    const animBtn = makeButton(this, RIGHT_X + 132, 6, 40, 22, '연출', () => this.scene.start('ArtTest'), { size: 11 });
    this.add_(animBtn.box);
    this.add_(animBtn.label);
    const predBtn = makeButton(this, RIGHT_X + 176, 6, W - 12 - RIGHT_X - 176, 22, '승률', () => this.runPrediction(), {
      size: 11,
      enabled: errors.length === 0,
    });
    this.add_(predBtn.box);
    this.add_(predBtn.label);

    // 부대 탭
    f.forEach((s, i) => {
      const cost = squadCost(idx, s);
      const over = cost > cap || s.members.length > data.rules.squad.maxMembers;
      const b = makeButton(
        this,
        12 + i * 110,
        32,
        106,
        26,
        `${i + 1}부대 ${cost}/${cap} ${s.members.length}명`,
        () => {
          this.squadIdx = i;
          this.sel = null;
          this.message = '';
          this.refresh();
        },
        { fill: i === this.squadIdx ? C.accent : C.panel2, color: i === this.squadIdx ? '#1a1208' : over ? T.bad : T.text, size: 11 },
      );
      this.add_(b.box);
      this.add_(b.label);
    });

    // 진형 격자 (앞줄이 위: 적과 가까운 쪽)
    this.add_(txt(this, 12, GRID_Y + 20, '앞줄', 11, T.dim));
    this.add_(txt(this, 12, GRID_Y + CELL_H + 6 + 20, '뒷줄', 11, T.dim));
    for (let row = 0; row < data.rules.squad.rows; row++) {
      for (let col = 0; col < data.rules.squad.cols; col++) {
        this.drawSlot(row, col);
      }
    }

    this.drawDetail();
    this.drawRoster();

    // 안내와 시작 버튼
    const formKey = JSON.stringify(f);
    const predText = this.pred && this.pred.key === formKey ? this.pred.text : '';
    const payroll = battlePayroll(data, f.flatMap((s) => s.members).map((m) => session.records[m.merc]?.level ?? 1));
    const lowMoney = session.money < payroll ? `돈이 모자랍니다: 이번 전투 급여 약 ${payroll}G, 가진 돈 ${session.money}G (모자란 급여는 못 냅니다). ` : '';
    const msg = lowMoney + (this.message || predText || (errors.length > 0 ? errors[0] + (errors.length > 1 ? ` 외 ${errors.length - 1}건` : '') : '편성 완료. 전투를 시작할 수 있습니다.'));
    this.add_(txt(this, 12, 282, msg, 10, errors.length > 0 && !this.message ? T.bad : T.dim, { wordWrap: { width: LEFT_W - 4 } }));
    const stg = idx.stage(session.stageId);
    const stageBtn = makeButton(
      this,
      12,
      H - 42,
      124,
      34,
      `${stg.name}\n권장 Lv${stg.recommendedLevel ?? '?'}${session.hard ? ' (+어려움)' : ''} · 적 정보 ▸`,
      () => openStageSelect(this, () => {
        this.pred = null;
        this.refresh();
      }),
      { size: 11 },
    );
    this.add_(stageBtn.box);
    this.add_(stageBtn.label);
    const hardBtn = makeButton(
      this,
      140,
      H - 42,
      60,
      34,
      session.hard ? '어려운 판\n켜짐' : '어려운 판\n꺼짐',
      () => {
        session.hard = !session.hard;
        this.pred = null;
        this.refresh();
      },
      { size: 10, fill: session.hard ? C.accent : C.panel2, color: session.hard ? '#1a1208' : T.dim },
    );
    this.add_(hardBtn.box);
    this.add_(hardBtn.label);
    const start = makeButton(
      this,
      206,
      H - 42,
      LEFT_W - 194,
      34,
      '전투 시작',
      () => {
        if (validateFormation(idx, session.formation).length > 0) return;
        session.nextSeed++;
        this.scene.start('Battle');
      },
      { fill: errors.length === 0 ? C.accent : C.panel2, color: errors.length === 0 ? '#1a1208' : T.dim, size: 14, enabled: errors.length === 0 },
    );
    this.add_(start.box);
    this.add_(start.label);
    save(); // 편성이 바뀔 때마다 저장
  }

  /** 이 편성으로 자동 지휘 전투를 여러 판 돌려 대략의 승률을 보여준다 (참고용). */
  private runPrediction(): void {
    const key = JSON.stringify(session.formation);
    this.message = '계산 중…';
    this.refresh();
    this.time.delayedCall(40, () => {
      const r = runSimulation(data, session.stageId, session.formation, 20, session.nextSeed, session.records, session.hard);
      const kind = r.winRate >= 0.7 ? '비교적 쉬움' : r.winRate >= 0.4 ? '보통' : '어려움';
      this.pred = {
        key,
        text: `자동 지휘 20판 기준: 예상 승률 ${winRateRange(r.winRate, 20).join('~')}% · 평균 ${r.avgTurns.toFixed(1)}턴 → ${kind}. 직접 지휘와 전장 명령을 쓰면 더 유리합니다.`,
      };
      this.message = '';
      this.refresh();
    });
  }

  private drawSlot(row: number, col: number): void {
    const x = GRID_X + col * (CELL_W + 4);
    const y = GRID_Y + row * (CELL_H + 6);
    const at: SlotRef = { squad: this.squadIdx, row, col };
    const m = memberAt(session.formation, at);
    const selected = this.sel?.row === row && this.sel?.col === col;
    const box = this.add_(this.add.rectangle(x, y, CELL_W, CELL_H, C.panel).setOrigin(0, 0));
    box.setStrokeStyle(selected ? 2 : 1, selected ? C.accent : C.line);
    box.setInteractive({ useHandCursor: true });
    box.on('pointerdown', () => {
      this.sel = { row, col };
      this.message = '';
      this.refresh();
    });
    if (!m) {
      this.add_(txt(this, x + CELL_W / 2, y + CELL_H / 2, '＋', 20, T.dim)).setOrigin(0.5);
      return;
    }
    const def = idx.merc(m.merc);
    const cls = idx.cls(def.classId);
    this.add_(drawArt(this, data, cls.art, x + 20, y + 20, 24));
    this.add_(txt(this, x + 38, y + 8, `${def.isHero ? '★' : ''}${def.name}`, 13, def.isHero ? T.accent : T.text));
    this.add_(txt(this, x + 38, y + 24, `${cls.name}  Lv${session.records[def.id].level}`, 11, T.dim));
    this.add_(txt(this, x + 6, y + 38, `${idx.grade(def.grade).name} · 코스트 ${idx.grade(def.grade).cost}`, 10, T.dim));
  }

  private drawDetail(): void {
    const y0 = 184;
    const dw = LEFT_W;
    this.add_(this.add.rectangle(12, y0, dw, 92, C.panel).setOrigin(0, 0).setStrokeStyle(1, C.line));
    const at = this.slotRef();
    const m = at ? memberAt(session.formation, at) : null;
    if (!at) {
      this.add_(txt(this, 22, y0 + 12, '위에서 자리를 눌러 선택하세요', 12, T.dim));
      const lv = Object.values(session.records);
      const top = lv.reduce((b, r) => (r.level > b.level ? r : b), lv[0]);
      this.add_(txt(this, 22, y0 + 34, `가장 높은 레벨: ${idx.merc(top.defId).name} Lv${top.level}\n전투가 끝나면 나온 용병이 경험치를 얻고, 진행은 이 기기에 저장됩니다.`, 10, T.dim, { lineSpacing: 2, wordWrap: { width: dw - 20 } }));
      const rst = makeButton(this, 12 + dw - 6 - 96, y0 + 64, 96, 22, this.resetArmed ? '정말 초기화?' : '진행 초기화', () => {
        if (!this.resetArmed) {
          this.resetArmed = true;
        } else {
          this.resetArmed = false;
          const fresh = newSaveData(data);
          session.records = fresh.mercs;
          session.formation = fresh.formation;
          save();
          this.message = '진행을 초기화했습니다 (모든 용병 1레벨).';
        }
        this.refresh();
      }, { size: 10, color: this.resetArmed ? T.bad : T.dim });
      this.add_(rst.box);
      this.add_(rst.label);
      return;
    }
    if (!m) {
      this.add_(txt(this, 22, y0 + 34, '빈 자리입니다. 아래에서 용병을 눌러 배치하세요', 12, T.dim));
      return;
    }
    const def = idx.merc(m.merc);
    const cls = idx.cls(def.classId);
    const rec = session.records[def.id];
    const st = statsAtLevel(idx, def, rec.level);
    const promo = pendingPromotion(data.progression, rec);
    this.add_(txt(this, 22, y0 + 6, `${def.name}  ${cls.name} · ${cls.role}`, 13, T.text));
    this.add_(txt(this, 22, y0 + 24, `Lv${rec.level}${promo !== null ? ' (전직 가능)' : ''}  체력 ${st.maxHp}  공격 ${st.atk}  방어 ${st.def}  속도 ${st.spd}${def.isHero ? `  지휘력 ${def.command ?? 0}` : ''}`, 10, T.dim));
    const tactics = m.tactics ?? def.tactics;
    for (let slot = 0; slot < data.rules.squad.tacticSlots; slot++) {
      const tid = tactics[slot];
      const label = tid ? idx.tactic(tid).name : '(없음)';
      const b = makeButton(
        this,
        20,
        y0 + 46 + slot * 22,
        dw - 28 - 62,
        20,
        `전술${slot + 1}: ${label}`,
        () => {
          session.formation = cycleTactic(idx, session.formation, at, slot);
          this.refresh();
        },
        { size: 11 },
      );
      this.add_(b.box);
      this.add_(b.label);
    }
    const rm = makeButton(
      this,
      12 + dw - 6 - 56,
      y0 + 46,
      56,
      20,
      '비우기',
      () => {
        session.formation = removeAt(session.formation, at);
        this.refresh();
      },
      { size: 11, color: T.bad },
    );
    this.add_(rm.box);
    this.add_(rm.label);
    const info = makeButton(
      this,
      12 + dw - 6 - 56,
      y0 + 68,
      56,
      20,
      promo !== null ? '전직!' : '정보',
      () => openMercInfo(this, def.id, () => this.refresh()),
      { size: 11, color: promo !== null ? '#1a1208' : T.text, fill: promo !== null ? C.accent : C.panel2 },
    );
    this.add_(info.box);
    this.add_(info.label);
  }

  private drawRoster(): void {
    const y0 = 36;
    const RW = W - 12 - RIGHT_X;
    this.add_(txt(this, RIGHT_X, y0, '용병 목록 (자리를 고르고 눌러서 배치)', 10, T.dim));
    const rows = Math.ceil(data.mercenaries.length / 2);
    const step = Math.min(34, Math.floor((H - 8 - (y0 + 14)) / rows));
    const bw = (RW - 4) / 2;
    data.mercenaries.forEach((def, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const x = RIGHT_X + col * (bw + 4);
      const y = y0 + 14 + row * step;
      const cls = idx.cls(def.classId);
      const where = findMerc(session.formation, def.id);
      const box = this.add_(this.add.rectangle(x, y, bw, step - 2, where ? C.panel : C.panel2).setOrigin(0, 0));
      box.setStrokeStyle(1, C.line);
      box.setInteractive({ useHandCursor: true });
      box.on('pointerdown', () => this.onPickRoster(def.id));
      this.add_(drawArt(this, data, cls.art, x + 13, y + (step - 2) / 2, 14));
      this.add_(txt(this, x + 26, y + 2, `${def.isHero ? '★' : ''}${def.name} ${cls.name}`, 10, where ? T.dim : T.text));
      this.add_(txt(this, x + 26, y + Math.min(15, step - 12), `${idx.grade(def.grade).name} ${idx.grade(def.grade).cost} · Lv${session.records[def.id].level}`, 9, T.dim));
      if (where) this.add_(txt(this, x + bw - 3, y + Math.min(15, step - 12), `${where.squad + 1}부`, 9, T.accent)).setOrigin(1, 0);
    });
  }

  private onPickRoster(mercId: string): void {
    let target = this.slotRef();
    if (!target) {
      // 선택한 자리가 없으면 현재 부대의 첫 빈 자리를 쓴다
      for (let row = 0; row < data.rules.squad.rows && !target; row++) {
        for (let col = 0; col < data.rules.squad.cols; col++) {
          const at = { squad: this.squadIdx, row, col };
          if (!memberAt(session.formation, at)) {
            target = at;
            this.sel = { row, col };
            break;
          }
        }
      }
    }
    if (!target) {
      this.message = '이 부대에 빈 자리가 없습니다. 자리를 눌러 선택하면 교체할 수 있어요.';
      this.refresh();
      return;
    }
    this.message = '';
    session.formation = placeMerc(session.formation, mercId, target);
    this.refresh();
  }
}
