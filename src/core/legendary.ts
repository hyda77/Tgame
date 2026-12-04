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
