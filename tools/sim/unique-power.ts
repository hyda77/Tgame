// 사용법: npx tsx tools/sim/unique-power.ts [--runs 300] [--level 25]
// 유니크 직업이 일반 직업보다 얼마나 강한지 본다.
// 같은 클래스 용병 1명(+ 보조 2명)의 부대를 '일반 직업'과 '유니크 직업'으로 각각 짜서, 같은 레벨 적 부대(3·4·5명)와 싸운다.
// 승률 차이가 클수록 유니크가 강하다. (적이 3명 → 5명으로 늘 때 승률이 얼마나 버티는지로 '부대 몇 개 분량'을 가늠)
import { gameData } from '../../src/data';
import { indexData } from '../../src/core/dataIndex';
import { buildSquad } from '../../src/core/formation';
import { jobsOfClass } from '../../src/core/jobs';
import { resolveEngagement, type CombatContext } from '../../src/core/combat';
import { Rng } from '../../src/core/rng';
import type { FormationMember } from '../../src/core/types';

const arg = (n: string, f: string): string => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : f;
};
const runs = parseInt(arg('runs', '300'), 10);
const level = parseInt(arg('level', '25'), 10);
const idx = indexData(gameData);

const enemyRoster = ['rusk', 'kei', 'sera', 'borg', 'vega'];
const fm = (merc: string, i: number, job?: string): FormationMember => ({
  merc,
  row: i === 0 ? 0 : 1,
  col: i,
  ...(job ? { job, jobStage: 2 as const } : {}),
});

function fight(mercId: string, jobId: string, foes: number, seed: number): { dealt: number; lost: number } {
  const fillers = ['borg', 'sera', 'tam'].filter((x) => x !== mercId).slice(0, 2);
  const mine = buildSquad(idx, 'player', 'a', 'a', { x: 0, y: 0 }, { members: [fm(mercId, 0, jobId), fm(fillers[0], 1), fm(fillers[1], 2)] }, { level });
  const foe = buildSquad(idx, 'enemy', 'e', 'e', { x: 0, y: 1 }, { members: enemyRoster.slice(0, foes).map((m, i) => fm(m, i)) }, { level });
  const ctx: CombatContext = { idx, terrainAt: () => 'plain', stats: {}, rng: new Rng(seed) };
  for (let e = 0; e < 4; e++) {
    resolveEngagement(ctx, mine, foe);
    if (!mine.members.some((m) => m.status === 'ok') || !foe.members.some((m) => m.status === 'ok')) break;
  }
  const total = (sq: typeof mine, f: (m: (typeof mine.members)[number]) => number): number => sq.members.reduce((a, m) => a + f(m), 0);
  const foeMax = total(foe, (m) => m.maxHp);
  const myMax = total(mine, (m) => m.maxHp);
  return { dealt: 1 - total(foe, (m) => m.hp) / foeMax, lost: 1 - total(mine, (m) => m.hp) / myMax };
}

console.log(`레벨 ${level}, 판 수 ${runs}. 우리 부대 = 해당 클래스 1명 + 보조 2명, 적 = 같은 레벨 3~5명. 숫자는 '적 체력을 깎은 비율 / 우리 체력을 잃은 비율' (교전 4번 뒤). 앞 숫자가 크고 뒤 숫자가 작을수록 강하다.`);
console.log('클래스      직업          vs3명        vs4명        vs5명');
for (const c of gameData.classes) {
  const merc = gameData.mercenaries.find((m) => m.classId === c.id && !m.isHero) ?? gameData.mercenaries.find((m) => m.classId === c.id)!;
  const normals = jobsOfClass(gameData, c.id);
  const unique = gameData.jobs.find((j) => j.unique && j.classId === c.id)!;
  for (const job of [...normals, unique]) {
    const cells = [3, 4, 5].map((foes) => {
      let d = 0;
      let l = 0;
      for (let i = 0; i < runs; i++) {
        const r = fight(merc.id, job.id, foes, 500 + i);
        d += r.dealt;
        l += r.lost;
      }
      return `${((d / runs) * 100).toFixed(0).padStart(3)}% / ${((l / runs) * 100).toFixed(0).padStart(3)}%`;
    });
    console.log(`${c.name.padEnd(5)} ${(job.unique ? '★' : ' ') + job.name.padEnd(8)} ${cells.join('   ')}`);
  }
}
