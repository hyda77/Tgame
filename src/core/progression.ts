// 레벨과 경험치 규칙 (06-progression.md). 화면을 모른다.
// 성장하는 능력치는 체력·공격·방어·마법 방어뿐이고, 속도·이동력·치명타·회피는 고정이다.
import type { DataIndex } from './dataIndex';
import type { MercenaryDef, MercRecord, ProgressionRules, Stats, StatGrowth } from './types';

/** 용병의 시작 성장 기록 (시작 레벨은 데이터의 level, 없으면 1) */
export function newRecord(def: MercenaryDef): MercRecord {
  return { defId: def.id, level: def.level ?? 1, xp: 0, promotionStage: 0, jobId: null };
}

/** 전직 보정 전 필요량: 제곱형으로 늘어난다 (초반 빠르고 후반 느림) */
export function baseNeed(rules: ProgressionRules, level: number): number {
  return rules.xp.base + rules.xp.step * (level - 1) + rules.xp.quad * (level - 1) ** 2;
}

/** 막별 레벨 상한 (1막부터). 범위를 벗어난 막은 가까운 막으로 본다. */
export function levelCapOfAct(rules: ProgressionRules, act: number): number {
  const caps = rules.actLevelCaps;
  return caps[Math.min(caps.length, Math.max(1, Math.floor(act))) - 1];
}

/**
 * 이 레벨에서 다음 레벨로 가는 데 필요한 경험치.
 * 필요량은 레벨마다 일정하게 늘어나고(후반일수록 느리게 큼), 전직 레벨 직전에는 조금 더 오래 걸린다.
 * 최고 레벨이면 Infinity.
 */
export function xpToNext(rules: ProgressionRules, level: number): number {
  if (level >= rules.maxLevel) return Infinity;
  let need = baseNeed(rules, level);
  if (rules.promotionLevels.includes(level + 1)) need *= rules.xp.beforePromotionMult;
  return Math.round(need);
}

/** 레벨에 따른 능력치. 체력·공격·방어·마법 방어만 자라며, 용병마다 잠재력 배율이 있다. */
export function statsAtLevel(idx: DataIndex, def: MercenaryDef, level: number): Stats {
  const growth = idx.cls(def.classId).growth;
  const up = (key: keyof StatGrowth): number =>
    Math.round(def.stats[key] + growth[key] * (def.potential?.[key] ?? 1) * (level - 1));
  return {
    ...def.stats,
    maxHp: up('maxHp'),
    atk: up('atk'),
    def: up('def'),
    mdef: up('mdef'),
  };
}

/** 전직 선택을 기다리는 단계(0=1차, 1=성장 2단계). 없으면 null. */
export function pendingPromotion(rules: ProgressionRules, rec: MercRecord): number | null {
  const need = rules.promotionLevels[rec.promotionStage];
  return need !== undefined && rec.level >= need ? rec.promotionStage : null;
}

export interface XpResult {
  record: MercRecord;
  /** 새로 오른 레벨들 (예: 3 → 5면 [4, 5]) */
  levelsGained: number[];
}

/**
 * 경험치를 더하고 레벨업을 처리한다 (원본은 바꾸지 않는다).
 * TODO(기획 미정): 전직 레벨에 닿아도 전직을 고르기 전까지 레벨은 계속 오른다. 막을지는 정해지지 않았다.
 */
export function awardXp(rules: ProgressionRules, rec: MercRecord, amount: number, levelCap: number = rules.maxLevel): XpResult {
  const cap = Math.min(levelCap, rules.maxLevel);
  const next = { ...rec };
  const gained: number[] = [];
  next.xp += Math.max(0, Math.round(amount));
  while (next.level < cap && next.xp >= xpToNext(rules, next.level)) {
    next.xp -= xpToNext(rules, next.level);
    next.level++;
    gained.push(next.level);
  }
  if (next.level >= cap) next.xp = 0; // 상한에 닿으면 더 쌓지 않는다 (막을 넘겨야 풀린다)
  return { record: next, levelsGained: gained };
}

/**
 * 한 용병이 한 전투에서 얻는 경험치.
 * 참여만 해도 기본량을 받고, 적 레벨이 높을수록 늘고 낮을수록 준다.
 * 파티 최고 레벨보다 낮은 용병은 따라잡기 보정을 받는다.
 */
export function calcXp(rules: ProgressionRules, mercLevel: number, enemyLevel: number, partyMaxLevel: number): number {
  const a = rules.award;
  const enemyFactor = Math.min(a.maxFactor, Math.max(a.minFactor, 1 + a.enemyLevelStep * (enemyLevel - mercLevel)));
  const catchUp = 1 + Math.min(a.maxCatchUp, a.catchUpStep * Math.max(0, partyMaxLevel - mercLevel));
  return Math.round(a.participation * enemyFactor * catchUp);
}
