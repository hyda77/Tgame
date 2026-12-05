// 레전더리 장비 규칙 (07-items.md). 화면을 모른다.
// 성장 기록은 장비(rec.weapon)에 붙어 있어, 장비를 다른 용병에게 옮기면 함께 따라간다.
import type { GameData, LegendaryDef, LegendaryRecord, MercRecord } from './types';

export const MAX_LEGENDARY_STAGE = 5;

export function legendaryOf(data: GameData, id: string): LegendaryDef {
  const l = data.legendaries.find((x) => x.id === id);
  if (!l) throw new Error(`레전더리 '${id}'가 없습니다`);
  return l;
}

/** 새로 얻은 레전더리 장비 (1단계에서 시작) */
export function newLegendary(id: string): LegendaryRecord {
  return { id, stage: 1, kills: 0, commanderKills: 0, bossKills: 0 };
}

/** 처치 기록으로 도달한 단계. 2·3단계는 누적 처치, 4단계는 지휘관급, 5단계는 보스급 (앞 단계를 먼저 채워야 한다) */
export function stageFor(data: GameData, w: LegendaryRecord): number {
  const r = data.legendaryRules;
  let stage = 1;
  if (w.kills >= r.kills[0]) stage = 2;
  if (stage === 2 && w.kills >= r.kills[1]) stage = 3;
  if (stage === 3 && w.commanderKills >= r.commanderKills) stage = 4;
  if (stage === 4 && w.bossKills >= r.bossKills) stage = 5;
  return Math.max(w.stage, stage);
}

export interface LegendaryKills {
  /** 이번에 쓰러뜨린 적 수 */
  kills: number;
  /** 그중 지휘관급 수 */
  commander?: number;
  /** 그중 보스급 수 */
  boss?: number;
}

/** 처치를 기록하고 단계를 올린다. 단계가 내려가지는 않는다. */
export function addKills(data: GameData, w: LegendaryRecord, add: LegendaryKills): LegendaryRecord {
  const next = {
    ...w,
    kills: w.kills + add.kills,
    commanderKills: w.commanderKills + (add.commander ?? 0),
    bossKills: w.bossKills + (add.boss ?? 0),
  };
  return { ...next, stage: Math.min(MAX_LEGENDARY_STAGE, stageFor(data, next)) };
}

/** 그 용병이 이 레전더리를 낄 수 있는가 (어울리는 클래스만) */
export function canEquip(data: GameData, defClassId: string, legendaryId: string): boolean {
  return legendaryOf(data, legendaryId).classId === defClassId;
}

/** 레전더리를 용병에게 낀다. 클래스가 맞지 않으면 null. 이미 낀 장비는 기록과 함께 돌려준다(교체). */
export function equipLegendary(
  data: GameData,
  records: Record<string, MercRecord>,
  mercId: string,
  weapon: LegendaryRecord,
  mercClassId: string,
): Record<string, MercRecord> | null {
  if (!canEquip(data, mercClassId, weapon.id)) return null;
  const rec = records[mercId];
  if (!rec) return null;
  return { ...records, [mercId]: { ...rec, weapon } };
}

/** 장비를 한 용병에서 다른 용병으로 옮긴다 (성장 기록이 함께 간다). 클래스가 맞지 않거나 낀 장비가 없으면 null. */
export function moveLegendary(
  data: GameData,
  records: Record<string, MercRecord>,
  fromId: string,
  toId: string,
  toClassId: string,
): Record<string, MercRecord> | null {
  const w = records[fromId]?.weapon;
  if (!w || !records[toId] || records[toId].weapon || !canEquip(data, toClassId, w.id)) return null;
  const { weapon: _drop, ...fromRest } = records[fromId];
  void _drop;
  return { ...records, [fromId]: fromRest, [toId]: { ...records[toId], weapon: w } };
}

/** 데이터 검사: 7종 이름·클래스·5단계 패시브가 맞는지. 문제 목록(빈 배열이면 통과). */
export function validateLegendaries(data: GameData): string[] {
  const errors: string[] = [];
  const passives = new Set(data.passives.map((p) => p.id));
  const classes = new Set(data.classes.map((c) => c.id));
  if (new Set(data.legendaries.map((l) => l.id)).size !== data.legendaries.length) errors.push('레전더리 id가 겹칩니다');
  for (const l of data.legendaries) {
    if (!classes.has(l.classId)) errors.push(`레전더리 ${l.id}: 클래스 ${l.classId} 없음`);
    if (l.stagePassives.length !== MAX_LEGENDARY_STAGE) errors.push(`레전더리 ${l.id}: 단계 패시브가 ${l.stagePassives.length}개 (5개여야 함)`);
    for (const p of l.stagePassives) if (!passives.has(p)) errors.push(`레전더리 ${l.id}: 패시브 ${p} 없음`);
  }
  return errors;
}

export interface LegendaryGrowth {
  mercName: string;
  legendaryName: string;
  from: number;
  to: number;
}

/** 전투가 끝난 뒤, 레전더리를 낀 아군의 처치를 장비 기록에 더한다. 단계가 오른 장비 목록을 함께 돌려준다. */
export function applyLegendaryKills(
  data: GameData,
  records: Record<string, MercRecord>,
  members: { defId: string; name: string; uid: string }[],
  stats: Record<string, { kills: number; commanderKills?: number; bossKills?: number }>,
): { records: Record<string, MercRecord>; grown: LegendaryGrowth[] } {
  const next = { ...records };
  const grown: LegendaryGrowth[] = [];
  for (const m of members) {
    const rec = next[m.defId];
    const st = stats[m.uid];
    if (!rec?.weapon || !st) continue;
    const w = addKills(data, rec.weapon, { kills: st.kills, commander: st.commanderKills ?? 0, boss: st.bossKills ?? 0 });
    next[m.defId] = { ...rec, weapon: w };
    if (w.stage > rec.weapon.stage) grown.push({ mercName: m.name, legendaryName: legendaryOf(data, w.id).name, from: rec.weapon.stage, to: w.stage });
  }
  return { records: next, grown };
}

/** 이미 가진 레전더리 id (낀 것 + 가방) */
export function ownedLegendaries(records: Record<string, MercRecord>, bag: LegendaryRecord[]): Set<string> {
  const s = new Set(bag.map((b) => b.id));
  for (const r of Object.values(records)) if (r.weapon) s.add(r.weapon.id);
  return s;
}

/**
 * 전투에서 이겼을 때 쓰러진 적마다 레전더리 드롭을 굴린다. 이미 가진 장비는 나오지 않는다(같은 장비 중복 없음).
 * 일반 적 0.5%, 지휘관·보스급 5% (임시, dropMult로 시험용 배율). 처음 나온 하나만 돌려준다.
 */
export function rollLegendaryDrop(
  data: GameData,
  rng: { next(): number },
  downed: { commander?: boolean; boss?: boolean }[],
  owned: Set<string>,
  dropMult = 1,
): string | null {
  const r = data.legendaryRules;
  const pool = data.legendaries.filter((l) => !owned.has(l.id));
  if (pool.length === 0) return null;
  for (const e of downed) {
    const pct = (e.boss || e.commander ? r.dropChance.boss : r.dropChance.normal) * r.dropMult * dropMult;
    if (rng.next() * 100 < pct) return pool[Math.floor(rng.next() * pool.length)].id;
  }
  return null;
}

/** 낀 레전더리를 벗어 가방에 넣는다 (성장 기록이 그대로 간다). 낀 게 없으면 null. */
export function unequipToBag(
  records: Record<string, MercRecord>,
  bag: LegendaryRecord[],
  mercId: string,
): { records: Record<string, MercRecord>; bag: LegendaryRecord[] } | null {
  const rec = records[mercId];
  if (!rec?.weapon) return null;
  const { weapon, ...rest } = rec;
  return { records: { ...records, [mercId]: rest }, bag: [...bag, weapon] };
}

/** 가방의 레전더리를 용병에게 낀다. 클래스가 안 맞거나 이미 낀 장비가 있거나 가방에 없으면 null. */
export function equipFromBag(
  data: GameData,
  records: Record<string, MercRecord>,
  bag: LegendaryRecord[],
  mercId: string,
  mercClassId: string,
  legendaryId: string,
): { records: Record<string, MercRecord>; bag: LegendaryRecord[] } | null {
  const rec = records[mercId];
  const w = bag.find((b) => b.id === legendaryId);
  if (!rec || !w || rec.weapon || !canEquip(data, mercClassId, legendaryId)) return null;
  return { records: { ...records, [mercId]: { ...rec, weapon: w } }, bag: bag.filter((b) => b !== w) };
}

/** 단계까지 남은 조건을 한 줄로 (표시용) */
export function nextStageHint(data: GameData, w: LegendaryRecord): string {
  const r = data.legendaryRules;
  if (w.stage >= MAX_LEGENDARY_STAGE) return '최고 단계';
  if (w.stage === 1) return `2단계까지 처치 ${w.kills}/${r.kills[0]}`;
  if (w.stage === 2) return `3단계까지 처치 ${w.kills}/${r.kills[1]}`;
  if (w.stage === 3) return `4단계: 지휘관급 처치 ${w.commanderKills}/${r.commanderKills}`;
  return `5단계: 보스급 처치 ${w.bossKills}/${r.bossKills}`;
}
