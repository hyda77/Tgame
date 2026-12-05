// 마물 전용 규칙 (13-enemies.md): 군집, 우두머리, 본능(돌진·울부짖기·재생·흡혈), 체형(비행).
// 사람(클래스·직업)과 별개의 규칙이라 passives.ts와 따로 둔다. EngagementMods가 능력치를 읽을 때 이 곱을 반영한다.
import type { FactionDef, Instinct, MercState, SquadState } from './types';

type StatKey = 'atk' | 'def' | 'mdef' | 'spd' | 'crit' | 'eva';

const alive = (m: MercState): boolean => m.status === 'ok';

/** TODO(기획 미정): 우두머리가 쓰러졌을 때 남은 마물의 공격·방어 배율 (임시값) */
export const LEADER_DOWN_MULT = 0.9;
/** TODO(기획 미정): 비행 마물이 근접 공격을 받을 때 늘어나는 회피 (임시값). 피해 감소는 아직 정하지 않음 */
export const FLYING_MELEE_EVA = 25;

export class MonsterRules {
  /** 마물이 하나라도 있는가 (없으면 모든 메서드가 곱 1을 돌려준다) */
  readonly any: boolean;
  private members: { m: MercState; own: SquadState; foe: SquadState }[] = [];
  /** 교전 시작 때 우두머리가 있던 부대 id */
  private leaderSquads = new Set<string>();

  /** 팩션 패시브가 켜진 부대 id → 팩션 id들 */
  private factionOn = new Map<string, Set<string>>();
  private factions: FactionDef[];
  /** 팩션 패시브가 켜진 개체 uid → 팩션 id (마물·사람 공통) */
  private factionMember = new Map<string, string>();
  /** 개체 uid → 그 개체가 속한 부대 (팩션 패시브용) */
  private squadOfUid = new Map<string, SquadState>();
  /** 이미 한 번 맞은 개체 uid (고대 수호) */
  private hitOnce = new Set<string>();
  /** 되살아남을 이미 쓴 개체 uid → 횟수 */
  private revived = new Map<string, number>();

  constructor(attacker: SquadState, defender: SquadState, factions: FactionDef[] = []) {
    this.factions = factions;
    for (const own of [attacker, defender]) {
      const foe = own === attacker ? defender : attacker;
      for (const m of own.members) {
        if (!alive(m) || !m.monster) continue;
        this.members.push({ m, own, foe });
        if (m.monster.leader) this.leaderSquads.add(own.id);
      }
    }
    this.any = this.members.length > 0;
    // 팩션 패시브: 교전 시작 때 같은 팩션 마물 수로 켜진다
    for (const f of factions) {
      for (const own of [attacker, defender]) {
        const n = own.members.filter((x) => alive(x) && x.faction === f.id).length;
        if (n >= f.passive.minMembers) for (const x of own.members) if (alive(x) && x.faction === f.id) { this.factionMember.set(x.uid, f.id); this.squadOfUid.set(x.uid, own); }
        const nm = own.members.filter((x) => alive(x) && x.monster?.faction === f.id).length;
        if (nm >= f.passive.minMembers) this.factionOn.set(own.id, (this.factionOn.get(own.id) ?? new Set()).add(f.id));
      }
    }
  }

  /** 같은 종족 마물이 살아 있는 수 (자신 제외) — 군집 */
  private swarmCount(m: MercState, own: SquadState): number {
    return own.members.filter((x) => x !== m && alive(x) && x.monster?.species === m.monster!.species).length;
  }

  /** 우두머리가 있던 부대인데 우두머리가 모두 쓰러졌는가 */
  private leaderDown(own: SquadState): boolean {
    return this.leaderSquads.has(own.id) && !own.members.some((x) => alive(x) && x.monster?.leader);
  }

  /** 마물 규칙이 능력치에 곱하는 배율: 군집, 우두머리 쓰러짐, 울부짖기 */
  statMult(m: MercState, stat: StatKey): number {
    if (!this.any) return 1;
    let mult = 1;
    const mine = this.members.find((x) => x.m === m);
    if (mine && (stat === 'atk' || stat === 'def' || stat === 'mdef')) {
      const info = m.monster!;
      if (this.leaderDown(mine.own) && !info.leader) mult *= LEADER_DOWN_MULT;
      else if (info.swarm && stat !== 'mdef') {
        const bonus = Math.min(info.swarm.max, info.swarm.perAlly * this.swarmCount(m, mine.own));
        mult *= 1 + bonus;
      }
    }
    // 팩션 패시브
    if (mine && m.monster && this.factionOn.get(mine.own.id)?.has(m.monster.faction)) {
      const fp = this.factions.find((f) => f.id === m.monster!.faction)!.passive;
      const k = stat as 'atk' | 'def' | 'mdef';
      if (fp.statMult?.[k]) mult *= fp.statMult[k]!;
      if (stat === 'atk') mult *= this.sacrificeMult(m);
      if (fp.leaderAliveMult && (stat === 'atk' || stat === 'def') && mine.own.members.some((x) => alive(x) && x.monster?.leader)) {
        mult *= fp.leaderAliveMult[stat] ?? 1;
      }
    }
    // 울부짖기: 살아 있는 마물의 본능
    for (const h of this.members) {
      if (!alive(h.m)) continue;
      for (const ins of h.m.monster!.instincts) {
        if (ins.type !== 'howl' || ins.stat !== stat) continue;
        if (ins.hpBelow !== undefined && h.m.hp / h.m.maxHp > ins.hpBelow) continue;
        const isAlly = h.own.members.includes(m);
        if ((ins.who === 'allies') === isAlly) mult *= ins.mult;
      }
    }
    return mult;
  }

  private instincts<T extends Instinct['type']>(m: MercState, type: T): Extract<Instinct, { type: T }>[] {
    return (m.monster?.instincts ?? []).filter((i): i is Extract<Instinct, { type: T }> => i.type === type);
  }

  /** 이 개체에게 켜진 사람 팩션 (없으면 undefined) */
  private factionOf(m: MercState): FactionDef | undefined {
    const fid = this.factionMember.get(m.uid);
    return fid ? this.factions.find((f) => f.id === fid) : undefined;
  }

  /** 고대 수호: 개체가 처음 맞는 피해 배율 (처음 한 번만 1보다 작다) */
  firstHitMult(m: MercState): number {
    const fid = this.factionMember.get(m.uid);
    const mult = fid ? this.factions.find((f) => f.id === fid)?.passive.firstHitTakenMult : undefined;
    if (!mult || this.hitOnce.has(m.uid)) return 1;
    this.hitOnce.add(m.uid);
    return mult;
  }

  /** 소환 본능의 추가 횟수 (악마 소환 연결) */
  summonExtra(m: MercState): number {
    const fid = this.factionMember.get(m.uid);
    return fid ? (this.factions.find((f) => f.id === fid)?.passive.summonExtra ?? 0) : 0;
  }

  /** 제물: 같은 부대에서 쓰러진 아군이 많을수록 공격이 오른다 */
  private sacrificeMult(m: MercState): number {
    const fid = this.factionMember.get(m.uid);
    const sc = fid ? this.factions.find((f) => f.id === fid)?.passive.sacrifice : undefined;
    const own = this.squadOfUid.get(m.uid);
    if (!sc || !own) return 1;
    const fallen = own.members.filter((x) => !x.summoned && x.status === 'wounded').length;
    return 1 + Math.min(sc.max, sc.perFallen * fallen);
  }

  /** 사람 적의 팩션 패시브가 곱하는 능력치 배율 (속도 약점, 지휘 체계). 마물은 statMult가 따로 처리한다. */
  humanFactionMult(m: MercState, stat: StatKey | 'spd'): number {
    if (m.monster) return 1;
    const fid = this.factionMember.get(m.uid);
    if (!fid) return 1;
    const fp = this.factions.find((f) => f.id === fid)!.passive;
    let mult = (fp.statMult as Record<string, number | undefined> | undefined)?.[stat] ?? 1;
    if (stat === 'atk') mult *= this.sacrificeMult(m);
    // 왕국 성향 방진: 방어 증가
    if (stat === 'def' && m.stance === 'phalanx') mult *= fp.stances?.phalanx?.defMult ?? 1;
    const own = this.squadOfUid.get(m.uid);
    if (fp.leaderAliveMult && (stat === 'atk' || stat === 'def') && own?.members.some((x) => alive(x) && x.commander)) mult *= fp.leaderAliveMult[stat] ?? 1;
    return mult;
  }

  /** 방진: 앞줄이 받는 피해 배율 (팩션 패시브가 켜진 개체만) */
  factionTakenMult(m: MercState): number {
    const fid = this.factionMember.get(m.uid);
    if (!fid || m.row !== 0) return 1;
    return this.factions.find((f) => f.id === fid)?.passive.frontTakenMult ?? 1;
  }

  /** 팩션 패시브가 더하는 능력치 (후퇴: 체력이 낮으면 회피). 마물이 없는 교전에서도 쓴다 */
  factionAdd(m: MercState, stat: StatKey): number {
    const fid = this.factionMember.get(m.uid);
    if (!fid || stat !== 'eva') return 0;
    const lo = this.factions.find((f) => f.id === fid)?.passive.lowHpEva;
    return lo && m.hp / m.maxHp <= lo.hpBelow ? lo.add : 0;
  }

  /** 쓰러진 마물이 되살아난다면 되살아난 체력 (아니면 0). 쓸 때마다 횟수를 센다. */
  tryRevive(m: MercState): number {
    const mine = this.members.find((x) => x.m === m);
    if (!mine || !m.monster || !this.factionOn.get(mine.own.id)?.has(m.monster.faction)) return 0;
    const rv = this.factions.find((f) => f.id === m.monster!.faction)?.passive.revive;
    if (!rv || (this.revived.get(m.uid) ?? 0) >= rv.max) return 0;
    this.revived.set(m.uid, (this.revived.get(m.uid) ?? 0) + 1);
    return Math.max(1, Math.round(m.maxHp * rv.hpRatio));
  }

  /** 돌진·강타: 1라운드 공격 피해 배율 */
  damageMult(actor: MercState, round: number, reach?: string): number {
    // 왕국 성향: 돌격=1라운드 피해, 포격=원거리(중거리 포함) 피해
    let stanceMult = 1;
    const kf = actor.stance && !actor.monster ? this.factionOf(actor)?.passive.stances : undefined;
    if (kf && actor.stance === 'charge' && round === 1) stanceMult = kf.charge?.firstRoundDamage ?? 1;
    if (kf && actor.stance === 'barrage' && (reach === 'ranged' || reach === 'mid')) stanceMult = kf.barrage?.rangedDamage ?? 1;
    if (round !== 1) return stanceMult;
    let mult = stanceMult * this.instincts(actor, 'charge').reduce((n, i) => n * i.mult, 1);
    const mine = this.members.find((x) => x.m === actor);
    if (mine && actor.monster && this.factionOn.get(mine.own.id)?.has(actor.monster.faction)) {
      mult *= this.factions.find((f) => f.id === actor.monster!.faction)!.passive.firstRoundDamage ?? 1;
    }
    return mult;
  }

  /** 라운드 시작 때 재생으로 회복할 양 (0이면 없음) */
  regenAmount(m: MercState): number {
    let ratio = 0;
    for (const i of this.instincts(m, 'regen')) {
      if (i.hpBelow !== undefined && m.hp / m.maxHp > i.hpBelow) continue;
      ratio += i.ratio;
    }
    return ratio > 0 ? Math.max(1, Math.round(m.maxHp * ratio)) : 0;
  }

  /** 준 피해에서 흡혈로 회복할 양 */
  lifestealAmount(actor: MercState, dealt: number): number {
    const ratio = this.instincts(actor, 'lifesteal').reduce((n, i) => n + i.ratio, 0);
    return ratio > 0 && dealt > 0 ? Math.max(1, Math.round(dealt * ratio)) : 0;
  }
}
