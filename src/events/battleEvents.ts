// 전투에서 보내는 신호의 종류
import type { EngagementResult, Pos } from '../core/types';

export interface BattleEvents {
  turnStart: { turn: number };
  squadMoved: { squadId: string; from: Pos; to: Pos };
  engagement: { result: EngagementResult };
  mercDown: { squadId: string; mercUid: string; mercName: string };
  squadDestroyed: { squadId: string };
  battleEnd: { result: 'victory' | 'defeat' };
}
