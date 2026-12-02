// 자동 지휘(적 AI). 시뮬레이터에서는 아군도 이 AI로 움직인다.
import type { DataIndex } from './dataIndex';
import { adjacentEnemies, key, livingSquads, pathCost, reachable } from './grid';
import type { BattleState, Pos, SquadState } from './types';

export interface AiPlan {
  /** 이동할 칸 (제자리면 현재 위치) */
  to: Pos;
  /** 이동 후 공격할 부대 id (없으면 null) */
  attack: string | null;
}

function remainingHp(s: SquadState): number {
  return s.members.filter((m) => m.status === 'ok').reduce((sum, m) => sum + m.hp, 0);
}

/** 맞닿은 적 중 누구를 칠지: 주인공 부대 우선, 그다음 남은 체력이 적은 부대 */
export function pickAttackTarget(candidates: SquadState[]): SquadState | null {
  if (candidates.length === 0) return null;
  const hasHero = (s: SquadState) => s.members.some((m) => m.isHero && m.status === 'ok');
  return [...candidates].sort((a, b) => Number(hasHero(b)) - Number(hasHero(a)) || remainingHp(a) - remainingHp(b))[0];
}

// TODO(기획 미정): 적 AI 행동 방침(임시: 가장 가까운 적 부대로 다가가 맞닿으면 공격, 주인공 부대 우선)
export function planAiAction(idx: DataIndex, state: BattleState, squad: SquadState, moveRange: number): AiPlan {
  const stay = { x: squad.pos.x, y: squad.pos.y };
  const adj = adjacentEnemies(state, squad);
  if (adj.length > 0) return { to: stay, attack: pickAttackTarget(adj)!.id };

  const foes = livingSquads(state).filter((s) => s.side !== squad.side);
  if (foes.length === 0) return { to: stay, attack: null };

  const cells = reachable(idx, state, squad, moveRange);
  let best: { pos: Pos; score: number } | null = null;
  for (const k of cells.keys()) {
    const [x, y] = k.split(',').map(Number);
    const pos = { x, y };
    let dist = Infinity;
    for (const f of foes) {
      const heroBias = f.members.some((m) => m.isHero && m.status === 'ok') ? -0.5 : 0;
      dist = Math.min(dist, pathCost(idx, state, pos, f.pos, squad) + heroBias);
    }
    // 같은 거리면 방어 유리한 지형(숲)을 약간 선호
    const terrainBonus = (1 - idx.terrain(state.terrain[y][x]).damageTakenMult) * 0.5;
    const score = dist - terrainBonus;
    if (!best || score < best.score - 1e-9 || (Math.abs(score - best.score) < 1e-9 && key(pos) < key(best.pos))) {
      best = { pos, score };
    }
  }
  const to = best ? best.pos : stay;
  // 이동 후 맞닿았는지 확인하려고 잠깐 옮겨본다
  const from = squad.pos;
  squad.pos = to;
  const after = pickAttackTarget(adjacentEnemies(state, squad));
  squad.pos = from;
  return { to, attack: after ? after.id : null };
}
