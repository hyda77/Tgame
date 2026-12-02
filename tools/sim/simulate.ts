// 전투 시뮬레이터 핵심: 화면 없이 같은 전투를 여러 번 돌려 통계를 낸다.
import { Battle } from '../../src/core/battle';
import type { GameData, SquadSetup } from '../../src/core/types';

export interface MercReport {
  id: string;
  name: string;
  side: 'player' | 'enemy';
  /** 1판 평균 */
  avgDamage: number;
  avgTaken: number;
  avgHealed: number;
  /** 1판당 쓰러진 횟수(0~1) */
  downRate: number;
}

export interface SimReport {
  runs: number;
  wins: number;
  losses: number;
  /** 최대 턴 수를 넘겨 패배 처리된 판 수 */
  timeouts: number;
  winRate: number;
  avgTurns: number;
  /** 승리한 판의 평균 턴 / 패배한 판의 평균 턴 */
  avgTurnsWin: number;
  avgTurnsLoss: number;
  avgEngagements: number;
  mercs: MercReport[];
}

export function runSimulation(
  data: GameData,
  stageId: string,
  setups: SquadSetup[],
  runs: number,
  seed = 1,
): SimReport {
  let wins = 0;
  let timeouts = 0;
  let turnsTotal = 0;
  let turnsWin = 0;
  let turnsLoss = 0;
  let engagements = 0;
  const acc = new Map<string, { name: string; side: 'player' | 'enemy'; dmg: number; taken: number; heal: number; downs: number; n: number }>();

  for (let i = 0; i < runs; i++) {
    const b = new Battle(data, stageId, setups, seed + i);
    while (b.state.result === 'ongoing') {
      b.autoPlaySide('player');
      if (b.state.result !== 'ongoing') break;
      b.endPlayerPhase();
      b.autoPlaySide('enemy');
      b.endEnemyPhase();
    }
    const won = b.state.result === 'victory';
    if (won) wins++;
    if (!won && b.state.turn > data.rules.maxTurns) timeouts++;
    turnsTotal += b.state.turn;
    if (won) turnsWin += b.state.turn;
    else turnsLoss += b.state.turn;
    engagements += b.state.history.length;
    for (const sq of b.state.squads) {
      for (const m of sq.members) {
        const st = b.state.stats[m.uid];
        const k = `${m.side}:${m.defId}`;
        const a = acc.get(k) ?? { name: m.name, side: m.side, dmg: 0, taken: 0, heal: 0, downs: 0, n: 0 };
        a.dmg += st.damage;
        a.taken += st.taken;
        a.heal += st.healed;
        a.downs += st.downs;
        a.n += 1; // 같은 용병이 한 판에 여럿이면 각각 센다
        acc.set(k, a);
      }
    }
  }

  const mercs: MercReport[] = [...acc.entries()].map(([k, a]) => ({
    id: k.split(':')[1],
    name: a.name,
    side: a.side,
    avgDamage: a.dmg / a.n,
    avgTaken: a.taken / a.n,
    avgHealed: a.heal / a.n,
    downRate: a.downs / a.n,
  }));

  const losses = runs - wins;
  return {
    runs,
    wins,
    losses,
    timeouts,
    winRate: wins / runs,
    avgTurns: turnsTotal / runs,
    avgTurnsWin: wins ? turnsWin / wins : 0,
    avgTurnsLoss: losses ? turnsLoss / losses : 0,
    avgEngagements: engagements / runs,
    mercs,
  };
}
