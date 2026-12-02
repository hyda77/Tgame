import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { chooseAction, legalEnemyTargets, pickEnemy } from '../src/core/tactics';
import { resolveEngagement } from '../src/core/combat';
import { costCap, squadCost, validateFormation } from '../src/core/formation';
import { gameData } from '../src/data';
import { ctx, idx, squad } from './helpers';

describe('편성', () => {
  it('기본 편성은 규칙을 통과한다', () => {
    expect(validateFormation(idx, gameData.presets.defaultFormation)).toEqual([]);
  });
  it('코스트 상한은 5 + 주인공 지휘력(2) = 7', () => {
    expect(costCap(idx, gameData.presets.defaultFormation)).toBe(7);
  });
  it('코스트 초과와 중복 편성을 잡는다', () => {
    const f = structuredClone(gameData.presets.defaultFormation);
    f[1].members.push({ merc: 'gar', row: 1, col: 0 }); // 유니크(6) 추가 → 초과
    f[2].members.push({ merc: 'borg', row: 0, col: 0 }); // 이미 1부대에 있음
    const errs = validateFormation(idx, f);
    expect(squadCost(idx, f[1])).toBeGreaterThan(7);
    expect(errs.some((e) => e.includes('초과'))).toBe(true);
    expect(errs.some((e) => e.includes('중복'))).toBe(true);
  });
});

describe('전술', () => {
  it('근접은 앞줄만 때릴 수 있고, 앞줄이 비면 뒷줄도 가능', () => {
    const foe = squad('enemy', 'f', {
      members: [
        { merc: 'e_shield', row: 0, col: 1 },
        { merc: 'e_hunter', row: 1, col: 1 },
      ],
    });
    const slash = idx.skill('slash');
    expect(legalEnemyTargets(slash, foe).map((m) => m.row)).toEqual([0]);
    foe.members[0].status = 'wounded';
    expect(legalEnemyTargets(slash, foe).map((m) => m.row)).toEqual([1]);
    expect(legalEnemyTargets(idx.skill('shoot'), squad('enemy', 'g', { members: foe.members.map((m) => ({ merc: m.defId, row: m.row, col: m.col })) })).length).toBe(2);
  });

  it('"뒷줄 우선" 전술은 원거리가 뒷줄을 노린다', () => {
    const me = squad('player', 'me', { members: [{ merc: 'pip', row: 1, col: 1, tactics: ['t_back'] }] });
    const foe = squad('enemy', 'f', {
      members: [
        { merc: 'e_shield', row: 0, col: 1 },
        { merc: 'e_hunter', row: 1, col: 1 },
      ],
    });
    const c = chooseAction(idx, me.members[0], me, foe, 1)!;
    expect(foe.members.find((m) => m.uid === c.targetUid)!.row).toBe(1);
  });

  it('근접이 "뒷줄 우선"이면 맞지 않아 기본 공격(앞줄)으로 돌아간다', () => {
    const me = squad('player', 'me', { members: [{ merc: 'rusk', row: 0, col: 1, tactics: ['t_weakest'] }] });
    const foe = squad('enemy', 'f', {
      members: [
        { merc: 'e_shield', row: 0, col: 1 },
        { merc: 'e_hunter', row: 1, col: 1 },
      ],
    });
    me.members[0].tactics = ['t_back'];
    const c = chooseAction(idx, me.members[0], me, foe, 1)!;
    expect(c.tacticId).toBeNull();
    expect(foe.members.find((m) => m.uid === c.targetUid)!.row).toBe(0);
  });

  it('아군 체력 50% 이하면 회복, 아니면 공격', () => {
    const me = squad('player', 'me', {
      members: [
        { merc: 'sera', row: 1, col: 1 },
        { merc: 'tam', row: 0, col: 1 },
      ],
    });
    const foe = squad('enemy', 'f', { members: [{ merc: 'e_thug', row: 0, col: 1 }] });
    const healer = me.members[0];
    expect(idx.skill(chooseAction(idx, healer, me, foe, 1)!.skillId).kind).toBe('damage');
    me.members[1].hp = 10;
    const c = chooseAction(idx, healer, me, foe, 1)!;
    expect(c.skillId).toBe('heal');
    expect(c.targetUid).toBe(me.members[1].uid);
  });

  it('근접은 내 앞줄에 서 있어야 공격한다. 내 앞줄이 모두 쓰러지면 뒷줄 근접도 공격한다', () => {
    const me = squad('player', 'me', { members: [
      { merc: 'tam', row: 0, col: 1 }, // 앞줄 탱커
      { merc: 'rusk', row: 1, col: 1 }, // 뒷줄 전사(근접)
    ] });
    const foe = squad('enemy', 'f', { members: [{ merc: 'e_thug', row: 0, col: 1 }] });
    const warrior = me.members[1];
    expect(chooseAction(idx, warrior, me, foe, 1)).toBeNull(); // 앞줄이 살아 있으면 못 싸움
    me.members[0].status = 'wounded';
    expect(chooseAction(idx, warrior, me, foe, 1)).not.toBeNull(); // 앞줄이 비면 가능
  });

  it('창병(중거리)은 뒷줄에 서도 적 앞줄을 공격한다', () => {
    const me = squad('player', 'me', { members: [
      { merc: 'tam', row: 0, col: 1 },
      { merc: 'hale', row: 1, col: 1 }, // 뒷줄 창병
    ] });
    const foe = squad('enemy', 'f', { members: [
      { merc: 'e_shield', row: 0, col: 1 },
      { merc: 'e_hunter', row: 1, col: 1 },
    ] });
    const c = chooseAction(idx, me.members[1], me, foe, 1)!;
    expect(foe.members.find((m) => m.uid === c.targetUid)!.row).toBe(0); // 적 앞줄만
  });

  it('도적(침투)은 적 앞줄을 건너뛰고 뒷줄을 직접 공격한다', () => {
    const me = squad('player', 'me', { members: [{ merc: 'kei', row: 1, col: 1, tactics: ['t_back'] }] });
    const foe = squad('enemy', 'f', { members: [
      { merc: 'e_shield', row: 0, col: 1 },
      { merc: 'e_shaman', row: 1, col: 1 },
    ] });
    const c = chooseAction(idx, me.members[0], me, foe, 1)!;
    expect(c.tacticId).toBe('t_back');
    expect(foe.members.find((m) => m.uid === c.targetUid)!.classId).toBe('mage');
  });

  it('조건부 전술: 적 뒷줄에 마법사가 있을 때만 뒷줄을 노린다', () => {
    const me = squad('player', 'me', { members: [{ merc: 'mira', row: 1, col: 1, tactics: ['t_back_if_mage', 't_front'] }] });
    const withMage = squad('enemy', 'f', { members: [{ merc: 'e_shield', row: 0, col: 1 }, { merc: 'e_shaman', row: 1, col: 1 }] });
    const noMage = squad('enemy', 'g', { members: [{ merc: 'e_shield', row: 0, col: 1 }, { merc: 'e_hunter', row: 1, col: 1 }] });
    expect(chooseAction(idx, me.members[0], me, withMage, 1)!.tacticId).toBe('t_back_if_mage');
    expect(chooseAction(idx, me.members[0], me, noMage, 1)!.tacticId).toBe('t_front');
  });

  it('조건부 전술: 속도 비교, 중상자 수, 적 남은 인원', () => {
    const slow = squad('player', 'me', { members: [{ merc: 'tam', row: 0, col: 1, tactics: ['t_fast_weakest', 't_front'] }] });
    const foe = squad('enemy', 'f', { members: [{ merc: 'e_shield', row: 0, col: 1 }] });
    expect(chooseAction(idx, slow.members[0], slow, foe, 1)!.tacticId).toBe('t_front'); // 탱커는 느려서 해당 없음
    const fast = squad('player', 'me', { members: [{ merc: 'fin', row: 0, col: 1, tactics: ['t_fast_weakest', 't_front'] }] });
    expect(chooseAction(idx, fast.members[0], fast, foe, 1)!.tacticId).toBe('t_fast_weakest');
    const few = squad('player', 'me', { members: [{ merc: 'rusk', row: 0, col: 1, tactics: ['t_last_few', 't_front'] }] });
    const two = squad('enemy', 'g', { members: [{ merc: 'e_thug', row: 0, col: 0 }, { merc: 'e_thug', row: 0, col: 1 }] });
    const three = squad('enemy', 'h', { members: [{ merc: 'e_thug', row: 0, col: 0 }, { merc: 'e_thug', row: 0, col: 1 }, { merc: 'e_thug', row: 0, col: 2 }] });
    expect(chooseAction(idx, few.members[0], few, two, 1)!.tacticId).toBe('t_last_few');
    expect(chooseAction(idx, few.members[0], few, three, 1)!.tacticId).toBe('t_front');
  });

  it('전술 대상 규칙: 속도 빠른 적, 방어·마법 방어 낮은 적, 클래스 지정', () => {
    const me = squad('player', 'me', { members: [{ merc: 'mira', row: 1, col: 1 }] });
    const foe = squad('enemy', 'f', { members: [
      { merc: 'e_shield', row: 0, col: 0 }, { merc: 'e_thug', row: 0, col: 1 }, { merc: 'e_shaman', row: 1, col: 1 }, { merc: 'e_herbalist', row: 1, col: 2 },
    ] });
    const pick = (rule: Parameters<typeof pickEnemy>[0], cls?: string) => pickEnemy(rule, foe.members, cls)!;
    expect(pick('fastest_enemy').spd).toBe(Math.max(...foe.members.map((m) => m.spd)));
    expect(pick('slowest_enemy').classId).toBe('tank');
    expect(pick('lowest_def_enemy').def).toBe(Math.min(...foe.members.map((m) => m.def)));
    expect(pick('lowest_mdef_enemy').mdef).toBe(Math.min(...foe.members.map((m) => m.mdef)));
    expect(pick('class_enemy', 'healer').classId).toBe('healer');
    expect(pickEnemy('class_enemy', foe.members, 'rogue')).toBeNull();
    void me;
  });
});

describe('교전', () => {
  const a = () => squad('player', 'a', { members: [{ merc: 'hale', row: 0, col: 1 }, { merc: 'mira', row: 1, col: 1 }] });
  const b = () => squad('enemy', 'b', { members: [{ merc: 'e_thug', row: 0, col: 1 }, { merc: 'e_hunter', row: 1, col: 1 }] });

  it('같은 시드면 같은 결과', () => {
    const r1 = resolveEngagement(ctx(7), a(), b());
    const r2 = resolveEngagement(ctx(7), a(), b());
    expect(r1.events).toEqual(r2.events);
  });

  it('피해가 체력에 반영되고 쓰러지면 중상으로 빠진다', () => {
    const sa = a();
    const sb = b();
    sb.members[0].hp = 1;
    const c = ctx(3);
    const r = resolveEngagement(c, sa, sb);
    expect(sb.members[0].status).toBe('wounded');
    expect(sb.members[0].hp).toBe(0);
    expect(r.events.some((e) => e.type === 'attack' && e.down)).toBe(true);
    // 쓰러진 용병은 이후 행동하지 않는다
    const downIdx = r.events.findIndex((e) => e.type === 'attack' && e.down && e.target === sb.members[0].uid);
    expect(r.events.slice(downIdx + 1).some((e) => e.type === 'attack' && e.actor === sb.members[0].uid)).toBe(false);
  });

  it('한쪽이 전멸하면 일찍 끝나고 승자가 기록된다', () => {
    const sa = a();
    const sb = b();
    for (const m of sb.members) m.hp = 1;
    const r = resolveEngagement(ctx(5), sa, sb);
    const end = r.events.at(-1)!;
    expect(end).toMatchObject({ type: 'end', reason: 'wiped', winnerSquad: 'a' });
  });

  it('숲에 있는 쪽이 피해를 덜 받는다', () => {
    const plain = resolveEngagement(ctx(9, 'plain'), a(), b());
    const forest = resolveEngagement(ctx(9, 'forest'), a(), b());
    const sum = (r: typeof plain) => r.events.reduce((s, e) => s + (e.type === 'attack' ? e.damage : 0), 0);
    expect(sum(forest)).toBeLessThan(sum(plain));
  });

  it('행동 순서: 진영 무관 속도 순, 속도가 같으면 공격 측이 먼저', () => {
    const fast = squad('enemy', 'e', { members: [{ merc: 'e_cutpurse', row: 0, col: 1 }] }); // 속도 11
    const slow = squad('player', 'p', { members: [{ merc: 'tam', row: 0, col: 1 }] }); // 속도 3
    const r1 = resolveEngagement(ctx(1), slow, fast); // 느린 쪽이 공격 측이어도 빠른 쪽이 먼저
    const first1 = r1.events.find((e) => e.type === 'attack');
    expect(first1 && first1.type === 'attack' && first1.actor.startsWith('e:')).toBe(true);
    // 속도 동률: 같은 클래스·같은 용병 능력치로 맞춘다
    const a = squad('player', 'a', { members: [{ merc: 'rusk', row: 0, col: 1 }] });
    const d = squad('enemy', 'd', { members: [{ merc: 'e_thug', row: 0, col: 1 }] });
    a.members[0].spd = 6;
    d.members[0].spd = 6;
    const r2 = resolveEngagement(ctx(1), a, d);
    const first2 = r2.events.find((e) => e.type === 'attack');
    expect(first2 && first2.type === 'attack' && first2.actor.startsWith('a:')).toBe(true);
    const r3 = resolveEngagement(ctx(1), d, a); // 공격 측이 바뀌면 그쪽이 먼저
    const first3 = r3.events.find((e) => e.type === 'attack');
    expect(first3 && first3.type === 'attack' && first3.actor.startsWith('d:')).toBe(true);
  });

  it('교전은 2라운드, 피해 무작위 폭은 없다 (같은 조건·확률 없으면 항상 같은 피해)', () => {
    const mk = () => squad('player', 'a', { members: [{ merc: 'rusk', row: 0, col: 1 }] });
    const foe = () => squad('enemy', 'b', { members: [{ merc: 'e_shield', row: 0, col: 1 }] });
    const damages = new Set<number>();
    for (let seed = 1; seed <= 20; seed++) {
      const a = mk();
      const f = foe();
      a.members[0].crit = 0;
      f.members[0].eva = 0;
      const r = resolveEngagement(ctx(seed), a, f);
      expect(r.events.filter((e) => e.type === 'round')).toHaveLength(2);
      for (const e of r.events) if (e.type === 'attack' && e.actor.startsWith('a:')) damages.add(e.damage);
    }
    expect(damages.size).toBe(1);
  });

  it('치명타는 피해 ×1.5, 회피는 공격을 피한다 (확률 상한 안에서)', async () => {
    const { indexData } = await import('../src/core/dataIndex');
    const { buildSquad } = await import('../src/core/formation');
    const { Rng } = await import('../src/core/rng');
    const d2 = structuredClone(gameData);
    d2.rules.engagement.critCap = 100;
    d2.rules.engagement.evaCap = 100;
    const idx2 = indexData(d2);
    const run = (crit: number, eva: number) => {
      const a = buildSquad(idx2, 'player', 'a', 'a', { x: 0, y: 0 }, { members: [{ merc: 'rusk', row: 0, col: 1 }] });
      const f = buildSquad(idx2, 'enemy', 'b', 'b', { x: 0, y: 1 }, { members: [{ merc: 'e_shield', row: 0, col: 1 }] });
      a.members[0].crit = crit;
      f.members[0].eva = eva;
      const r = resolveEngagement({ idx: idx2, terrainAt: () => 'plain', stats: {}, rng: new Rng(3) }, a, f);
      return r.events.filter((e) => e.type === 'attack' && e.actor.startsWith('a:'));
    };
    const normal = run(0, 0);
    const crit = run(100, 0);
    const miss = run(0, 100);
    expect(normal.every((e) => e.type === 'attack' && !e.crit && !e.evaded)).toBe(true);
    expect(crit.every((e) => e.type === 'attack' && e.crit)).toBe(true);
    const nd = normal[0].type === 'attack' ? normal[0].damage : 0;
    const cd = crit[0].type === 'attack' ? crit[0].damage : 0;
    expect(cd / nd).toBeGreaterThan(1.4);
    expect(cd / nd).toBeLessThan(1.6);
    expect(miss.every((e) => e.type === 'attack' && e.evaded && e.damage === 0)).toBe(true);
  });

  it('물리 공격은 방어로, 마법 공격은 마법 방어로 막는다', () => {
    const dmg = (attackerMerc: string, def: number, mdef: number) => {
      const a = squad('player', 'a', { members: [{ merc: attackerMerc, row: attackerMerc === 'nox' ? 1 : 0, col: 1 }] });
      const f = squad('enemy', 'b', { members: [{ merc: 'e_shield', row: 0, col: 1 }] });
      a.members[0].atk = 20;
      a.members[0].crit = 0;
      f.members[0].def = def;
      f.members[0].mdef = mdef;
      f.members[0].eva = 0;
      f.members[0].hp = f.members[0].maxHp = 9999;
      const r = resolveEngagement(ctx(1), a, f);
      const e = r.events.find((x) => x.type === 'attack' && x.actor.startsWith('a:'));
      return e && e.type === 'attack' ? e.damage : 0;
    };
    // 방어는 높고 마법 방어는 낮은 적: 마법사가 더 아프게 때린다
    expect(dmg('nox', 40, 2)).toBeGreaterThan(dmg('rusk', 40, 2));
    // 방어는 낮고 마법 방어는 높은 적: 전사가 더 아프게 때린다
    expect(dmg('rusk', 2, 40)).toBeGreaterThan(dmg('nox', 2, 40));
  });

  it('돌격 명령이 걸린 부대는 더 많은 피해를 준다', () => {
    const sa1 = a();
    const sa2 = a();
    sa2.orderEffects = { damageMult: 1.3 };
    const dmg = (sq: typeof sa1) =>
      resolveEngagement(ctx(11), sq, b()).events.reduce(
        (s, e) => s + (e.type === 'attack' && e.actor.startsWith('a:') ? e.damage : 0),
        0,
      );
    expect(dmg(sa2)).toBeGreaterThanOrEqual(dmg(sa1));
  });
});

describe('구조 규칙: 규칙 코드는 화면(Phaser)을 모른다', () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : [];
    });
  for (const dir of ['src/core', 'src/state', 'src/events', 'tools']) {
    it(`${dir}는 phaser를 import하지 않는다`, () => {
      for (const f of walk(dir)) {
        const text = readFileSync(f, 'utf-8');
        expect(text, f).not.toMatch(/from\s+['"]phaser['"]/);
        expect(text, f).not.toMatch(/['"][./]*\/?view\//);
      }
    });
  }
  it('src/core는 data 폴더의 JSON을 직접 import하지 않는다 (데이터는 인자로 받는다)', () => {
    for (const f of walk('src/core')) {
      expect(readFileSync(f, 'utf-8'), f).not.toMatch(/from\s+['"][./]*\/data(\/[^'"]*)?['"]/);
    }
  });
});

describe('편성 편집', () => {
  const base = () => structuredClone(gameData.presets.defaultFormation);
  it('편성 밖 용병을 빈 자리에 놓는다', async () => {
    const { placeMerc, findMerc } = await import('../src/core/formation');
    const f = placeMerc(base(), 'rusk', { squad: 2, row: 1, col: 0 });
    expect(findMerc(f, 'rusk')).toEqual({ squad: 2, row: 1, col: 0 });
    expect(findMerc(base(), 'rusk')).toBeNull(); // 원본은 그대로
  });
  it('이미 편성된 용병은 옮겨지고(복사 아님), 점유 중인 자리와는 서로 바뀐다', async () => {
    const { placeMerc, findMerc } = await import('../src/core/formation');
    const f0 = base();
    const leon = findMerc(f0, 'leon')!;
    const vega = findMerc(f0, 'vega')!;
    const f = placeMerc(f0, 'leon', vega);
    expect(findMerc(f, 'leon')).toEqual(vega);
    expect(findMerc(f, 'vega')).toEqual(leon);
    const total = (s: typeof f) => s.reduce((n, x) => n + x.members.length, 0);
    expect(total(f)).toBe(total(f0));
  });
  it('편성 밖 용병이 점유 자리에 오면 원래 용병은 후보로 돌아간다', async () => {
    const { placeMerc, findMerc } = await import('../src/core/formation');
    const f0 = base();
    const at = findMerc(f0, 'elda')!;
    const f = placeMerc(f0, 'gar', at);
    expect(findMerc(f, 'elda')).toBeNull();
    expect(findMerc(f, 'gar')).toEqual(at);
  });
  it('전술 칸을 클래스 전술 목록에서 순환한다', async () => {
    const { cycleTactic, findMerc, memberAt } = await import('../src/core/formation');
    const f0 = base();
    const at = findMerc(f0, 'hale')!;
    const f1 = cycleTactic(idx, f0, at, 0);
    const t1 = memberAt(f1, at)!.tactics!;
    expect(t1[0]).not.toBe('t_power_weak');
    expect(idx.cls('warrior').tacticPool).toContain(t1[0]);
    const f2 = cycleTactic(idx, f0, at, 1); // 둘째 칸: 목록을 돌다가 '없음'도 나온다
    expect(memberAt(f2, at)!.tactics!.length).toBe(2);
  });
});
