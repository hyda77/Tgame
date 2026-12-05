import { describe, expect, it } from 'vitest';
import { gameData } from '../src/data';
import { Battle } from '../src/core/battle';
import { battleXpAwards } from '../src/core/rewards';
import { rollLegendaryDrop } from '../src/core/legendary';

const lv = (hard: boolean) => {
  const b = new Battle(gameData, 'stage2', gameData.presets.defaultFormation, 1, undefined, hard);
  return b.squadsOf('enemy')[0].members[0].level;
};

describe('어려운 판', () => {
  it('적 레벨이 규칙값만큼 오른다', () => {
    expect(lv(true) - lv(false)).toBe(gameData.rules.hard!.enemyLevelAdd);
  });
  it('적 능력치가 배율만큼 오른다', () => {
    const hp = (hard: boolean) => new Battle(gameData, 'stage2', gameData.presets.defaultFormation, 1, undefined, hard).squadsOf('enemy')[0].members[0].maxHp;
    expect(hp(true)).toBe(Math.round(hp(false) * gameData.rules.hard!.enemyStatMult!));
  });
  it('경험치가 배율만큼 늘고, 드롭 확률도 늘어난다', () => {
    const b = new Battle(gameData, 'stage2', gameData.presets.defaultFormation, 1);
    const n = battleXpAwards(gameData, b.state)[0].xp;
    const h = battleXpAwards(gameData, b.state, true)[0].xp;
    expect(h).toBe(Math.round(n * gameData.rules.hard!.xpMult));
    const boss = [{ boss: true }];
    const roll = (m: number) => { let c = 0; for (let i = 0; i < 2000; i++) { let k = i * 0.0005; if (rollLegendaryDrop(gameData, { next: () => ((k = (k + 0.6180339) % 1)) }, boss, new Set(), m)) c++; } return c; };
    expect(roll(2)).toBeGreaterThan(roll(1));
  });
});
