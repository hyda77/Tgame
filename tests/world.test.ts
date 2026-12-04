import { describe, expect, it } from 'vitest';
import { gameData } from '../src/data';
import { isWorldSetup, rollWorld, STANCE_BEATS } from '../src/core/world';
import { newSaveData, parseSave, serialize } from '../src/state/gameState';

describe('랜덤 세계 설정', () => {
  it('같은 시드는 같은 세계, 다른 시드는 (거의) 다른 세계', () => {
    expect(rollWorld(gameData.world, 7)).toEqual(rollWorld(gameData.world, 7));
    const names = new Set(Array.from({ length: 20 }, (_, i) => rollWorld(gameData.world, i).kingdoms.map((k) => k.name).join()));
    expect(names.size).toBeGreaterThan(10);
  });
  it('왕국 3개: 이름·수도·인물이 겹치지 않고, 성향이 방진·돌격·포격 하나씩이다', () => {
    for (let s = 0; s < 200; s++) {
      const w = rollWorld(gameData.world, s);
      expect(w.kingdoms).toHaveLength(3);
      expect(new Set(w.kingdoms.map((k) => k.stance)).size).toBe(3);
      expect(new Set(w.kingdoms.map((k) => k.name)).size).toBe(3);
      expect(new Set(w.kingdoms.map((k) => k.capital)).size).toBe(3);
      const people = w.kingdoms.flatMap((k) => [k.lord.name, k.general.name]);
      expect(new Set(people).size).toBe(6);
      expect(isWorldSetup(w)).toBe(true);
    }
  });
  it('칭호는 왕국 성향에 맞는 묶음에서 나온다', () => {
    const w = rollWorld(gameData.world, 3);
    for (const k of w.kingdoms) {
      expect(gameData.world.titles[k.stance]).toContain(k.lord.title);
      expect(gameData.world.titles[k.stance]).toContain(k.general.title);
    }
  });
  it('상성 고리는 방진 → 돌격 → 포격 → 방진', () => {
    expect(STANCE_BEATS).toEqual({ phalanx: 'charge', charge: 'barrage', barrage: 'phalanx' });
  });
  it('저장했다가 불러오면 세계가 그대로이고, 망가진 세계는 버린다', () => {
    const save = newSaveData(gameData);
    expect(save.world).toBeNull();
    save.world = rollWorld(gameData.world, 11);
    const back = parseSave(serialize(save), gameData);
    expect(back.ok && back.save.world).toEqual(save.world);
    const bad = parseSave(JSON.stringify({ ...save, world: { kingdoms: [] } }), gameData);
    expect(bad.ok && bad.save.world).toBeNull();
  });
});
