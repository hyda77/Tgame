// 자동 교전: 두 부대가 진형과 조건부 전술대로 라운드를 진행한다.
// 행동 순서: (패시브는 이후 단계) → 진영 무관 속도 높은 순, 속도가 같으면 공격 측 먼저.
import type { DataIndex } from './dataIndex';
import type { Rng } from './rng';
import { EngagementMods } from './passives';
import { chooseAction, legalEnemyTargets, pickEnemy } from './tactics';
import type {
  EngagementEvent,
  EngagementResult,
  MercState,
  MercStats,
  Pos,
  SquadState,
} from './types';

export interface CombatContext {
  idx: DataIndex;
  /** 칸 위치의 지형 id */
  terrainAt(pos: Pos): string;
  stats: Record<string, MercStats>;
  rng: Rng;
}

const alive = (m: MercState): boolean => m.status === 'ok';
const squadAlive = (s: SquadState): boolean => s.members.some(alive);

export function emptyStats(): MercStats {
  return { damage: 0, taken: 0, healed: 0, downs: 0 };
}

function statsOf(ctx: CombatContext, uid: string): MercStats {
  return (ctx.stats[uid] ??= emptyStats());
}

export function resolveEngagement(
  ctx: CombatContext,
  attacker: SquadState,
  defender: SquadState,
): EngagementResult {
  const { idx, rng } = ctx;
  const rules = idx.data.rules;
  const events: EngagementEvent[] = [];
  const log: string[] = [];
  const squadOf = (m: MercState): SquadState => (m.side === attacker.side ? attacker : defender);
  const enemyOf = (s: SquadState): SquadState => (s === attacker ? defender : attacker);
  const all = [...attacker.members, ...defender.members];
  const find = (uid: string): MercState => all.find((m) => m.uid === uid)!;

  // 패시브: 교전 시작 시 효과 목록을 만든다 (양쪽 진영 모두)
  const mods = new EngagementMods(idx, attacker, defender);
  const startHp: Record<string, number> = {};
  for (const m of all) startHp[m.uid] = m.hp;

  const emit = (e: EngagementEvent): void => {
    events.push(e);
    log.push(e.line);
  };
  log.push(`${attacker.name} → ${defender.name} 교전 시작`);
  let reason: 'wiped' | 'rounds' = 'rounds';

  outer: for (let round = 1; round <= rules.engagement.rounds; round++) {
    emit({ type: 'round', round, line: `── ${round}라운드 ──` });
    // TODO(기획 미정): 행동 순서 규칙의 패시브 단계는 성장 단계에서 구현 (05-combat.md)
    // 속도 높은 순. 속도가 같으면 공격 측 먼저, 그다음은 편성 순서.
    const order = all
      .map((m, i) => ({ m, i, atk: m.side === attacker.side ? 0 : 1 }))
      .filter((x) => alive(x.m))
      .map((x) => ({ ...x, spd: mods.stat(x.m, 'spd', round) }))
      .sort((a, b) => b.spd - a.spd || a.atk - b.atk || a.i - b.i)
      .map((x) => x.m);

    for (const actor of order) {
      if (!alive(actor)) continue; // 먼저 움직인 쪽이 쓰러뜨리면 행동 불가
      const own = squadOf(actor);
      const foe = enemyOf(own);
      const choice = chooseAction(idx, actor, own, foe, round);
      if (!choice) continue;
      const skill = idx.skill(choice.skillId);
      let target = find(choice.targetUid);
      // 집중 공격 명령: 피해를 주는 스킬은 모두 체력이 가장 낮은 적 한 명을 노린다
      if (skill.kind === 'damage' && own.orderEffects.focusFire) {
        target = pickEnemy('lowest_hp_enemy', legalEnemyTargets(skill, foe)) ?? target;
      }

      if (skill.kind === 'heal') {
        const amount = Math.max(0, Math.min(Math.round(mods.stat(actor, 'atk', round) * skill.power), target.maxHp - target.hp));
        target.hp += amount;
        statsOf(ctx, actor.uid).healed += amount;
        emit({
          type: 'heal',
          line: `${actor.name}: ${skill.name} → ${target.name} +${amount}`,
          round,
          actor: actor.uid,
          target: target.uid,
          skill: skill.id,
          amount,
          targetHp: target.hp,
        });
        continue;
      }

      // 회피 → 치명타 → 피해. 확률은 치명타·회피에만 있다 (피해 무작위 폭 없음).
      const evaded = rng.next() * 100 < Math.min(mods.stat(target, 'eva', round), rules.engagement.evaCap);
      let crit = false;
      let dealt = 0;
      let down = false;
      if (!evaded) {
        crit = rng.next() * 100 < Math.min(mods.stat(actor, 'crit', round), rules.engagement.critCap);
        // TODO(기획 미정): 피해 공식은 시제품용 임시 공식
        // 공격 × 스킬배율 × K/(K+방어) × 지형 × 명령 × 치명타 (방어는 속성에 따라 물리/마법)
        const K = rules.engagement.defConstant;
        const defense = mods.stat(target, skill.damageType === 'magic' ? 'mdef' : 'def', round);
        const terrainMult = idx.terrain(ctx.terrainAt(squadOf(target).pos)).damageTakenMult;
        const orderMult = own.orderEffects.damageMult ?? 1;
        const takenMult = squadOf(target).orderEffects.damageTakenMult ?? 1;
        const raw =
          mods.stat(actor, 'atk', round) * skill.power * (K / (K + defense)) * terrainMult * orderMult * takenMult *
          (crit ? rules.engagement.critMultiplier : 1);
        const damage = Math.max(1, Math.round(raw));
        dealt = Math.min(damage, target.hp);
        target.hp -= dealt;
        down = target.hp <= 0;
        if (down) target.status = 'wounded';
        statsOf(ctx, actor.uid).damage += dealt;
        statsOf(ctx, target.uid).taken += dealt;
        if (down) statsOf(ctx, target.uid).downs += 1;
      }
      const result = evaded ? ' 회피!' : `${crit ? ' 치명타!' : ''} -${dealt}${down ? ' 중상!' : ''}`;
      emit({
        type: 'attack',
        line: `${actor.name}: ${skill.name} → ${target.name}${result}`,
        round,
        actor: actor.uid,
        target: target.uid,
        skill: skill.id,
        damage: dealt,
        crit,
        evaded,
        targetHp: target.hp,
        down,
      });

      if (!squadAlive(attacker) || !squadAlive(defender)) {
        reason = 'wiped';
        break outer;
      }
    }
  }

  const winner = !squadAlive(defender) ? attacker.id : !squadAlive(attacker) ? defender.id : null;
  emit({
    type: 'end',
    line: winner ? `${winner === attacker.id ? attacker.name : defender.name} 승리` : '결판 나지 않음',
    reason,
    winnerSquad: winner,
  });
  return { attackerSquad: attacker.id, defenderSquad: defender.id, startHp, events, log };
}
