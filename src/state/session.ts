// 진행 중인 게임의 상태: 성장 기록, 편성, 전투 시드. 저장·불러오기는 gameState.ts의 함수를 쓴다.
import type { ContractDef, GameData, LegendaryRecord, MercRecord, SquadSetup, WorldSetup, HeroSetup } from '../core/types';
import { moneyRules, settleMoney } from '../core/money';
import { rollOffers } from '../core/contractgen';
import { loadGame, sanitizeTrip, saveGame, type SaveStorage } from './gameState';

export interface Session {
  formation: SquadSetup[];
  /** 용병 id → 성장 기록 (레벨, 경험치, 전직) */
  records: Record<string, MercRecord>;
  /** 전투 시드: 같은 편성이라도 판마다 다르게 */
  nextSeed: number;
  /** 불러오기에서 알릴 말이 있으면 (예: 저장이 일부 고쳐짐) */
  note: string | null;
  /** 만나 본 적의 종류 id */
  seen: Set<string>;
  /** 지금 고른 스테이지 (저장하지 않음, 기본 첫 스테이지) */
  stageId: string;
  /** 어려운 판으로 싸울지 (저장하지 않음, 기본 꺼짐) */
  hard: boolean;
  /** 이번 판의 랜덤 세계 설정 (시작 화면에서 정한다, 저장된다) */
  world: WorldSetup | null;
  /** 시작 설문에서 정한 주인공 (저장된다) */
  hero: HeroSetup | null;
  /** 가진 레전더리 중 아무도 끼지 않은 것 (저장된다) */
  bag: LegendaryRecord[];
  /** 가진 돈 (저장된다) */
  money: number;
  /** 안 낀 일반 장비 (저장된다) */
  stash: string[];
  /** 큰 지도: 지금 있는 마을, 지난 날수, 끝낸 계약, 받아 둔 계약 (저장된다) */
  townId: string;
  day: number;
  doneContracts: Set<string>;
  contractId: string | null;
  /** 마을별 나와 있는 생성 계약 / 받아 둔 생성 계약 (저장된다) */
  offers: Record<string, { day: number; list: ContractDef[] }>;
  active: ContractDef | null;
  /** 길 위 습격 전투 중인 이동 (이겨도 져도 전투가 끝나면 도착한다. 저장하지 않음: 새로고침하면 이동이 취소된다) */
  ambush: { to: string; days: number; cost: number } | null;
}

export function createSession(data: GameData, storage: SaveStorage | null = null): Session {
  const { save, note } = loadGame(storage, data);
  const trip = save.trip ?? sanitizeTrip(data, null);
  return {
    formation: save.formation,
    records: save.mercs,
    nextSeed: Math.floor(Math.random() * 1_000_000),
    note,
    seen: new Set(save.seen),
    stageId: data.stages[0].id,
    hard: false,
    world: save.world,
    hero: save.hero,
    bag: save.bag ?? [],
    money: save.money ?? moneyRules(data).start,
    stash: save.stash ?? [],
    townId: trip.townId,
    day: trip.day,
    doneContracts: new Set(trip.done),
    contractId: trip.contractId,
    offers: trip.offers,
    active: trip.active,
    ambush: null,
  };
}

/** 지금 상태를 저장한다. 저장소가 막혀 있어도 게임은 계속된다. */
export function persistSession(session: Session, storage: SaveStorage | null, version: number): void {
  if (!storage) return;
  try {
    saveGame(storage, { version, mercs: session.records, formation: session.formation, seen: [...session.seen], world: session.world, hero: session.hero, bag: session.bag, money: session.money, stash: session.stash, trip: { townId: session.townId, day: session.day, done: [...session.doneContracts], contractId: session.contractId, offers: session.offers, active: session.active } });
  } catch {
    // 저장 실패(용량 초과, 사용 불가)는 조용히 넘어간다
  }
}

/** 이동을 마친다: 급여를 내고, 날짜와 마을을 바꾼다. 돈은 0 밑으로 내려가지 않는다. */
export function completeTravel(session: Session, to: string, days: number, cost: number): void {
  session.money = settleMoney(session.money, 0, cost).money;
  session.day += days;
  session.townId = to;
  delete session.offers[to]; // 도착하면 그 마을의 계약이 새로 뽑힌다
}

/** 지금 용병 평균 레벨 (편성에 낀 용병 기준, 없으면 1) */
export function averageLevel(session: Session): number {
  const lv = session.formation.flatMap((s) => s.members).map((m) => session.records[m.merc]?.level ?? 1);
  return lv.length ? lv.reduce((a, b) => a + b, 0) / lv.length : 1;
}

/** 마을의 생성 계약 목록. 없거나 갱신 일수가 지났으면 새로 뽑는다. 끝낸 계약은 빼고 돌려준다. */
export function offersAt(session: Session, data: GameData, townId: string): ContractDef[] {
  const cur = session.offers[townId];
  if (!cur || session.day - cur.day >= data.worldmap.generator.refreshDays) {
    session.offers[townId] = { day: session.day, list: rollOffers(data, townId, averageLevel(session), session.day, session.nextSeed++) };
  }
  return session.offers[townId].list.filter((c) => !session.doneContracts.has(c.id));
}
