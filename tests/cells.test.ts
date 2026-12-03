import { describe, expect, it } from 'vitest';
import { cellErrors } from '../src/core/cells';
import { resolveEngagement } from '../src/core/combat';
import { ctx, squad } from './helpers';
import type { BodyType } from '../src/core/types';

const body = (map: Record<string, BodyType>) => (id: string) => map[id] ?? 'medium';
const m = (merc: string, row: number, col: number) => ({ merc, row, col });

describe('자리 규칙 (체형)', () => {
  it('소형은 한 칸에 둘까지, 소형끼리만', () => {
    const b = body({ a: 'small', b: 'small', c: 'small', x: 'medium' });
    expect(cellErrors('t', [m('a', 0, 0), m('b', 0, 0)], b, 2, 3)).toEqual([]);
    expect(cellErrors('t', [m('a', 0, 0), m('b', 0, 0), m('c', 0, 0)], b, 2, 3).length).toBe(1);
    expect(cellErrors('t', [m('a', 0, 0), m('x', 0, 0)], b, 2, 3).length).toBe(1);
  });
  it('대형은 앞줄에서 같은 열 뒷줄까지 차지한다', () => {
    const b = body({ big: 'large' });
    expect(cellErrors('t', [m('big', 0, 1)], b, 2, 3)).toEqual([]);
    expect(cellErrors('t', [m('big', 1, 1)], b, 2, 3).length).toBe(1);
    expect(cellErrors('t', [m('big', 0, 1), m('x', 1, 1)], b, 2, 3).length).toBe(1);
    expect(cellErrors('t', [m('big', 0, 1), m('x', 1, 0)], b, 2, 3)).toEqual([]);
  });
  it('한 칸의 소형 두 마리는 각자 개체로 싸운다', () => {
    const own = squad('player', 'a', { members: [m('leon', 0, 0)] });
    const foe = squad('enemy', 'b', { members: [m('goblin', 0, 0), m('goblin_archer', 0, 0)] });
    expect(foe.members.length).toBe(2);
    const r = resolveEngagement(ctx(1), own, foe);
    expect(r.events.length).toBeGreaterThan(0);
  });
});
