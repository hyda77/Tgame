// 전직: 직업 선택과 능력 부여 (06-progression.md, 12-jobs.md). 화면을 모른다.
// 전직(레벨 10): 같은 클래스의 직업 중 하나를 고르고 패시브 1개를 얻는다. 되돌릴 수 없다.
// 성장 2단계(레벨 25): 고르는 것 없이 그 직업의 특수 패시브 1개와 액티브 스킬 1개를 얻는다.
import type { DataIndex } from './dataIndex';
import { pendingPromotion } from './progression';
import type { GameData, JobDef, MercRecord, PassiveDef, SkillDef } from './types';

/** 패시브·스킬 효과 type으로 쓸 수 있는 이름들. 새 효과 규칙을 만들면 여기에 추가한다. */
export const EFFECT_TYPES = new Set([
  // 능력치와 조건
  'stat', 'enemy_stat', 'target_eva',
  // 공격 방식
  'pierce', 'damage_mult', 'extra_attack', 'crit_bonus', 'ignore_eva', 'column_splash', 'recoil', 'slow_target',
  // 어그로와 생존
  'redirect', 'taunt', 'survive_lethal', 'first_hit_reduction', 'reflect', 'counter_on_dodge', 'damage_taken_mult',
  // 누적·방해
  'stack_on_attack', 'disable_tactic', 'push_back_order', 'ally_stat',
  // 치유
  'heal_mult', 'heal_spread',
  // 유니크 직업용 (아직 구현 전이면 IMPLEMENTED_EFFECTS에 없어 '효과 준비 중'으로 표시)
  'stack_on_kill', 'chain_on_kill', 'shield', 'untargetable', 'volley', 'mass_revive', 'target_lowest_ratio',
]);

/**
 * 전투에서 실제로 동작하는 효과 type. 여기에 없는 효과를 가진 능력은 화면에 '효과 준비 중'으로 표시한다.
 * 새 규칙 묶음을 구현할 때마다 여기에 추가한다.
 */
export const IMPLEMENTED_EFFECTS = new Set([
  'stat', 'enemy_stat', 'pierce', 'damage_mult', 'target_eva', 'extra_attack',
  // 액티브 스킬 묶음
  'crit_bonus', 'ignore_eva', 'column_splash', 'recoil', 'slow_target', 'push_back_order', 'ally_stat', 'damage_taken_mult',
  // 어그로 묶음
  'redirect', 'taunt',
  // 생존·반응·누적·방해·치유 묶음
  'survive_lethal', 'first_hit_reduction', 'reflect', 'counter_on_dodge', 'stack_on_attack', 'disable_tactic', 'heal_mult', 'heal_spread',
  // 유니크 직업 묶음
  'stack_on_kill', 'chain_on_kill', 'shield', 'untargetable', 'mass_revive', 'volley', 'target_lowest_ratio',
]);

/** 이 패시브의 효과가 모두 전투에 구현되어 있는가 */
export function passiveReady(p: PassiveDef): boolean {
  return p.effects.every((e) => IMPLEMENTED_EFFECTS.has(e.type));
}

/** 이 액티브 스킬의 효과가 모두 전투에 구현되어 있는가 */
export function skillReady(s: SkillDef): boolean {
  return (s.effects ?? []).every((e) => IMPLEMENTED_EFFECTS.has(e.type));
}

/** 한 클래스에서 고를 수 있는 직업들 (유니크 직업은 선택지에 없다) */
export function jobsOfClass(data: GameData, classId: string): JobDef[] {
  return data.jobs.filter((j) => j.classId === classId && !j.unique);
}

/** 한 클래스의 유니크 직업 (없으면 undefined) */
export function uniqueJobOfClass(data: GameData, classId: string): JobDef | undefined {
  return data.jobs.find((j) => j.classId === classId && j.unique);
}

export interface Awakened {
  defId: string;
  name: string;
  jobId: string;
  jobName: string;
}

/**
 * 전투에서 유니크로 각성한 용병을 성장 기록에 반영한다 (원본은 바꾸지 않는다).
 * 각성하면 직업의 능력 3개를 모두 얻는다(promotionStage 2). 이미 같은 유니크가 있으면 반영하지 않는다.
 */
export function applyAwakenings(
  data: GameData,
  records: Record<string, MercRecord>,
  members: { defId: string; name: string; awakenedJob?: string }[],
): { records: Record<string, MercRecord>; awakened: Awakened[] } {
  const next = { ...records };
  const awakened: Awakened[] = [];
  for (const m of members) {
    if (!m.awakenedJob || !next[m.defId]) continue;
    const job = data.jobs.find((j) => j.id === m.awakenedJob);
    if (!job?.unique) continue;
    if (Object.values(next).some((r) => r.jobId === job.id)) continue;
    next[m.defId] = { ...next[m.defId], promotionStage: 2, jobId: job.id };
    awakened.push({ defId: m.defId, name: m.name, jobId: job.id, jobName: job.name });
  }
  return { records: next, awakened };
}

export function jobOf(idx: DataIndex, rec: MercRecord): JobDef | null {
  return rec.jobId ? idx.job(rec.jobId) : null;
}

export type PromoteResult = { ok: true; record: MercRecord } | { ok: false; reason: string };

/**
 * 전직한다 (원본은 바꾸지 않는다).
 * 1차 전직(promotionStage 0)은 jobId가 필요하고 같은 클래스의 직업이어야 한다.
 * 성장 2단계(promotionStage 1)는 고르는 것이 없고 이미 정한 직업의 능력을 얻는다.
 */
export function promote(idx: DataIndex, rec: MercRecord, jobId?: string): PromoteResult {
  const rules = idx.data.progression;
  const stage = pendingPromotion(rules, rec);
  if (stage === null) return { ok: false, reason: '아직 전직할 수 없습니다' };
  if (stage === 0) {
    if (rec.jobId) return { ok: false, reason: '이미 전직했습니다 (되돌릴 수 없습니다)' };
    if (!jobId) return { ok: false, reason: '전직할 직업을 골라야 합니다' };
    const job = idx.job(jobId);
    const def = idx.merc(rec.defId);
    if (job.unique) return { ok: false, reason: '유니크 직업은 전투 중 각성으로만 얻습니다' };
    if (job.classId !== def.classId) return { ok: false, reason: '다른 계열의 직업으로는 전직할 수 없습니다' };
    return { ok: true, record: { ...rec, promotionStage: 1, jobId } };
  }
  if (!rec.jobId) return { ok: false, reason: '먼저 1차 전직을 해야 합니다' };
  if (jobId && jobId !== rec.jobId) return { ok: false, reason: '성장 2단계는 직업을 바꿀 수 없습니다' };
  return { ok: true, record: { ...rec, promotionStage: 2 } };
}

/** 이 용병이 지금 가진 전직 능력: 패시브들과 액티브 스킬들 */
export function abilitiesOf(idx: DataIndex, rec: MercRecord): { passives: PassiveDef[]; actives: SkillDef[] } {
  const job = jobOf(idx, rec);
  const passives: PassiveDef[] = [];
  const actives: SkillDef[] = [];
  // 레전더리 무기: 현재 단계의 패시브 한 개 (단계가 오르면 그 단계 것으로 바뀐다)
  const lg = rec.weapon ? idx.data.legendaries.find((l) => l.id === rec.weapon!.id) : undefined;
  if (lg && rec.weapon) {
    const pid = lg.stagePassives[Math.min(lg.stagePassives.length, Math.max(1, rec.weapon.stage)) - 1];
    if (pid) passives.push(idx.passive(pid));
  }
  if (!job) return { passives, actives };
  if (rec.promotionStage >= 1) passives.push(idx.passive(job.promotionPassive));
  if (rec.promotionStage >= 2) {
    passives.push(idx.passive(job.stage2Passive));
    actives.push(idx.skill(job.stage2Active));
  }
  return { passives, actives };
}

/** 직업 데이터가 서로 맞는지 검사한다. 문제 목록(빈 배열이면 통과). */
export function validateJobs(data: GameData): string[] {
  const errors: string[] = [];
  const passives = new Map(data.passives.map((p) => [p.id, p]));
  const skills = new Map(data.skills.map((s) => [s.id, s]));
  const classIds = new Set(data.classes.map((c) => c.id));
  if (new Set(data.jobs.map((j) => j.id)).size !== data.jobs.length) errors.push('직업 id가 겹칩니다');
  if (passives.size !== data.passives.length) errors.push('패시브 id가 겹칩니다');
  for (const p of data.passives) {
    for (const e of p.effects) if (!EFFECT_TYPES.has(e.type)) errors.push(`패시브 ${p.id}: 모르는 효과 ${e.type}`);
  }
  for (const s of data.skills) {
    for (const e of s.effects ?? []) if (!EFFECT_TYPES.has(e.type)) errors.push(`스킬 ${s.id}: 모르는 효과 ${e.type}`);
  }
  for (const j of data.jobs) {
    if (!classIds.has(j.classId)) errors.push(`직업 ${j.id}: 클래스 ${j.classId} 없음`);
    const p1 = passives.get(j.promotionPassive);
    const p2 = passives.get(j.stage2Passive);
    const act = skills.get(j.stage2Active);
    if (!p1 || p1.stage !== 1) errors.push(`직업 ${j.id}: 전직 패시브 ${j.promotionPassive}가 없거나 1단계가 아님`);
    if (!p2 || p2.stage !== 2) errors.push(`직업 ${j.id}: 특수 패시브 ${j.stage2Passive}가 없거나 2단계가 아님`);
    if (!act || act.stage !== 2) errors.push(`직업 ${j.id}: 액티브 ${j.stage2Active}가 없거나 2단계가 아님`);
    if (!j.name || !j.description) errors.push(`직업 ${j.id}: 이름/설명이 비어 있음`);
    if (j.unique && !j.awakening) errors.push(`유니크 직업 ${j.id}: 각성 조건(awakening)이 없음`);
    if (!j.unique && j.awakening) errors.push(`직업 ${j.id}: 유니크가 아닌데 각성 조건이 있음`);
  }
  for (const c of data.classes) {
    const n = data.jobs.filter((j) => j.classId === c.id && !j.unique).length;
    if (n < 2 || n > 3) errors.push(`클래스 ${c.id}: 직업이 ${n}개 (2~3개여야 함)`);
    const u = data.jobs.filter((j) => j.classId === c.id && j.unique).length;
    if (u > 1) errors.push(`클래스 ${c.id}: 유니크 직업이 ${u}개 (1개까지)`);
  }
  // 직업마다 능력이 겹치지 않아야 한다 (같은 패시브·스킬을 두 직업이 쓰면 안 됨)
  const used = new Set<string>();
  for (const j of data.jobs) {
    for (const id of [j.promotionPassive, j.stage2Passive, j.stage2Active]) {
      if (used.has(id)) errors.push(`능력 ${id}를 두 직업이 함께 씀`);
      used.add(id);
    }
  }
  return errors;
}
