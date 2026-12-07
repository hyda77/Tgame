// 전투 진행: 턴, 이동, 교전, 전장 명령, 승패. 화면(Phaser)을 모른다.
import { planAiAction } from './ai';
import { emptyStats, resolveEngagement, type AwakenTrack, type CombatContext } from './combat';
import { indexData, type DataIndex } from './dataIndex';
import { buildSquad } from './formation';
import { adjacentEnemies, key, livingSquads, reachable, squadAlive } from './grid';
import { predictEngagement, type EngagementPrediction } from './predict';
import { Rng } from './rng';
import type { BattleEvents } from '../events/battleEvents';
import { EventBus } from '../events/eventBus';
import type {
  BattleState,
  EngagementResult,
  GameData,
  MercRecord,
  OrderEffects,
  Pos,
  Side,
  SquadSetup,
  SquadState,
} from './types';

export type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; reason: string };

export interface AiActionResult {
  squadId: string;
  from: Pos;
  to: Pos;
  engagement: EngagementResult | null;
}

export class Battle {
  readonly idx: DataIndex;
  readonly state: BattleState;
  readonly bus = new EventBus<BattleEvents>();
  private rng: Rng;
  /** 이미 아군이 얻은 유니크 직업 (한 판에 클래스당 1명) */
  private uniqueTaken: Set<string>;
  /** 유니크 각성 사전 행동 기록 (전투 전체 누적) */
  private awakenTracks = new Map<string, AwakenTrack>();
  /** 시뮬레이션 분석용 각성 사전 행동 기록 (용병 uid → 교전 중 최댓값) */
  readonly awakenProgress: NonNullable<CombatContext['progress']> = {};

  constructor(data: GameData, stageId: string, playerSetups: SquadSetup[], seed = 1, records?: Record<string, MercRecord>, hard = false) {
    this.idx = indexData(data);
    const stage = this.idx.stage(stageId);
    this.rng = new Rng(seed);
    this.uniqueTaken = new Set(
      Object.values(records ?? {})
        .map((r) => r.jobId)
        .filter((id): id is string => !!id && data.jobs.some((j) => j.id === id && j.unique)),
    );
    const squads: SquadState[] = [];
    playerSetups.forEach((setup, i) => {
      const hasHero = setup.members.some((m) => this.idx.merc(m.merc).isHero);
      const name = hasHero ? `${i + 1}부대(주인공)` : `${i + 1}부대`;
      squads.push(buildSquad(this.idx, 'player', `p${i + 1}`, name, stage.playerStarts[i], setup, { records }));
    });
    if (stage.escort) {
      const e = stage.escort;
      const c = buildSquad(this.idx, 'player', 'c1', e.name, e.pos, { members: e.members }, { level: stage.recommendedLevel ?? 1 });
      c.caravan = true;
      squads.push(c);
    }
    const sm = hard ? data.rules.hard?.enemyStatMult ?? 1 : 1;
    for (const e of stage.enemySquads) {
      const sq = buildSquad(this.idx, 'enemy', e.id, e.name, e.pos, e, { level: hard ? (e.level ?? 1) + (data.rules.hard?.enemyLevelAdd ?? 0) : e.level });
      // 어려운 판: 적 능력치(체력·공격·방어·마법 방어)를 배율만큼 올린다
      if (sm !== 1) for (const m of sq.members) { m.maxHp = m.hp = Math.round(m.maxHp * sm); m.atk = Math.round(m.atk * sm); m.def = Math.round(m.def * sm); m.mdef = Math.round(m.mdef * sm); }
      squads.push(sq);
    }
    const stats: BattleState['stats'] = {};
    for (const s of squads) for (const m of s.members) stats[m.uid] = emptyStats();
    const orderUses: Record<string, number> = {};
    for (const o of data.orders) orderUses[o.id] = o.uses;
    this.state = {
      data,
      stageId,
      width: stage.width,
      height: stage.height,
      terrain: stage.tiles.map((row) => [...row].map((ch) => stage.legend[ch])),
      squads,
      turn: 1,
      phase: 'player',
      orderUses,
      result: 'ongoing',
      stats,
      history: [],
      seed,
      rngState: this.rng.state,
    };
  }

  // ───────── 조회 ─────────

  squad(id: string): SquadState {
    const s = this.state.squads.find((x) => x.id === id);
    if (!s) throw new Error(`부대 ${id} 없음`);
    return s;
  }

  /** 한 편의 부대들. 호위 상단은 아군 지휘 부대가 아니므로 빼고, 필요하면 caravan()으로 따로 얻는다. */
  squadsOf(side: Side): SquadState[] {
    return this.state.squads.filter((s) => s.side === side && !s.caravan);
  }

  /** 호위 상단 부대 (호위 스테이지가 아니면 undefined) */
  caravan(): SquadState | undefined {
    return this.state.squads.find((s) => s.caravan);
  }

  /** 호위 목적지 칸 (호위 스테이지가 아니면 빈 배열) */
  escortGoal(): Pos[] {
    return this.idx.stage(this.state.stageId).escort?.goal ?? [];
  }

  /**
   * 이 부대의 이번 턴 이동력: 살아 있는 용병 중 가장 느린 용병 기준이다 (05-combat.md).
   * 적과 맞닿아 있으면 상한이 줄어들고, 명령 보너스가 더해진다.
   * TODO(기획 미정): 턴당 이동 1회+공격 1회, 교전 중 이동 제한은 시제품용 임시 규칙
   */
  moveRange(squad: SquadState): number {
    const mv = this.state.data.rules.move;
    const fx = squad.orderEffects;
    const slowest = Math.min(...squad.members.filter((m) => m.status === 'ok').map((m) => m.move));
    const engaged = adjacentEnemies(this.state, squad).length > 0;
    const base = engaged && !fx.ignoreEngagedLimit ? Math.min(slowest, mv.engaged) : slowest;
    return base + (fx.moveBonus ?? 0);
  }

  /** 지금 이동할 수 있는 칸들 ("x,y" → 비용). 이미 이동/행동했으면 빈 맵. */
  legalMoves(squad: SquadState): Map<string, number> {
    if (this.state.result !== 'ongoing' || squad.caravan || squad.moved || squad.acted || !squadAlive(squad)) return new Map();
    return reachable(this.idx, this.state, squad, this.moveRange(squad));
  }

  /** 지금 공격할 수 있는 적 부대들 */
  attackableTargets(squad: SquadState): SquadState[] {
    if (this.state.result !== 'ongoing' || squad.acted || squad.caravan || squad.orderEffects.noAttack || !squadAlive(squad)) return [];
    return adjacentEnemies(this.state, squad);
  }

  /** 이 교전을 하면 어떻게 될지 미리 계산한다 (실제 전투 상태와 난수는 그대로). */
  predict(attackerId: string, defenderId: string, runs = 60): EngagementPrediction {
    return predictEngagement(this.idx, this.terrainAt, this.squad(attackerId), this.squad(defenderId), runs);
  }

  private terrainAt = (p: Pos): string => this.state.terrain[p.y][p.x];

  private ctx(): CombatContext {
    return { idx: this.idx, terrainAt: this.terrainAt, stats: this.state.stats, rng: this.rng, uniqueTaken: this.uniqueTaken, progress: this.awakenProgress, tracks: this.awakenTracks };
  }

  // ───────── 행동 ─────────

  moveSquad(squadId: string, to: Pos): ActionResult {
    const squad = this.squad(squadId);
    if (this.state.result !== 'ongoing') return { ok: false, reason: '전투가 끝났습니다' };
    if (squad.side !== this.state.phase) return { ok: false, reason: '지금은 이 편의 차례가 아닙니다' };
    if (squad.acted) return { ok: false, reason: '이미 행동을 마친 부대입니다' };
    if (squad.caravan) return { ok: false, reason: '상단은 알아서 출구로 갑니다' };
    if (squad.moved) return { ok: false, reason: '이번 턴에 이미 이동했습니다' };
    if (!this.legalMoves(squad).has(key(to))) return { ok: false, reason: '갈 수 없는 칸입니다' };
    const from = { ...squad.pos };
    squad.pos = { ...to };
    squad.moved = true;
    this.bus.emit('squadMoved', { squadId, from, to: { ...to } });
    this.checkEnd(); // 호위: 상단이 출구에 닿으면 바로 승리
    return { ok: true };
  }

  /**
   * 호위 상단이 스스로 한 걸음 걷는다 (아군 차례가 끝날 때 한 번). 적과 맞닿는 칸과 적이 가까운 칸을 피하고,
   * 그 안에서 출구에 가장 가까운 칸을 고른다. 갈 만한 칸이 없으면 제자리에 선다.
   * TODO(기획 미정): 회피 가중치는 임시값.
   */
  autoMoveCaravan(): { squadId: string; from: Pos; to: Pos } | null {
    const van = this.caravan();
    if (!van || this.state.result !== 'ongoing' || !squadAlive(van)) return null;
    const range = this.moveRange(van);
    const goals = this.escortGoal();
    // 출구까지 걸음 수 (이 부대가 실제로 들어갈 수 있는 칸만, 다른 부대는 무시)
    const dist = new Map<string, number>(goals.map((g) => [key(g), 0]));
    const open: Pos[] = [...goals];
    while (open.length > 0) {
      const cur = open.shift()!;
      for (const n of [{ x: cur.x + 1, y: cur.y }, { x: cur.x - 1, y: cur.y }, { x: cur.x, y: cur.y + 1 }, { x: cur.x, y: cur.y - 1 }]) {
        if (n.x < 0 || n.y < 0 || n.x >= this.state.width || n.y >= this.state.height || dist.has(key(n))) continue;
        const t = this.idx.terrain(this.state.terrain[n.y][n.x]);
        if (!t.passable || t.moveCost > range) continue;
        dist.set(key(n), dist.get(key(cur))! + 1);
        open.push(n);
      }
    }
    const foes = this.squadsOf('enemy').filter(squadAlive);
    const cells = reachable(this.idx, this.state, van, range);
    let best = { k: key(van.pos), score: Infinity };
    for (const k of cells.keys()) {
      const [x, y] = k.split(',').map(Number);
      const d = dist.get(k);
      if (d === undefined) continue;
      const danger = foes.reduce((n, f) => {
        const m = Math.abs(f.pos.x - x) + Math.abs(f.pos.y - y);
        return n + (m <= 1 ? 100 : m <= 2 ? 10 : 0);
      }, 0);
      const score = danger + d;
      if (score < best.score) best = { k, score };
    }
    const [bx, by] = best.k.split(',').map(Number);
    const from = { ...van.pos };
    van.moved = true;
    van.acted = true;
    if (bx === from.x && by === from.y) return null;
    van.pos = { x: bx, y: by };
    this.bus.emit('squadMoved', { squadId: van.id, from, to: { x: bx, y: by } });
    this.checkEnd();
    return { squadId: van.id, from, to: { x: bx, y: by } };
  }

  /** 행동을 마친다 (대기). */
  endSquadAction(squadId: string): void {
    this.squad(squadId).acted = true;
  }

  attack(squadId: string, targetId: string): ActionResult<{ engagement: EngagementResult }> {
    const squad = this.squad(squadId);
    const target = this.squad(targetId);
    if (this.state.result !== 'ongoing') return { ok: false, reason: '전투가 끝났습니다' };
    if (squad.side !== this.state.phase) return { ok: false, reason: '지금은 이 편의 차례가 아닙니다' };
    if (squad.acted) return { ok: false, reason: '이미 행동을 마친 부대입니다' };
    if (squad.orderEffects.noAttack) return { ok: false, reason: '후퇴 중에는 공격할 수 없습니다' };
    if (!this.attackableTargets(squad).includes(target)) return { ok: false, reason: '맞닿은 적이 아닙니다' };
    const engagement = this.runEngagement(squad, target);
    squad.acted = true;
    return { ok: true, engagement };
  }

  private runEngagement(attacker: SquadState, defender: SquadState): EngagementResult {
    const result = resolveEngagement(this.ctx(), attacker, defender);
    this.state.rngState = this.rng.state;
    this.state.history.push(result);
    this.bus.emit('engagement', { result });
    for (const e of result.events) {
      if (e.type === 'attack' && e.down) {
        const owner = attacker.members.some((m) => m.uid === e.target) ? attacker : defender;
        const m = owner.members.find((x) => x.uid === e.target);
        if (!m || m.status !== 'wounded') continue; // 소환체·분신은 교전 뒤에 사라지고, 되살아난 자는 중상이 아니다
        this.bus.emit('mercDown', { squadId: owner.id, mercUid: m.uid, mercName: m.name });
      }
    }
    for (const s of [attacker, defender]) if (!squadAlive(s)) this.bus.emit('squadDestroyed', { squadId: s.id });
    this.checkEnd();
    return result;
  }

  /** 전장 명령을 부대에 건다. 이동 전에, 턴당 부대마다 하나만. */
  useOrder(orderId: string, squadId: string): ActionResult {
    const squad = this.squad(squadId);
    const order = this.idx.order(orderId);
    if (this.state.result !== 'ongoing') return { ok: false, reason: '전투가 끝났습니다' };
    if (squad.side !== 'player' || this.state.phase !== 'player') return { ok: false, reason: '아군 차례에만 쓸 수 있습니다' };
    if ((this.state.orderUses[orderId] ?? 0) <= 0) return { ok: false, reason: '남은 횟수가 없습니다' };
    if (squad.acted || squad.moved) return { ok: false, reason: '이동 전에만 명령을 내릴 수 있습니다' };
    if (Object.keys(squad.orderEffects).length > 0) return { ok: false, reason: '이 부대는 이미 명령을 받았습니다' };
    this.state.orderUses[orderId]--;
    squad.orderEffects = { ...order.effects } as OrderEffects;
    squad.orderId = orderId;
    return { ok: true };
  }

  // ───────── 턴 진행 ─────────

  /** 플레이어 차례를 끝내고 적 차례로 넘긴다. */
  endPlayerPhase(): void {
    if (this.state.result !== 'ongoing') return;
    this.state.phase = 'enemy';
  }

  /** 적(또는 자동 지휘 중인 편) 부대 하나가 움직이고 필요하면 공격한다. */
  aiAct(squadId: string): AiActionResult {
    const squad = this.squad(squadId);
    const from = { ...squad.pos };
    if (this.state.result !== 'ongoing' || !squadAlive(squad)) {
      return { squadId, from, to: from, engagement: null };
    }
    const plan = planAiAction(this.idx, this.state, squad, this.moveRange(squad));
    if (plan.to.x !== squad.pos.x || plan.to.y !== squad.pos.y) {
      squad.pos = { ...plan.to };
      squad.moved = true;
      this.bus.emit('squadMoved', { squadId, from, to: { ...plan.to } });
    }
    let engagement: EngagementResult | null = null;
    if (plan.attack && !squad.orderEffects.noAttack) {
      engagement = this.runEngagement(squad, this.squad(plan.attack));
    }
    squad.acted = true;
    return { squadId, from, to: { ...squad.pos }, engagement };
  }

  /** 적 차례를 끝내고 다음 턴을 시작한다. */
  endEnemyPhase(): void {
    if (this.state.result !== 'ongoing') return;
    this.state.turn++;
    this.state.phase = 'player';
    for (const s of this.state.squads) {
      s.moved = false;
      s.acted = false;
      s.orderEffects = {};
      s.orderId = null;
    }
    if (this.state.turn > this.state.data.rules.maxTurns) {
      this.finish('defeat');
      return;
    }
    this.bus.emit('turnStart', { turn: this.state.turn });
  }

  /** 시뮬레이터용: 한쪽 편 전체를 AI로 움직인다. */
  autoPlaySide(side: Side): AiActionResult[] {
    const out: AiActionResult[] = [];
    for (const s of this.squadsOf(side)) {
      if (this.state.result !== 'ongoing') break;
      if (squadAlive(s)) out.push(this.aiAct(s.id));
    }
    return out;
  }

  // ───────── 승패 ─────────

  private finish(result: 'victory' | 'defeat'): void {
    if (this.state.result !== 'ongoing') return;
    this.state.result = result;
    this.bus.emit('battleEnd', { result });
  }

  private checkEnd(): void {
    const squads = this.state.squads;
    // 호위: 상단이 쓰러지면 즉시 패배, 목적지 칸에 닿으면 승리 (적을 다 잡는 것은 승리가 아니다)
    const van = this.caravan();
    if (van) {
      if (!squadAlive(van)) return this.finish('defeat');
      if (this.escortGoal().some((g) => g.x === van.pos.x && g.y === van.pos.y)) return this.finish('victory');
    } else if (livingSquads(this.state).every((s) => s.side === 'player')) return this.finish('victory');
    const heroSquad = squads.find((s) => s.side === 'player' && s.members.some((m) => m.isHero));
    if (!heroSquad) return;
    const rule = this.state.data.rules.defeatOn;
    const heroDown = heroSquad.members.some((m) => m.isHero && m.status === 'wounded');
    if (rule === 'hero_down' ? heroDown : !squadAlive(heroSquad)) this.finish('defeat');
  }
}
