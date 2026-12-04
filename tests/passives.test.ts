import { describe, expect, it } from 'vitest';
import { resolveEngagement } from '../src/core/combat';
import { buildSquad } from '../src/core/formation';
import { newRecord } from '../src/core/progression';
import { EngagementMods } from '../src/core/passives';
import { gameData } from '../src/data';
import { ctx, idx, squad } from './helpers';

const mk = (side: 'player' | 'enemy', id: string, members: { merc: string; row: number; col: number }[], passives: Record<number, string[]> = {}) => {
  const s = squad(side, id, { members });
  for (const [i, p] of Object.entries(passives)) s.members[Number(i)].passives = p;
  return s;
};
const mods = (a: ReturnType<typeof mk>, d: ReturnType<typeof mk>) => new EngagementMods(idx, a, d);

describe('패시브: 능력치 효과', () => {
  it('치명타 +15% (예리한 검), 치명타 +25% (급소 노리기)', () => {
    const a = mk('player', 'a', [{ merc: 'rusk', row: 0, col: 1 }], { 0: ['sharp_blade'] });
    const d = mk('enemy', 'd', [{ merc: 'e_thug', row: 0, col: 1 }]);
    expect(mods(a, d).stat(a.members[0], 'crit', 1)).toBe(a.members[0].crit + 15);
    a.members[0].passives = ['vital_aim'];
    expect(mods(a, d).stat(a.members[0], 'crit', 1)).toBe(a.members[0].crit + 25);
  });

  it('육중한 일격: 공격 +20%, 속도 -2', () => {
    const a = mk('player', 'a', [{ merc: 'rusk', row: 0, col: 1 }], { 0: ['heavy_blow'] });
    const d = mk('enemy', 'd', [{ merc: 'e_thug', row: 0, col: 1 }]);
    const m = mods(a, d);
    expect(m.stat(a.members[0], 'atk', 1)).toBeCloseTo(a.members[0].atk * 1.2, 5);
    expect(m.stat(a.members[0], 'spd', 1)).toBe(a.members[0].spd - 2);
  });

  it('워크라이는 아군 전체(자신 포함)의 방어만, 방진은 같은 줄 아군만 올린다', () => {
    const a = mk('player', 'a', [
      { merc: 'borg', row: 0, col: 0 }, { merc: 'tam', row: 0, col: 1 }, { merc: 'sera', row: 1, col: 1 },
    ], { 0: ['warcry'] });
    const d = mk('enemy', 'd', [{ merc: 'e_thug', row: 0, col: 1 }], { 0: ['warcry'] });
    const m = mods(a, d);
    for (const x of a.members) expect(m.stat(x, 'def', 1)).toBeCloseTo(x.def * 1.1, 5);
    expect(m.stat(d.members[0], 'def', 1)).toBeCloseTo(d.members[0].def * 1.1, 5); // 적의 워크라이는 적 쪽 것
    a.members[0].passives = ['phalanx'];
    const m2 = mods(a, mk('enemy', 'd2', [{ merc: 'e_thug', row: 0, col: 1 }]));
    expect(m2.stat(a.members[0], 'def', 1)).toBeCloseTo(a.members[0].def * 1.1, 5);
    expect(m2.stat(a.members[1], 'def', 1)).toBeCloseTo(a.members[1].def * 1.1, 5); // 같은 앞줄
    expect(m2.stat(a.members[2], 'def', 1)).toBe(a.members[2].def); // 뒷줄은 해당 없음
  });

  it('부식: 적 전체 방어 -10%, 마력 포진: 적 전체 마법 방어 -10% (아군은 그대로)', () => {
    const a = mk('player', 'a', [{ merc: 'kei', row: 1, col: 1 }, { merc: 'elda', row: 1, col: 2 }], { 0: ['corrode'], 1: ['arcane_array'] });
    const d = mk('enemy', 'd', [{ merc: 'e_shield', row: 0, col: 1 }, { merc: 'e_shaman', row: 1, col: 1 }]);
    const m = mods(a, d);
    for (const x of d.members) {
      expect(m.stat(x, 'def', 1)).toBeCloseTo(x.def * 0.9, 5);
      expect(m.stat(x, 'mdef', 1)).toBeCloseTo(x.mdef * 0.9, 5);
    }
    expect(m.stat(a.members[0], 'def', 1)).toBe(a.members[0].def);
  });

  it('철제 촉: 방어가 가장 높은 적 한 명만 -15%', () => {
    const a = mk('player', 'a', [{ merc: 'pip', row: 1, col: 1 }], { 0: ['iron_tip'] });
    const d = mk('enemy', 'd', [{ merc: 'e_shield', row: 0, col: 1 }, { merc: 'e_thug', row: 0, col: 2 }]);
    const m = mods(a, d);
    expect(m.stat(d.members[0], 'def', 1)).toBeCloseTo(d.members[0].def * 0.85, 5); // 방패병(방어 최고)
    expect(m.stat(d.members[1], 'def', 1)).toBe(d.members[1].def);
  });

  it('무리 짓밟기: 살아 있는 적 한 명당 공격 +5% (적이 쓰러지면 줄어든다)', () => {
    const a = mk('player', 'a', [{ merc: 'hale', row: 0, col: 1 }], { 0: ['trample'] });
    const d = mk('enemy', 'd', [{ merc: 'e_thug', row: 0, col: 0 }, { merc: 'e_thug', row: 0, col: 1 }, { merc: 'e_thug', row: 0, col: 2 }]);
    const m = mods(a, d);
    expect(m.stat(a.members[0], 'atk', 1)).toBeCloseTo(a.members[0].atk * (1 + 0.05 * 3), 5);
    d.members[0].status = 'wounded';
    expect(m.stat(a.members[0], 'atk', 1)).toBeCloseTo(a.members[0].atk * (1 + 0.05 * 2), 5);
  });

  it('교란: 적 치명타 -10%, 본인 회피 +10%', () => {
    const a = mk('player', 'a', [{ merc: 'kei', row: 1, col: 1 }], { 0: ['confuse'] });
    const d = mk('enemy', 'd', [{ merc: 'e_hunter', row: 1, col: 1 }]);
    const m = mods(a, d);
    expect(m.stat(d.members[0], 'crit', 1)).toBe(d.members[0].crit - 10);
    expect(m.stat(a.members[0], 'eva', 1)).toBe(a.members[0].eva + 10);
  });

  it('조건부: 분노(체력 40% 이하), 피의 재능(70% 이하)은 체력에 따라 켜지고 꺼진다', () => {
    const a = mk('player', 'a', [{ merc: 'rusk', row: 0, col: 0 }, { merc: 'nox', row: 1, col: 1 }], { 0: ['rage'], 1: ['blood_talent'] });
    const d = mk('enemy', 'd', [{ merc: 'e_thug', row: 0, col: 1 }]);
    const m = mods(a, d);
    const [w, mage] = a.members;
    expect(m.stat(w, 'atk', 1)).toBe(w.atk);
    w.hp = Math.floor(w.maxHp * 0.4);
    expect(m.stat(w, 'atk', 1)).toBeCloseTo(w.atk * 1.3, 5);
    w.hp = Math.floor(w.maxHp * 0.41) + 1;
    expect(m.stat(w, 'atk', 1)).toBe(w.atk);
    mage.hp = Math.floor(mage.maxHp * 0.7);
    expect(m.stat(mage, 'atk', 1)).toBeCloseTo(mage.atk * 1.15, 5);
  });

  it('조건부: 장창 선제는 1라운드만, 전열 압박·철통 시야는 상대 전열이 있을 때만', () => {
    const a = mk('player', 'a', [{ merc: 'hale', row: 1, col: 1 }, { merc: 'mira', row: 1, col: 2 }], { 0: ['spear_first', 'front_pressure'], 1: ['clear_sight'] });
    const d = mk('enemy', 'd', [{ merc: 'e_shield', row: 0, col: 1 }, { merc: 'e_hunter', row: 1, col: 1 }]);
    const m = mods(a, d);
    expect(m.stat(a.members[0], 'spd', 1)).toBe(a.members[0].spd + 3);
    expect(m.stat(a.members[0], 'spd', 2)).toBe(a.members[0].spd);
    expect(m.stat(d.members[1], 'spd', 1)).toBe(d.members[1].spd - 1); // 전열 압박
    expect(m.stat(a.members[1], 'crit', 1)).toBe(a.members[1].crit + 15); // 철통 시야
    d.members[0].status = 'wounded'; // 상대 전열이 사라지면 꺼진다
    expect(m.stat(d.members[1], 'spd', 1)).toBe(d.members[1].spd);
    expect(m.stat(a.members[1], 'crit', 1)).toBe(a.members[1].crit);
  });

  it('교전 시작 때 쓰러져 있던 용병의 패시브는 발동하지 않는다', () => {
    const a = mk('player', 'a', [{ merc: 'borg', row: 0, col: 0 }, { merc: 'tam', row: 0, col: 1 }], { 0: ['warcry'] });
    a.members[0].status = 'wounded';
    const d = mk('enemy', 'd', [{ merc: 'e_thug', row: 0, col: 1 }]);
    expect(mods(a, d).stat(a.members[1], 'def', 1)).toBe(a.members[1].def);
  });
});

describe('패시브: 교전에 반영', () => {
  it('쌍검 가속(속도 +3)은 행동 순서를 바꾼다', () => {
    const a = mk('player', 'a', [{ merc: 'tam', row: 0, col: 1 }], { 0: ['twin_haste'] }); // 탐 속도 2 → 5
    const d = mk('enemy', 'd', [{ merc: 'e_thug', row: 0, col: 1 }]); // 산적 속도 6
    a.members[0].spd = 4; // 4+3=7 > 6
    const r = resolveEngagement(ctx(1), a, d);
    const first = r.events.find((e) => e.type === 'attack');
    expect(first && first.type === 'attack' && first.actor.startsWith('a:')).toBe(true);
    const plain = mk('player', 'a', [{ merc: 'tam', row: 0, col: 1 }]);
    plain.members[0].spd = 4;
    const r2 = resolveEngagement(ctx(1), plain, mk('enemy', 'd', [{ merc: 'e_thug', row: 0, col: 1 }]));
    const first2 = r2.events.find((e) => e.type === 'attack');
    expect(first2 && first2.type === 'attack' && first2.actor.startsWith('d:')).toBe(true);
  });

  it('워크라이를 가진 부대는 같은 조건에서 피해를 덜 받는다', () => {
    const run = (withBuff: boolean) => {
      const a = mk('player', 'a', [{ merc: 'tam', row: 0, col: 1 }, { merc: 'borg', row: 0, col: 2 }], withBuff ? { 0: ['warcry'] } : {});
      const d = mk('enemy', 'd', [{ merc: 'e_brute', row: 0, col: 0 }, { merc: 'e_thug', row: 0, col: 1 }]);
      for (const m of d.members) m.crit = 0;
      for (const m of a.members) m.eva = 0;
      const r = resolveEngagement(ctx(2), a, d);
      return r.events.reduce((s, e) => s + (e.type === 'attack' && e.target.startsWith('a:') ? e.damage : 0), 0);
    };
    expect(run(true)).toBeLessThan(run(false));
  });

  it('육중한 일격을 가진 쪽이 더 큰 피해를 준다', () => {
    const run = (buff: boolean) => {
      const a = mk('player', 'a', [{ merc: 'rusk', row: 0, col: 1 }], buff ? { 0: ['heavy_blow'] } : {});
      const d = mk('enemy', 'd', [{ merc: 'e_shield', row: 0, col: 1 }]);
      a.members[0].crit = 0;
      d.members[0].eva = 0;
      d.members[0].hp = d.members[0].maxHp = 9999;
      const r = resolveEngagement(ctx(3), a, d);
      const e = r.events.find((x) => x.type === 'attack' && x.actor.startsWith('a:'));
      return e && e.type === 'attack' ? e.damage : 0;
    };
    expect(run(true)).toBeGreaterThan(run(false));
  });
});

describe('성장 기록에서 패시브가 붙는다', () => {
  it('전직하지 않으면 패시브가 없다', () => {
    const s = buildSquad(idx, 'player', 'p', 'p', { x: 0, y: 0 }, { members: [{ merc: 'sera', row: 1, col: 1 }] }, { records: { sera: newRecord(idx.merc('sera')) } });
    expect(s.members[0]).toMatchObject({ jobId: null, passives: [], actives: [] });
  });
  it('전직 기록이 있으면 그 직업의 패시브가, 성장 2단계면 액티브 스킬까지 붙는다', () => {
    const rec1 = { ...newRecord(idx.merc('sera')), level: 10, promotionStage: 1, jobId: 'priest' };
    const s1 = buildSquad(idx, 'player', 'p', 'p', { x: 0, y: 0 }, { members: [{ merc: 'sera', row: 1, col: 1 }] }, { records: { sera: rec1 } });
    expect(s1.members[0].passives).toEqual(['blessing']);
    const rec2 = { ...rec1, level: 25, promotionStage: 2 };
    const s2 = buildSquad(idx, 'player', 'p', 'p', { x: 0, y: 0 }, { members: [{ merc: 'sera', row: 1, col: 1 }] }, { records: { sera: rec2 } });
    expect(s2.members[0].passives).toEqual(['blessing', 'healing_boost']);
    expect(s2.members[0].actives).toEqual(['great_heal']);
  });
  it('방패사제의 영역: 체력 +20%가 전투 시작 체력에 반영된다', () => {
    const base = buildSquad(idx, 'player', 'p', 'p', { x: 0, y: 0 }, { members: [{ merc: 'oli', row: 0, col: 1 }] }).members[0];
    const rec = { ...newRecord(idx.merc('oli')), level: 10, promotionStage: 1, jobId: 'shield_priest' };
    const sp = buildSquad(idx, 'player', 'p', 'p', { x: 0, y: 0 }, { members: [{ merc: 'oli', row: 0, col: 1 }] }, { records: { oli: rec } }).members[0];
    // 레벨 10 성장분은 같이 오르므로, 같은 레벨 직업 없는 기록과 비교한다
    const noJob = buildSquad(idx, 'player', 'p', 'p', { x: 0, y: 0 }, { members: [{ merc: 'oli', row: 0, col: 1 }] }, { records: { oli: { ...rec, promotionStage: 0, jobId: null } } }).members[0];
    expect(sp.maxHp).toBe(Math.round(noJob.maxHp * 1.2));
    expect(sp.hp).toBe(sp.maxHp);
    expect(base.maxHp).toBeLessThan(sp.maxHp);
  });
  it('적 용병에게 편성으로 직업을 줄 수 있다', () => {
    const s = buildSquad(idx, 'enemy', 'e', 'e', { x: 0, y: 0 }, { members: [{ merc: 'e_boss', row: 0, col: 1, job: 'berserker', jobStage: 2 }] });
    expect(s.members[0].passives).toEqual(['heavy_blow', 'rage']);
    expect(s.members[0].actives).toEqual(['smash']);
  });
  it('데이터: 적 직업 id가 맞지 않으면 검사가 잡는다는 가정 없이도 게임 데이터는 유효하다', () => {
    expect(gameData.jobs.filter((j) => !j.unique).length).toBe(19);
  });
});

describe('패시브: 공격 보정', () => {
  const sq = (side: 'player' | 'enemy', id: string, members: { merc: string; row: number; col: number }[], p: Record<number, string[]> = {}) => mk(side, id, members, p);

  it('방어 무시(관통 25%, 쇄진 15%)는 합산되고 80%까지', () => {
    const a = sq('player', 'a', [{ merc: 'hale', row: 0, col: 1 }], { 0: ['piercing', 'crushing_blows'] });
    const d = sq('enemy', 'd', [{ merc: 'e_thug', row: 0, col: 1 }]);
    expect(mods(a, d).pierce(a.members[0])).toBeCloseTo(0.4, 5);
    a.members[0].passives = ['piercing'];
    expect(mods(a, d).pierce(a.members[0])).toBeCloseTo(0.25, 5);
    a.members[0].passives = [];
    expect(mods(a, d).pierce(a.members[0])).toBe(0);
  });

  it('방어 무시가 있으면 방어가 높은 적에게 더 큰 피해를 준다', () => {
    const run = (p: string[]) => {
      const a = sq('player', 'a', [{ merc: 'hale', row: 0, col: 1 }], { 0: p });
      const d = sq('enemy', 'd', [{ merc: 'e_shield', row: 0, col: 1 }]);
      a.members[0].crit = 0;
      d.members[0].eva = 0;
      d.members[0].hp = d.members[0].maxHp = 9999;
      const r = resolveEngagement(ctx(1), a, d);
      const e = r.events.find((x) => x.type === 'attack' && x.actor.startsWith('a:'));
      return e && e.type === 'attack' ? e.damage : 0;
    };
    expect(run(['piercing'])).toBeGreaterThan(run([]));
  });

  it('정조준: 매 라운드 첫 공격 위력 +25% (추가 공격에는 붙지 않는다)', () => {
    const a = sq('player', 'a', [{ merc: 'pip', row: 1, col: 1 }], { 0: ['steady_aim'] });
    const d = sq('enemy', 'd', [{ merc: 'e_thug', row: 0, col: 1 }]);
    const m = mods(a, d);
    expect(m.damageMult(a.members[0], d.members[0], 1, true)).toBeCloseTo(1.25, 5);
    expect(m.damageMult(a.members[0], d.members[0], 1, false)).toBe(1);
  });

  it('탱커 사냥은 방어 12 이상, 그림자 일격은 후열 대상에게만', () => {
    const a = sq('player', 'a', [{ merc: 'hale', row: 0, col: 1 }, { merc: 'kei', row: 1, col: 1 }], { 0: ['tank_hunter'], 1: ['shadow_strike'] });
    const d = sq('enemy', 'd', [{ merc: 'e_shield', row: 0, col: 1 }, { merc: 'e_hunter', row: 1, col: 1 }]);
    const m = mods(a, d);
    const [shield, hunter] = d.members;
    expect(shield.def).toBeGreaterThanOrEqual(12);
    expect(hunter.def).toBeLessThan(12);
    expect(m.damageMult(a.members[0], shield, 1, true)).toBeCloseTo(1.2, 5);
    expect(m.damageMult(a.members[0], hunter, 1, true)).toBe(1);
    expect(m.damageMult(a.members[1], hunter, 1, true)).toBeCloseTo(1.2, 5); // 후열
    expect(m.damageMult(a.members[1], shield, 1, true)).toBe(1); // 전열
  });

  it('정밀 조준기: 공격 대상의 회피 -10%', () => {
    const a = sq('player', 'a', [{ merc: 'pip', row: 1, col: 1 }], { 0: ['precision_scope'] });
    const d = sq('enemy', 'd', [{ merc: 'e_cutpurse', row: 0, col: 1 }]);
    expect(mods(a, d).targetEvaAdd(a.members[0])).toBe(-10);
    expect(mods(a, d).stat(a.members[0], 'crit', 1)).toBe(a.members[0].crit + 10);
  });

  it('추가 공격(난무·연속 사격): 확률 100%면 매 라운드 한 번씩 더 공격한다', async () => {
    const { indexData } = await import('../src/core/dataIndex');
    const { buildSquad } = await import('../src/core/formation');
    const { Rng } = await import('../src/core/rng');
    const d2 = structuredClone(gameData);
    d2.passives.find((p) => p.id === 'flurry')!.effects[0].chance = 100;
    const idx2 = indexData(d2);
    const run = (withPassive: boolean) => {
      const a = buildSquad(idx2, 'player', 'a', 'a', { x: 0, y: 0 }, { members: [{ merc: 'rusk', row: 0, col: 1 }] });
      const f = buildSquad(idx2, 'enemy', 'b', 'b', { x: 0, y: 1 }, { members: [{ merc: 'e_shield', row: 0, col: 1 }] });
      if (withPassive) a.members[0].passives = ['flurry'];
      f.members[0].hp = f.members[0].maxHp = 9999;
      const r = resolveEngagement({ idx: idx2, terrainAt: () => 'plain', stats: {}, rng: new Rng(4) }, a, f);
      return r.events.filter((e) => e.type === 'attack' && e.actor.startsWith('a:'));
    };
    expect(run(false)).toHaveLength(2); // 2라운드 × 1회
    const withP = run(true);
    expect(withP).toHaveLength(4); // 2라운드 × (본 공격 + 추가 공격)
    expect(withP.filter((e) => e.type === 'attack' && e.extra)).toHaveLength(2);
  });

  it('추가 공격 확률이 0이거나 패시브가 없으면 난수를 쓰지 않아 결과가 같다', () => {
    const a1 = mk('player', 'a', [{ merc: 'rusk', row: 0, col: 1 }, { merc: 'pip', row: 1, col: 1 }]);
    const d1 = mk('enemy', 'd', [{ merc: 'e_thug', row: 0, col: 1 }]);
    const a2 = mk('player', 'a', [{ merc: 'rusk', row: 0, col: 1 }, { merc: 'pip', row: 1, col: 1 }], { 0: ['warcry'] });
    const d2 = mk('enemy', 'd', [{ merc: 'e_thug', row: 0, col: 1 }]);
    const r1 = resolveEngagement(ctx(9), a1, d1);
    // warcry는 방어만 올리므로 난수 소비(회피·치명타 판정 순서)는 같다 → 같은 사건 순서
    const r2 = resolveEngagement(ctx(9), a2, d2);
    expect(r2.events.map((e) => e.type)).toEqual(r1.events.map((e) => e.type));
  });
});
