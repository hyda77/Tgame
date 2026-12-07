// 화면들이 함께 쓰는 데이터와 진행 상태
import { indexData } from '../core/dataIndex';
import { withHero } from '../core/hero';
import { withWorldHeroes } from '../core/worldHeroes';
import { newRecord } from '../core/progression';
import type { GameData, HeroSetup, WorldSetup } from '../core/types';
import { gameData } from '../data';
import { SAVE_VERSION, loadGame } from '../state/gameState';
import { createSession, persistSession } from '../state/session';
import { buildStage } from '../core/contractgen';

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
const loaded = loadGame(storage, gameData).save;
export let data: GameData = withWorldHeroes(withHero(gameData, loaded.hero), loaded.world);
export let idx = indexData(data);
export const session = createSession(data, storage);
/** 받아 둔 생성 계약의 전투 스테이지를 (다시) 만든다. 불러온 직후와 데이터를 새로 만든 뒤에 부른다. */
function restoreActiveStage(): void {
  if (session.active?.gen) idx.registerStage(buildStage(data, session.active));
}
restoreActiveStage();

/** 시작 설문 결과를 정하고, 그 효과를 데이터에 반영한다 */
export function setHero(hero: HeroSetup): void {
  session.hero = hero;
  data = withWorldHeroes(withHero(gameData, hero), session.world);
  idx = indexData(data);
  restoreActiveStage();
  for (const m of data.mercenaries) session.records[m.id] ??= newRecord(m);
}
/** 랜덤 세계(영웅 포함)가 정해졌을 때 데이터에 반영한다 */
export function setWorld(world: WorldSetup): void {
  session.world = world;
  data = withWorldHeroes(withHero(gameData, session.hero), world);
  idx = indexData(data);
  restoreActiveStage();
}
export const save = (): void => persistSession(session, storage, SAVE_VERSION);
