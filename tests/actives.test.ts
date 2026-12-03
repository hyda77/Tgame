import { describe, expect, it } from 'vitest';
import { resolveEngagement } from '../src/core/combat';
import { chooseAction } from '../src/core/tactics';
import { ctx, idx, squad } from './helpers';

const mk = (side: 'player' | 'enemy', id: string, members: { merc: string; row: number; col: number }[], actives: Record<number, string[]> = {}, tactics: Record<number, string[]> = {}) => {
  const s = squad(side, id, { members });
  for (const [i, a] of Object.entries(actives)) s.members[Number(i)].actives = a;
  for (const [i, t] of Object.entries(tactics)) s.members[Number(i)].tactics = t;
  return s;
};
const attacks = (r: ReturnType<typeof resolveEngagement>, skill: string) =>
  r.events.filter((e) => e.type === 'attack' && e.skill === skill);

describe('액티브 스킬: 전술 연결', () => {
  it('@active 전술은 액티브가 있으면 그 스킬을, 없으면 건너뛰고 기본 공격을 쓴다', () => {
    const a = mk('player', 'a', [{ merc: 'rusk', row: 0, col: 1 }], { 0: ['smash'] }, { 0: ['t_active'] });
    const d = mk('enemy', 'd', [{ merc: 'e_thug', row: 0, col: 1 }]);
    expect(chooseAction(idx, a.members[0], a, d, 1)?.skillId).toBe('smash');
    a.members[0].actives = [];
    expect(chooseAction(idx, a.members[0], a, d, 1)?.skillId).toBe(idx.cls(a.members[0].classId).basicSkill);
  });

  it('조건부 액티브: 2라운드부터', () => {
    const a = mk('player', 'a', [{ merc: 'rusk', row: 0, col: 1 }], { 0: ['smash'] }, { 0: ['t_active_r2', 't_weakest'] });
    const d = mk('enemy', 'd', [{ merc: 'e_thug', row: 0, col: 1 }]);
    expect(chooseAction(idx, a.members[0], a, d, 1)?.skillId).not.toBe('smash');
    expect(chooseAction(idx, a.members[0], a, d, 2)?.skillId).toBe('smash');
  });
});

describe('액티브 스킬: 대상 모양과 여러 번 공격', () => {
  const foes = () =>
    mk('enemy', 'd', [
      { merc: 'e_shield', row: 0, col: 0 }, { merc: 'e_thug', row: 0, col: 1 }, { merc: 'e_shield', row: 0, col: 2 },
      { merc: 'e_shaman', row: 1, col: 1 },
    ]);

  it('쓸어베기(enemy_front): 적 전열 모두를 한 번씩, 후열은 치지 않는다', () => {
    const a = mk('player', 'a', [{ merc: 'borg', row: 0, col: 1 }], { 0: ['sweep'] }, { 0: ['t_active'] });
    const d = foes();
    const r = resolveEngagement(ctx(3), a, d);
    const first = r.events.filter((e) => e.type === 'attack' && e.actor === a.members[0].uid).slice(0, 3);
    expect(first.map((e) => (e.type === 'attack' ? e.target : '')).sort()).toEqual(d.members.slice(0, 3).map((m) => m.uid).sort());
  });

  it('마법 폭풍(enemy_all)은 적 전체, 화살비(enemy_random)는 서로 다른 3명', () => {
    const a = mk('player', 'a', [{ merc: 'kei', row: 1, col: 1 }], { 0: ['arcane_storm'] }, { 0: ['t_active'] });
    const r = resolveEngagement(ctx(3), a, foes());
    expect(attacks(r, 'arcane_storm').length).toBeGreaterThanOrEqual(4);
    const b = mk('player', 'b', [{ merc: 'pip', row: 1, col: 1 }], { 0: ['arrow_rain'] }, { 0: ['t_active'] });
    const d = foes();
    const r2 = resolveEngagement(ctx(5), b, d);
    const firstThree = attacks(r2, 'arrow_rain').slice(0, 3).map((e) => (e.type === 'attack' ? e.target : ''));
    expect(new Set(firstThree).size).toBe(3);
  });

  it('연속 베기(hits 2): 한 행동에 같은 적을 두 번 공격한다', () => {
    const a = mk('player', 'a', [{ merc: 'rusk', row: 0, col: 1 }], { 0: ['double_slash'] }, { 0: ['t_active'] });
    const d = mk('enemy', 'd', [{ merc: 'e_shield', row: 0, col: 1 }]);
    d.members[0].hp = d.members[0].maxHp = 9999;
    const r = resolveEngagement(ctx(2), a, d);
    expect(attacks(r, 'double_slash').length).toBe(4); // 2라운드 × 2번
  });
});

describe('액티브 스킬: 부가 효과', () => {
  const dummy = () => {
    const d = mk('enemy', 'd', [{ merc: 'e_shield', row: 0, col: 1 }]);
    d.members[0].hp = d.members[0].maxHp = 9999;
    d.members[0].eva = 0;
    return d;
  };

  it('저격: 회피 100%인 적도 맞힌다', () => {
    const a = mk('player', 'a', [{ merc: 'pip', row: 1, col: 1 }], { 0: ['snipe'] }, { 0: ['t_active'] });
    const d = dummy();
    d.members[0].eva = 100;
    const r = resolveEngagement(ctx(4), a, d);
    expect(attacks(r, 'snipe').every((e) => e.type === 'attack' && !e.evaded)).toBe(true);
  });

  it('폭발: 반동으로 자신이 피해를 입지만 쓰러지지는 않는다', () => {
    const a = mk('player', 'a', [{ merc: 'kei', row: 1, col: 1 }], { 0: ['explosion'] }, { 0: ['t_active'] });
    a.members[0].hp = 3;
    const r = resolveEngagement(ctx(4), a, dummy());
    const note = r.events.find((e) => e.type === 'note');
    expect(note && note.type === 'note' && note.targetHp).toBeGreaterThanOrEqual(1); // 반동으로는 쓰러지지 않는다
  });

  it('방어 태세: 쓴 라운드에 받는 피해가 반으로 준다', () => {
    const mkDef = (stance: boolean) => {
      const a = mk('player', 'a', [{ merc: 'borg', row: 0, col: 1 }], stance ? { 0: ['defensive_stance'] } : {}, stance ? { 0: ['t_active'] } : {});
      const d = mk('enemy', 'd', [{ merc: 'e_thug', row: 0, col: 1 }]);
      d.members[0].spd = 1;
      a.members[0].spd = 99; // 내가 먼저 태세
      a.members[0].hp = a.members[0].maxHp = 9999;
      a.members[0].eva = 0;
      d.members[0].crit = 0;
      return { a, d };
    };
    // 내가 먼저 태세를 쓰므로 그 라운드 적의 타격이 절반이 된다
    const s = mkDef(true);
    resolveEngagement(ctx(9), s.a, s.d);
    const n = mkDef(false);
    resolveEngagement(ctx(9), n.a, n.d);
    expect(s.a.members[0].maxHp - s.a.members[0].hp).toBeLessThan(n.a.members[0].maxHp - n.a.members[0].hp);
  });

  it('속박: 행동 순서가 맨 뒤로 밀린다', () => {
    const a = mk('player', 'a', [{ merc: 'fin', row: 1, col: 1 }], { 0: ['shackle'] }, { 0: ['t_active'] });
    const d = mk('enemy', 'd', [{ merc: 'e_thug', row: 0, col: 1 }, { merc: 'e_shield', row: 0, col: 2 }]);
    a.members[0].spd = 50;
    d.members[0].spd = 40;
    d.members[1].spd = 10;
    const r = resolveEngagement(ctx(1), a, d);
    const round1 = r.events.slice(1, r.events.findIndex((e, i) => i > 0 && e.type === 'round'));
    const actors = round1.map((e) => ('actor' in e ? e.actor : '')).filter(Boolean);
    expect(actors[0]).toBe(a.members[0].uid);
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
