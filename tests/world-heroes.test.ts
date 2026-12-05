import { describe, expect, it } from 'vitest';
import { gameData } from '../src/data';
import { Battle } from '../src/core/battle';
import { rollWorld } from '../src/core/world';
import { HERO_BOSS_ID, HERO_FACTION_ID, withWorldHeroes } from '../src/core/worldHeroes';
import { indexData } from '../src/core/dataIndex';

describe('랜덤 영웅 전투 등장', () => {
  it('세계가 없으면 자리표시 영웅이 선다', () => {
    expect(withWorldHeroes(gameData, null)).toBe(gameData);
    const b = new Battle(gameData, 'stage7', gameData.presets.defaultFormation, 1);
    expect(b.squadsOf('enemy')[0].members[0].commander).toBe(true);
  });
  it('팩션 영웅은 지휘관급, 낭인·마물 영웅은 보스급으로 만든 이름·특성으로 선다', () => {
    for (let s = 1; s <= 30; s++) {
      const w = rollWorld(gameData.world, s);
      const d = withWorldHeroes(gameData, w);
      indexData(d); // 데이터 연결이 깨지지 않는다
      const f = new Battle(d, 'stage7', d.presets.defaultFormation, 1).squadsOf('enemy')[0].members[0];
      expect(f.name).toBe(`${w.heroes![0].title} ${w.heroes![0].name}`);
      expect(f.commander).toBe(true);
      expect(f.passives).toContain(w.heroes![0].trait);
      const b = new Battle(d, 'stage3', d.presets.defaultFormation, 1).squadsOf('enemy')[0].members.find((m) => m.defId === HERO_BOSS_ID)!;
      expect(b.boss).toBe(true);
      expect(b.passives).toContain(w.heroes![1].trait);
    }
    expect(HERO_FACTION_ID).toBe('hero_faction');
  });
});
