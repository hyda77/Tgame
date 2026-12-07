// 전투 시뮬레이터 핵심: 화면 없이 같은 전투를 여러 번 돌려 통계를 낸다.
// (tools/sim 명령줄과 편성 화면의 '예상 승률'이 함께 쓴다.)
import { Battle } from './battle';
import type { GameData, MercRecord, SquadSetup } from './types';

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

export interface ClassReport {
  id: string;
  name: string;
  side: 'player' | 'enemy';
  /** 이 클래스 용병 1명당 1판 평균 */
  avgDamage: number;
  avgTaken: number;
  avgHealed: number;
  downRate: number;
  /** 한 판에 평균 몇 명 나오는지 */
  perBattle: number;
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
  classes: ClassReport[];
}

export function runSimulation(
  data: GameData,
  stageId: string,
  setups: SquadSetup[],
  runs: number,
  seed = 1,
  records?: Record<string, MercRecord>,
  hard = false,
): SimReport {
  let wins = 0;
  let timeouts = 0;
  let turnsTotal = 0;
  let turnsWin = 0;
  let turnsLoss = 0;
  let engagements = 0;
  const clsAcc = new Map<string, { name: string; side: 'player' | 'enemy'; dmg: number; taken: number; heal: number; downs: number; n: number }>();
  const clsName = new Map(data.classes.map((c) => [c.id, c.name]));
  const acc = new Map<string, { name: string; side: 'player' | 'enemy'; dmg: number; taken: number; heal: number; downs: number; n: number }>();

  for (let i = 0; i < runs; i++) {
    const b = new Battle(data, stageId, setups, seed + i, records, hard);
    while (b.state.result === 'ongoing') {
      b.autoPlaySide('player');
      if (b.state.result !== 'ongoing') break;
      b.endPlayerPhase();
      b.autoMoveCaravan(); // 호위: 상단은 스스로 걷는다
      if (b.state.result !== 'ongoing') break;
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
        const ck = `${m.side}:${m.classId}`;
        const c = clsAcc.get(ck) ?? { name: clsName.get(m.classId) ?? m.classId, side: m.side, dmg: 0, taken: 0, heal: 0, downs: 0, n: 0 };
        c.dmg += st.damage;
        c.taken += st.taken;
        c.heal += st.healed;
        c.downs += st.downs;
        c.n += 1;
        clsAcc.set(ck, c);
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

  const classes: ClassReport[] = [...clsAcc.entries()].map(([k, c]) => ({
    id: k.split(':')[1],
    name: c.name,
    side: c.side,
    avgDamage: c.dmg / c.n,
    avgTaken: c.taken / c.n,
    avgHealed: c.heal / c.n,
    downRate: c.downs / c.n,
    perBattle: c.n / runs,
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
    classes,
  };
}
