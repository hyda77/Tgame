// 조건부 전술: "이 조건이면 이 스킬을 이 대상에게"
import type { DataIndex } from './dataIndex';
import type { ConditionDef, MercState, SkillDef, SquadState, TargetRule } from './types';

export interface ActionChoice {
  skillId: string;
  targetUid: string;
  /** 어떤 전술이 골랐는지. 기본 공격으로 돌아간 경우 null */
  tacticId: string | null;
}

const ALLY_RULES: TargetRule[] = ['lowest_hp_ally'];

const alive = (m: MercState): boolean => m.status === 'ok';

function conditionMet(cond: ConditionDef, actor: MercState, ownSquad: SquadState, round: number): boolean {
  switch (cond.type) {
    case 'always':
      return true;
    case 'self_hp_below':
      return actor.hp / actor.maxHp < cond.value;
    case 'any_ally_hp_below':
      return ownSquad.members.some((m) => alive(m) && m.hp / m.maxHp < cond.value);
    case 'round_at_least':
      return round >= cond.value;
  }
}

/** 이 스킬로 때릴 수 있는 적. 근접은 앞줄(0줄)만, 앞줄이 비면 뒷줄도 가능. 원거리는 전부. */
export function legalEnemyTargets(skill: SkillDef, enemy: SquadState): MercState[] {
  const living = enemy.members.filter(alive);
  if (skill.reach === 'ranged') return living;
  const front = living.filter((m) => m.row === 0);
  return front.length > 0 ? front : living;
}

function byOrder(a: MercState, b: MercState): number {
  return a.row - b.row || a.col - b.col;
}

export function pickEnemy(rule: TargetRule, candidates: MercState[]): MercState | null {
  let pool = candidates;
  if (rule === 'front_row_enemy') pool = candidates.filter((m) => m.row === 0);
  else if (rule === 'back_row_enemy') pool = candidates.filter((m) => m.row === 1);
  if (pool.length === 0) return null;
  const sorted = [...pool].sort(byOrder);
  if (rule === 'highest_atk_enemy') return sorted.reduce((best, m) => (m.atk > best.atk ? m : best));
  // lowest_hp_enemy, front/back_row_enemy, any_enemy: 체력이 가장 낮은 적 (동률이면 자리 순)
  return sorted.reduce((best, m) => (m.hp < best.hp ? m : best));
}

function pickAlly(candidates: MercState[]): MercState | null {
  const hurt = candidates.filter((m) => m.hp < m.maxHp);
  if (hurt.length === 0) return null;
  return [...hurt].sort(byOrder).reduce((best, m) => (m.hp / m.maxHp < best.hp / best.maxHp ? m : best));
}

function tryUse(
  idx: DataIndex,
  actor: MercState,
  ownSquad: SquadState,
  enemySquad: SquadState,
  skillId: string,
  rule: TargetRule,
): ActionChoice | null {
  const skill = idx.skill(skillId);
  if ((actor.cooldowns[skillId] ?? 0) > 0) return null;
  if (skill.kind === 'heal') {
    if (!ALLY_RULES.includes(rule)) return null;
    const t = pickAlly(ownSquad.members.filter(alive));
    return t ? { skillId, targetUid: t.uid, tacticId: null } : null;
  }
  if (ALLY_RULES.includes(rule)) return null;
  const t = pickEnemy(rule, legalEnemyTargets(skill, enemySquad));
  return t ? { skillId, targetUid: t.uid, tacticId: null } : null;
}

/**
 * 이 용병이 이번 차례에 무엇을 할지 고른다.
 * 전술을 위에서부터 검사해 처음 맞는 것을 쓰고, 없으면 기본 공격으로 돌아간다.
 * 할 수 있는 일이 전혀 없으면 null.
 */
export function chooseAction(
  idx: DataIndex,
  actor: MercState,
  ownSquad: SquadState,
  enemySquad: SquadState,
  round: number,
): ActionChoice | null {
  const cls = idx.cls(actor.classId);
  for (const tid of actor.tactics) {
    const t = idx.tactic(tid);
    if (!conditionMet(t.when, actor, ownSquad, round)) continue;
    const skillId = t.skill === '@basic' ? cls.basicSkill : t.skill;
    const choice = tryUse(idx, actor, ownSquad, enemySquad, skillId, t.target);
    if (choice) return { ...choice, tacticId: tid };
  }
  for (const rule of idx.data.rules.fallbackTargets) {
    const choice = tryUse(idx, actor, ownSquad, enemySquad, cls.basicSkill, rule);
    if (choice) return choice;
  }
  return null;
}
