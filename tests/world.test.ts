import { describe, expect, it } from 'vitest';
import { gameData } from '../src/data';
import { heroLine, isWorldSetup, rollWorld, STANCE_BEATS } from '../src/core/world';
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

describe('랜덤 영웅', () => {
  it('같은 시드는 같은 영웅, 팩션 영웅 1명 + 마물 또는 낭인 영웅 1명', () => {
    const a = rollWorld(gameData.world, 5).heroes!;
    expect(a).toEqual(rollWorld(gameData.world, 5).heroes);
    expect(a).toHaveLength(2);
    expect(a[0].kind).toBe('faction');
    expect(['monster', 'ronin']).toContain(a[1].kind);
  });
  it('재료가 실제 데이터에 있고, 이름이 겹치지 않으며, 시드가 달라지면 다양하다', () => {
    const kinds = new Set<string>();
    for (let s = 1; s <= 40; s++) {
      const w = rollWorld(gameData.world, s);
      const names = [...w.kingdoms.flatMap((k) => [k.lord.name, k.general.name]), ...w.heroes!.map((h) => h.name)];
      expect(new Set(names).size).toBe(names.length);
      for (const h of w.heroes!) {
        expect(gameData.passives.some((p) => p.id === h.trait)).toBe(true);
        if (h.classId) expect(gameData.classes.some((c) => c.id === h.classId)).toBe(true);
        if (h.monsterId) expect(gameData.monsters.some((m) => m.id === h.monsterId)).toBe(true);
      }
      kinds.add(w.heroes![1].kind);
      expect(isWorldSetup(w)).toBe(true);
    }
    expect(kinds.size).toBe(2);
  });
  it('옛 저장(영웅 없음)도 읽힌다', () => {
    const { heroes, ...old } = rollWorld(gameData.world, 3);
    expect(heroes).toBeDefined();
    expect(isWorldSetup(old)).toBe(true);
  });
});

describe('영웅 한 줄 표시', () => {
  it('이름·소속·직업·특성이 들어간다', () => {
    const w = rollWorld(gameData.world, 4);
    const line = heroLine(gameData, w, w.heroes![0]);
    expect(line).toContain(w.heroes![0].name);
    expect(line).toContain('팩션 영웅');
    expect(line).toContain(w.kingdoms[w.heroes![0].kingdom!].name);
    expect(line).toContain('특성');
  });
});
