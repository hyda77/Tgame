import { describe, expect, it } from 'vitest';
import { resolveEngagement } from '../src/core/combat';
import { gameData } from '../src/data';
import { buildSquad } from '../src/core/formation';
import type { Stance } from '../src/core/types';
import { ctx, idx, squad } from './helpers';

const kingdomSquad = (stance: Stance | undefined, members: string[]) =>
  buildSquad(idx, 'enemy', 'k', 'k', { x: 0, y: 0 }, {
    members: members.map((m, i) => ({ merc: m, row: i === 0 ? 0 : 1, col: i })),
    ...(stance ? { stance } : {}),
  }, { level: 10 });

describe('왕국 성향 패시브', () => {
  it('데이터: 왕국 팩션에 성향 변형이 있다', () => {
    expect(gameData.factions.find((f) => f.id === 'kingdom')?.passive.stances).toBeDefined();
  });

  it('방진: 방어가 오른다 (왕국군 2명 이상)', () => {
    // 방진이면 같은 공격에도 덜 잃는다 → 아군(공격측)의 반사 아닌 직접 비교: 적이 받는 피해
    const dmg = (s: Stance | undefined) => {
      const k = kingdomSquad(s, ['k_guard', 'k_knight']);
      const foe = squad('player', 'p', { members: [{ merc: 'rusk', row: 0, col: 1 }] });
      foe.members[0].spd = 99;
      foe.members[0].atk = 200;
      for (const m of k.members) m.hp = m.maxHp = 100000;
      resolveEngagement(ctx(1), foe, k);
      return k.members.reduce((n, m) => n + (m.maxHp - m.hp), 0);
    };
    expect(dmg('phalanx')).toBeLessThan(dmg(undefined));
  });

  it('돌격: 1라운드 피해가 오른다', () => {
    const dealt = (s: Stance | undefined) => {
      const k = kingdomSquad(s, ['k_guard', 'k_knight']);
      const foe = squad('player', 'p', { members: [{ merc: 'borg', row: 0, col: 1 }] });
      foe.members[0].hp = foe.members[0].maxHp = 100000;
      resolveEngagement(ctx(1), k, foe);
      return foe.members[0].maxHp - foe.members[0].hp;
    };
    expect(dealt('charge')).toBeGreaterThan(dealt(undefined));
  });

  it('포격: 원거리 피해가 오른다', () => {
    const dealt = (s: Stance | undefined) => {
      const k = kingdomSquad(s, ['k_guard', 'k_archer']);
      const foe = squad('player', 'p', { members: [{ merc: 'borg', row: 0, col: 1 }] });
      foe.members[0].hp = foe.members[0].maxHp = 100000;
      k.members[1].spd = 99;
      resolveEngagement(ctx(1), k, foe);
      return foe.members[0].maxHp - foe.members[0].hp;
    };
    expect(dealt('barrage')).toBeGreaterThan(dealt(undefined));
  });

  it('성향이 없는 왕국군은 변형이 붙지 않는다', () => {
    const a = kingdomSquad(undefined, ['k_guard', 'k_knight']);
    expect(a.members.every((m) => m.stance === undefined)).toBe(true);
  });
});
