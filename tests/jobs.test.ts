import { describe, expect, it } from 'vitest';
import { abilitiesOf, EFFECT_TYPES, jobsOfClass, promote, validateJobs } from '../src/core/jobs';
import { newRecord } from '../src/core/progression';
import { gameData } from '../src/data';
import { idx } from './helpers';

const rules = gameData.progression;
const at = (defId: string, level: number, extra = {}) => ({ ...newRecord(idx.merc(defId)), level, ...extra });

describe('직업 데이터', () => {
  it('총 19개: 전사·탱커·창병·도적·궁수는 3개, 마법사·치유사는 2개', () => {
    expect(gameData.jobs).toHaveLength(19);
    const count = (c: string) => jobsOfClass(gameData, c).length;
    expect(['warrior', 'tank', 'spearman', 'rogue', 'archer'].map(count)).toEqual([3, 3, 3, 3, 3]);
    expect(['mage', 'healer'].map(count)).toEqual([2, 2]);
  });
  it('데이터 검사를 통과하고, 직업끼리 같은 능력을 쓰지 않는다', () => {
    expect(validateJobs(gameData)).toEqual([]);
  });
  it('모르는 효과 이름이나 겹치는 능력을 검사가 잡아낸다', () => {
    const d = structuredClone(gameData);
    d.passives[0].effects.push({ type: 'typo_effect' });
    d.jobs[1].promotionPassive = d.jobs[0].promotionPassive;
    const errs = validateJobs(d);
    expect(errs.some((e) => e.includes('typo_effect'))).toBe(true);
    expect(errs.some((e) => e.includes('두 직업이 함께'))).toBe(true);
  });
  it('모든 효과 type이 등록된 이름이다', () => {
    for (const e of [...gameData.passives.flatMap((p) => p.effects), ...gameData.skills.flatMap((s) => s.effects ?? [])]) {
      expect(EFFECT_TYPES.has(e.type), e.type).toBe(true);
    }
  });
  it('패시브 38개(전직 19 + 성장 2단계 19), 액티브 스킬 19개', () => {
    expect(gameData.passives.filter((p) => p.stage === 1)).toHaveLength(19);
    expect(gameData.passives.filter((p) => p.stage === 2)).toHaveLength(19);
    expect(gameData.skills.filter((s) => s.stage === 2)).toHaveLength(19);
  });
  it('기본 클래스는 여전히 특수능력이 없다: 클래스 스킬에 전직 스킬이 없다', () => {
    for (const c of gameData.classes) {
      for (const s of c.skills) expect(idx.skill(s).stage, s).toBeUndefined();
    }
  });
  it('중복 조정 결과가 데이터에 반영되어 있다', () => {
    const sk = (id: string) => idx.skill(id);
    expect(sk('arrow_rain').targeting).toBe('enemy_random');
    expect(sk('arrow_rain').targets).toBe(3);
    expect(sk('arcane_storm').targeting).toBe('enemy_all');
    expect(sk('arcane_storm').power).toBe(0.6);
    expect(sk('sweep').targeting).toBe('enemy_front');
    expect(sk('bash').effects?.some((e) => e.type === 'slow_target')).toBe(true);
    expect(sk('snipe').effects?.some((e) => e.type === 'ignore_eva')).toBe(true);
    expect(idx.job('swordsman').stage2Passive).toBe('restraint'); // 반격 자세 대신 견제
    expect(idx.job('marksman').promotionPassive).toBe('steady_aim');
    expect(idx.job('mechanic').promotionPassive).toBe('iron_tip');
    expect(idx.job('pikeman').attackRule).toEqual({ type: 'column_pierce', mult: 0.85 });
    expect(idx.job('shield_priest').noAttack).toBe(true);
    const blood = idx.passive("blood_talent").effects[0] as unknown as { when: { ratio: number } };
    expect(blood.when.ratio).toBe(0.7);
  });
});

describe('전직 규칙', () => {
  it('전직 레벨 전에는 전직할 수 없다', () => {
    expect(promote(idx, at('hale', rules.promotionLevels[0] - 1), 'pikeman').ok).toBe(false);
  });
  it('전직 레벨에 같은 클래스의 직업을 골라 전직하고 패시브 1개를 얻는다', () => {
    const r = promote(idx, at('hale', rules.promotionLevels[0]), 'pikeman'); // 헤일 = 창병
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.record).toMatchObject({ jobId: 'pikeman', promotionStage: 1 });
      const a = abilitiesOf(idx, r.record);
      expect(a.passives.map((p) => p.id)).toEqual(['phalanx']);
      expect(a.actives).toEqual([]);
    }
  });
  it('다른 계열의 직업으로는 전직할 수 없고, 직업을 안 고르면 거부된다', () => {
    const rec = at('hale', rules.promotionLevels[0]);
    expect(promote(idx, rec, 'berserker').ok).toBe(false);
    expect(promote(idx, rec).ok).toBe(false);
  });
  it('이미 전직한 뒤에는 다시 고를 수 없다 (되돌릴 수 없음)', () => {
    const first = promote(idx, at('hale', rules.promotionLevels[0]), 'pikeman');
    expect(first.ok && promote(idx, first.record, 'impaler').ok).toBe(false);
  });
  it('성장 2단계(25레벨)는 고르는 것 없이 특수 패시브와 액티브 스킬을 얻는다', () => {
    const first = promote(idx, at('hale', rules.promotionLevels[0]), 'pikeman');
    if (!first.ok) throw new Error('전직 실패');
    const lv25 = { ...first.record, level: rules.promotionLevels[1] };
    const second = promote(idx, lv25);
    expect(second.ok).toBe(true);
    if (second.ok) {
      expect(second.record.promotionStage).toBe(2);
      const a = abilitiesOf(idx, second.record);
      expect(a.passives.map((p) => p.id)).toEqual(['phalanx', 'spear_first']);
      expect(a.actives.map((s) => s.id)).toEqual(['spear_guard']);
    }
    expect(promote(idx, lv25, 'impaler').ok).toBe(false); // 직업을 바꿀 수 없다
  });
  it('원본 기록은 바뀌지 않는다', () => {
    const rec = at('hale', rules.promotionLevels[0]);
    promote(idx, rec, 'pikeman');
    expect(rec.jobId).toBeNull();
    expect(rec.promotionStage).toBe(0);
  });
  it('전직 전에는 전직 능력이 없다', () => {
    expect(abilitiesOf(idx, at('hale', 5))).toEqual({ passives: [], actives: [] });
  });
});

describe('효과 구현 표시', () => {
  it('구현된 효과만 가진 패시브는 준비됨, 아직 규칙이 없는 효과는 준비 중', async () => {
    const { passiveReady, skillReady } = await import('../src/core/jobs');
    expect(passiveReady(idx.passive('sharp_blade'))).toBe(true);
    expect(passiveReady(idx.passive('corrode'))).toBe(true);
    expect(passiveReady(idx.passive('flurry'))).toBe(true);
    expect(passiveReady(idx.passive('iron_wall'))).toBe(false); // 대신 맞기 미구현
    expect(passiveReady(idx.passive('restraint'))).toBe(false); // 첫 공격 대상 디버프 미구현
    expect(passiveReady(idx.passive('stalwart'))).toBe(false); // 쓰러지는 타격 버팀 미구현
    expect(skillReady(idx.skill('smash'))).toBe(true);
    expect(skillReady(idx.skill('sweep'))).toBe(true);
    expect(skillReady(idx.skill('riposte'))).toBe(false); // 회피 반격 미구현
  });
});
