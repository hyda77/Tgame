import { describe, expect, it } from 'vitest';
import { resolveEngagement } from '../src/core/combat';
import { EngagementMods } from '../src/core/passives';
import { gameData } from '../src/data';
import { validateGameData } from '../src/core/dataIndex';
import { indexData } from '../src/core/dataIndex';
import { ctx, idx, squad } from './helpers';

/** 팩션 패시브를 뺀 데이터: 군집·우두머리 규칙만 따로 확인한다 */
const plain = indexData({ ...gameData, factions: [] });

const mk = (side: 'player' | 'enemy', id: string, members: { merc: string; row: number; col: number }[]) => squad(side, id, { members });
const human = () => mk('player', 'p', [{ merc: 'borg', row: 0, col: 1 }]);

describe('마물 데이터', () => {
  it('데이터 검사를 통과하고, 마물은 클래스·직업 없이 가상 클래스로 전투에 들어온다', () => {
    expect(validateGameData(gameData)).toEqual([]);
    const g = mk('enemy', 'g', [{ merc: 'goblin', row: 0, col: 1 }]);
    expect(g.members[0].monster?.species).toBe('goblin');
    expect(g.members[0].passives).toEqual([]);
    expect(idx.cls(g.members[0].classId).basicSkill).toBe('attack:goblin');
  });
});

describe('군집', () => {
  const goblins = (n: number) =>
    mk('enemy', 'g', Array.from({ length: n }, (_, i) => ({ merc: 'goblin', row: i < 3 ? 0 : 1, col: i % 3 })));

  it('같은 종족이 많을수록 공격·방어가 오르고 상한이 있다 (마법 방어는 제외)', () => {
    const solo = goblins(1);
    const pack = goblins(3);
    const big = goblins(6);
    const ms = new EngagementMods(plain, human(), solo);
    const mp = new EngagementMods(plain, human(), pack);
    const mb = new EngagementMods(plain, human(), big);
    const base = solo.members[0].atk;
    expect(ms.stat(solo.members[0], 'atk', 1)).toBeCloseTo(base, 5);
    expect(mp.stat(pack.members[0], 'atk', 1)).toBeCloseTo(base * 1.12, 5); // 동료 2마리 × 6%
    expect(mb.stat(big.members[0], 'atk', 1)).toBeCloseTo(base * 1.3, 5); // 상한 30%
    expect(mp.stat(pack.members[0], 'mdef', 1)).toBeCloseTo(pack.members[0].mdef, 5);
  });

  it('쓰러진 동료는 세지 않는다 (줄어들면 약해진다)', () => {
    const pack = goblins(3);
    const m = new EngagementMods(plain, human(), pack);
    pack.members[1].status = 'wounded';
    expect(m.stat(pack.members[0], 'atk', 1)).toBeCloseTo(pack.members[0].atk * 1.06, 5);
  });

  it('다른 종족끼리는 군집이 되지 않는다', () => {
    const mixed = mk('enemy', 'm', [{ merc: 'goblin', row: 0, col: 0 }, { merc: 'orc', row: 0, col: 1 }, { merc: 'skeleton', row: 0, col: 2 }]);
    const m = new EngagementMods(plain, human(), mixed);
    expect(m.stat(mixed.members[0], 'atk', 1)).toBeCloseTo(mixed.members[0].atk, 5);
  });
});

describe('우두머리', () => {
  const horde = () => mk('enemy', 'h', [
    { merc: 'orc_chief', row: 0, col: 1 }, { merc: 'orc', row: 0, col: 0 }, { merc: 'orc', row: 0, col: 2 },
  ]);

  it('우두머리가 살아 있으면 울부짖기로 아군 공격이 오른다 (군집과 함께)', () => {
    const h = horde();
    const m = new EngagementMods(plain, human(), h);
    // 오크: 군집(같은 종족 오크 2마리 동료 × 5%) × 울부짖기 1.12
    expect(m.stat(h.members[1], 'atk', 1)).toBeCloseTo(h.members[1].atk * 1.1 * 1.12, 5);
  });

  it('우두머리가 쓰러지면 무리가 약해진다: 군집·울부짖기가 사라지고 공격·방어 ×0.9', () => {
    const h = horde();
    const m = new EngagementMods(plain, human(), h);
    h.members[0].status = 'wounded';
    expect(m.stat(h.members[1], 'atk', 1)).toBeCloseTo(h.members[1].atk * 0.9, 5);
    expect(m.stat(h.members[1], 'def', 1)).toBeCloseTo(h.members[1].def * 0.9, 5);
  });

  it('우두머리가 없던 부대는 약해지지 않는다', () => {
    const p = mk('enemy', 'p', [{ merc: 'orc', row: 0, col: 1 }]);
    const m = new EngagementMods(plain, human(), p);
    expect(m.stat(p.members[0], 'atk', 1)).toBeCloseTo(p.members[0].atk, 5);
  });
});

describe('본능', () => {
  const noEva = (s: ReturnType<typeof mk>) => { for (const m of s.members) { m.eva = 0; m.crit = 0; } return s; };

  it('돌진·강타: 1라운드에만 피해가 늘어난다', () => {
    const a = noEva(human());
    a.members[0].hp = a.members[0].maxHp = 99999;
    const d = noEva(mk('enemy', 'd', [{ merc: 'orc', row: 0, col: 1 }]));
    const r = resolveEngagement(ctx(1), a, d);
    const hits = r.events.filter((e) => e.type === 'attack' && e.actor === d.members[0].uid).map((e) => (e.type === 'attack' ? e.damage : 0));
    expect(hits[0]).toBeGreaterThan(hits[1] * 1.2); // 돌진 ×1.4
  });

  it('재생: 매 라운드 시작에 최대 체력의 10%를 회복한다', () => {
    const a = noEva(human());
    a.members[0].atk = 1;
    const d = noEva(mk('enemy', 'd', [{ merc: 'troll', row: 0, col: 1 }]));
    d.members[0].hp = 50;
    const r = resolveEngagement(ctx(1), a, d);
    const regens = r.events.filter((e) => e.type === 'note' && e.heal && e.target === d.members[0].uid);
    expect(regens.length).toBe(2);
    expect(regens[0].type === 'note' && regens[0].amount).toBe(Math.round(d.members[0].maxHp * 0.1));
  });

  it('흡혈: 준 피해의 일부를 회복한다', () => {
    const a = noEva(human());
    a.members[0].hp = a.members[0].maxHp = 9999;
    const d = noEva(mk('enemy', 'd', [{ merc: 'ghoul', row: 0, col: 1 }]));
    d.members[0].hp = 10;
    d.members[0].spd = 99;
    const r = resolveEngagement(ctx(1), a, d);
    expect(r.events.some((e) => e.type === 'note' && e.heal && e.target === d.members[0].uid && e.line.includes('흡혈'))).toBe(true);
  });
});

describe('체형: 비행', () => {
  it('근접 공격은 비행 마물에게 잘 빗나가고, 원거리는 영향이 없다', () => {
    const count = (merc: string) => {
      let evaded = 0;
      for (let seed = 1; seed <= 60; seed++) {
        const a = mk('player', 'a', [{ merc, row: 0, col: 1 }]);
        a.members[0].hp = a.members[0].maxHp = 99999;
        const d = mk('enemy', 'd', [{ merc: 'wyvern', row: 0, col: 1 }]);
        d.members[0].hp = d.members[0].maxHp = 99999;
        d.members[0].eva = 0;
        d.members[0].atk = 1;
        const r = resolveEngagement(ctx(seed), a, d);
        evaded += r.events.filter((e) => e.type === 'attack' && e.actor === a.members[0].uid && e.evaded).length;
      }
      return evaded;
    };
    expect(count('borg')).toBeGreaterThan(count('mira') + 10); // borg 근접, mira 궁수
  });
});

describe('마물 전투 전체', () => {
  it('마물 부대가 싸워서 결판이 나고 오류가 없다', () => {
    const a = mk('player', 'a', [{ merc: 'borg', row: 0, col: 0 }, { merc: 'rusk', row: 0, col: 1 }, { merc: 'elda', row: 1, col: 1 }]);
    const d = mk('enemy', 'd', [
      { merc: 'orc_chief', row: 0, col: 1 }, { merc: 'orc', row: 0, col: 0 }, { merc: 'goblin_archer', row: 1, col: 1 }, { merc: 'goblin', row: 0, col: 2 },
    ]);
    const r = resolveEngagement(ctx(7), a, d);
    expect(r.events.at(-1)?.type).toBe('end');
    expect(r.events.some((e) => e.type === 'attack' && e.actor === d.members[0].uid)).toBe(true);
  });
});

describe('팩션 패시브 (오크·고블린 연합)', () => {
  const human = () => squad('player', 'h', { members: [{ merc: 'leon', row: 0, col: 0 }] });
  const mk = (ids: string[]) => squad('enemy', 'e', { members: ids.map((merc, i) => ({ merc, row: i < 2 ? 0 : 1, col: i % 3 })) });
  it('연합 마물이 2마리 이상일 때만 켜진다: 방어가 낮아지고 1라운드 피해가 늘어난다', () => {
    const solo = mk(['orc']);
    const pair = mk(['orc', 'goblin_archer']);
    const off = new EngagementMods(plain, human(), pair);
    const one = new EngagementMods(idx, human(), solo);
    const on = new EngagementMods(idx, human(), pair);
    const orcPair = pair.members[0];
    expect(on.stat(orcPair, 'def', 1)).toBeLessThan(off.stat(orcPair, 'def', 1));
    expect(one.stat(solo.members[0], 'def', 1)).toBe(plain && new EngagementMods(plain, human(), solo).stat(solo.members[0], 'def', 1));
    expect(on.monsters.damageMult(orcPair, 1)).toBeGreaterThan(off.monsters.damageMult(orcPair, 1));
    expect(on.monsters.damageMult(orcPair, 2)).toBe(1);
  });
  it('다른 팩션 마물은 영향을 받지 않는다', () => {
    const undead = mk(['skeleton', 'ghoul']);
    const a = new EngagementMods(idx, human(), undead);
    const b = new EngagementMods(plain, human(), undead);
    expect(a.stat(undead.members[0], 'def', 1)).toBe(b.stat(undead.members[0], 'def', 1));
  });
  it('오크 대족장이 데이터에 있고 우두머리다', () => {
    const w = idx.monster('orc_warlord')!;
    expect(w.leader).toBe(true);
    expect(w.faction).toBe('orc_goblin');
  });
});

describe('어둠 동맹: 되살아남·리치·죽음의 기사', () => {
  const human = () => squad('player', 'h', { members: [{ merc: 'leon', row: 0, col: 0 }, { merc: 'borg', row: 0, col: 1 }] });
  it('언데드 2마리 이상이면 쓰러질 때 한 번 되살아난다', () => {
    const foe = squad('enemy', 'e', { members: [{ merc: 'skeleton', row: 0, col: 0 }, { merc: 'skeleton', row: 0, col: 1 }] });
    foe.members[0].hp = 1;
    const r = resolveEngagement(ctx(1), human(), foe);
    const note = r.events.find((e) => e.type === 'note' && e.revive);
    expect(note).toBeTruthy();
    if (note?.type === 'note') expect(note.targetHp).toBe(Math.round(foe.members[0].maxHp * 0.3));
    // 같은 개체가 두 번 되살아나지는 않는다
    const revives = r.events.filter((e) => e.type === 'note' && e.revive && e.target === foe.members[0].uid);
    expect(revives.length).toBeLessThanOrEqual(1);
  });
  it('혼자 있는 언데드는 되살아나지 않는다', () => {
    const foe = squad('enemy', 'e', { members: [{ merc: 'skeleton', row: 0, col: 0 }] });
    foe.members[0].hp = 1;
    const r = resolveEngagement(ctx(1), human(), foe);
    expect(r.events.some((e) => e.type === 'note' && e.revive)).toBe(false);
  });
  it('리치와 죽음의 기사는 어둠 동맹 우두머리다', () => {
    for (const id of ['lich', 'death_knight']) {
      const d = idx.monster(id)!;
      expect(d.leader).toBe(true);
      expect(d.faction).toBe('undead');
    }
  });
  it('리치는 교전 시작에 해골을 소환한다', () => {
    const foe = squad('enemy', 'e', { members: [{ merc: 'lich', row: 1, col: 0 }] });
    const r = resolveEngagement(ctx(1), human(), foe);
    expect(r.events.filter((e) => e.type === 'spawn').length).toBe(2);
  });
});

describe('팩션 패시브: 도적단 후퇴 (사람 적)', () => {
  const foeOf = (ids: string[]) => squad('enemy', 'e', { members: ids.map((merc, i) => ({ merc, row: 0, col: i })) });
  const human = () => squad('player', 'h', { members: [{ merc: 'leon', row: 0, col: 0 }] });
  it('도적단원이 2명 이상이고 체력이 40% 이하면 회피가 오른다', () => {
    const f = foeOf(['e_boss', 'e_shield']);
    const mods = new EngagementMods(idx, human(), f);
    const m = f.members[0];
    const full = mods.stat(m, 'eva', 1);
    m.hp = Math.floor(m.maxHp * 0.3);
    expect(mods.stat(m, 'eva', 1)).toBe(full + 3);
  });
  it('혼자면 켜지지 않는다', () => {
    const f = foeOf(['e_boss']);
    const mods = new EngagementMods(idx, human(), f);
    const m = f.members[0];
    const full = mods.stat(m, 'eva', 1);
    m.hp = 1;
    expect(mods.stat(m, 'eva', 1)).toBe(full);
  });
});

describe('팩션 패시브: 왕국군 (사람 적)', () => {
  const human = () => squad('player', 'h', { members: [{ merc: 'leon', row: 0, col: 0 }] });
  const mk = (ids: [string, number, number][]) => squad('enemy', 'e', { members: ids.map(([merc, row, col]) => ({ merc, row, col })) });
  it('왕국군 2명 이상이면 속도가 느려지고, 지휘관이 있으면 공격·방어가 오른다', () => {
    const withCmd = mk([['k_guard', 0, 0], ['k_commander', 0, 1]]);
    const noCmd = mk([['k_guard', 0, 0], ['k_knight', 0, 1]]);
    const solo = mk([['k_guard', 0, 0]]);
    const a = new EngagementMods(idx, human(), withCmd);
    const b = new EngagementMods(idx, human(), noCmd);
    const c = new EngagementMods(idx, human(), solo);
    expect(a.stat(withCmd.members[0], 'spd', 1)).toBeCloseTo(c.stat(solo.members[0], 'spd', 1) * 0.93);
    expect(a.stat(withCmd.members[0], 'def', 1)).toBeGreaterThan(b.stat(noCmd.members[0], 'def', 1));
  });
  it('방진: 앞줄만 받는 피해가 줄어든다', () => {
    const f = mk([['k_guard', 0, 0], ['k_archer', 1, 0]]);
    const mods = new EngagementMods(idx, human(), f);
    expect(mods.monsters.factionTakenMult(f.members[0])).toBe(0.95);
    expect(mods.monsters.factionTakenMult(f.members[1])).toBe(1);
  });
});

describe('팩션 패시브: 늪지·제국 잔재·교단, 야생 대장', () => {
  const human = () => squad('player', 'h', { members: [{ merc: 'leon', row: 0, col: 0 }, { merc: 'borg', row: 0, col: 1 }] });
  const mk = (ids: [string, number, number][]) => squad('enemy', 'e', { members: ids.map(([merc, row, col]) => ({ merc, row, col })) });
  it('늪지: 2마리 이상이면 방어 +10%', () => {
    const f = mk([['lizardfolk', 0, 0], ['kobold', 1, 0]]);
    const solo = mk([['lizardfolk', 0, 0]]);
    const a = new EngagementMods(idx, human(), f);
    const b = new EngagementMods(idx, human(), solo);
    expect(a.stat(f.members[0], 'def', 1)).toBeCloseTo(b.stat(solo.members[0], 'def', 1) * 1.1);
  });
  it('제국 잔재: 개체가 처음 맞는 피해만 줄어든다', () => {
    const f = mk([['imperial_legionnaire', 0, 0]]);
    const mods = new EngagementMods(idx, human(), f);
    expect(mods.monsters.firstHitMult(f.members[0])).toBe(0.8);
    expect(mods.monsters.firstHitMult(f.members[0])).toBe(1);
  });
  it('교단: 쓰러진 아군이 늘수록 공격이 오르고, 소환 횟수가 늘어난다', () => {
    const f = mk([['c_zealot', 0, 0], ['c_fanatic', 0, 1], ['c_priest', 1, 0]]);
    const mods = new EngagementMods(idx, human(), f);
    const base = mods.stat(f.members[0], 'atk', 1);
    f.members[2].status = 'wounded';
    expect(mods.stat(f.members[0], 'atk', 1)).toBeCloseTo(base * 1.05);
    const p = mk([['high_priest', 1, 0], ['c_zealot', 0, 0]]);
    expect(new EngagementMods(idx, human(), p).monsters.summonExtra(p.members[0])).toBe(1);
  });
  it('야생 대장 4종, 도마뱀족 족장, 제국 유령 장군, 대사제장이 데이터에 있다', () => {
    for (const id of ['hydra_alpha', 'troll_king', 'giant_slime', 'wyvern_alpha', 'lizard_chief', 'imperial_ghost_general', 'high_priest']) {
      expect(idx.monster(id)?.leader).toBe(true);
    }
    expect(idx.monster('hydra_alpha')!.attack.hits).toBe(3);
  });
});
