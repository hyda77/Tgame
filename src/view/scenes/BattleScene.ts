// 전투 맵 화면: 격자 위에서 부대를 움직이고, 맞닿으면 교전한다.
import Phaser from 'phaser';
import { Battle } from '../../core/battle';
import { squadAlive, squadAt, key } from '../../core/grid';
import type { EngagementPrediction } from '../../core/predict';
import type { EngagementResult, Pos, SquadState } from '../../core/types';
import { artColor } from '../art';
import { openClassGuide } from '../ClassGuide';
import { metEnemyIds } from '../../core/briefing';
import { EngagementView } from '../EngagementView';
import { preloadModular } from '../modular';
import { preloadPixel } from '../pixel';
import { preloadNative } from '../pixelNative';
import { preloadStage } from '../stage';
import { rollGearDrops, findItem } from '../../core/equipment';
import { contractMult } from '../../core/worldmap';
import { completeTravel } from '../../state/session';
import { battlePayroll, battleReward, settleMoney, stageNumber } from '../../core/money';
import { battleXpAwards } from '../../core/rewards';
import { applyAwards } from '../../state/gameState';
import { applyAwakenings } from '../../core/jobs';
import { applyLegendaryKills, legendaryOf, ownedLegendaries, rollLegendaryDrop } from '../../core/legendary';
import { Rng } from '../../core/rng';
import { data, idx, save, session } from '../context';
import { C, H, T, W, setupCamera, txt } from '../theme';
import { drawHpBar, makeButton, type Btn } from '../ui';
import type { ResultData } from './ResultScene';

// 가로 화면(640x360): 왼쪽에 8x9 전장, 오른쪽에 정보·버튼
const CELL = 36;
const MAP_X = 8;
const MAP_Y = 28;
const PX = 308; // 오른쪽 칸 시작
const PW = W - PX - 8;

const cx = (x: number): number => MAP_X + x * CELL + CELL / 2;
const cy = (y: number): number => MAP_Y + y * CELL + CELL / 2;

class SquadToken {
  readonly box: Phaser.GameObjects.Container;
  private rect: Phaser.GameObjects.Rectangle;
  private label: Phaser.GameObjects.Text;
  private count: Phaser.GameObjects.Text;
  private hp: Phaser.GameObjects.Graphics;

  constructor(private scene: Phaser.Scene, readonly squad: SquadState, order: number) {
    const color = squad.side === 'player' ? C.player : C.enemy;
    this.rect = scene.add.rectangle(0, 0, CELL - 6, CELL - 6, color).setStrokeStyle(2, 0x000000, 0.5);
    const name = squad.caravan ? '상' : squad.side === 'player' ? String(order) : String.fromCharCode(64 + order);
    const hero = squad.members.some((m) => m.isHero);
    this.label = txt(scene, 0, -5, `${hero ? '★' : ''}${name}`, 14, '#ffffff', { fontStyle: 'bold' }).setOrigin(0.5);
    this.count = txt(scene, 0, 7, '', 10, '#ffffff').setOrigin(0.5);
    this.hp = scene.add.graphics();
    this.box = scene.add.container(cx(squad.pos.x), cy(squad.pos.y), [this.rect, this.label, this.count, this.hp]);
    this.box.setDepth(5);
    this.refresh();
  }

  refresh(): void {
    const alive = this.squad.members.filter((m) => m.status === 'ok');
    this.count.setText(`${alive.length}/${this.squad.members.length}`);
    const hp = alive.reduce((s, m) => s + m.hp, 0);
    const max = this.squad.members.reduce((s, m) => s + m.maxHp, 0);
    this.hp.clear();
    drawHpBar(this.hp, -(CELL - 10) / 2, CELL / 2 - 8, CELL - 10, 3, hp / max);
    const dim = this.squad.side === 'player' && this.squad.acted;
    this.box.setAlpha(dim ? 0.6 : 1);
  }

  moveTo(pos: Pos, ms = 220): Promise<void> {
    return new Promise((res) => {
      this.scene.tweens.add({ targets: this.box, x: cx(pos.x), y: cy(pos.y), duration: ms, ease: 'Sine.easeInOut', onComplete: () => res() });
    });
  }
}

export class BattleScene extends Phaser.Scene {
  preload(): void {
    preloadModular(this);
    preloadPixel(this);
    preloadNative(this);
    preloadStage(this);
  }

  private battle!: Battle;
  private tokens = new Map<string, SquadToken>();
  private hl!: Phaser.GameObjects.Graphics;
  private selected: SquadState | null = null;
  private inspected: SquadState | null = null;
  /** 교전 확인 중인 공격 (예측 결과를 보여주고 '교전 시작'을 기다림) */
  private pending: { sq: SquadState; target: SquadState; pred: EngagementPrediction } | null = null;
  private busy = false;
  private panel!: Phaser.GameObjects.Container;
  private hud!: Phaser.GameObjects.Container;
  private info?: Phaser.GameObjects.Container;
  private logLines: string[] = [];
  private btnOrder!: Btn;
  private btnWait!: Btn;
  private btnEnd!: Btn;

  constructor() {
    super('Battle');
  }

  create(): void {
    setupCamera(this);
    this.tokens.clear();
    this.info = undefined;
    this.logLines = [];
    this.selected = null;
    this.inspected = null;
    this.pending = null;
    this.busy = false;
    this.battle = new Battle(data, session.stageId, session.formation, session.nextSeed, session.records, session.hard);
    this.drawMap();
    this.hl = this.add.graphics().setDepth(2);
    this.battle.state.squads.forEach((s) => {
      const order = Number(s.id.replace(/\D/g, ''));
      this.tokens.set(s.id, new SquadToken(this, s, order));
    });

    const zone = this.add.zone(MAP_X, MAP_Y, idx.stage(session.stageId).width * CELL, idx.stage(session.stageId).height * CELL).setOrigin(0, 0).setInteractive();
    zone.on('pointerdown', (p: Phaser.Input.Pointer) => {
      const x = Math.floor((p.worldX - MAP_X) / CELL);
      const y = Math.floor((p.worldY - MAP_Y) / CELL);
      this.onCellTap({ x, y });
    });

    this.hud = this.add.container(0, 0);
    this.panel = this.add.container(0, 0);
    this.buildButtons();
    this.say(this.battle.caravan() ? '호위 시작! 상단(상)은 알아서 노란 출구로 걷습니다(턴마다 한 걸음). 적을 막아 상단을 지키세요. 쓰러지면 실패입니다.' : '전투 시작! 아군 부대를 눌러 이동하세요.');
    this.refreshAll();
  }

  // ───────── 그리기 ─────────

  private drawMap(): void {
    const st = idx.stage(session.stageId);
    const g = this.add.graphics().setDepth(0);
    for (let y = 0; y < st.height; y++) {
      for (let x = 0; x < st.width; x++) {
        const t = idx.terrain(this.battle.state.terrain[y][x]);
        g.fillStyle(artColor(data, t.art), 1).fillRect(MAP_X + x * CELL, MAP_Y + y * CELL, CELL, CELL);
        if (t.id !== 'plain') {
          txt(this, cx(x), cy(y), t.name, 9, '#b8c9b0').setOrigin(0.5).setAlpha(0.75).setDepth(1);
        }
      }
    }
    // 호위 목적지 칸
    for (const p of this.battle.escortGoal()) {
      g.fillStyle(0xe0b040, 0.35).fillRect(MAP_X + p.x * CELL, MAP_Y + p.y * CELL, CELL, CELL);
      txt(this, cx(p.x), cy(p.y), '출구', 9, '#ffe9a8').setOrigin(0.5).setDepth(1);
    }
    g.lineStyle(1, 0x000000, 0.35);
    for (let x = 0; x <= st.width; x++) g.lineBetween(MAP_X + x * CELL, MAP_Y, MAP_X + x * CELL, MAP_Y + st.height * CELL);
    for (let y = 0; y <= st.height; y++) g.lineBetween(MAP_X, MAP_Y + y * CELL, MAP_X + st.width * CELL, MAP_Y + y * CELL);
  }

  private buildButtons(): void {
    const hw = (PW - 6) / 2;
    const mk = (x: number, y: number, w: number, label: string, fn: () => void, o = {}) => {
      const b = makeButton(this, x, y, w, 30, label, fn, { size: 12, ...o });
      this.panel.add([b.box, b.label]);
      return b;
    };
    this.btnOrder = mk(PX, 236, hw, '명령', () => this.showOrderMenu());
    this.btnWait = mk(PX + hw + 6, 236, hw, '대기', () => this.waitSelected());
    mk(PX, 272, PW, '기록', () => this.showLog());
    this.btnEnd = makeButton(this, PX, 312, PW, 40, '턴 종료', () => this.endTurn(), { fill: C.accent, color: '#1a1208', size: 15 });
  }

  private refreshAll(): void {
    const s = this.battle.state;
    this.hud.removeAll(true);
    this.hud.add(txt(this, 8, 5, `턴 ${s.turn}`, 15, T.accent));
    const phaseText = s.phase === 'player' ? '아군 차례' : '적 차례';
    this.hud.add(txt(this, 80, 8, phaseText, 13, s.phase === 'player' ? T.good : T.bad));
    const left = this.battle.squadsOf('enemy').filter(squadAlive).length;
    this.hud.add(txt(this, PX + PW - 56, 8, `남은 적 ${left}`, 11, T.dim).setOrigin(1, 0));
    const guide = makeButton(this, PX + PW - 50, 4, 50, 22, '도감', () => {
      if (!this.busy) openClassGuide(this);
    }, { size: 11 });
    this.hud.add([guide.box, guide.label]);

    for (const t of this.tokens.values()) {
      t.box.setVisible(squadAlive(t.squad));
      t.refresh();
    }
    this.drawHighlights();
    this.drawInfo();
    const mine = !this.busy && s.phase === 'player' && s.result === 'ongoing';
    const sel = this.selected;
    const canOrder = mine && !!sel && sel.side === 'player' && !sel.acted && !sel.moved && Object.keys(sel.orderEffects).length === 0;
    const usesLeft = data.orders.reduce((n, o) => n + (s.orderUses[o.id] ?? 0), 0);
    this.btnOrder.setLabel(`명령 (남은 ${usesLeft})`);
    this.btnOrder.setEnabled(canOrder && usesLeft > 0);
    this.btnWait.setEnabled(mine && !!sel && sel.side === 'player' && !sel.acted);
    this.btnEnd.setEnabled(mine);
  }

  private drawHighlights(): void {
    this.hl.clear();
    const sel = this.selected;
    if (!sel || sel.side !== 'player' || this.battle.state.result !== 'ongoing') return;
    this.hl.lineStyle(3, C.accent, 1).strokeRect(MAP_X + sel.pos.x * CELL + 1, MAP_Y + sel.pos.y * CELL + 1, CELL - 2, CELL - 2);
    if (this.busy || this.battle.state.phase !== 'player') return;
    for (const k of this.battle.legalMoves(sel).keys()) {
      const [x, y] = k.split(',').map(Number);
      if (x === sel.pos.x && y === sel.pos.y) continue;
      this.hl.fillStyle(C.player, 0.4).fillRect(MAP_X + x * CELL + 1, MAP_Y + y * CELL + 1, CELL - 2, CELL - 2);
    }
    for (const e of this.battle.attackableTargets(sel)) {
      this.hl.lineStyle(this.pending?.target === e ? 5 : 3, C.bad, 1).strokeRect(MAP_X + e.pos.x * CELL + 1, MAP_Y + e.pos.y * CELL + 1, CELL - 2, CELL - 2);
    }
  }

  private drawInfo(): void {
    // 아래 패널의 부대 정보 (패널 컨테이너 안의 정보 전용 서브 컨테이너를 매번 새로 만든다)
    this.info?.destroy();
    const info = this.add.container(0, 0);
    this.info = info;
    const sq = this.inspected ?? this.selected;
    const y0 = 32;
    info.add(this.add.rectangle(PX, y0, PW, 150, C.panel).setOrigin(0, 0).setStrokeStyle(1, C.line));
    if (this.pending) {
      this.drawPreview(info, y0);
    } else if (!sq) {
      info.add(txt(this, PX + 10, y0 + 40, '부대를 눌러 선택하세요.\n파란 칸으로 이동, 붉은 테두리 적을 누르면 교전합니다.', 11, T.dim, { wordWrap: { width: PW - 20 }, lineSpacing: 4 }));
    } else {
      const terrain = idx.terrain(this.battle.state.terrain[sq.pos.y][sq.pos.x]);
      const tags = [sq.orderId ? `${idx.order(sq.orderId).name} 중` : '', sq.acted ? '행동 끝' : ''].filter(Boolean).join(' ');
      info.add(txt(this, PX + 8, y0 + 6, `${sq.name}  ·  ${terrain.name}${terrain.damageTakenMult < 1 ? ' (받는 피해 감소)' : ''}  ${tags}`, 11, sq.side === 'player' ? T.accent : T.bad));
      const members = [...sq.members].sort((a, b) => a.row - b.row || a.col - b.col);
      members.forEach((m, i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const x = PX + 8 + col * 158;
        const y = y0 + 28 + row * 24;
        const ok = m.status === 'ok';
        info.add(this.add.rectangle(x + 5, y + 8, 9, 9, artColor(data, m.art)).setAlpha(ok ? 1 : 0.35));
        info.add(txt(this, x + 14, y + 1, `${m.isHero ? '★' : ''}${m.name}·${idx.cls(m.classId).name}${m.row === 0 ? '' : '(뒤)'}`, 10, ok ? T.text : T.dim));
        const g = this.add.graphics();
        drawHpBar(g, x + 88, y + 5, 36, 6, ok ? m.hp / m.maxHp : 0);
        info.add(g);
        info.add(txt(this, x + 128, y + 1, ok ? String(m.hp) : '중상', 10, ok ? T.dim : T.bad));
      });
    }
    info.add(txt(this, PX, 188, this.logLines.slice(-1).join('\n'), 10, T.dim, { wordWrap: { width: PW } }));
    this.panel.add(info);
  }

  /** 교전 예측 표시: 승패 확률 막대, 예상 중상자, 남는 체력, 상성 */
  private drawPreview(info: Phaser.GameObjects.Container, y0: number): void {
    const { sq, target, pred } = this.pending!;
    const pct = (x: number) => `${Math.round(x * 100)}%`;
    info.add(txt(this, PX + 8, y0 + 6, `${sq.name} → ${target.name}  (예측 ${pred.runs}회)`, 11, T.accent));
    const g = this.add.graphics();
    const w = PW - 16;
    const seg = [[pred.attackerWin, C.good], [pred.draw, 0x7a7266], [pred.defenderWin, C.bad]] as const;
    let x = PX + 8;
    for (const [v, col] of seg) {
      const sw = Math.round(w * v);
      g.fillStyle(col, 1).fillRect(x, y0 + 24, sw, 9);
      x += sw;
    }
    info.add(g);
    info.add(txt(this, PX + 8, y0 + 38, `이 교전만 보면 승리 ${pct(pred.attackerWin)} · 결판 안 남 ${pct(pred.draw)} · 패배 ${pct(pred.defenderWin)}`, 10, T.text, { wordWrap: { width: PW - 16 } }));
    info.add(txt(this, PX + 8, y0 + 70, `교전 뒤 남는 체력 아군 ${pct(pred.attackerHpLeft)} · 적 ${pct(pred.defenderHpLeft)}  |  예상 중상 아군 ${pred.attackerDowns.toFixed(1)} · 적 ${pred.defenderDowns.toFixed(1)}`, 10, T.dim, { wordWrap: { width: PW - 16 }, lineSpacing: 2 }));
    const go = makeButton(this, PX + 8, y0 + 118, 150, 26, '교전 시작', () => {
      const p = this.pending!;
      this.pending = null;
      void this.doAttack(p.sq, p.target);
    }, { fill: C.accent, color: '#1a1208', size: 12 });
    const cancel = makeButton(this, PX + 164, y0 + 118, PW - 172, 26, '취소', () => {
      this.pending = null;
      this.refreshAll();
    }, { size: 12 });
    info.add([go.box, go.label, cancel.box, cancel.label]);
  }

  private say(s: string): void {
    this.logLines.push(s);
  }

  // ───────── 입력 ─────────

  private onCellTap(p: Pos): void {
    const b = this.battle;
    if (this.busy || b.state.result !== 'ongoing' || b.state.phase !== 'player') return;
    if (p.x < 0 || p.y < 0 || p.x >= b.state.width || p.y >= b.state.height) return;
    const here = squadAt(b.state, p);
    const sel = this.selected;
    if (sel && here && here.side === 'enemy' && b.attackableTargets(sel).includes(here)) {
      this.inspected = null;
      this.pending = { sq: sel, target: here, pred: b.predict(sel.id, here.id) };
      this.refreshAll();
      return;
    }
    this.pending = null;
    if (here) {
      this.inspected = here.side === 'enemy' || here.caravan ? here : null;
      if (here.side === 'player' && !here.caravan) this.selected = here;
      this.refreshAll();
      return;
    }
    if (sel && sel.side === 'player' && b.legalMoves(sel).has(key(p))) {
      void this.doMove(sel, p);
      return;
    }
    this.selected = null;
    this.inspected = null;
    this.refreshAll();
  }

  private async doMove(sq: SquadState, to: Pos): Promise<void> {
    this.busy = true;
    this.inspected = null;
    const res = this.battle.moveSquad(sq.id, to);
    if (!res.ok) {
      this.say(res.reason);
      this.busy = false;
      this.refreshAll();
      return;
    }
    this.drawHighlights();
    await this.tokens.get(sq.id)!.moveTo(to);
    this.busy = false;
    this.refreshAll();
  }

  private async doAttack(sq: SquadState, target: SquadState): Promise<void> {
    this.busy = true;
    this.inspected = null;
    const res = this.battle.attack(sq.id, target.id);
    if (!res.ok) {
      this.say(res.reason);
      this.busy = false;
      this.refreshAll();
      return;
    }
    this.refreshAll();
    await this.playEngagement(res.engagement);
    this.busy = false;
    this.afterEngagement();
  }

  private useOrder(orderId: string): void {
    if (!this.selected) return;
    this.pending = null;
    const res = this.battle.useOrder(orderId, this.selected.id);
    this.say(res.ok ? `${this.selected.name}: ${idx.order(orderId).name} 명령!` : res.reason);
    this.refreshAll();
  }

  /** 전장 명령 목록: 남은 횟수와 효과를 보고 고른다 (정식 버전에서는 특수장비에 따라 목록이 달라진다) */
  private showOrderMenu(): void {
    const sel = this.selected;
    if (!sel || this.busy) return;
    const layer = this.add.container(0, 0).setDepth(50);
    layer.add(this.add.rectangle(0, 0, W, H, 0x0c0a08, 0.92).setOrigin(0, 0).setInteractive());
    layer.add(txt(this, 16, 12, `전장 명령 — ${sel.name}`, 15, T.accent));
    layer.add(txt(this, 16, 36, '이동하기 전에, 부대마다 하나만 쓸 수 있고 전투 중 횟수가 정해져 있습니다.', 11, T.dim, { wordWrap: { width: W - 32 } }));
    data.orders.forEach((o, i) => {
      const left = this.battle.state.orderUses[o.id] ?? 0;
      const y = 62 + i * 60;
      const b = makeButton(this, 16, y, W - 32, 54, '', () => {
        layer.destroy();
        this.useOrder(o.id);
      }, { enabled: left > 0, fill: C.panel2 });
      b.label.setVisible(false);
      layer.add([b.box, b.label]);
      layer.add(txt(this, 28, y + 6, `${o.name}   남은 횟수 ${left}/${o.uses}`, 14, left > 0 ? T.text : T.dim));
      layer.add(txt(this, 28, y + 28, o.description, 11, T.dim, { wordWrap: { width: W - 56 } }));
    });
    const close = makeButton(this, W - 96, 8, 80, 28, '닫기', () => layer.destroy(), { size: 13 });
    layer.add([close.box, close.label]);
  }

  private waitSelected(): void {
    if (!this.selected) return;
    this.pending = null;
    this.battle.endSquadAction(this.selected.id);
    this.selected = null;
    this.refreshAll();
  }

  private async endTurn(): Promise<void> {
    if (this.busy || this.battle.state.phase !== 'player') return;
    this.busy = true;
    this.selected = null;
    this.inspected = null;
    this.pending = null;
    this.battle.endPlayerPhase();
    this.refreshAll();
    // 호위 상단은 아군 차례가 끝나면 스스로 한 걸음 걷는다
    const walk = this.battle.autoMoveCaravan();
    if (walk) {
      await this.tokens.get(walk.squadId)!.moveTo(walk.to);
      this.say('상단이 출구 쪽으로 한 걸음 걸었습니다.');
      this.refreshAll();
    }
    for (const e of this.battle.squadsOf('enemy')) {
      if (!squadAlive(e) || this.battle.state.result !== 'ongoing') continue;
      const r = this.battle.aiAct(e.id);
      if (r.from.x !== r.to.x || r.from.y !== r.to.y) await this.tokens.get(e.id)!.moveTo(r.to);
      if (r.engagement) {
        this.refreshAll();
        await this.playEngagement(r.engagement);
      }
      this.refreshAll();
      if (this.battle.state.result !== 'ongoing') break;
      await this.wait(120);
    }
    if (this.battle.state.result === 'ongoing') {
      this.battle.endEnemyPhase();
      this.say(`${this.battle.state.turn}턴 시작`);
    }
    this.busy = false;
    this.afterEngagement();
  }

  private afterEngagement(): void {
    this.refreshAll();
    if (this.battle.state.result !== 'ongoing') this.finishBattle();
  }

  // ───────── 교전 연출 ─────────

  private async playEngagement(result: EngagementResult): Promise<void> {
    const downs = { player: 0, enemy: 0 };
    for (const e of result.events) {
      if (e.type === 'attack' && e.down) {
        const m = this.battle.state.squads.flatMap((s) => s.members).find((x) => x.uid === e.target)!;
        downs[m.side]++;
      }
    }
    this.say(`${result.log[0]} (아군 중상 ${downs.player}, 적 중상 ${downs.enemy})`);
    for (const id of metEnemyIds(this.battle.state.squads, result)) session.seen.add(id);
    save();
    const view = new EngagementView(this, result, this.battle.squad(result.attackerSquad), this.battle.squad(result.defenderSquad));
    await view.play();
  }

  private showModal(lines: string[]): Promise<void> {
    return new Promise((res) => {
      const layer = this.add.container(0, 0).setDepth(50);
      const dim = this.add.rectangle(0, 0, W, H, 0x000000, 0.7).setOrigin(0, 0).setInteractive();
      layer.add(dim);
      const half = Math.ceil(lines.length / 2);
      const colW = (W - 48) / 2;
      [lines.slice(0, half), lines.slice(half)].forEach((part, i) => {
        if (part.length > 0) layer.add(txt(this, 16 + i * (colW + 16), 14, part.join('\n'), 10, T.text, { wordWrap: { width: colW }, lineSpacing: 2 }));
      });
      const ok = makeButton(this, W / 2 - 100, H - 42, 200, 32, '확인', () => {
        layer.destroy();
        res();
      }, { fill: C.accent, color: '#1a1208', size: 14 });
      layer.add([ok.box, ok.label]);
    });
  }

  private showLog(): void {
    if (this.busy) return;
    const lines = this.battle.state.history.flatMap((h) => h.log);
    void this.showModal(lines.length > 0 ? lines.slice(-30) : ['아직 교전이 없습니다.']);
  }

  private wait(ms: number): Promise<void> {
    return new Promise((res) => this.time.delayedCall(ms, res));
  }

  private finishBattle(): void {
    const st = this.battle.state;
    // 경험치: 나온 아군 모두에게 (승패 무관). 레벨업과 전직 대기를 기록하고 저장한다.
    const awards = battleXpAwards(data, st, session.hard);
    const applied = applyAwards(data, session.records, awards);
    // 유니크 각성: 전투 중 각성한 용병을 성장 기록에 반영한다 (다음 전투부터 유니크 능력을 쓴다)
    const awk = applyAwakenings(data, applied.records, this.battle.squadsOf('player').flatMap((q) => q.members));
    // 레전더리 장비: 장비를 낀 용병의 처치 수를 장비 기록에 더한다 (단계가 오르면 결과 화면에 알린다)
    const lg = applyLegendaryKills(data, awk.records, this.battle.squadsOf('player').flatMap((q) => q.members), st.stats);
    session.records = lg.records;
    // 레전더리 드롭: 이겼을 때만, 쓰러뜨린 적마다 낮은 확률로 (이미 가진 장비는 나오지 않는다)
    let dropName: string | undefined;
    if (st.result === 'victory') {
      const downed = this.battle.squadsOf('enemy').flatMap((q) => q.members).filter((m) => m.status === 'wounded');
      const id = rollLegendaryDrop(data, new Rng(session.nextSeed + 7919), downed, ownedLegendaries(session.records, session.bag), session.hard ? data.rules.hard?.legendaryDropMult ?? 1 : 1);
      if (id) {
        session.bag = [...session.bag, { id, stage: 1, kills: 0, commanderKills: 0, bossKills: 0 }];
        dropName = legendaryOf(data, id).name;
      }
    }
    // 장비 전리품: 이겼을 때 1개, 보스급이 있었으면 한 단계 위 1개 더 (보관함으로 들어간다)
    const dropIds = rollGearDrops(data, new Rng(session.nextSeed + 104729), {
      stageNo: stageNumber(data, session.stageId),
      hard: session.hard,
      victory: st.result === 'victory',
      bossPresent: this.battle.squadsOf('enemy').flatMap((q) => q.members).some((m) => m.boss),
    });
    session.stash = [...session.stash, ...dropIds];
    // 돈: 보수를 받고, 이번 전투에 나온 용병의 급여를 낸다 (0 밑으로는 내려가지 않는다)
    const contract = [...data.worldmap.contracts, ...(session.active ? [session.active] : [])].find((c) => c.id === session.contractId && c.stageId === session.stageId);
    const trip = session.ambush;
    const reward = battleReward(data, session.stageId, st.result === 'victory', session.hard, contract ? contractMult(data, contract) : trip ? data.worldmap.ambush.rewardMult : 1);
    if (contract && st.result === 'victory') {
      session.doneContracts = new Set([...session.doneContracts, contract.id]);
      session.contractId = null;
    }
    const payroll = battlePayroll(data, this.battle.squadsOf('player').flatMap((q) => q.members).map((m) => lg.records[m.defId].level));
    const settled = settleMoney(session.money, reward, payroll);
    session.money = settled.money;
    // 길 위 습격이었으면 전투 뒤 이동을 마친다 (지면 가진 돈의 일부를 뺏긴다)
    let ambushInfo: { arrived: string; lost: number } | undefined;
    if (trip) {
      completeTravel(session, trip.to, trip.days, trip.cost);
      const lost = st.result === 'victory' ? 0 : Math.floor(session.money * data.worldmap.ambush.loseMoneyRatio);
      session.money -= lost;
      session.ambush = null;
      session.stageId = data.stages.find((s) => !s.escort && !s.hidden)!.id;
      ambushInfo = { arrived: data.worldmap.towns.find((t) => t.id === trip.to)?.name ?? trip.to, lost };
    }
    save();
    const xpOf = new Map(awards.map((a) => [a.defId, a.xp]));
    const players = this.battle.squadsOf('player').flatMap((q) => q.members);
    const enemies = this.battle.squadsOf('enemy').flatMap((q) => q.members);
    const res: ResultData = {
      victory: st.result === 'victory',
      turns: st.turn,
      enemyDown: enemies.filter((m) => m.status === 'wounded').length,
      enemyTotal: enemies.length,
      rows: players.map((m) => ({
        name: m.name,
        isHero: m.isHero,
        damage: st.stats[m.uid].damage,
        taken: st.stats[m.uid].taken,
        healed: st.stats[m.uid].healed,
        wounded: m.status === 'wounded',
        level: lg.records[m.defId].level,
        xp: xpOf.get(m.defId) ?? 0,
      })),
      awakened: awk.awakened.map((a) => ({ name: a.name, jobName: a.jobName })),
      legendaryGrown: lg.grown,
      legendaryDrop: dropName,
      gearDrops: dropIds.map((id) => findItem(data, id)?.name ?? id),
      money: { reward, payroll, paid: settled.paid, short: settled.short, total: session.money },
      ambush: ambushInfo,
      levelUps: applied.levelUps.map((l) => ({ name: l.name, from: l.from, to: l.to, promotion: l.promotion })),
    };
    void this.wait(500).then(() => this.scene.start('Result', res));
  }
}
