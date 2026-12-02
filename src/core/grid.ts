// 격자 맵 계산: 인접, 이동 가능 범위
import type { BattleState, Pos, SquadState } from './types';
import type { DataIndex } from './dataIndex';

export const key = (p: Pos): string => `${p.x},${p.y}`;

export function isAdjacent(a: Pos, b: Pos): boolean {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;
}

export function neighbors(p: Pos): Pos[] {
  return [
    { x: p.x + 1, y: p.y },
    { x: p.x - 1, y: p.y },
    { x: p.x, y: p.y + 1 },
    { x: p.x, y: p.y - 1 },
  ];
}

export function inBounds(state: Pick<BattleState, 'width' | 'height'>, p: Pos): boolean {
  return p.x >= 0 && p.y >= 0 && p.x < state.width && p.y < state.height;
}

export function squadAlive(s: SquadState): boolean {
  return s.members.some((m) => m.status === 'ok');
}

export function livingSquads(state: BattleState): SquadState[] {
  return state.squads.filter(squadAlive);
}

/** 이 칸에 있는 (살아있는) 부대 */
export function squadAt(state: BattleState, p: Pos): SquadState | undefined {
  return livingSquads(state).find((s) => s.pos.x === p.x && s.pos.y === p.y);
}

/** 맞닿아 있는 적 부대들 */
export function adjacentEnemies(state: BattleState, squad: SquadState): SquadState[] {
  return livingSquads(state).filter((o) => o.side !== squad.side && isAdjacent(o.pos, squad.pos));
}

/**
 * 이동 가능한 칸과 드는 비용. 다른 부대가 있는 칸은 지나갈 수 없다.
 * 반환: "x,y" → 비용 (현재 칸은 0)
 */
export function reachable(
  idx: DataIndex,
  state: BattleState,
  squad: SquadState,
  moveRange: number,
): Map<string, number> {
  const cost = new Map<string, number>([[key(squad.pos), 0]]);
  const open: Pos[] = [squad.pos];
  while (open.length > 0) {
    open.sort((a, b) => cost.get(key(a))! - cost.get(key(b))!);
    const cur = open.shift()!;
    const curCost = cost.get(key(cur))!;
    for (const n of neighbors(cur)) {
      if (!inBounds(state, n)) continue;
      const t = idx.terrain(state.terrain[n.y][n.x]);
      if (!t.passable) continue;
      const other = squadAt(state, n);
      if (other && other !== squad) continue;
      const c = curCost + t.moveCost;
      if (c > moveRange) continue;
      const prev = cost.get(key(n));
      if (prev === undefined || c < prev) {
        cost.set(key(n), c);
        open.push(n);
      }
    }
  }
  return cost;
}

/**
 * 목표 칸까지 가는 최소 비용(제한 없음). 다른 부대 칸은 막힌 것으로 본다(목표 칸 제외).
 * 적 AI가 어느 방향으로 걸어갈지 정할 때 쓴다. 못 가면 Infinity.
 */
export function pathCost(idx: DataIndex, state: BattleState, from: Pos, to: Pos, ignore: SquadState): number {
  const cost = new Map<string, number>([[key(from), 0]]);
  const open: Pos[] = [from];
  while (open.length > 0) {
    open.sort((a, b) => cost.get(key(a))! - cost.get(key(b))!);
    const cur = open.shift()!;
    if (cur.x === to.x && cur.y === to.y) return cost.get(key(cur))!;
    const curCost = cost.get(key(cur))!;
    for (const n of neighbors(cur)) {
      if (!inBounds(state, n)) continue;
      const t = idx.terrain(state.terrain[n.y][n.x]);
      if (!t.passable) continue;
      const isGoal = n.x === to.x && n.y === to.y;
      const other = squadAt(state, n);
      if (!isGoal && other && other !== ignore) continue;
      const c = curCost + t.moveCost;
      const prev = cost.get(key(n));
      if (prev === undefined || c < prev) {
        cost.set(key(n), c);
        open.push(n);
      }
    }
  }
  return Infinity;
}
