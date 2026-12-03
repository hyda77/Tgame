// 화면들이 함께 쓰는 데이터와 진행 상태
import { indexData } from '../core/dataIndex';
import { gameData } from '../data';
import { SAVE_VERSION } from '../state/gameState';
import { createSession, persistSession } from '../state/session';

export const data = gameData;
export const idx = indexData(gameData);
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
export const session = createSession(gameData, storage);
export const save = (): void => persistSession(session, storage, SAVE_VERSION);
