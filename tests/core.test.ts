import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { chooseAction, legalEnemyTargets } from '../src/core/tactics';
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

  it('쿨다운 중인 스킬은 쓰지 않는다', () => {
    const me = squad('player', 'me', { members: [{ merc: 'hale', row: 0, col: 1, tactics: ['t_power_front'] }] });
    const foe = squad('enemy', 'f', { members: [{ merc: 'e_thug', row: 0, col: 1 }] });
    expect(chooseAction(idx, me.members[0], me, foe, 1)!.skillId).toBe('power_strike');
    me.members[0].cooldowns['power_strike'] = 1;
    expect(chooseAction(idx, me.members[0], me, foe, 1)!.skillId).toBe('slash');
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

  it('상성이 유리하면 배율이 1보다 크다', () => {
    const sa = squad('player', 'a', { members: [{ merc: 'hale', row: 0, col: 1 }] }); // 근접 vs 궁병
    const sb = squad('enemy', 'b', { members: [{ merc: 'e_hunter', row: 0, col: 1 }] });
    const r = resolveEngagement(ctx(2), sa, sb);
    const first = r.events.find((e) => e.type === 'attack' && e.actor === sa.members[0].uid);
    expect(first && first.type === 'attack' && first.mult).toBeGreaterThan(1);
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
    expect(dmg(sa2)).toBeGreaterThan(dmg(sa1));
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
