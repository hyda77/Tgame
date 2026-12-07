// 계약 생성기: 틀(종류·마을)은 데이터로 고정, 내용(적 구성·맵·레벨·의뢰인)은 시드로 무작위. 화면을 모른다.
import { Rng } from './rng';
import type { ContractDef, EnemySquadSetup, GameData, StageDef } from './types';

const pick = <T>(rng: Rng, list: readonly T[]): T => list[Math.floor(rng.next() * list.length)];

/** 계약 권장 레벨 → 보수 계산용 번호 (1·3·5…19 → 1~10) */
export const rewardNoOf = (level: number): number => Math.max(1, Math.round((level + 1) / 2));

/** 한 마을의 계약 목록을 뽑는다. 레벨은 평균 레벨 ± levelSpread (1~maxLevel). 같은 값이면 같은 결과. */
export function rollOffers(data: GameData, townId: string, avgLevel: number, day: number, salt: number): ContractDef[] {
  const g = data.worldmap.generator;
  const town = g.towns[townId];
  if (!town) return [];
  const rng = new Rng((salt * 2654435761 + day * 40503 + townId.length * 977 + townId.charCodeAt(0)) >>> 0);
  const kinds: ('hunt' | 'escort')[] = [];
  if (town.hunt.length) kinds.push('hunt');
  if (town.escort.length) kinds.push('escort');
  const out: ContractDef[] = [];
  for (let i = 0; i < town.count && kinds.length; i++) {
    // 첫 계약은 항상 토벌(받을 계약이 없는 일이 없도록), 나머지는 무작위
    const type = i === 0 ? kinds[0] : pick(rng, kinds);
    const theme = pick(rng, type === 'hunt' ? town.hunt : town.escort);
    const level = Math.min(g.maxLevel, Math.max(1, Math.round(avgLevel) + Math.floor(rng.next() * (g.levelSpread * 2 + 1)) - g.levelSpread));
    const id = `g-${townId}-${day}-${i}`;
    out.push({
      id,
      type,
      town: townId,
      name: pick(rng, g.kinds[type].names[theme]),
      client: pick(rng, town.clients),
      desc: g.kinds[type].desc[theme],
      level,
      stageId: `gen:${id}`,
      gen: { theme, map: Math.floor(rng.next() * g.maps.length), seed: Math.floor(rng.next() * 1_000_000) },
    });
  }
  return out;
}

/** 계약에서 전투 스테이지를 만든다 (같은 계약이면 언제나 같은 스테이지) */
export function buildStage(data: GameData, c: ContractDef): StageDef {
  const g = data.worldmap.generator;
  if (!c.gen || !c.stageId) throw new Error(`계약 ${c.id}는 생성된 계약이 아닙니다`);
  const theme = g.themes[c.gen.theme];
  const rng = new Rng(c.gen.seed);
  const escort = c.type === 'escort';
  const map = escort ? g.escortMap : g.maps[c.gen.map % g.maps.length];
  const level = Math.min(60, Math.max(1, Math.round(c.level * theme.levelScale + theme.levelOffset)));
  // 부대 3개: 첫 칸은 우두머리 부대, 나머지는 일반 부대에서 겹치지 않게
  const pool = [...theme.squads];
  const picks = [pick(rng, theme.leaders)];
  while (picks.length < map.slots.length && pool.length) picks.push(pool.splice(Math.floor(rng.next() * pool.length), 1)[0]);
  const enemySquads: EnemySquadSetup[] = picks.map((s, i) => ({
    id: `e${i + 1}`,
    name: s.name,
    pos: map.slots[i],
    members: s.members.map((m) => ({ ...m })),
    ...(level > 1 ? { level } : {}),
  }));
  const tiles = map.tiles;
  return {
    id: c.stageId,
    name: c.name,
    recommendedLevel: c.level,
    rewardNo: rewardNoOf(c.level),
    width: tiles[0].length,
    height: tiles.length,
    legend: { '.': 'plain', f: 'forest', '#': 'rock' },
    tiles: [...tiles],
    playerStarts: escort ? g.escortMap.starts : g.starts,
    enemySquads,
    hidden: true,
    ...(escort ? { escort: g.escortMap.escort } : {}),
  };
}
