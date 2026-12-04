import { describe, expect, it } from 'vitest';
import { gameData } from '../src/data';
import { cleanHeroName, isHeroSetup } from '../src/core/hero';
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
