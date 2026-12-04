import { describe, expect, it } from 'vitest';
import { resolveEngagement } from '../src/core/combat';
import { EngagementMods } from '../src/core/passives';
import { ctx, idx, squad } from './helpers';

const mk = (side: 'player' | 'enemy', id: string, members: { merc: string; row: number; col: number }[]) => squad(side, id, { members });

describe('유니크 효과: 처치 시 연쇄 (참철일섬)', () => {
  it('쓰러뜨리면 다음 적에게 곧바로 추가 공격을 한다', () => {
    const a = mk('player', 'a', [{ merc: 'rusk', row: 0, col: 1 }]);
    const d = mk('enemy', 'd', [{ merc: 'e_thug', row: 0, col: 0 }, { merc: 'e_thug', row: 0, col: 1 }, { merc: 'e_thug', row: 0, col: 2 }]);
    a.members[0].actives = ['ss_skill'];
    a.members[0].spd = 99; // 먼저 움직인다
    for (const m of d.members) m.hp = 1;
    const r = resolveEngagement(ctx(1), a, d);
    expect(r.log.some((l) => l.includes('[연쇄]'))).toBe(true);
  });

  it('한 행동에 연쇄는 1회만 (연쇄로 쓰러뜨려도 또 이어지지 않는다)', () => {
    const a = mk('player', 'a', [{ merc: 'rusk', row: 0, col: 1 }]);
    const d = mk('enemy', 'd', [{ merc: 'e_thug', row: 0, col: 0 }, { merc: 'e_thug', row: 0, col: 1 }, { merc: 'e_thug', row: 0, col: 2 }]);
    a.members[0].actives = ['ss_skill'];
    a.members[0].spd = 99;
    for (const m of d.members) m.hp = 1;
    const r = resolveEngagement(ctx(1), a, d);
    const firstActions = r.events.filter((e) => e.type === 'attack' && e.actor === a.members[0].uid && e.round === 1);
    // 1라운드: 처음 공격 1회 + 연쇄 1회 = 2번 (3명을 모두 쓰러뜨리지 못한다)
    expect(firstActions.length).toBe(2);
  });

  it('쓰러뜨리지 못하면 연쇄하지 않는다', () => {
    const a = mk('player', 'a', [{ merc: 'rusk', row: 0, col: 1 }]);
    const d = mk('enemy', 'd', [{ merc: 'e_thug', row: 0, col: 0 }, { merc: 'e_thug', row: 0, col: 1 }]);
    a.members[0].actives = ['ss_skill'];
    a.members[0].atk = 1;
    for (const m of d.members) m.hp = 9999;
    const r = resolveEngagement(ctx(1), a, d);
    expect(r.log.some((l) => l.includes('[연쇄]'))).toBe(false);
  });
});

describe('유니크 효과: 처치 시 성장 (검성 2단계 패시브)', () => {
  it('쓰러뜨릴 때마다 공격 +10%가 쌓인다', () => {
    const a = mk('player', 'a', [{ merc: 'rusk', row: 0, col: 1 }]);
    const d = mk('enemy', 'd', [{ merc: 'e_thug', row: 0, col: 1 }]);
    a.members[0].passives = ['ss_p2'];
    const m = new EngagementMods(idx, a, d);
    const base = a.members[0].atk;
    expect(m.stat(a.members[0], 'atk', 1)).toBeCloseTo(base, 5);
    m.onKill(a.members[0]);
    expect(m.stat(a.members[0], 'atk', 1)).toBeCloseTo(base * 1.1, 5);
    m.onKill(a.members[0]);
    expect(m.stat(a.members[0], 'atk', 1)).toBeCloseTo(base * 1.21, 5);
  });

  it('성장 패시브가 없으면 쌓이지 않는다', () => {
    const a = mk('player', 'a', [{ merc: 'rusk', row: 0, col: 1 }]);
    const d = mk('enemy', 'd', [{ merc: 'e_thug', row: 0, col: 1 }]);
    const m = new EngagementMods(idx, a, d);
    m.onKill(a.members[0]);
    expect(m.stat(a.members[0], 'atk', 1)).toBeCloseTo(a.members[0].atk, 5);
  });
});

describe('유니크 효과: 보호막 (방벽 전개)', () => {
  const run = (withShield: boolean) => {
    const a = mk('player', 'a', [{ merc: 'rusk', row: 0, col: 0 }, { merc: 'rusk', row: 1, col: 1 }]);
    const d = mk('enemy', 'd', [{ merc: 'e_thug', row: 0, col: 1 }]);
    const [tank, ally] = a.members;
    tank.maxHp = tank.hp = 1000;
    tank.spd = 99;
    ally.maxHp = 300;
    ally.hp = 150; // 체력 70% 미만이어야 방벽 전개를 쓴다
    tank.actives = withShield ? ['ag_skill'] : [];
    tank.atk = 1;
    ally.atk = 1;
    const r = resolveEngagement(ctx(1), a, d);
    return { r, loss: 1000 - tank.hp + (150 - ally.hp) };
  };
  it('아군 전체가 보호막을 받아 같은 공격에도 체력을 덜 잃는다', () => {
    const base = run(false);
    const shielded = run(true);
    expect(shielded.r.log.some((l) => l.includes('방벽 전개'))).toBe(true);
    expect(shielded.loss).toBeLessThan(base.loss);
  });
});

describe('유니크 효과: 대상 지정 불가 (존재 말소)', () => {
  const run = (stealth: boolean) => {
    const a = mk('player', 'a', [{ merc: 'rusk', row: 0, col: 0 }, { merc: 'rusk', row: 0, col: 1 }]);
    const d = mk('enemy', 'd', [{ merc: 'e_thug', row: 0, col: 1 }]);
    const [ph, other] = a.members;
    ph.hp = ph.maxHp = 5;
    other.hp = other.maxHp = 9999;
    ph.passives = stealth ? ['ph_p1'] : [];
    d.members[0].spd = 99;
    return { r: resolveEngagement(ctx(1), a, d), ph };
  };
  it('1라운드에는 적의 단일 공격이 팬텀 대신 다른 아군을 노린다', () => {
    const s = run(true);
    const first = s.r.events.find((e) => e.type === 'attack' && e.round === 1 && e.actor !== s.ph.uid && (e as { target?: string }).target !== undefined);
    expect(first).toBeDefined();
    expect((first as { target: string }).target).not.toBe(s.ph.uid);
  });
  it('존재 말소가 없으면 같은 상황에서 팬텀이 노려진다 (비교)', () => {
    const s = run(false);
    const first = s.r.events.find((e) => e.type === 'attack' && e.round === 1 && e.actor !== s.ph.uid && (e as { target?: string }).target !== undefined);
    expect((first as { target: string }).target).toBe(s.ph.uid);
  });
});

describe('유니크 효과: 일괄 부활 (대기적)', () => {
  it('쓰러진 아군이 있으면 체력 50%로 되살린다 (한 교전에 1회)', () => {
    const a = mk('player', 'a', [{ merc: 'rusk', row: 1, col: 0 }, { merc: 'rusk', row: 0, col: 1 }, { merc: 'rusk', row: 0, col: 2 }]);
    const d = mk('enemy', 'd', [{ merc: 'e_thug', row: 0, col: 1 }]);
    const [sr, dead1, dead2] = a.members;
    sr.actives = ['sr_skill'];
    sr.spd = 99;
    for (const m of [dead1, dead2]) {
      m.status = 'wounded';
      m.hp = 0;
    }
    d.members[0].atk = 1;
    const r = resolveEngagement(ctx(1), a, d);
    expect(r.log.filter((l) => l.includes('되살아남')).length).toBe(2);
    expect(dead1.status).toBe('ok');
    expect(dead1.hp).toBeGreaterThan(0);
  });
});

describe('유니크 효과: 아군 일제 공격 (군단관통)', () => {
  it('아군 근접 전투원이 이어서 공격한다 (한 교전에 1회)', () => {
    const a = mk('player', 'a', [{ merc: 'rusk', row: 0, col: 0 }, { merc: 'rusk', row: 0, col: 1 }]);
    const d = mk('enemy', 'd', [{ merc: 'e_thug', row: 0, col: 1 }]);
    a.members[0].actives = ['px_skill'];
    a.members[0].spd = 99;
    d.members[0].hp = d.members[0].maxHp = 99999;
    const r = resolveEngagement(ctx(1), a, d);
    expect(r.log.filter((l) => l.includes('[일제]')).length).toBe(1);
  });
});

describe('유니크 효과: 체력 비율 낮은 적부터 (죽음의 행렬)', () => {
  it('체력 수치가 높아도 비율이 낮은 적을 먼저 노린다', () => {
    const a = mk('player', 'a', [{ merc: 'rusk', row: 0, col: 1 }]);
    const d = mk('enemy', 'd', [{ merc: 'e_thug', row: 0, col: 0 }, { merc: 'e_thug', row: 0, col: 2 }]);
    a.members[0].actives = ['ph_skill'];
    a.members[0].spd = 99;
    const [x, y] = d.members;
    x.maxHp = x.hp = 100; // 비율 100%, 수치 낮음
    y.maxHp = 5000;
    y.hp = 1000; // 비율 20%, 수치 높음
    const r = resolveEngagement(ctx(1), a, d);
    const first = r.events.find((e) => e.type === 'attack' && e.actor === a.members[0].uid) as { target: string };
    expect(first.target).toBe(y.uid);
  });
});
