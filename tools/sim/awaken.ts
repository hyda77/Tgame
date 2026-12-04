// 사용법: npx tsx tools/sim/awaken.ts [--runs 300] [--stage stage2] [--levels 5,10,25]
// 클래스 7종이 모두 나오는 편성으로 전투를 돌려, 클래스마다 유니크 각성 기회가 얼마나 생기는지 센다.
// 기회율 = 확률 100%로 돌렸을 때 그 클래스가 각성한 판의 비율. 실제 각성률 ≈ 기회율 × 각성 확률(rules.json awakening.chance).
import { gameData } from '../../src/data';
import { Battle } from '../../src/core/battle';
import { jobsOfClass } from '../../src/core/jobs';
import { newRecord } from '../../src/core/progression';
import type { GameData, MercRecord, SquadSetup } from '../../src/core/types';

const arg = (n: string, f: string): string => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : f;
};
const runs = parseInt(arg('runs', '300'), 10);
const stageId = arg('stage', 'stage2');
// --levels 10:6,25:15 처럼 '아군레벨:적레벨'로 주면 적 레벨을 따로 정한다 (숫자만 주면 같은 레벨)
const levels = arg('levels', '5,10,25').split(',').map((x) => { const [a, b] = x.split(':').map((v) => parseInt(v, 10)); return { me: a, foe: b ?? a }; });

// --squads 4: 아군·적 4부대, --rounds 3: 교전 3라운드로 돌린다 (데이터는 건드리지 않고 시뮬레이션에서만 바꿈)
// --nocond: 사전 조건을 없애고 '쓰러질 위기를 맞은 판'의 비율만 본다 (조건이 문제인지, 쓰러짐 자체가 드문지 구분용)
const nocond = process.argv.includes('--nocond');
const squads = parseInt(arg('squads', '3'), 10);
const rounds = parseInt(arg('rounds', '2'), 10);

// 7클래스가 모두 나오는 편성 (코스트 상한은 보지 않는다)
const setups3: SquadSetup[] = [
  { members: [{ merc: 'borg', row: 0, col: 1 }, { merc: 'leon', row: 1, col: 0 }, { merc: 'sera', row: 1, col: 2 }] },
  { members: [{ merc: 'rusk', row: 0, col: 1 }, { merc: 'kei', row: 1, col: 0 }, { merc: 'pip', row: 1, col: 1 }, { merc: 'nox', row: 1, col: 2 }] },
  { members: [{ merc: 'hale', row: 0, col: 1 }, { merc: 'elda', row: 1, col: 1 }] },
];
const setups4: SquadSetup[] = [
  { members: [{ merc: 'borg', row: 0, col: 1 }, { merc: 'leon', row: 1, col: 0 }, { merc: 'sera', row: 1, col: 2 }] },
  { members: [{ merc: 'rusk', row: 0, col: 1 }, { merc: 'kei', row: 1, col: 0 }, { merc: 'pip', row: 1, col: 1 }, { merc: 'nox', row: 1, col: 2 }] },
  { members: [{ merc: 'tam', row: 0, col: 1 }, { merc: 'hale', row: 1, col: 0 }, { merc: 'oli', row: 1, col: 2 }] },
  { members: [{ merc: 'vega', row: 0, col: 1 }, { merc: 'fin', row: 1, col: 0 }, { merc: 'mira', row: 1, col: 1 }, { merc: 'elda', row: 1, col: 2 }] },
];
const setups = squads >= 4 ? setups4 : setups3;
const classOf = new Map(gameData.mercenaries.map((m) => [m.id, m.classId]));
const className = new Map(gameData.classes.map((c) => [c.id, c.name]));

function recordsAt(level: number): Record<string, MercRecord> {
  const out: Record<string, MercRecord> = {};
  const n = new Map<string, number>();
  for (const m of gameData.mercenaries) {
    const rec = { ...newRecord(m), level };
    const jobs = jobsOfClass(gameData, m.classId);
    const k = n.get(m.classId) ?? 0;
    n.set(m.classId, k + 1);
    if (level >= gameData.progression.promotionLevels[0]) {
      rec.jobId = jobs[k % jobs.length].id;
      rec.promotionStage = level >= gameData.progression.promotionLevels[1] ? 2 : 1;
    }
    out[m.id] = rec;
  }
  return out;
}

function measure(level: number, foeLevel: number, chance: number) {
  const data: GameData = structuredClone(gameData);
  data.rules.awakening = { chance };
  if (nocond) data.jobs = data.jobs.map((j) => (j.unique ? { ...j, awakening: { counter: 'battle_kills' as const, min: 0 } } : j));
  data.rules.engagement.rounds = rounds;
  if (squads >= 4) {
    data.rules.squad.maxSquads = 4;
    const st = data.stages.find((x) => x.id === stageId)!;
    st.playerStarts = [...st.playerStarts, { x: 4, y: 8 }];
    st.enemySquads = [...st.enemySquads, { ...structuredClone(st.enemySquads[0]), id: 'e4', name: '증원', pos: { x: 4, y: 0 } }];
  }
  for (const st of data.stages) for (const e of st.enemySquads) e.level = foeLevel;
  const hit = new Map<string, number>();
  const metBattles = new Map<string, number>();
  let wins = 0;
  for (let i = 0; i < runs; i++) {
    const b = new Battle(data, stageId, setups, 1000 + i, recordsAt(level));
    while (b.state.result === 'ongoing') {
      b.autoPlaySide('player');
      if (b.state.result !== 'ongoing') break;
      b.endPlayerPhase();
      b.autoPlaySide('enemy');
      b.endEnemyPhase();
    }
    if (b.state.result === 'victory') wins++;
    const seen = new Set<string>();
    for (const sq of b.state.squads) for (const m of sq.members) if (m.awakenedJob && m.side === 'player') seen.add(m.classId);
    for (const c of seen) hit.set(c, (hit.get(c) ?? 0) + 1);
    // 사전 조건만 채운 판 (쓰러질 위기 여부와 무관)
    const metNow = new Set<string>();
    for (const sq of b.state.squads) {
      for (const m of sq.members) {
        if (m.side !== 'player') continue;
        const uj = gameData.jobs.find((j) => j.unique && j.classId === m.classId);
        const pr = b.awakenProgress[m.uid];
        if (uj?.awakening && pr && (pr[uj.awakening.counter] ?? 0) >= uj.awakening.min) metNow.add(m.classId);
      }
    }
    for (const c of metNow) metBattles.set(c, (metBattles.get(c) ?? 0) + 1);
  }
  return { hit, metBattles, winRate: wins / runs };
}

const realChance = gameData.rules.awakening?.chance ?? 0;
console.log(`스테이지 ${stageId}, 아군·적 ${squads}부대, 교전 ${rounds}라운드, 판 수 ${runs}, 실제 각성 확률 ${realChance}%`);
console.log('조건 달성 = 한 판에서 사전 행동을 한 번이라도 채운 비율. 각성 기회율 = 채운 뒤 쓰러질 위기까지 맞은 비율(확률 100% 기준).');
for (const lv of levels) {
  const { hit, metBattles, winRate } = measure(lv.me, lv.foe, 100);
  const real = measure(lv.me, lv.foe, realChance);
  console.log(`\n[레벨 ${lv.me} / 적 레벨 ${lv.foe}] 승률 ${(winRate * 100).toFixed(0)}%`);
  for (const c of gameData.classes) {
    const opp = (hit.get(c.id) ?? 0) / runs;
    const met = (metBattles.get(c.id) ?? 0) / runs;
    const unique = gameData.jobs.find((j) => j.unique && j.classId === c.id)!;
    console.log(`  ${className.get(c.id)!.padEnd(4)} → ${unique.name.padEnd(5)} 조건 달성 ${(met * 100).toFixed(0).padStart(3)}%  각성 기회율 ${(opp * 100).toFixed(1).padStart(5)}%  실제 기대 ${(opp * realChance).toFixed(2)}%/판  실측(${realChance}%) ${(((real.hit.get(c.id) ?? 0) / runs) * 100).toFixed(1)}%/판`);
  }
}
void classOf;
