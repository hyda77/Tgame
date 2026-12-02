import { describe, expect, it } from 'vitest';
import { gameData } from '../src/data';
import { runSimulation } from '../tools/sim/simulate';

describe('전투 시뮬레이터', () => {
  it('화면 없이 여러 판을 돌려 통계를 낸다', () => {
    const r = runSimulation(gameData, 'stage1', gameData.presets.defaultFormation, 20, 1);
    expect(r.runs).toBe(20);
    expect(r.wins + r.losses).toBe(20);
    expect(r.avgTurns).toBeGreaterThan(1);
    expect(r.mercs.length).toBeGreaterThan(0);
    // 같은 조건이면 같은 결과
    const r2 = runSimulation(gameData, 'stage1', gameData.presets.defaultFormation, 20, 1);
    expect(r2.winRate).toBe(r.winRate);
  });
});
