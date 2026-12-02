// 시제품 1차의 게임 상태: 저장 기능은 없고, 편성 화면에서 고른 편성을 전투 화면으로 넘기는 용도.
// TODO(기획 미정): 정식 버전에서는 용병단 전체 상태를 하나의 객체로 두고 버전 번호와 함께 저장한다 (03-architecture.md 3번).
import type { GameData, SquadSetup } from '../core/types';

export interface Session {
  formation: SquadSetup[];
  /** 전투 시드: 같은 편성이라도 판마다 다르게 */
  nextSeed: number;
}

export function createSession(data: GameData): Session {
  return {
    formation: structuredClone(data.presets.defaultFormation),
    nextSeed: Math.floor(Math.random() * 1_000_000),
  };
}
