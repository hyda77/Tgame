// 패시브 효과 (12-jobs.md): 교전이 시작될 때 효과 목록을 만들고, 교전 중 능력치를 읽을 때마다 반영한다.
// 이 파일은 '능력치를 바꾸는' 효과(stat, enemy_stat)를 다룬다. 다른 효과(추가 공격, 대신 맞기 등)는 다른 규칙 묶음에서 구현한다.
import type { DataIndex } from './dataIndex';
import { MonsterRules } from './monsters';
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
  private untarget: { owner: MercState; rounds: number }[] = [];
  private aggro: { owner: MercState; own: SquadState; kind: 'redirect_all' | 'redirect_front' | 'taunt'; rounds: number }[] = [];
  /** 쓰러지는 타격을 버틸 수 있는 남은 횟수 */
  private survive = new Map<string, number>();
  /** 첫 피격 피해 배율 (맞으면 사라진다) */
  private firstHit = new Map<string, number>();
  /** 방해 공작: 용병 uid → 비활성화된 전술 칸 */
  private disabled = new Map<string, Set<number>>();
  /** 누적 효과(방어 깎기·흐름 타기): 받는 용병 uid + 효과 → 쌓인 횟수 */
  private stacks: { uid: string; stat: StatKey; mult?: number; add?: number; count: number; key: string }[] = [];
  /** 견제처럼 '첫 공격 대상'에게 거는 효과를 이미 썼는가 (owner uid) */
  private firstTargetUsed = new Set<string>();
  private temps: TempStat[] = [];
  private takens: TempTaken[] = [];

  /** 마물 전용 규칙 (군집·본능·체형). 마물이 없으면 아무 영향이 없다 */
  readonly monsters: MonsterRules;

  constructor(idx: DataIndex, attacker: SquadState, defender: SquadState) {
    this.monsters = new MonsterRules(attacker, defender, idx.data.factions ?? []);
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
    if (e.type === 'survive_lethal') {
      this.survive.set(owner.uid, (this.survive.get(owner.uid) ?? 0) + (typeof e.times === 'number' ? e.times : 1));
      return;
    }
    if (e.type === 'first_hit_reduction') {
      this.firstHit.set(owner.uid, typeof e.mult === 'number' ? e.mult : 0.5);
      return;
    }
    if (e.type === 'disable_tactic') {
      // TODO(기획 미정): 방해 공작의 대상은 공격력이 가장 높은 적(동률이면 편성 순서)으로 임시 정함
      const foes = foe.members.filter(alive);
      if (foes.length > 0) {
        const t = foes.reduce((b, m) => (m.atk > b.atk ? m : b));
        const set = this.disabled.get(t.uid) ?? new Set<number>();
        set.add(typeof e.slot === 'number' ? e.slot : 0);
        this.disabled.set(t.uid, set);
      }
      return;
    }
    if (e.type === 'untargetable') {
      this.untarget.push({ owner, rounds: typeof e.rounds === 'number' ? e.rounds : 1 });
      return;
    }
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
      case 'enemy_alive_at_least':
        return mod.foe.members.filter((x) => alive(x) && !x.summoned).length >= c.value;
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
    for (const k of this.stacks) {
      if (k.uid !== m.uid || k.stat !== stat) continue;
      if (k.mult !== undefined) mult *= Math.pow(k.mult, k.count);
      if (k.add !== undefined) add += k.add * k.count;
    }
    for (const t of this.temps) if (t.uid === m.uid && t.stat === stat && round >= t.from && round <= t.to) add += t.add;
    return m[stat] * mult * this.monsters.statMult(m, stat) * this.monsters.humanFactionMult(m, stat) + add + this.monsters.factionAdd(m, stat);
  }

  // ───────── 생존·반응·누적·방해·치유 ─────────

  /**
   * 이 타격으로 쓰러지게 되는 용병이 버틸 수 있는가 (한 번 버티면 횟수가 줄고 체력 1이 남는다).
   */
  trySurvive(m: MercState): boolean {
    const left = this.survive.get(m.uid) ?? 0;
    if (left <= 0) return false;
    this.survive.set(m.uid, left - 1);
    return true;
  }

  /** 첫 피격 피해 배율. 첫 피격에만 적용되고 이후는 1. */
  takeFirstHit(m: MercState): number {
    const mult = this.firstHit.get(m.uid);
    if (mult === undefined) return 1;
    this.firstHit.delete(m.uid);
    return mult;
  }

  /** 맞았을 때 반사하는 효과 (확률 %, 비율). 없으면 null. */
  reflectOf(m: MercState): { chance: number; ratio: number } | null {
    const list = this.effects(m, 'reflect');
    if (list.length === 0) return null;
    return {
      chance: list.reduce((n, e) => n + (typeof e.chance === 'number' ? e.chance : 0), 0),
      ratio: list.reduce((n, e) => Math.max(n, typeof e.ratio === 'number' ? e.ratio : 1), 0),
    };
  }

  /** 비활성화된 전술 칸 (방해 공작) */
  disabledSlots(m: MercState): ReadonlySet<number> | undefined {
    return this.disabled.get(m.uid);
  }

  /** 공격이 맞았을 때 누적 효과를 쌓는다. target:'enemy'는 맞은 적에게, 'self'는 공격자에게. */
  onAttackHit(actor: MercState, target: MercState): void {
    const MAX_STACKS = 10; // TODO(기획 미정): 누적 한도는 임시값
    for (const [i, e] of this.effects(actor, 'stack_on_attack').entries()) {
      const uid = e.target === 'self' ? actor.uid : target.uid;
      const key = `${actor.uid}#${i}`;
      const cur = this.stacks.find((k) => k.uid === uid && k.key === key);
      if (cur) cur.count = Math.min(MAX_STACKS, cur.count + 1);
      else
        this.stacks.push({
          uid,
          key,
          stat: e.stat as StatKey,
          mult: typeof e.mult === 'number' ? e.mult : undefined,
          add: typeof e.add === 'number' ? e.add : undefined,
          count: 1,
        });
    }
  }

  /** 적을 쓰러뜨렸을 때 누적 효과를 쌓는다 (처치 시 성장). 쓰러뜨린 본인에게 쌓인다. */
  onKill(actor: MercState): void {
    const MAX_STACKS = 10; // TODO(기획 미정): 누적 한도는 임시값
    for (const [i, e] of this.effects(actor, 'stack_on_kill').entries()) {
      const key = `${actor.uid}#kill${i}`;
      const cur = this.stacks.find((k) => k.uid === actor.uid && k.key === key);
      if (cur) cur.count = Math.min(MAX_STACKS, cur.count + 1);
      else
        this.stacks.push({
          uid: actor.uid,
          key,
          stat: e.stat as StatKey,
          mult: typeof e.mult === 'number' ? e.mult : undefined,
          add: typeof e.add === 'number' ? e.add : undefined,
          count: 1,
        });
    }
  }

  /** 첫 공격 대상에게 거는 디버프(견제). 한 용병이 교전당 한 번만. 걸린 효과 목록을 돌려준다. */
  firstTargetDebuffs(actor: MercState): EffectDef[] {
    if (this.firstTargetUsed.has(actor.uid)) return [];
    this.firstTargetUsed.add(actor.uid);
    return this.effects(actor, 'enemy_stat').filter((e) => e.who === 'first_target');
  }

  /** 치유량 배율 (치유 강화) */
  healMult(actor: MercState): number {
    return this.effects(actor, 'heal_mult').reduce((n, e) => n * (typeof e.mult === 'number' ? e.mult : 1), 1);
  }

  /** 치유가 아군 전체로 퍼지는 비율 (광역 치유). 없으면 0. */
  healSpread(actor: MercState): number {
    return this.effects(actor, 'heal_spread').reduce((n, e) => Math.max(n, typeof e.ratio === 'number' ? e.ratio : 0), 0);
  }

  // ───────── 어그로: 대신 맞기·도발 ─────────

  /**
   * 적이 original을 노릴 때 대신 맞을 용병 (없으면 null).
   * 우선순위: 대신 맞기(모든 공격, 불워크) > 대신 맞기(아군 전열, 방패사제) > 도발(뱅가드). 같으면 편성 순서.
   * 도발은 공격자가 그 용병을 칠 수 있을 때만 통한다 (canReach).
   */
  /** 이 라운드에 적의 단일 대상 공격 대상이 될 수 없는가 (존재 말소) */
  untargetable(m: MercState, round: number): boolean {
    return this.untarget.some((u) => u.owner === m && round <= u.rounds);
  }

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
   * first_attack_each_round: 매 라운드 첫 공격 / target_def_high: 방어가 높은 적 / target_back_row: 후열 대상 / target_hp_low: 체력 비율이 threshold 이하인 대상
   */
  damageMult(actor: MercState, target: MercState, round: number, firstAttackThisRound: boolean): number {
    let mult = 1;
    for (const e of this.effects(actor, 'damage_mult')) {
      const m = typeof e.mult === 'number' ? e.mult : 1;
      if (e.when === 'first_attack_each_round' && firstAttackThisRound) mult *= m;
      else if (e.when === 'target_def_high' && this.stat(target, 'def', round) >= (typeof e.threshold === 'number' ? e.threshold : 12)) mult *= m;
      else if (e.when === 'target_back_row' && target.row === 1) mult *= m;
      else if (e.when === 'target_hp_low' && target.hp / target.maxHp <= (typeof e.threshold === 'number' ? e.threshold : 0.3)) mult *= m;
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
