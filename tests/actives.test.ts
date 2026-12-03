import { describe, expect, it } from 'vitest';
import { resolveEngagement } from '../src/core/combat';
import { chooseAction } from '../src/core/tactics';
import { EngagementMods } from '../src/core/passives';
import { ctx, idx, squad } from './helpers';

const mk = (side: 'player' | 'enemy', id: string, members: { merc: string; row: number; col: number }[], actives: Record<number, string[]> = {}, tactics: Record<number, string[]> = {}) => {
  const s = squad(side, id, { members });
  for (const [i, a] of Object.entries(actives)) s.members[Number(i)].actives = a;
  for (const [i, t] of Object.entries(tactics)) s.members[Number(i)].tactics = t;
  return s;
};
const attacks = (r: ReturnType<typeof resolveEngagement>, skill: string) =>
  r.events.filter((e) => e.type === 'attack' && e.skill === skill);

describe('전술 스킬: 자동 사용', () => {
  it('조건 없는 전술 스킬은 기본 공격보다 먼저 쓰고, 스킬이 없으면 기본 공격', () => {
    const a = mk('player', 'a', [{ merc: 'rusk', row: 0, col: 1 }], { 0: ['smash'] });
    const d = mk('enemy', 'd', [{ merc: 'e_thug', row: 0, col: 1 }]);
    expect(chooseAction(idx, a.members[0], a, d, 1)?.skillId).toBe('smash');
    a.members[0].actives = [];
    expect(chooseAction(idx, a.members[0], a, d, 1)?.skillId).toBe(idx.cls(a.members[0].classId).basicSkill);
  });

  it('쓰는 조건(useWhen)이 안 맞으면 기본 공격: 방어 태세는 내 체력 60% 이하일 때만', () => {
    const a = mk('player', 'a', [{ merc: 'borg', row: 0, col: 1 }], { 0: ['defensive_stance'] });
    const d = mk('enemy', 'd', [{ merc: 'e_thug', row: 0, col: 1 }]);
    expect(chooseAction(idx, a.members[0], a, d, 1)?.skillId).not.toBe('defensive_stance');
    a.members[0].hp = Math.floor(a.members[0].maxHp * 0.5);
    expect(chooseAction(idx, a.members[0], a, d, 1)?.skillId).toBe('defensive_stance');
  });
});

describe('전술 스킬: 대상 모양과 여러 번 공격', () => {
  const foes = () =>
    mk('enemy', 'd', [
      { merc: 'e_shield', row: 0, col: 0 }, { merc: 'e_thug', row: 0, col: 1 }, { merc: 'e_shield', row: 0, col: 2 },
      { merc: 'e_shaman', row: 1, col: 1 },
    ]);

  it('쓸어베기(enemy_front): 적 전열 모두를 한 번씩, 후열은 치지 않는다', () => {
    const a = mk('player', 'a', [{ merc: 'borg', row: 0, col: 1 }], { 0: ['sweep'] });
    const d = foes();
    const r = resolveEngagement(ctx(3), a, d);
    const first = r.events.filter((e) => e.type === 'attack' && e.actor === a.members[0].uid).slice(0, 3);
    expect(first.map((e) => (e.type === 'attack' ? e.target : '')).sort()).toEqual(d.members.slice(0, 3).map((m) => m.uid).sort());
  });

  it('마법 폭풍(enemy_all)은 적 전체, 화살비(enemy_random)는 서로 다른 3명', () => {
    const a = mk('player', 'a', [{ merc: 'kei', row: 1, col: 1 }], { 0: ['arcane_storm'] });
    const r = resolveEngagement(ctx(3), a, foes());
    expect(attacks(r, 'arcane_storm').length).toBeGreaterThanOrEqual(4);
    const b = mk('player', 'b', [{ merc: 'pip', row: 1, col: 1 }], { 0: ['arrow_rain'] });
    const d = foes();
    const r2 = resolveEngagement(ctx(5), b, d);
    const firstThree = attacks(r2, 'arrow_rain').slice(0, 3).map((e) => (e.type === 'attack' ? e.target : ''));
    expect(new Set(firstThree).size).toBe(3);
  });

  it('연속 베기(hits 2): 한 행동에 같은 적을 두 번 공격한다', () => {
    const a = mk('player', 'a', [{ merc: 'rusk', row: 0, col: 1 }], { 0: ['double_slash'] });
    const d = mk('enemy', 'd', [{ merc: 'e_shield', row: 0, col: 1 }]);
    d.members[0].hp = d.members[0].maxHp = 9999;
    const r = resolveEngagement(ctx(2), a, d);
    expect(attacks(r, 'double_slash').length).toBe(4); // 2라운드 × 2번
  });
});

describe('전술 스킬: 부가 효과', () => {
  const dummy = () => {
    const d = mk('enemy', 'd', [{ merc: 'e_shield', row: 0, col: 1 }]);
    d.members[0].hp = d.members[0].maxHp = 9999;
    d.members[0].eva = 0;
    return d;
  };

  it('저격: 회피 100%인 적도 맞힌다', () => {
    const a = mk('player', 'a', [{ merc: 'pip', row: 1, col: 1 }], { 0: ['snipe'] });
    const d = dummy();
    d.members[0].eva = 100;
    const r = resolveEngagement(ctx(4), a, d);
    expect(attacks(r, 'snipe').every((e) => e.type === 'attack' && !e.evaded)).toBe(true);
  });

  it('폭발: 반동으로 자신이 피해를 입지만 쓰러지지는 않는다', () => {
    const a = mk('player', 'a', [{ merc: 'kei', row: 1, col: 1 }], { 0: ['explosion'] });
    a.members[0].hp = 3;
    const r = resolveEngagement(ctx(4), a, dummy());
    const note = r.events.find((e) => e.type === 'note');
    expect(note && note.type === 'note' && note.targetHp).toBeGreaterThanOrEqual(1); // 반동으로는 쓰러지지 않는다
  });

  it('방어 태세: 쓴 라운드에 받는 피해가 반으로 준다', () => {
    const mkDef = (stance: boolean) => {
      const a = mk('player', 'a', [{ merc: 'borg', row: 0, col: 1 }], stance ? { 0: ['defensive_stance'] } : {});
      const d = mk('enemy', 'd', [{ merc: 'e_thug', row: 0, col: 1 }]);
      d.members[0].spd = 1;
      a.members[0].spd = 99; // 내가 먼저 태세
      a.members[0].maxHp = 9999;
      a.members[0].hp = 5000; // 체력 60% 이하여야 방어 태세를 쓴다
      a.members[0].eva = 0;
      d.members[0].crit = 0;
      return { a, d };
    };
    // 내가 먼저 태세를 쓰므로 그 라운드 적의 타격이 절반이 된다
    const s = mkDef(true);
    resolveEngagement(ctx(9), s.a, s.d);
    const n = mkDef(false);
    resolveEngagement(ctx(9), n.a, n.d);
    expect(5000 - s.a.members[0].hp).toBeLessThan(5000 - n.a.members[0].hp);
  });

  it('속박: 행동 순서가 맨 뒤로 밀린다', () => {
    const a = mk('player', 'a', [{ merc: 'fin', row: 1, col: 1 }], { 0: ['shackle'] });
    const d = mk('enemy', 'd', [{ merc: 'e_thug', row: 0, col: 0 }, { merc: 'e_shield', row: 0, col: 1 }, { merc: 'e_thug', row: 0, col: 2 }]);
    a.members[0].spd = 50;
    d.members[0].spd = 40;
    d.members[1].spd = 10;
    d.members[2].spd = 60; // 나보다 빠른 적이 있어야 속박을 쓴다 (조건: 나보다 빠른 적이 있을 때)
    for (const m of d.members) m.hp = m.maxHp = 99999;
    const r = resolveEngagement(ctx(1), a, d);
    const round1 = r.events.slice(1, r.events.findIndex((e, i) => i > 0 && e.type === 'round'));
    const actors = round1.map((e) => ('actor' in e ? e.actor : '')).filter(Boolean);
    expect(actors[0]).toBe(d.members[2].uid);
    expect(actors.indexOf(d.members[0].uid)).toBeGreaterThan(actors.indexOf(d.members[1].uid));
  });
});

describe('어그로: 대신 맞기와 도발', () => {
  const targetsByRound = (r: ReturnType<typeof resolveEngagement>, enemyUids: Set<string>) => {
    const byRound = new Map<number, Set<string>>();
    for (const e of r.events) {
      if (e.type === 'attack' && enemyUids.has(e.actor)) {
        (byRound.get(e.round) ?? byRound.set(e.round, new Set()).get(e.round)!).add(e.target);
      }
    }
    return byRound;
  };
  const setup = (passives: Record<number, string[]>) => {
    const a = mk('player', 'a', [
      { merc: 'borg', row: 0, col: 0 }, { merc: 'tam', row: 0, col: 2 }, { merc: 'sera', row: 1, col: 1 }, { merc: 'pip', row: 1, col: 0 },
    ]);
    for (const [i, p] of Object.entries(passives)) a.members[Number(i)].passives = p;
    for (const m of a.members) { m.hp = m.maxHp = 9999; m.eva = 0; }
    const d = mk('enemy', 'd', [{ merc: 'e_thug', row: 0, col: 0 }, { merc: 'e_thug', row: 0, col: 1 }]);
    return { a, d, enemyUids: new Set(d.members.map((m) => m.uid)) };
  };

  it('철벽: 1라운드 모든 공격을 불워크가 대신 맞고, 2라운드부터는 풀린다', () => {
    const { a, d, enemyUids } = setup({ 0: ['iron_wall'] });
    a.members[1].hp = 5000; // 2라운드부터는 체력이 낮은 tam이 노려진다
    d.members[0].tactics = d.members[1].tactics = ['t_weakest'];
    const r = resolveEngagement(ctx(1), a, d);
    const by = targetsByRound(r, enemyUids);
    expect([...by.get(1)!]).toEqual([a.members[0].uid]);
    expect([...by.get(2)!].some((u) => u !== a.members[0].uid)).toBe(true);
  });

  it('영역: 전열 아군을 향한 공격만 대신 맞고 후열 공격은 그대로', () => {
    const { a, d, enemyUids } = setup({ 2: ['domain'] }); // sera(후열)가 영역
    d.members[0].tactics = d.members[1].tactics = ['t_weakest'];
    const r = resolveEngagement(ctx(2), a, d);
    for (const e of r.events) {
      if (e.type === 'attack' && enemyUids.has(e.actor)) expect(e.target).not.toBe(a.members[1].uid); // tam(전열)은 맞지 않는다
    }
  });

  it('우선순위: 철벽 > 영역 > 쇄진(도발)', () => {
    const { a, d, enemyUids } = setup({ 0: ['crushing_blows'], 1: ['iron_wall'], 2: ['domain'] });
    const r = resolveEngagement(ctx(3), a, d);
    expect([...targetsByRound(r, enemyUids).get(1)!]).toEqual([a.members[1].uid]); // 철벽 tam
    const s2 = setup({ 0: ['crushing_blows'], 2: ['domain'] });
    const r2 = resolveEngagement(ctx(3), s2.a, s2.d);
    expect([...targetsByRound(r2, s2.enemyUids).get(1)!].every((u) => u === s2.a.members[2].uid || u === s2.a.members[3].uid || u === s2.a.members[0].uid)).toBe(true);
  });

  it('도발: 쇄진을 가진 용병만 1라운드에 공격을 끈다', () => {
    const { a, d, enemyUids } = setup({ 0: ['crushing_blows'] });
    d.members[0].tactics = d.members[1].tactics = ['t_weakest'];
    const r = resolveEngagement(ctx(4), a, d);
    expect([...targetsByRound(r, enemyUids).get(1)!]).toEqual([a.members[0].uid]);
  });
});

describe('생존·반응·누적·방해·치유', () => {
  const dummyFoe = (n = 1) => {
    const d = mk('enemy', 'd', Array.from({ length: n }, (_, i) => ({ merc: 'e_thug', row: 0, col: i })));
    for (const m of d.members) { m.hp = m.maxHp = 99999; m.eva = 0; m.crit = 0; }
    return d;
  };
  const hero = (passives: string[], hp = 9999) => {
    const a = mk('player', 'a', [{ merc: 'borg', row: 0, col: 1 }]);
    a.members[0].passives = passives;
    a.members[0].hp = a.members[0].maxHp = hp;
    a.members[0].eva = 0;
    return a;
  };

  it('철옹성: 쓰러지는 타격을 한 번 버티고 체력 1이 남는다', () => {
    const a = hero(['stalwart'], 5);
    const d = dummyFoe();
    d.members[0].spd = 99;
    const r = resolveEngagement(ctx(1), a, d);
    expect(r.log.some((l) => l.includes('버팀!'))).toBe(true);
    const first = r.events.find((e) => e.type === 'attack' && e.target === a.members[0].uid);
    expect(first && first.type === 'attack' && first.targetHp).toBe(1);
    expect(a.members[0].status).toBe('wounded'); // 두 번째 타격에는 쓰러진다
  });

  it('방패 막기: 첫 피격만 피해가 절반', () => {
    const run = (p: string[]) => {
      const a = hero(p);
      const d = dummyFoe();
      d.members[0].spd = 99;
      const r = resolveEngagement(ctx(1), a, d);
      return r.events.filter((e) => e.type === 'attack' && e.target === a.members[0].uid).map((e) => (e.type === 'attack' ? e.damage : 0));
    };
    const base = run([]);
    const blocked = run(['shield_block']);
    expect(blocked[0]).toBeLessThan(base[0]);
    expect(blocked[1]).toBe(base[1]);
  });

  it('속임수(반사 100%): 맞으면 공격자도 같은 피해를 입는다 (쓰러지지는 않음)', () => {
    const a = hero(['trickery']);
    a.members[0].passives = ['trickery'];
    const d = dummyFoe();
    // 확률 20%를 100%로 만든 효과를 직접 넣는다
    idx.passive('trickery').effects[0].chance = 100;
    try {
      const r = resolveEngagement(ctx(1), a, d);
      expect(r.events.some((e) => e.type === 'note' && e.target === d.members[0].uid)).toBe(true);
    } finally {
      idx.passive('trickery').effects[0].chance = 20;
    }
  });

  it('분쇄: 공격할 때마다 대상 방어가 줄고, 흐름 타기: 공격할 때마다 속도 +1', () => {
    const a = mk('player', 'a', [{ merc: 'rusk', row: 0, col: 1 }]);
    a.members[0].passives = ['shatter', 'momentum'];
    const d = dummyFoe();
    const m = new EngagementMods(idx, a, d);
    const before = m.stat(d.members[0], 'def', 1);
    m.onAttackHit(a.members[0], d.members[0]);
    m.onAttackHit(a.members[0], d.members[0]);
    expect(m.stat(d.members[0], 'def', 1)).toBeCloseTo(before * 0.95 * 0.95, 5);
    expect(m.stat(a.members[0], 'spd', 1)).toBe(a.members[0].spd + 2);
  });

  it('견제: 첫 공격 대상의 속도가 2 줄고 한 번만 걸린다', () => {
    const a = mk('player', 'a', [{ merc: 'rusk', row: 0, col: 1 }]);
    a.members[0].passives = ['restraint'];
    const d = dummyFoe(2);
    const r = resolveEngagement(ctx(1), a, d);
    expect(r.events.length).toBeGreaterThan(0);
    const m = new EngagementMods(idx, a, d);
    expect(m.firstTargetDebuffs(a.members[0]).length).toBe(1);
    expect(m.firstTargetDebuffs(a.members[0]).length).toBe(0);
  });

  it('방해 공작: 공격력이 가장 높은 적의 첫 전술 칸이 막힌다', () => {
    const a = mk('player', 'a', [{ merc: 'fin', row: 0, col: 1 }]);
    a.members[0].passives = ['sabotage'];
    const d = mk('enemy', 'd', [{ merc: 'e_thug', row: 0, col: 0 }, { merc: 'e_brute', row: 0, col: 1 }]);
    const m = new EngagementMods(idx, a, d);
    const strongest = d.members.reduce((b, x) => (x.atk > b.atk ? x : b));
    expect(m.disabledSlots(strongest)?.has(0)).toBe(true);
  });

  it('받아치기 자세: 회피하면 즉시 반격한다', () => {
    const a = mk('player', 'a', [{ merc: 'rusk', row: 0, col: 1 }], { 0: ['riposte'] });
    a.members[0].eva = 100;
    a.members[0].spd = 99;
    a.members[0].maxHp = 9999;
    a.members[0].hp = 3000; // 체력 70% 이하여야 받아치기 자세를 쓴다
    // 회피에는 상한이 있어 확률이 걸리므로 여러 시드 중 반격이 나오는 경우가 있어야 한다
    let counters = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const aa = structuredClone(a);
      const d = dummyFoe();
      const r = resolveEngagement(ctx(seed), aa, d);
      if (r.log.some((l) => l.includes('[반격]'))) counters++;
    }
    expect(counters).toBeGreaterThan(0);
  });

  it('치유 강화는 치유량 +25%, 광역 치유는 다른 아군에게 70%가 퍼진다', () => {
    const mkHealer = (p: string[]) => {
      const a = mk('player', 'a', [{ merc: 'sera', row: 1, col: 1 }, { merc: 'borg', row: 0, col: 0 }, { merc: 'tam', row: 0, col: 2 }], {}, { 0: ['t_heal_50'] });
      a.members[0].passives = p;
      a.members[1].hp = 10;
      a.members[2].hp = 10;
      const d = dummyFoe();
      d.members[0].tactics = ['t_weakest'];
      d.members[0].atk = 1;
      return { a, d };
    };
    const heals = (p: string[]) => {
      const { a, d } = mkHealer(p);
      return resolveEngagement(ctx(1), a, d).events.filter((e) => e.type === 'heal');
    };
    const base = heals([]);
    const boosted = heals(['healing_boost']);
    expect(boosted[0].type === 'heal' && base[0].type === 'heal' && boosted[0].amount).toBeGreaterThan(base[0].type === 'heal' ? base[0].amount : 0);
    const spread = heals(['area_heal']);
    expect(spread.length).toBeGreaterThan(base.length);
  });
});

describe('직업 규칙', () => {
  it('파이크맨: 기본 공격이 같은 열의 앞·뒤 적을 함께 공격한다', () => {
    const a = mk('player', 'a', [{ merc: 'hale', row: 0, col: 1 }]);
    a.members[0].attackRule = { type: 'column_pierce', mult: 0.85 };
    const d = mk('enemy', 'd', [{ merc: 'e_thug', row: 0, col: 1 }, { merc: 'e_shaman', row: 1, col: 1 }]);
    for (const m of d.members) { m.hp = m.maxHp = 99999; m.eva = 0; }
    const r = resolveEngagement(ctx(1), a, d);
    const first = r.events.filter((e) => e.type === 'attack' && e.actor === a.members[0].uid).slice(0, 2);
    expect(first.map((e) => (e.type === 'attack' ? e.target : '')).sort()).toEqual(d.members.map((m) => m.uid).sort());
  });

  it('방패사제: 공격을 하지 않는다 (치유만)', () => {
    const a = mk('player', 'a', [{ merc: 'sera', row: 1, col: 1 }]);
    a.members[0].noAttack = true;
    const d = mk('enemy', 'd', [{ merc: 'e_thug', row: 0, col: 1 }]);
    const r = resolveEngagement(ctx(1), a, d);
    expect(r.events.some((e) => e.type === 'attack' && e.actor === a.members[0].uid)).toBe(false);
  });
});
