import { describe, expect, it } from 'vitest';
import { Battle } from '../src/core/battle';
import { gameData } from '../src/data';

const setups = gameData.presets.defaultFormation;
const newBattle = (seed = 1) => new Battle(gameData, 'stage1', setups, seed);

/** 양쪽을 AI로 끝까지 돌린다 */
function playOut(b: Battle): void {
  while (b.state.result === 'ongoing') {
    b.autoPlaySide('player');
    if (b.state.result !== 'ongoing') break;
    b.endPlayerPhase();
    b.autoPlaySide('enemy');
    b.endEnemyPhase();
  }
}

describe('전투 시작', () => {
  it('아군 3부대, 적 3부대가 배치된다', () => {
    const b = newBattle();
    expect(b.squadsOf('player')).toHaveLength(3);
    expect(b.squadsOf('enemy')).toHaveLength(3);
    expect(b.state.turn).toBe(1);
    expect(b.state.phase).toBe('player');
    expect(b.state.result).toBe('ongoing');
  });
});

describe('이동', () => {
  it('부대 이동력은 가장 느린 용병 기준: 1부대(탱커 2, 전사 3, 치유사 2) = 2', () => {
    const b = newBattle();
    const p1 = b.squad('p1'); // (3,8)
    expect(b.moveRange(p1)).toBe(2);
    const moves = b.legalMoves(p1);
    expect(moves.has('2,7')).toBe(true); // 바위를 돌아 2칸
    expect(moves.has('2,6')).toBe(false); // 3칸은 못 감
    expect(moves.has('3,7')).toBe(false); // (3,7)은 바위
  });

  it('빠른 용병만 있으면 부대가 빠르고, 느린 용병이 섞이면 느려진다', async () => {
    const { buildSquad } = await import('../src/core/formation');
    const b = newBattle();
    const fast = buildSquad(b.idx, 'player', 'f', 'f', { x: 7, y: 8 }, { members: [{ merc: 'fin', row: 0, col: 0 }, { merc: 'kei', row: 1, col: 0 }] });
    const mixed = buildSquad(b.idx, 'player', 'm', 'm', { x: 7, y: 8 }, { members: [{ merc: 'fin', row: 0, col: 0 }, { merc: 'tam', row: 0, col: 1 }] });
    b.state.squads.push(fast, mixed);
    expect(b.moveRange(fast)).toBe(4); // 핀 5, 케이스 4 → 4
    expect(b.moveRange(mixed)).toBe(2); // 탐 2
    mixed.members[1].status = 'wounded'; // 느린 용병이 쓰러지면 빨라진다
    expect(b.moveRange(mixed)).toBe(5);
  });

  it('턴당 한 번만 이동하고, 갈 수 없는 칸은 거부한다', () => {
    const b = newBattle();
    expect(b.moveSquad('p1', { x: 3, y: 4 }).ok).toBe(false);
    expect(b.moveSquad('p1', { x: 2, y: 7 }).ok).toBe(true);
    expect(b.moveSquad('p1', { x: 2, y: 6 }).ok).toBe(false);
  });

  it('적 차례에는 아군을 움직일 수 없다', () => {
    const b = newBattle();
    b.endPlayerPhase();
    expect(b.moveSquad('p1', { x: 2, y: 7 }).ok).toBe(false);
  });
});

describe('교전 시작 조건', () => {
  it('맞닿지 않으면 공격할 수 없다', () => {
    const b = newBattle();
    expect(b.attack('p1', 'e1').ok).toBe(false);
  });

  it('맞닿으면 공격하고, 공격 뒤 행동이 끝난다', () => {
    const b = newBattle();
    b.squad('p1').pos = { x: 3, y: 2 }; // e1(3,1) 바로 아래
    const r = b.attack('p1', 'e1');
    expect(r.ok).toBe(true);
    expect(b.state.history).toHaveLength(1);
    expect(b.squad('p1').acted).toBe(true);
    expect(b.attack('p1', 'e1').ok).toBe(false);
  });

  it('적과 맞닿아 있으면 이동력이 1로 줄어든다', () => {
    const b = newBattle();
    b.squad('p1').pos = { x: 3, y: 2 };
    expect(b.moveRange(b.squad('p1'))).toBe(1);
  });
});

describe('전장 명령', () => {
  it('횟수가 제한되고, 한 부대에 한 번만, 이동 전에만 쓸 수 있다', () => {
    const b = newBattle();
    expect(b.state.orderUses['charge']).toBe(2);
    expect(b.useOrder('charge', 'p1').ok).toBe(true);
    expect(b.useOrder('charge', 'p1').ok).toBe(false); // 같은 부대 중복
    expect(b.useOrder('charge', 'p2').ok).toBe(true);
    expect(b.useOrder('charge', 'p3').ok).toBe(false); // 횟수 소진
    expect(b.state.orderUses['charge']).toBe(0);
    expect(b.useOrder('retreat', 'p3').ok).toBe(true);
    b.moveSquad('p3', { x: 6, y: 6 });
    expect(b.useOrder('retreat', 'p3').ok).toBe(false);
  });

  it('돌격은 이동력 +1', () => {
    const b = newBattle();
    const before = b.moveRange(b.squad('p1'));
    b.useOrder('charge', 'p1');
    expect(b.moveRange(b.squad('p1'))).toBe(before + 1);
  });

  it('후퇴는 교전 중에도 멀리 빠질 수 있지만 공격은 못 한다', () => {
    const b = newBattle();
    b.squad('p1').pos = { x: 3, y: 2 };
    expect(b.moveRange(b.squad('p1'))).toBe(1);
    b.useOrder('retreat', 'p1');
    expect(b.moveRange(b.squad('p1'))).toBe(4); // 가장 느린 용병 2 + 후퇴 보너스 2
    expect(b.attackableTargets(b.squad('p1'))).toHaveLength(0);
  });

  it('명령 효과는 다음 턴에 사라진다', () => {
    const b = newBattle();
    b.useOrder('charge', 'p1');
    b.endPlayerPhase();
    b.endEnemyPhase();
    expect(b.squad('p1').orderEffects).toEqual({});
    expect(b.state.turn).toBe(2);
  });
});

describe('승패', () => {
  it('적이 전멸하면 승리', () => {
    const b = newBattle();
    for (const e of b.squadsOf('enemy')) for (const m of e.members) m.hp = 1;
    // 적 3부대를 모두 쓰러뜨릴 때까지 아군을 적 옆에 붙여 공격
    const ends: string[] = [];
    b.bus.on('battleEnd', (e) => ends.push(e.result));
    b.squad('p1').pos = { x: 3, y: 2 };
    b.squad('p2').pos = { x: 1, y: 1 }; // 바위(1,1)지만 테스트용 강제 배치
    b.squad('p3').pos = { x: 6, y: 1 };
    b.attack('p1', 'e1');
    b.attack('p2', 'e2');
    b.attack('p3', 'e3');
    expect(b.state.result).toBe('victory');
    expect(ends).toEqual(['victory']);
  });

  it('주인공 본인이 쓰러지면 부대원이 남아 있어도 즉시 패배', () => {
    const b = newBattle();
    const hero = b.squad('p1');
    const leon = hero.members.find((m) => m.isHero)!;
    leon.hp = 1;
    b.squad('e1').pos = { x: 3, y: 7 };
    hero.pos = { x: 3, y: 8 };
    b.state.phase = 'enemy';
    for (let i = 0; i < 6 && b.state.result === 'ongoing'; i++) {
      b.squad('e1').acted = false;
      b.attack('e1', 'p1');
    }
    expect(leon.status).toBe('wounded');
    expect(b.state.result).toBe('defeat');
  });

  it('defeatOn을 squad_wiped로 바꾸면 주인공 부대 전멸일 때만 패배 (난이도 옵션 여지)', () => {
    const data = structuredClone(gameData);
    data.rules.defeatOn = 'squad_wiped';
    const b = new Battle(data, 'stage1', setups, 1);
    const hero = b.squad('p1');
    hero.members.find((m) => m.isHero)!.status = 'wounded';
    b.squad('e1').pos = { x: 3, y: 7 };
    b.state.phase = 'enemy';
    b.attack('e1', 'p1');
    expect(hero.members.some((m) => m.status === 'ok')).toBe(true);
    expect(b.state.result === 'ongoing' || hero.members.every((m) => m.status === 'wounded')).toBe(true);
  });

  it('주인공 부대가 무너지면 패배 (다른 부대가 남아 있어도)', () => {
    const b = newBattle();
    const hero = b.squad('p1');
    for (const m of hero.members) m.hp = 1;
    b.squad('e1').pos = { x: 3, y: 7 };
    hero.pos = { x: 3, y: 8 };
    b.state.phase = 'enemy';
    // 적이 여러 번 공격해 주인공 부대를 쓰러뜨린다
    for (let i = 0; i < 5 && b.state.result === 'ongoing'; i++) {
      b.squad('e1').acted = false;
      b.attack('e1', 'p1');
    }
    expect(b.state.result).toBe('defeat');
    expect(b.squad('p2').members.some((m) => m.status === 'ok')).toBe(true);
  });

  it('쓰러진 용병은 중상 상태가 되고 부대에서 빠진다', () => {
    const b = newBattle();
    playOut(b);
    const downs = b.state.squads.flatMap((s) => s.members).filter((m) => m.status === 'wounded');
    for (const m of downs) expect(m.hp).toBe(0);
  });
});

describe('자동 진행', () => {
  it('양쪽 AI로 끝까지 돌리면 반드시 끝난다', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const b = newBattle(seed);
      playOut(b);
      expect(b.state.result).not.toBe('ongoing');
      expect(b.state.turn).toBeLessThanOrEqual(gameData.rules.maxTurns + 1);
    }
  });

  it('같은 시드면 같은 결과', () => {
    const a = newBattle(42);
    const b = newBattle(42);
    playOut(a);
    playOut(b);
    expect(a.state.result).toBe(b.state.result);
    expect(a.state.turn).toBe(b.state.turn);
    expect(a.state.stats).toEqual(b.state.stats);
  });

  it('피해/받은 피해 통계가 쌓인다', () => {
    const b = newBattle(3);
    playOut(b);
    const total = Object.values(b.state.stats).reduce((s, x) => s + x.damage, 0);
    const taken = Object.values(b.state.stats).reduce((s, x) => s + x.taken, 0);
    expect(total).toBeGreaterThan(0);
    expect(total).toBe(taken);
  });
});

describe('교전 예측', () => {
  it('확률의 합이 1이고, 실제 전투 상태와 난수를 건드리지 않는다', () => {
    const b = newBattle(5);
    b.squad('p1').pos = { x: 3, y: 2 };
    const before = JSON.stringify(b.state.squads);
    const rng = b.state.rngState;
    const p = b.predict('p1', 'e1', 30);
    expect(p.attackerWin + p.defenderWin + p.draw).toBeCloseTo(1, 5);
    expect(JSON.stringify(b.state.squads)).toBe(before);
    expect(b.state.rngState).toBe(rng);
    expect(b.state.history).toHaveLength(0);
  });
  it('같은 입력이면 같은 예측', () => {
    const b = newBattle(5);
    expect(b.predict('p1', 'e1', 20)).toEqual(b.predict('p1', 'e1', 20));
  });
  it('압도적인 쪽이 이긴다고 예측한다', () => {
    const b = newBattle(5);
    for (const m of b.squad('e1').members) m.hp = 1;
    const p = b.predict('p1', 'e1', 30);
    expect(p.attackerWin).toBeGreaterThan(0.9);
    expect(p.defenderDowns).toBeGreaterThan(2);
  });
});

describe('새 전장 명령 (집중 공격, 결사 항전)', () => {
  it('명령이 4종이고 횟수가 정해져 있다', () => {
    const b = newBattle();
    expect(Object.keys(b.state.orderUses).sort()).toEqual(['charge', 'focus', 'last_stand', 'retreat']);
    expect(b.state.orderUses['last_stand']).toBe(1);
    expect(b.useOrder('last_stand', 'p1').ok).toBe(true);
    expect(b.squad('p1').orderId).toBe('last_stand');
    expect(b.useOrder('last_stand', 'p2').ok).toBe(false);
  });

  it('집중 공격: 부대원이 모두 같은 적(체력 최저)을 노린다', async () => {
    const { resolveEngagement } = await import('../src/core/combat');
    const { ctx, squad } = await import('./helpers');
    const mk = () => squad('player', 'a', { members: [
      { merc: 'hale', row: 0, col: 1 }, { merc: 'mira', row: 1, col: 0 }, { merc: 'pip', row: 1, col: 1 }] });
    const foe = () => squad('enemy', 'b', { members: [
      { merc: 'e_shield', row: 0, col: 0 }, { merc: 'e_thug', row: 0, col: 1 }, { merc: 'e_thug', row: 0, col: 2 }] });
    const f = foe();
    f.members[2].hp = 45; // 가장 약하지만 1라운드에는 안 쓰러지는 적
    const a = mk();
    a.orderEffects = { focusFire: true };
    const r = resolveEngagement(ctx(4), a, f);
    const firstAttack = r.events.find((e) => e.type === 'attack' && e.actor.startsWith('a:'));
    expect(firstAttack && firstAttack.type === 'attack' && firstAttack.target).toBe(f.members[2].uid);
    const mine = r.events.filter((e) => e.type === 'attack' && e.actor.startsWith('a:') && e.round === 1);
    expect(new Set(mine.map((e) => (e.type === 'attack' ? e.target : ''))).size).toBe(1);
  });

  it('결사 항전: 받는 피해가 줄어든다', async () => {
    const { resolveEngagement } = await import('../src/core/combat');
    const { ctx, squad } = await import('./helpers');
    const mk = () => squad('player', 'a', { members: [{ merc: 'borg', row: 0, col: 1 }, { merc: 'sera', row: 1, col: 1 }] });
    const foe = () => squad('enemy', 'b', { members: [{ merc: 'e_brute', row: 0, col: 0 }, { merc: 'e_thug', row: 0, col: 2 }] });
    const taken = (fx: object) => {
      const a = mk();
      a.orderEffects = fx;
      const r = resolveEngagement(ctx(8), a, foe());
      return r.events.reduce((s, e) => s + (e.type === 'attack' && e.target.startsWith('a:') ? e.damage : 0), 0);
    };
    expect(taken({ damageTakenMult: 0.7 })).toBeLessThan(taken({}));
  });
});
