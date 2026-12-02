// 교전 예측: 실제 교전을 복사본으로 여러 번 미리 돌려 보고 결과 확률을 낸다.
// 진짜 전투의 난수와 상태는 건드리지 않는다. (규칙 코드)
import { matchupMult, resolveEngagement } from './combat';
import type { DataIndex } from './dataIndex';
import { Rng } from './rng';
import type { Pos, SquadState } from './types';

export interface EngagementPrediction {
  runs: number;
  /** 공격하는 쪽이 이길 확률 / 방어하는 쪽이 이길 확률 / 결판이 안 날 확률 (합 1) */
  attackerWin: number;
  defenderWin: number;
  draw: number;
  /** 평균 중상자 수 */
  attackerDowns: number;
  defenderDowns: number;
  /** 교전 뒤 남는 체력 비율 평균 (0~1, 중상자는 0으로 계산) */
  attackerHpLeft: number;
  defenderHpLeft: number;
  /** 상성 평균 배율: 공격 쪽이 방어 쪽을 칠 때 / 반대 */
  attackerMatchup: number;
  defenderMatchup: number;
}

export type MatchupLabel = 'good' | 'even' | 'bad';

export function matchupLabel(mult: number): MatchupLabel {
  return mult > 1.03 ? 'good' : mult < 0.97 ? 'bad' : 'even';
}

const alive = (s: SquadState) => s.members.filter((m) => m.status === 'ok');
const hpSum = (s: SquadState) => s.members.reduce((n, m) => n + (m.status === 'ok' ? m.hp : 0), 0);
const maxSum = (s: SquadState) => s.members.reduce((n, m) => n + m.maxHp, 0);

/** a 부대 용병들이 b 부대 용병들을 칠 때의 평균 상성 배율 */
export function squadMatchup(idx: DataIndex, a: SquadState, b: SquadState): number {
  const as = alive(a);
  const bs = alive(b);
  if (as.length === 0 || bs.length === 0) return 1;
  let sum = 0;
  for (const x of as) for (const y of bs) sum += matchupMult(idx, x.classId, y.classId);
  return sum / (as.length * bs.length);
}

export function predictEngagement(
  idx: DataIndex,
  terrainAt: (p: Pos) => string,
  attacker: SquadState,
  defender: SquadState,
  runs = 60,
  seed = 12345,
): EngagementPrediction {
  let aWin = 0;
  let dWin = 0;
  let aDowns = 0;
  let dDowns = 0;
  let aHp = 0;
  let dHp = 0;
  for (let i = 0; i < runs; i++) {
    const a = structuredClone(attacker);
    const d = structuredClone(defender);
    const r = resolveEngagement({ idx, terrainAt, stats: {}, rng: new Rng(seed + i * 7919) }, a, d);
    const end = r.events.at(-1)!;
    if (end.type === 'end') {
      if (end.winnerSquad === a.id) aWin++;
      else if (end.winnerSquad === d.id) dWin++;
    }
    aDowns += a.members.filter((m) => m.status === 'wounded').length - attacker.members.filter((m) => m.status === 'wounded').length;
    dDowns += d.members.filter((m) => m.status === 'wounded').length - defender.members.filter((m) => m.status === 'wounded').length;
    aHp += hpSum(a) / maxSum(a);
    dHp += hpSum(d) / maxSum(d);
  }
  return {
    runs,
    attackerWin: aWin / runs,
    defenderWin: dWin / runs,
    draw: (runs - aWin - dWin) / runs,
    attackerDowns: aDowns / runs,
    defenderDowns: dDowns / runs,
    attackerHpLeft: aHp / runs,
    defenderHpLeft: dHp / runs,
    attackerMatchup: squadMatchup(idx, attacker, defender),
    defenderMatchup: squadMatchup(idx, defender, attacker),
  };
}
