// 자동 교전: 두 부대가 진형과 조건부 전술대로 몇 라운드 싸운다.
import type { DataIndex } from './dataIndex';
import type { Rng } from './rng';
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

/** 상성 배율 (공격 용병 클래스 → 방어 용병 클래스) */
export function matchupMult(idx: DataIndex, attackerClass: string, defenderClass: string): number {
  const m = idx.data.rules.matchup;
  if (!m.enabled) return 1;
  const a = idx.cls(attackerClass).family;
  const d = idx.cls(defenderClass).family;
  return m.table[a]?.[d] ?? 1;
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
  const find = (uid: string): MercState =>
    [...attacker.members, ...defender.members].find((m) => m.uid === uid)!;

  const startHp: Record<string, number> = {};
  for (const m of [...attacker.members, ...defender.members]) {
    m.cooldowns = {};
    startHp[m.uid] = m.hp;
  }

  const emit = (e: EngagementEvent): void => {
    events.push(e);
    log.push(e.line);
  };
  log.push(`${attacker.name} → ${defender.name} 교전 시작`);
  let reason: 'wiped' | 'rounds' = 'rounds';

  outer: for (let round = 1; round <= rules.engagement.rounds; round++) {
    emit({ type: 'round', round, line: `── ${round}라운드 ──` });
    for (const m of [...attacker.members, ...defender.members]) {
      for (const k of Object.keys(m.cooldowns)) if (m.cooldowns[k] > 0) m.cooldowns[k]--;
    }
    // TODO(기획 미정): 행동 순서 규칙(임시: 속도 높은 순, 동률은 무작위)
    const order = [...attacker.members, ...defender.members]
      .filter(alive)
      .map((m) => ({ m, tie: rng.next() }))
      .sort((a, b) => b.m.spd - a.m.spd || a.tie - b.tie)
      .map((x) => x.m);

    for (const actor of order) {
      if (!alive(actor)) continue;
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
      if (skill.cooldown > 0) actor.cooldowns[skill.id] = skill.cooldown;

      if (skill.kind === 'heal') {
        const amount = Math.max(0, Math.min(Math.round(actor.atk * skill.power), target.maxHp - target.hp));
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

      // TODO(기획 미정): 피해 공식은 시제품용 임시 공식
      // 공격 × 스킬배율 × K/(K+방어) × 상성 × 지형 × 명령 × 무작위
      const K = rules.engagement.defConstant;
      const defEff = target.def * (1 - (skill.defPierce ?? 0));
      const targetSquad = squadOf(target);
      const terrainMult = idx.terrain(ctx.terrainAt(targetSquad.pos)).damageTakenMult;
      const orderMult = squadOf(actor).orderEffects.damageMult ?? 1;
      const takenMult = squadOf(target).orderEffects.damageTakenMult ?? 1;
      const mult = matchupMult(idx, actor.classId, target.classId) * terrainMult * orderMult * takenMult;
      const v = rules.engagement.damageVariance;
      const variance = 1 + v * (rng.next() * 2 - 1);
      const raw = actor.atk * skill.power * (K / (K + defEff)) * mult * variance;
      const damage = Math.max(1, Math.round(raw));
      const dealt = Math.min(damage, target.hp);
      target.hp -= dealt;
      const down = target.hp <= 0;
      if (down) target.status = 'wounded';
      statsOf(ctx, actor.uid).damage += dealt;
      statsOf(ctx, target.uid).taken += dealt;
      if (down) statsOf(ctx, target.uid).downs += 1;
      const note = mult > 1.001 ? ' (유리)' : mult < 0.999 ? ' (불리)' : '';
      emit({
        type: 'attack',
        line: `${actor.name}: ${skill.name} → ${target.name} -${dealt}${note}${down ? ' 중상!' : ''}`,
        round,
        actor: actor.uid,
        target: target.uid,
        skill: skill.id,
        damage: dealt,
        mult,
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
