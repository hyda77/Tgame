// 사용법: npm run sim -- [--runs 500] [--seed 1] [--stage stage1] [--level 1] [--enemy-level 1] [--scan] [--hard]
// --scan: 아군 레벨 1~최고 레벨을 차례로 돌려 승률 표를 보여주고 권장 레벨(승률 50~70% 구간)을 알려준다.
// --level: 아군 용병 전원의 레벨 (10 이상이면 1차 전직, 25 이상이면 성장 2단계까지 했다고 가정하고
//          클래스의 직업을 순서대로 나눠 줌). --enemy-level: 적 부대 레벨.
// 화면 없이 기본 편성(src/data/presets.json)으로 같은 전투를 여러 번 돌려 결과를 보여준다.
import { gameData } from '../../src/data';
import { indexData, validateGameData } from '../../src/core/dataIndex';
import { validateFormation } from '../../src/core/formation';
import { jobsOfClass } from '../../src/core/jobs';
import { newRecord } from '../../src/core/progression';
import { runSimulation } from '../../src/core/simulate';
import type { MercRecord } from '../../src/core/types';

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const runs = Math.max(1, parseInt(arg('runs', '500'), 10));
const seed = parseInt(arg('seed', '1'), 10);
const stageId = arg('stage', 'stage1');
const level = Math.max(1, parseInt(arg('level', '1'), 10));
const enemyLevel = Math.max(1, parseInt(arg('enemy-level', '1'), 10));
const HARD = process.argv.includes("--hard");

const dataErrors = validateGameData(gameData);
if (dataErrors.length > 0) {
  console.error('데이터 오류:\n' + dataErrors.join('\n'));
  process.exit(1);
}
const idx = indexData(gameData);
const setups = gameData.presets.defaultFormation;
const formErrors = validateFormation(idx, setups);
if (formErrors.length > 0) {
  console.error('기본 편성 오류:\n' + formErrors.join('\n'));
  process.exit(1);
}

// 레벨·전직 가정: 같은 클래스 용병에게 직업을 번갈아 나눠 준다
function makeRecords(level: number): Record<string, MercRecord> {
  const records: Record<string, MercRecord> = {};
  const taken = new Map<string, number>();
  for (const m of gameData.mercenaries) {
    const rec = { ...newRecord(m), level };
    const jobs = jobsOfClass(gameData, m.classId);
    const n = taken.get(m.classId) ?? 0;
    taken.set(m.classId, n + 1);
    if (level >= gameData.progression.promotionLevels[0]) {
      rec.jobId = jobs[n % jobs.length].id;
      rec.promotionStage = level >= gameData.progression.promotionLevels[1] ? 2 : 1;
    }
    records[m.id] = rec;
  }
  return records;
}
const records = makeRecords(level);
const simData = structuredClone(gameData);
// --enemy-level을 주면 모든 적 부대 레벨을 그 값으로, 안 주면 스테이지 데이터의 레벨을 쓴다
if (process.argv.includes('--enemy-level')) for (const st of simData.stages) for (const e of st.enemySquads) e.level = enemyLevel;

if (process.argv.includes('--scan')) {
  const st = simData.stages.find((x) => x.id === stageId)!;
  console.log(`\n=== 레벨 스캔: ${stageId} (${st.name}), 적 레벨 ${[...new Set(st.enemySquads.map((e) => e.level ?? 1))].join('/')} , ${runs}판씩 ===`);
  const rates: number[] = [];
  for (let l = 1; l <= gameData.progression.maxLevel; l++) {
    const rr = runSimulation(simData, stageId, setups, runs, seed, makeRecords(l), HARD);
    rates.push(rr.winRate);
    console.log(`아군 Lv${String(l).padStart(2)} : ${(rr.winRate * 100).toFixed(1).padStart(5)}% ${'#'.repeat(Math.round(rr.winRate * 30))}`);
  }
  const inRange = rates.map((r, i) => [i + 1, r] as const).filter(([, r]) => r >= 0.5 && r <= 0.7).map(([l]) => l);
  console.log(inRange.length ? `\n권장 레벨(승률 50~70%): Lv${inRange.join(', Lv')}` : '\n승률 50~70% 구간이 없습니다 (레벨 사이 승률이 너무 가파름)');
  process.exit(0);
}


const t0 = Date.now();
const r = runSimulation(simData, stageId, setups, runs, seed, records, HARD);
const ms = Date.now() - t0;

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const pad = (s: string, n: number) => s + ' '.repeat(Math.max(0, n - [...s].reduce((w, c) => w + (c.charCodeAt(0) > 0x2e80 ? 2 : 1), 0)));
const num = (x: number, w = 7) => x.toFixed(1).padStart(w);

console.log(`\n=== 전투 시뮬레이션: ${stageId}, ${runs}판 (시드 ${seed}~${seed + runs - 1}, ${ms}ms) · 아군 Lv${level} / 적 Lv${enemyLevel} ===`);
console.log(`아군 승률     : ${pct(r.winRate)} (${r.wins}승 ${r.losses}패, 시간 초과 ${r.timeouts})`);
console.log(`평균 턴 수    : ${r.avgTurns.toFixed(1)} (승리 ${r.avgTurnsWin.toFixed(1)} / 패배 ${r.avgTurnsLoss.toFixed(1)})`);
console.log(`판당 교전 횟수: ${r.avgEngagements.toFixed(1)}`);

for (const side of ['player', 'enemy'] as const) {
  console.log(`\n[${side === 'player' ? '아군' : '적'} 용병별 — 1판 평균]`);
  console.log(`${pad('이름', 12)}${'준 피해'.padStart(9)}${'받은 피해'.padStart(10)}${'치유량'.padStart(8)}${'쓰러짐'.padStart(8)}`);
  const rows = r.mercs.filter((m) => m.side === side).sort((a, b) => b.avgDamage - a.avgDamage);
  for (const m of rows) {
    console.log(`${pad(m.name, 12)}${num(m.avgDamage, 9)}${num(m.avgTaken, 10)}${num(m.avgHealed, 8)}${pct(m.downRate).padStart(8)}`);
  }
}

console.log('\n[클래스별 — 용병 1명당 1판 평균]');
console.log(`${pad('클래스', 10)}${pad('편', 6)}${'판당 인원'.padStart(9)}${'준 피해'.padStart(9)}${'받은 피해'.padStart(10)}${'치유량'.padStart(8)}${'쓰러짐'.padStart(8)}`);
for (const c of [...r.classes].sort((a, b) => a.side.localeCompare(b.side) || b.avgDamage - a.avgDamage)) {
  console.log(`${pad(c.name, 10)}${pad(c.side === 'player' ? '아군' : '적', 6)}${num(c.perBattle, 9)}${num(c.avgDamage, 9)}${num(c.avgTaken, 10)}${num(c.avgHealed, 8)}${pct(c.downRate).padStart(8)}`);
}
console.log('');
