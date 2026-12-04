import { describe, expect, it } from 'vitest';
import { gameData } from '../src/data';
import { cleanHeroName, isHeroSetup, withHero } from '../src/core/hero';
import { indexData } from '../src/core/dataIndex';
import { newSaveData, parseSave, serialize } from '../src/state/gameState';

const pools = gameData.hero;
const good = { origin: 'fallen_knight', reason: 'honor', style: 'commander', name: '아린', female: true };

describe('주인공 시작 설문', () => {
  it('선택지는 출신 4·이유 3·성향 4개이고 id가 겹치지 않는다', () => {
    expect(pools.origins).toHaveLength(4);
    expect(pools.reasons).toHaveLength(3);
    expect(pools.styles).toHaveLength(4);
    for (const list of [pools.origins, pools.reasons, pools.styles]) expect(new Set(list.map((c) => c.id)).size).toBe(list.length);
  });
  it('이름은 다듬고, 비면 성별에 맞는 기본 이름을 쓴다', () => {
    expect(cleanHeroName(pools, '  아  린  ', true)).toBe('아 린');
    expect(cleanHeroName(pools, '가나다라마바사아자차', false)).toHaveLength(pools.maxNameLength);
    expect(cleanHeroName(pools, '   ', true)).toBe(pools.defaultNames.female);
    expect(cleanHeroName(pools, '', false)).toBe(pools.defaultNames.male);
  });
  it('저장했다가 불러오면 그대로이고, 모르는 선택지는 버린다', () => {
    const s = newSaveData(gameData);
    expect(s.hero).toBeNull();
    s.hero = good;
    const back = parseSave(serialize(s), gameData);
    expect(back.ok && back.save.hero).toEqual(good);
    expect(isHeroSetup({ ...good, origin: 'nope' }, pools)).toBe(false);
    expect(isHeroSetup({ ...good, name: '' }, pools)).toBe(false);
    const bad = parseSave(JSON.stringify({ ...s, hero: { ...good, style: 'zzz' } }), gameData);
    expect(bad.ok && bad.save.hero).toBeNull();
  });
});

describe('주인공 선택 효과 반영', () => {
  const base = { origin: 'fallen_knight', reason: 'honor', style: 'diplomat', name: '아린', female: true };
  const leon = (d: typeof gameData) => d.mercenaries.find((m) => m.isHero)!;
  it('설문 전에는 데이터가 그대로이고, 원본은 바뀌지 않는다', () => {
    expect(withHero(gameData, null)).toBe(gameData);
    const before = JSON.stringify(leon(gameData));
    withHero(gameData, { ...base, style: 'commander' });
    expect(JSON.stringify(leon(gameData))).toBe(before);
  });
  it('이름이 바뀌고, 지휘형은 지휘력 +1', () => {
    const d = withHero(gameData, { ...base, style: 'commander' });
    expect(leon(d).name).toBe('아린');
    expect(leon(d).command).toBe((leon(gameData).command ?? 0) + 1);
  });
  it('전투형은 공격·체력, 병사 출신은 방어, 학자는 마법 방어가 오른다', () => {
    const f = leon(withHero(gameData, { ...base, style: 'fighter' }));
    expect(f.stats.atk).toBeGreaterThan(leon(gameData).stats.atk);
    expect(f.stats.maxHp).toBeGreaterThan(leon(gameData).stats.maxHp);
    expect(leon(withHero(gameData, { ...base, origin: 'war_survivor' })).stats.def).toBeGreaterThan(leon(gameData).stats.def);
    expect(leon(withHero(gameData, { ...base, origin: 'ruin_scholar' })).stats.mdef).toBeGreaterThan(leon(gameData).stats.mdef);
  });
  it('병사 출신은 시작 용병이 1명 늘고, 다른 출신은 그대로', () => {
    const n = gameData.mercenaries.length;
    const d = withHero(gameData, { ...base, origin: 'war_survivor' });
    expect(d.mercenaries).toHaveLength(n + 1);
    expect(d.mercenaries.find((m) => m.id === 'war_veteran')?.name).toBe('병사');
    expect(withHero(gameData, base).mercenaries).toHaveLength(n);
  });
  it('효과가 반영된 데이터로도 데이터 검사를 통과한다', () => {
    expect(() => indexData(withHero(gameData, { ...base, origin: 'war_survivor', style: 'commander' }))).not.toThrow();
  });
});
