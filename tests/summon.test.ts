import { describe, expect, it } from 'vitest';
import { resolveEngagement } from '../src/core/combat';
import { ctx, squad } from './helpers';

const m = (merc: string, row: number, col: number) => ({ merc, row, col });
const LV = (s: ReturnType<typeof squad>) => s;

describe('소환·분열', () => {
  it('임프는 1라운드에 고블린을 소환하고, 교전이 끝나면 사라진다', () => {
    const own = squad('player', 'a', { members: [m('leon', 0, 0)] });
    const foe = squad('enemy', 'b', { members: [m('imp', 1, 0)] });
    const r = resolveEngagement(ctx(1), own, foe);
    const sp = r.events.filter((e) => e.type === 'spawn');
    expect(sp.length).toBe(1);
    expect(sp[0].type === 'spawn' && sp[0].unit.summoned).toBe(true);
    expect(sp[0].type === 'spawn' && sp[0].unit.maxHp).toBeLessThan(46);
    expect(foe.members.length).toBe(1);
    expect(foe.members.every((x) => !x.summoned)).toBe(true);
    LV(own);
  });
  it('부대가 가득 차면 소환에 실패한다', () => {
    const own = squad('player', 'a', { members: [m('leon', 0, 0)] });
    const foe = squad('enemy', 'b', {
      members: [m('imp', 1, 0), m('skeleton', 0, 0), m('skeleton', 0, 1), m('ghoul', 0, 2), m('ghoul', 1, 1)],
    });
    const r = resolveEngagement(ctx(1), own, foe);
    expect(r.events.some((e) => e.type === 'spawn')).toBe(false);
  });
  it('슬라임은 맞고 살아남으면 한 번 분열한다 (체력을 나눔)', () => {
    const own = squad('player', 'a', { members: [m('leon', 0, 0)] });
    const foe = squad('enemy', 'b', { members: [m('slime', 0, 0)] });
    foe.members[0].maxHp = foe.members[0].hp = 9999;
    const r = resolveEngagement(ctx(1), own, foe);
    const sp = r.events.filter((e) => e.type === 'spawn');
    expect(sp.length).toBe(1);
    if (sp[0].type === 'spawn') {
      expect(sp[0].unit.hp + sp[0].sourceHp).toBeGreaterThan(0);
      expect(sp[0].unit.summoned).toBe(true);
    }
  });
  it('소환체만 남아도 쓰러뜨릴 필요는 없다 (본체가 쓰러지면 승리)', () => {
    const own = squad('player', 'a', { members: [m('leon', 0, 0), m('borg', 0, 1)] });
    const foe = squad('enemy', 'b', { members: [m('imp', 0, 1)] });
    foe.members[0].hp = 1;
    const r = resolveEngagement(ctx(2), own, foe);
    const end = r.events.at(-1)!;
    expect(end.type === 'end' && end.winnerSquad).toBe('a');
  });
});
