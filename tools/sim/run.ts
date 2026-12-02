// 사용법: npm run sim -- [--runs 500] [--seed 1] [--stage stage1]
// 화면 없이 기본 편성(src/data/presets.json)으로 같은 전투를 여러 번 돌려 결과를 보여준다.
import { gameData } from '../../src/data';
import { indexData, validateGameData } from '../../src/core/dataIndex';
import { validateFormation } from '../../src/core/formation';
import { runSimulation } from '../../src/core/simulate';

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const runs = Math.max(1, parseInt(arg('runs', '500'), 10));
const seed = parseInt(arg('seed', '1'), 10);
const stageId = arg('stage', 'stage1');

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

const t0 = Date.now();
const r = runSimulation(gameData, stageId, setups, runs, seed);
const ms = Date.now() - t0;

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const pad = (s: string, n: number) => s + ' '.repeat(Math.max(0, n - [...s].reduce((w, c) => w + (c.charCodeAt(0) > 0x2e80 ? 2 : 1), 0)));
const num = (x: number, w = 7) => x.toFixed(1).padStart(w);

console.log(`\n=== 전투 시뮬레이션: ${stageId}, ${runs}판 (시드 ${seed}~${seed + runs - 1}, ${ms}ms) ===`);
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
