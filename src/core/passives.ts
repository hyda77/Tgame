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

export class EngagementMods {
  private mods: StatMod[] = [];

  constructor(idx: DataIndex, attacker: SquadState, defender: SquadState) {
    for (const own of [attacker, defender]) {
      const foe = own === attacker ? defender : attacker;
      for (const owner of own.members) {
        if (!alive(owner)) continue; // 교전 시작 때 쓰러져 있으면 발동하지 않는다
        for (const pid of owner.passives) {
          for (const e of idx.passive(pid).effects) this.register(e, owner, own, foe);
        }
      }
    }
  }

  private register(e: EffectDef, owner: MercState, own: SquadState, foe: SquadState): void {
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
    return m[stat] * mult + add;
  }
}
