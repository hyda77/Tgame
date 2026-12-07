// 전투 보상: 전투가 끝난 뒤 용병들이 얻는 경험치 (규칙 코드)
import { calcXp } from './progression';
import type { BattleState, GameData } from './types';

export interface XpAward {
  defId: string;
  name: string;
  /** 전투 당시 레벨 */
  level: number;
  xp: number;
}

/**
 * 전투에 나온 아군 용병 모두에게 경험치를 준다 (승패와 관계없이 참여만 해도 받는다).
 * 적 레벨은 적 용병 전체의 평균 레벨을 쓰고, 파티 최고 레벨은 아군 용병 중 가장 높은 레벨이다.
 */
export function battleXpAwards(data: GameData, state: BattleState, hard = false): XpAward[] {
  const mine = state.squads.filter((s) => s.side === 'player' && !s.caravan).flatMap((s) => s.members);
  const foes = state.squads.filter((s) => s.side === 'enemy').flatMap((s) => s.members);
  if (mine.length === 0) return [];
  const enemyLevel = foes.length ? Math.round(foes.reduce((n, m) => n + m.level, 0) / foes.length) : 1;
  const partyMax = Math.max(...mine.map((m) => m.level));
  return mine.map((m) => ({
    defId: m.defId,
    name: m.name,
    level: m.level,
    xp: Math.round(calcXp(data.progression, m.level, enemyLevel, partyMax) * (hard ? data.rules.hard?.xpMult ?? 1 : 1)),
  }));
}
