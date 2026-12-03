// 패시브 효과 (12-jobs.md): 교전이 시작될 때 효과 목록을 만들고, 교전 중 능력치를 읽을 때마다 반영한다.
// 이 파일은 '능력치를 바꾸는' 효과(stat, enemy_stat)를 다룬다. 다른 효과(추가 공격, 대신 맞기 등)는 다른 규칙 묶음에서 구현한다.
import type { DataIndex } from './dataIndex';
import type { EffectDef, MercState, PassiveCondition, SquadState } from './types';

export type StatKey = 'atk' | 'def' | 'mdef' | 'spd' | 'crit' | 'eva';

interface StatMod {
  owner: MercState;
  /** 이 효과를 받는 용병 uid들 (교전 시작 시 정해진다) */
  targets: Set<string>;
  stat: StatKey;
  mult?: number;
  add?: number;
  /** 살아 있는 적 한 명당 곱해지는 증가분 (무리 짓밟기) */
  perEnemyAlive?: number;
  when?: PassiveCondition;
  /** owner 쪽 부대와 상대 부대 */
  own: SquadState;
  foe: SquadState;
}

const alive = (m: MercState): boolean => m.status === 'ok';

/** 스킬로 생기는 임시 효과: from~to 라운드 동안 유지 */
interface TempStat { uid: string; stat: StatKey; add: number; from: number; to: number }
interface TempTaken { uid: string; mult: number; from: number; to: number }

export class EngagementMods {
  private mods: StatMod[] = [];
  /** 교전 시작 때 살아 있던 용병의 패시브 효과 (uid → 효과들) */
  private effectsOf = new Map<string, EffectDef[]>();
  /** 대신 맞기·도발 효과 (교전 시작 때 살아 있던 용병의 것) */
  private aggro: { owner: MercState; own: SquadState; kind: 'redirect_all' | 'redirect_front' | 'taunt'; rounds: number }[] = [];
  private temps: TempStat[] = [];
  private takens: TempTaken[] = [];

  constructor(idx: DataIndex, attacker: SquadState, defender: SquadState) {
    for (const own of [attacker, defender]) {
      const foe = own === attacker ? defender : attacker;
      for (const owner of own.members) {
        if (!alive(owner)) continue; // 교전 시작 때 쓰러져 있으면 발동하지 않는다
        const list: EffectDef[] = [];
        for (const pid of owner.passives) {
          for (const e of idx.passive(pid).effects) {
            this.register(e, owner, own, foe);
            list.push(e);
          }
        }
        this.effectsOf.set(owner.uid, list);
      }
    }
  }

  private register(e: EffectDef, owner: MercState, own: SquadState, foe: SquadState): void {
    if (e.type === 'redirect' || e.type === 'taunt') {
      const kind = e.type === 'taunt' ? 'taunt' : e.scope === 'front_allies' ? 'redirect_front' : 'redirect_all';
      this.aggro.push({ owner, own, kind, rounds: typeof e.rounds === 'number' ? e.rounds : 1 });
      return;
    }
    if (e.type === 'stat' && e.stat !== 'maxHp') {
      const who = e.who as string;
      const ownAlive = own.members.filter(alive);
      const targets =
        who === 'self' ? [owner] : who === 'allies' ? ownAlive : who === 'line' ? ownAlive.filter((m) => m.row === owner.row) : [];
      this.push(e, owner, own, foe, targets);
    } else if (e.type === 'enemy_stat') {
      const who = e.who as string;
      const foes = foe.members.filter(alive);
      let targets: MercState[] = [];
      if (who === 'all') targets = foes;
      else if (who === 'one_highest_def' && foes.length > 0) {
        targets = [foes.reduce((best, m) => (m.def > best.def ? m : best))];
      }
      // first_target(첫 공격 대상)은 추가 규칙 묶음에서 구현한다
      this.push(e, owner, own, foe, targets);
    }
  }

  private push(e: EffectDef, owner: MercState, own: SquadState, foe: SquadState, targets: MercState[]): void {
    if (targets.length === 0) return;
    this.mods.push({
      owner,
      own,
      foe,
      targets: new Set(targets.map((m) => m.uid)),
      stat: e.stat as StatKey,
      mult: typeof e.mult === 'number' ? e.mult : undefined,
      add: typeof e.add === 'number' ? e.add : undefined,
      perEnemyAlive: typeof e.perEnemyAlive === 'number' ? e.perEnemyAlive : undefined,
      when: e.when as PassiveCondition | undefined,
    });
  }

  private holds(mod: StatMod, m: MercState, round: number): boolean {
    const c = mod.when;
    if (!c) return true;
    switch (c.type) {
      case 'hp_below':
        return m.hp / m.maxHp <= c.ratio;
      case 'round':
        return round === c.round;
      case 'enemy_front_present':
        return mod.foe.members.some((x) => alive(x) && x.row === 0);
    }
  }

  /** 패시브를 반영한 능력치 (곱셈 효과를 모두 곱한 뒤 덧셈 효과를 더한다) */
  stat(m: MercState, stat: StatKey, round: number): number {
    let mult = 1;
    let add = 0;
    for (const mod of this.mods) {
      if (mod.stat !== stat || !mod.targets.has(m.uid) || !this.holds(mod, m, round)) continue;
      if (mod.mult !== undefined) mult *= mod.mult;
      if (mod.perEnemyAlive !== undefined) mult *= 1 + mod.perEnemyAlive * mod.foe.members.filter(alive).length;
      if (mod.add !== undefined) add += mod.add;
    }
    for (const t of this.temps) if (t.uid === m.uid && t.stat === stat && round >= t.from && round <= t.to) add += t.add;
    return m[stat] * mult + add;
  }

  // ───────── 어그로: 대신 맞기·도발 ─────────

  /**
   * 적이 original을 노릴 때 대신 맞을 용병 (없으면 null).
   * 우선순위: 대신 맞기(모든 공격, 불워크) > 대신 맞기(아군 전열, 방패사제) > 도발(뱅가드). 같으면 편성 순서.
   * 도발은 공격자가 그 용병을 칠 수 있을 때만 통한다 (canReach).
   */
  redirectTarget(original: MercState, round: number, canReach: (m: MercState) => boolean): MercState | null {
    const rank = { redirect_all: 0, redirect_front: 1, taunt: 2 };
    let best: { owner: MercState; r: number } | null = null;
    for (const a of this.aggro) {
      if (!alive(a.owner) || round > a.rounds) continue;
      if (!a.own.members.includes(original)) continue; // 같은 편을 지킬 때만
      if (a.kind === 'redirect_front' && original.row !== 0) continue;
      if (a.kind === 'taunt' && !canReach(a.owner)) continue;
      const r = rank[a.kind];
      if (!best || r < best.r) best = { owner: a.owner, r };
    }
    // 이미 가장 우선하는 대신 맞기 용병이 노려진 것이면 그대로 둔다
    return best && best.owner !== original ? best.owner : null;
  }

  // ───────── 스킬 효과 (액티브 스킬이 만드는 임시 효과) ─────────

  /** from~to 라운드 동안 능력치를 더한다 (연막: 회피 +25 / 일격: 적 속도 -2) */
  addTempStat(uid: string, stat: StatKey, add: number, from: number, to: number): void {
    this.temps.push({ uid, stat, add, from, to });
  }

  /** from~to 라운드 동안 받는 피해에 곱한다 (방어 태세·수호·방벽) */
  addTakenMult(uid: string, mult: number, from: number, to: number): void {
    this.takens.push({ uid, mult, from, to });
  }

  /** 스킬 효과로 받는 피해 배율 */
  takenMult(m: MercState, round: number): number {
    let mult = 1;
    for (const t of this.takens) if (t.uid === m.uid && round >= t.from && round <= t.to) mult *= t.mult;
    return mult;
  }

  // ───────── 공격 보정 (방어 무시, 조건부 피해 증가, 회피 감소, 추가 공격) ─────────

  private effects(m: MercState, type: string): EffectDef[] {
    return (this.effectsOf.get(m.uid) ?? []).filter((e) => e.type === type);
  }

  /** 공격자의 방어 무시 비율 (여러 개면 더하되 80%까지) */
  pierce(actor: MercState): number {
    return Math.min(0.8, this.effects(actor, 'pierce').reduce((n, e) => n + (typeof e.amount === 'number' ? e.amount : 0), 0));
  }

  /**
   * 공격자의 조건부 피해 배율.
   * first_attack_each_round: 매 라운드 첫 공격 / target_def_high: 방어가 높은 적 / target_back_row: 후열 대상
   */
  damageMult(actor: MercState, target: MercState, round: number, firstAttackThisRound: boolean): number {
    let mult = 1;
    for (const e of this.effects(actor, 'damage_mult')) {
      const m = typeof e.mult === 'number' ? e.mult : 1;
      if (e.when === 'first_attack_each_round' && firstAttackThisRound) mult *= m;
      else if (e.when === 'target_def_high' && this.stat(target, 'def', round) >= (typeof e.threshold === 'number' ? e.threshold : 12)) mult *= m;
      else if (e.when === 'target_back_row' && target.row === 1) mult *= m;
    }
    return mult;
  }

  /** 공격 대상의 회피에 더해지는 값 (정밀 조준기: -10) */
  targetEvaAdd(actor: MercState): number {
    return this.effects(actor, 'target_eva').reduce((n, e) => n + (typeof e.add === 'number' ? e.add : 0), 0);
  }

  /** 매 라운드 첫 공격 뒤 추가 공격이 나올 확률 (%). 여러 개면 더한다. */
  extraAttackChance(actor: MercState): number {
    return this.effects(actor, 'extra_attack').reduce((n, e) => n + (typeof e.chance === 'number' ? e.chance : 0), 0);
  }
}
