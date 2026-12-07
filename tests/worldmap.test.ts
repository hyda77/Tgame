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

import { ambushRoll } from '../src/core/worldmap';
import { completeTravel, createSession } from '../src/state/session';
import { runSimulation } from '../src/core/simulate';

describe('이동 중 습격', () => {
  it('같은 시드면 같은 결과고, 긴 길일수록 잘 걸린다', () => {
    expect(ambushRoll(d, 3, 7)).toBe(ambushRoll(d, 3, 7));
    const hits = (days: number) => Array.from({ length: 2000 }, (_, i) => ambushRoll(d, days, i)).filter(Boolean).length / 2000;
    expect(hits(1)).toBeGreaterThan(0.1);
    expect(hits(1)).toBeLessThan(0.2);
    expect(hits(3)).toBeGreaterThan(hits(1));
  });
  it('습격 스테이지가 있고 숨겨져 있으며 보수 번호가 1이다', () => {
    const st = d.stages.find((s) => s.id === d.worldmap.ambush.stageId)!;
    expect(st.hidden).toBe(true);
    expect(st.rewardNo).toBe(1);
  });
  it('습격 전투는 자동 지휘로 끝까지 돌아간다', () => {
    const r = runSimulation(d, d.worldmap.ambush.stageId, d.presets.defaultFormation, 5, 1);
    expect(r.runs).toBe(5);
  });
  it('이동을 마치면 날짜·마을이 바뀌고 급여는 0 밑으로 내려가지 않는다', () => {
    const s = createSession(d);
    s.money = 5;
    completeTravel(s, 'oakwatch', 2, 20);
    expect([s.townId, s.day, s.money]).toEqual(['oakwatch', 3, 0]);
  });
});
