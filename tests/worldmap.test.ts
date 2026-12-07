import { describe, expect, it } from 'vitest';
import { gameData } from '../src/data';
import { contractMult, contractsAt, travelCost, travelDays } from '../src/core/worldmap';

const d = gameData;
describe('큰 지도', () => {
  it('최단 일수: 직접 길과 돌아가는 길 중 짧은 쪽', () => {
    expect(travelDays(d, 'grassford', 'grassford')).toBe(0);
    expect(travelDays(d, 'grassford', 'oakwatch')).toBe(2);
    expect(travelDays(d, 'grassford', 'ridgecross')).toBe(3);
    expect(travelDays(d, 'oakwatch', 'ridgecross')).toBe(2);
    expect(travelDays(d, 'grassford', 'nowhere')).toBeNull();
  });
  it('계약: 마을마다 나오고 끝낸 것은 빠진다', () => {
    expect(contractsAt(d, 'oakwatch', new Set()).map((c) => c.id)).toEqual(['hunt-bandit']);
    expect(contractsAt(d, 'oakwatch', new Set(['hunt-bandit']))).toEqual([]);
    expect(contractsAt(d, 'grassford', new Set())).toEqual([]);
  });
  it('보수 배율과 이동 급여', () => {
    const esc = d.worldmap.contracts.find((c) => c.type === 'escort')!;
    expect(contractMult(d, esc)).toBe(1.2);
    expect(travelCost(d, [10, 10], 2)).toBe(20);
  });
  it('계약의 마을과 스테이지가 실제로 있다', () => {
    for (const c of d.worldmap.contracts) {
      expect(d.worldmap.towns.some((t) => t.id === c.town)).toBe(true);
      expect(d.stages.some((s) => s.id === c.stageId)).toBe(true);
    }
  });
});
