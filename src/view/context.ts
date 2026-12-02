// 화면들이 함께 쓰는 데이터와 진행 상태
import { indexData } from '../core/dataIndex';
import { gameData } from '../data';
import { createSession } from '../state/session';

export const data = gameData;
export const idx = indexData(gameData);
export const session = createSession(gameData);
