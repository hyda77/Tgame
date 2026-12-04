// 화면들이 함께 쓰는 데이터와 진행 상태
import { indexData } from '../core/dataIndex';
import { withHero } from '../core/hero';
import { newRecord } from '../core/progression';
import type { GameData, HeroSetup } from '../core/types';
import { gameData } from '../data';
import { SAVE_VERSION, loadGame } from '../state/gameState';
import { createSession, persistSession } from '../state/session';

/** 브라우저 저장소 (막혀 있으면 null: 저장 없이도 게임은 돌아간다) */
function getStorage(): Storage | null {
  try {
    const s = window.localStorage;
    s.setItem('tgame-probe', '1');
    s.removeItem('tgame-probe');
    return s;
  } catch {
    return null;
  }
}
export const storage = getStorage();
// 시작 설문의 선택(주인공 이름·능력치·지휘력·시작 병사)이 반영된 데이터. 설문이 끝나면 setHero가 다시 만든다.
export let data: GameData = withHero(gameData, loadGame(storage, gameData).save.hero);
export let idx = indexData(data);
export const session = createSession(data, storage);

/** 시작 설문 결과를 정하고, 그 효과를 데이터에 반영한다 */
export function setHero(hero: HeroSetup): void {
  session.hero = hero;
  data = withHero(gameData, hero);
  idx = indexData(data);
  for (const m of data.mercenaries) session.records[m.id] ??= newRecord(m);
}
export const save = (): void => persistSession(session, storage, SAVE_VERSION);
