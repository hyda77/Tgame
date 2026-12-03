// 조건부 전술: "이 조건이면 이 스킬을 이 대상에게"
// 줄·사거리 규칙(05-combat.md)도 여기서 판단한다: 어디에 서서 누구를 칠 수 있는가.
import type { DataIndex } from './dataIndex';
import type { ConditionDef, MercState, SkillDef, SquadState, TacticDef, TargetRule } from './types';

export interface ActionChoice {
  skillId: string;
  targetUid: string;
  /** 어떤 전술이 골랐는지. 기본 공격으로 돌아간 경우 null */
  tacticId: string | null;
}

const ALLY_RULES: TargetRule[] = ['lowest_hp_ally'];

const alive = (m: MercState): boolean => m.status === 'ok';

/** 우리 부대 앞줄(0줄)에 살아 있는 용병이 있는가 */
export function hasFrontAlive(squad: SquadState): boolean {
  return squad.members.some((m) => alive(m) && m.row === 0);
}

/**
 * 이 자리에서 이 스킬을 쓸 수 있는가.
 * 근접은 내 앞줄에 서 있어야 한다. 내 앞줄이 모두 쓰러지면 뒷줄 근접도 쓸 수 있다.
 * 그 밖의 사거리와 치유는 어느 줄에서든 쓸 수 있다.
 */
export function canUseFromPosition(skill: SkillDef, actor: MercState, own: SquadState): boolean {
  if (skill.kind !== 'damage' || skill.reach !== 'melee') return true;
  return actor.row === 0 || !hasFrontAlive(own);
}

/**
 * 이 스킬로 칠 수 있는 적.
 * 근접·중거리: 적 앞줄(앞줄이 비면 뒷줄). 원거리·침투: 어느 줄이든.
 */
export function legalEnemyTargets(skill: SkillDef, enemy: SquadState): MercState[] {
  const living = enemy.members.filter(alive);
  if (skill.reach === 'ranged' || skill.reach === 'infiltrate') return living;
  const front = living.filter((m) => m.row === 0);
  return front.length > 0 ? front : living;
}

function conditionMet(
  cond: ConditionDef,
  actor: MercState,
  own: SquadState,
  enemy: SquadState,
  round: number,
): boolean {
  const foes = enemy.members.filter(alive);
  switch (cond.type) {
    case 'always':
      return true;
    case 'self_hp_below':
      return actor.hp / actor.maxHp < cond.value;
    case 'any_ally_hp_below':
      return own.members.some((m) => alive(m) && m.hp / m.maxHp < cond.value);
    case 'round_at_least':
      return round >= cond.value;
    case 'enemy_has_class':
      return foes.some(
        (m) => m.classId === cond.classId && (cond.row === 'any' || (cond.row === 'front' ? m.row === 0 : m.row === 1)),
      );
    case 'speed_vs_enemies':
      return cond.mode === 'faster_than_all'
        ? foes.length > 0 && foes.every((m) => actor.spd > m.spd)
        : foes.some((m) => m.spd > actor.spd);
    case 'self_row':
      return cond.row === 'front' ? actor.row === 0 : actor.row === 1;
    case 'ally_wounded_at_least':
      return own.members.filter((m) => m.status === 'wounded').length >= cond.value;
    case 'enemy_alive_at_most':
      return foes.length <= cond.value;
  }
}

function byOrder(a: MercState, b: MercState): number {
  return a.row - b.row || a.col - b.col;
}

/** 후보 중 전술 대상 규칙에 맞는 적 한 명 (없으면 null). 동률이면 자리 순. */
export function pickEnemy(rule: TargetRule, candidates: MercState[], targetClass?: string): MercState | null {
  let pool = candidates;
  if (rule === 'front_row_enemy') pool = candidates.filter((m) => m.row === 0);
  else if (rule === 'back_row_enemy') pool = candidates.filter((m) => m.row === 1);
  else if (rule === 'class_enemy') pool = candidates.filter((m) => m.classId === targetClass);
  if (pool.length === 0) return null;
  const sorted = [...pool].sort(byOrder);
  const best = (better: (a: MercState, b: MercState) => boolean): MercState =>
    sorted.reduce((b, m) => (better(m, b) ? m : b));
  switch (rule) {
    case 'highest_atk_enemy':
      return best((m, b) => m.atk > b.atk);
    case 'fastest_enemy':
      return best((m, b) => m.spd > b.spd);
    case 'slowest_enemy':
      return best((m, b) => m.spd < b.spd);
    case 'lowest_def_enemy':
      return best((m, b) => m.def < b.def);
    case 'lowest_mdef_enemy':
      return best((m, b) => m.mdef < b.mdef);
    default:
      // lowest_hp_enemy, front/back_row_enemy, class_enemy, any_enemy: 체력이 가장 낮은 적
      return best((m, b) => m.hp < b.hp);
  }
}

function pickAlly(candidates: MercState[]): MercState | null {
  const hurt = candidates.filter((m) => m.hp < m.maxHp);
  if (hurt.length === 0) return null;
  return [...hurt].sort(byOrder).reduce((best, m) => (m.hp / m.maxHp < best.hp / best.maxHp ? m : best));
}

function tryUse(
  idx: DataIndex,
  actor: MercState,
  own: SquadState,
  enemy: SquadState,
  skillId: string,
  rule: TargetRule,
  targetClass?: string,
  fromActive = false,
): ActionChoice | null {
  const skill = idx.skill(skillId);
  if (!canUseFromPosition(skill, actor, own)) return null;
  if (skill.kind === 'heal') {
    // 전직 액티브 치유는 전술 대상 규칙과 상관없이 가장 다친 아군을 고른다
    if (!fromActive && !ALLY_RULES.includes(rule)) return null;
    const t = pickAlly(own.members.filter(alive));
    return t ? { skillId, targetUid: t.uid, tacticId: null } : null;
  }
  if (skill.kind !== 'damage') {
    // 버프·디버프·자세: 대상은 combat.ts가 스킬의 targeting으로 정한다. 쓸 수 있는 대상이 있는지만 본다.
    if (!fromActive) return null;
    if (skill.targeting === 'enemy_one' && enemy.members.filter(alive).length === 0) return null;
    return { skillId, targetUid: actor.uid, tacticId: null };
  }
  if (ALLY_RULES.includes(rule)) return null;
  if (actor.noAttack) return null; // 공격 능력이 없는 직업(방패사제)
  const t = pickEnemy(rule, legalEnemyTargets(skill, enemy), targetClass);
  return t ? { skillId, targetUid: t.uid, tacticId: null } : null;
}

/**
 * 이 용병이 이번 차례에 무엇을 할지 고른다.
 * 전술을 위에서부터 검사해 처음 맞는 것을 쓰고, 없으면 기본 공격으로 돌아간다.
 * 할 수 있는 일이 전혀 없으면(예: 뒷줄 근접인데 내 앞줄이 살아 있음) null.
 */
export function chooseAction(
  idx: DataIndex,
  actor: MercState,
  own: SquadState,
  enemy: SquadState,
  round: number,
  /** 방해 공작 등으로 비활성화된 전술 칸 번호들 */
  disabledSlots?: ReadonlySet<number>,
): ActionChoice | null {
  const cls = idx.cls(actor.classId);
  // 전술 스킬: 전술 칸과 별개로 항상 켜져 있다. 쓰는 조건이 맞으면 전술보다 먼저 자동으로 쓴다.
  // 피해 스킬의 대상은 첫 번째 전술(적을 고르는 규칙)을 따른다.
  const firstTactic = actor.tactics.map((id) => idx.tactic(id)).find((t) => !ALLY_RULES.includes(t.target));
  const firstRule: TargetRule = firstTactic?.target ?? 'lowest_hp_enemy';
  const firstClass = firstTactic?.targetClass;
  for (const aid of actor.actives) {
    const sk = idx.skill(aid);
    if (sk.useWhen && !conditionMet(sk.useWhen, actor, own, enemy, round)) continue;
    // 첫 전술의 대상이 지금 없으면(예: 마법사 우선인데 마법사가 없음) 체력이 가장 낮은 적
    const choice =
      tryUse(idx, actor, own, enemy, aid, firstRule, firstClass, true) ?? tryUse(idx, actor, own, enemy, aid, 'lowest_hp_enemy', undefined, true);
    if (choice) return { ...choice, tacticId: null };
  }
  for (const [slot, tid] of actor.tactics.entries()) {
    if (disabledSlots?.has(slot)) continue;
    const t: TacticDef = idx.tactic(tid);
    if (!conditionMet(t.when, actor, own, enemy, round)) continue;
    const skillId = t.skill === '@basic' ? cls.basicSkill : t.skill;
    const choice = tryUse(idx, actor, own, enemy, skillId, t.target, t.targetClass);
    if (choice) return { ...choice, tacticId: tid };
  }
  if (actor.noAttack) return null;
  for (const rule of idx.data.rules.fallbackTargets) {
    const choice = tryUse(idx, actor, own, enemy, cls.basicSkill, rule);
    if (choice) return choice;
  }
  return null;
}
