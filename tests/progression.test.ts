import { describe, expect, it } from 'vitest';
import { Battle } from '../src/core/battle';
import { buildSquad } from '../src/core/formation';
import { awardXp, baseNeed, levelCapOfAct, calcXp, newRecord, pendingPromotion, statsAtLevel, xpToNext } from '../src/core/progression';
import { gameData } from '../src/data';
import { idx } from './helpers';

const rules = gameData.progression;
const def = (id: string) => idx.merc(id);

describe('경험치 곡선', () => {
  it('필요량이 제곱형으로 늘어난다 (증가폭 자체가 커진다, 전직 직전은 예외)', () => {
    const steps: number[] = [];
    // 필요량이 정수로 반올림되므로 1 정도의 오차는 허용하고, 전직 직전(18→19)은 건너뛴다
    for (let l = 1; l < 40; l++) if (![17, 18, 19].includes(l)) steps.push(xpToNext(rules, l + 1) - xpToNext(rules, l));
    for (let i = 1; i < steps.length; i++) expect(steps[i]).toBeGreaterThanOrEqual(steps[i - 1] - 1);
    expect(steps[steps.length - 1]).toBeGreaterThan(steps[0]);
  });
  it('5막 구조: 최고 레벨 99, 막별 상한 20씩(19/39/59/79/99)', () => {
    expect(rules.maxLevel).toBe(99);
    expect(rules.actLevelCaps).toEqual([19, 39, 59, 79, 99]);
    expect(levelCapOfAct(rules, 3)).toBe(59);
    expect(levelCapOfAct(rules, 9)).toBe(99);
  });
  it('막 상한에 닿으면 경험치를 더 쌓지 않는다', () => {
    const rec = { ...newRecord(def('leon')), level: 9 };
    const r = awardXp(rules, rec, 100000, 10);
    expect(r.record.level).toBe(10);
    expect(r.record.xp).toBe(0);
  });
  it('전직 레벨 직전(9→10, 24→25)은 조금 더 오래 걸린다', () => {
    for (const promo of rules.promotionLevels) {
      const before = promo - 1;
      const plain = baseNeed(rules, before);
      expect(xpToNext(rules, before)).toBeGreaterThan(plain);
      expect(xpToNext(rules, before)).toBe(Math.round(plain * rules.xp.beforePromotionMult));
    }
  });
  it('최고 레벨에서는 더 오르지 않는다', () => {
    expect(xpToNext(rules, rules.maxLevel)).toBe(Infinity);
    const rec = { ...newRecord(def('leon')), level: rules.maxLevel };
    const r = awardXp(rules, rec, 99999);
    expect(r.record.level).toBe(rules.maxLevel);
    expect(r.levelsGained).toEqual([]);
  });
});

describe('레벨업', () => {
  it('경험치를 한 번에 많이 받으면 여러 레벨이 오르고 남은 경험치가 이월된다', () => {
    const rec = newRecord(def('leon'));
    const need1 = xpToNext(rules, 1);
    const need2 = xpToNext(rules, 2);
    const r = awardXp(rules, rec, need1 + need2 + 5);
    expect(r.levelsGained).toEqual([2, 3]);
    expect(r.record.level).toBe(3);
    expect(r.record.xp).toBe(5);
    expect(rec.level).toBe(1); // 원본은 그대로
  });
  it('전직 레벨에 닿으면 전직 선택 대기 상태가 된다', () => {
    const rec = { ...newRecord(def('leon')), level: rules.promotionLevels[0] };
    expect(pendingPromotion(rules, rec)).toBe(0);
    expect(pendingPromotion(rules, { ...rec, promotionStage: 1 })).toBeNull(); // 2단계(25) 전
    expect(pendingPromotion(rules, { ...rec, level: rules.promotionLevels[1], promotionStage: 1 })).toBe(1);
    expect(pendingPromotion(rules, { ...newRecord(def('leon')) })).toBeNull();
  });
});

describe('능력치 성장', () => {
  it('1레벨은 데이터의 기본 능력치와 같다', () => {
    expect(statsAtLevel(idx, def('leon'), 1)).toEqual(def('leon').stats);
  });
  it('체력·공격·방어·마법 방어만 자라고 속도·이동력·치명타·회피는 고정', () => {
    const base = def('hale').stats;
    const lv = statsAtLevel(idx, def('hale'), 20);
    expect(lv.maxHp).toBeGreaterThan(base.maxHp);
    expect(lv.atk).toBeGreaterThan(base.atk);
    expect(lv.def).toBeGreaterThan(base.def);
    expect(lv.mdef).toBeGreaterThan(base.mdef);
    expect([lv.spd, lv.move, lv.crit, lv.eva]).toEqual([base.spd, base.move, base.crit, base.eva]);
  });
  it('클래스 성향대로 자란다: 탱커는 체력·방어, 마법사는 공격·마법 방어', () => {
    const g = (c: string) => idx.cls(c).growth;
    expect(g('tank').maxHp).toBeGreaterThan(g('mage').maxHp);
    expect(g('tank').def).toBeGreaterThan(g('mage').def);
    expect(g('mage').atk).toBeGreaterThan(g('tank').atk);
    expect(g('mage').mdef).toBeGreaterThan(g('tank').mdef);
  });
  it('잠재력 배율이 성장량에 곱해진다', () => {
    const plain = { ...def('hale'), potential: undefined };
    const high = { ...def('hale'), potential: { atk: 1.5 } };
    const a = statsAtLevel(idx, plain, 11).atk - plain.stats.atk;
    const b = statsAtLevel(idx, high, 11).atk - high.stats.atk;
    expect(b).toBeGreaterThan(a);
  });
});

describe('전투 경험치', () => {
  it('참여만 해도 기본량을 받는다 (같은 레벨 적)', () => {
    expect(calcXp(rules, 5, 5, 5)).toBe(rules.award.participation);
  });
  it('적 레벨이 높을수록 많이, 낮을수록 적게 받는다', () => {
    expect(calcXp(rules, 5, 10, 5)).toBeGreaterThan(calcXp(rules, 5, 5, 5));
    expect(calcXp(rules, 5, 2, 5)).toBeLessThan(calcXp(rules, 5, 5, 5));
    expect(calcXp(rules, 20, 1, 20)).toBeGreaterThan(0); // 아주 쉬워도 0은 아니다
  });
  it('파티 최고 레벨보다 낮은 용병은 따라잡기 보정을 받는다', () => {
    expect(calcXp(rules, 3, 5, 10)).toBeGreaterThan(calcXp(rules, 3, 5, 3));
    expect(calcXp(rules, 1, 5, 99)).toBeLessThanOrEqual(Math.round(rules.award.participation * rules.award.maxFactor * (1 + rules.award.maxCatchUp)));
  });
});

describe('전투에 레벨 반영', () => {
  const setups = gameData.presets.defaultFormation;
  it('성장 기록이 없으면 지금과 같은 능력치(1레벨)', () => {
    const b = new Battle(gameData, 'stage1', setups, 1);
    expect(b.squad('p1').members.every((m) => m.level === 1)).toBe(true);
    const leon = b.squad('p1').members.find((m) => m.defId === 'leon')!;
    expect(leon.maxHp).toBe(def('leon').stats.maxHp);
  });
  it('성장 기록의 레벨이 아군 능력치에 반영된다', () => {
    const rec = { leon: { ...newRecord(def('leon')), level: 10 } };
    const b = new Battle(gameData, 'stage1', setups, 1, rec);
    const leon = b.squad('p1').members.find((m) => m.defId === 'leon')!;
    expect(leon.level).toBe(10);
    expect(leon.maxHp).toBeGreaterThan(def('leon').stats.maxHp);
    expect(leon.hp).toBe(leon.maxHp);
  });
  it('적 부대 레벨이 적 능력치에 반영된다', () => {
    const d = structuredClone(gameData);
    d.stages[0].enemySquads[0].level = 12;
    const b = new Battle(d, 'stage1', setups, 1);
    const boss = b.squad('e1').members.find((m) => m.defId === 'e_boss')!;
    expect(boss.level).toBe(12);
    expect(boss.maxHp).toBeGreaterThan(def('e_boss').stats.maxHp);
  });
  it('buildSquad: 기록 > 지정 레벨 > 용병 시작 레벨 > 1 순서', () => {
    const one = { members: [{ merc: 'e_thug', row: 0, col: 0 }] };
    expect(buildSquad(idx, 'enemy', 'x', 'x', { x: 0, y: 0 }, one).members[0].level).toBe(1);
    expect(buildSquad(idx, 'enemy', 'x', 'x', { x: 0, y: 0 }, one, { level: 7 }).members[0].level).toBe(7);
  });
});
