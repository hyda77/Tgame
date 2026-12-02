import { gameData } from '../src/data';
import { indexData } from '../src/core/dataIndex';
import { buildSquad } from '../src/core/formation';
import { Rng } from '../src/core/rng';
import type { CombatContext } from '../src/core/combat';
import type { SquadSetup, SquadState } from '../src/core/types';

export const idx = indexData(gameData);

export function squad(side: 'player' | 'enemy', id: string, setup: SquadSetup, x = 0, y = 0): SquadState {
  return buildSquad(idx, side, id, id, { x, y }, setup);
}

export function ctx(seed = 1, terrain = 'plain'): CombatContext {
  return { idx, terrainAt: () => terrain, stats: {}, rng: new Rng(seed) };
}
