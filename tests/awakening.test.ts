import { describe, expect, it } from 'vitest';
import { resolveEngagement, type CombatContext } from '../src/core/combat';
import { indexData } from '../src/core/dataIndex';
import { buildSquad } from '../src/core/formation';
import { applyAwakenings, jobsOfClass, promote, uniqueJobOfClass, validateJobs } from '../src/core/jobs';
import { newRecord } from '../src/core/progression';
import { Rng } from '../src/core/rng';
import { gameData } from '../src/data';
import type { GameData } from '../src/core/types';

/** 확률·사전 조건을 바꾼 데이터로 교전을 돌린다 */
function run(opts: { chance: number; min?: number; taken?: Set<string>; seed?: number }) {
  const data: GameData = {
    ...gameData,
    rules: { ...gameData.rules, awakening: { chance: opts.chance } },
    jobs: gameData.jobs.map((j) => (j.id === 'sword_saint' && opts.min !== undefined ? { ...j, awakening: { counter: 'battle_kills' as const, min: opts.min } } : j)),
  };
  const idx = indexData(data);
  const a = buildSquad(idx, 'player', 'a', 'a', { x: 0, y: 0 }, { members: [{ merc: 'rusk', row: 0, col: 1 }] });
  const d = buildSquad(idx, 'enemy', 'd', 'd', { x: 1, y: 0 }, {
    members: [{ merc: 'e_thug', row: 0, col: 0 }, { merc: 'e_thug', row: 0, col: 1 }, { merc: 'e_thug', row: 0, col: 2 }],
  });
  a.members[0].hp = 1;
  const ctx: CombatContext = { idx, terrainAt: () => 'plain', stats: {}, rng: new Rng(opts.seed ?? 1), uniqueTaken: opts.taken };
  const r = resolveEngagement(ctx, a, d);
  return Object.assign(a.members[0], { log: r.log });
}

describe('유니크 직업 데이터', () => {
  it('클래스마다 유니크 직업이 하나씩 있고 데이터 검사를 통과한다', () => {
    expect(validateJobs(gameData)).toEqual([]);
    for (const c of gameData.classes) expect(uniqueJobOfClass(gameData, c.id), c.id).toBeDefined();
    expect(gameData.jobs.filter((j) => j.unique).map((j) => j.name)).toEqual(['검성', '아이기스', '팬텀', '발리스타', '팔랑크스', '아크메이지', '세라핌']);
  });

  it('일반 전직 선택지에는 나오지 않고 직접 전직할 수 없다', () => {
    for (const c of gameData.classes) expect(jobsOfClass(gameData, c.id).some((j) => j.unique)).toBe(false);
    const idx = indexData(gameData);
    const rec = { ...newRecord(idx.merc('rusk')), level: 10 };
    const r = promote(idx, rec, 'sword_saint');
    expect(r.ok).toBe(false);
  });
});

describe('유니크 각성', () => {
  it('사전 조건을 못 채우면 확률이 100%여도 각성하지 않고 쓰러진다', () => {
    const m = run({ chance: 100 }); // 검성: 적 2명 처치가 필요한데 체력 1이라 못 채움
    expect(m.awakenedJob).toBeUndefined();
    expect(m.status).toBe('wounded');
  });

  it('조건을 채우고 확률 판정에 성공하면 체력 1로 생존하고 각성한다', () => {
    const m = run({ chance: 100, min: 0 });
    expect(m.awakenedJob).toBe('sword_saint');
    // 쓰러질 타격을 체력 1로 버텼다 (이후 다른 공격에 다시 쓰러질 수는 있다)
    expect(m.log.some((l) => l.includes('각성!'))).toBe(true);
    expect(m.log.some((l) => l.includes('중상!'))).toBe(m.status === 'wounded');
  });

  it('확률 0이면 각성하지 않는다', () => {
    const m = run({ chance: 0, min: 0 });
    expect(m.awakenedJob).toBeUndefined();
    expect(m.status).toBe('wounded');
  });

  it('같은 유니크를 이미 가진 용병이 있으면 각성하지 않는다 (클래스당 1명)', () => {
    const m = run({ chance: 100, min: 0, taken: new Set(['sword_saint']) });
    expect(m.awakenedJob).toBeUndefined();
  });

  it('같은 시드면 결과가 같다 (재현 가능)', () => {
    const a = run({ chance: 50, min: 0, seed: 7 });
    const b = run({ chance: 50, min: 0, seed: 7 });
    expect(a.awakenedJob).toBe(b.awakenedJob);
    expect(a.status).toBe(b.status);
  });

  it('각성 결과가 성장 기록에 반영된다 (능력 3개를 모두 얻고, 이미 있으면 반영 안 함)', () => {
    const idx = indexData(gameData);
    const rec = { ...newRecord(idx.merc('rusk')), level: 5 };
    const r = applyAwakenings(gameData, { rusk: rec }, [{ defId: 'rusk', name: '러스크', awakenedJob: 'sword_saint' }]);
    expect(r.records.rusk.jobId).toBe('sword_saint');
    expect(r.records.rusk.promotionStage).toBe(2);
    expect(r.awakened[0].jobName).toBe('검성');
    expect(rec.jobId).toBeNull(); // 원본은 그대로
    const again = applyAwakenings(gameData, { rusk: r.records.rusk, kei: { ...rec, defId: 'kei' } }, [{ defId: 'kei', name: '케이', awakenedJob: 'sword_saint' }]);
    expect(again.awakened).toHaveLength(0);
  });
});
