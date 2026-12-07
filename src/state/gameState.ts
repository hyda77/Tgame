// 게임 상태와 저장 (03-architecture.md 3번): 용병단의 성장 기록과 편성을 하나의 객체로 관리한다.
// 저장 데이터에는 버전 번호가 있어서, 나중에 형식을 바꿔도 옛 저장이 깨지지 않게 이어받는다.
// 이 폴더는 Phaser를 모른다. 저장소(localStorage 등)는 Storage 모양의 객체로 바깥에서 받는다.
import { awardXp, newRecord, pendingPromotion, xpToNext } from '../core/progression';
import type { XpAward } from '../core/rewards';
import type { ContractDef, GameData, LegendaryRecord, MercRecord, SquadSetup, WorldSetup, HeroSetup } from '../core/types';
import { sanitizeGear, sanitizeStash } from '../core/equipment';
import { moneyRules } from '../core/money';
import { isWorldSetup } from '../core/world';
import { isHeroSetup } from '../core/hero';

/** 저장 형식의 버전. 형식이 바뀌면 올리고 migrate에 이어받는 방법을 추가한다. */
export const SAVE_VERSION = 2;
export const SAVE_KEY = 'tgame-save';

export interface SaveData {
  version: number;
  /** 용병 id → 성장 기록 */
  mercs: Record<string, MercRecord>;
  formation: SquadSetup[];
  /** 만나 본 적의 종류 id (적 정보 ???를 공개하는 데 쓴다) */
  seen: string[];
  /** 이번 판의 랜덤 세계 설정 (아직 안 정했으면 null) */
  world: WorldSetup | null;
  /** 시작 설문에서 정한 주인공 (아직 안 정했으면 null) */
  hero: HeroSetup | null;
  /** 가진 레전더리 중 아무도 끼지 않은 것 (성장 기록 포함) */
  bag?: LegendaryRecord[];
  /** 가진 돈 (없으면 시작 돈) */
  money?: number;
  /** 안 낀 일반 장비 */
  stash?: string[];
  /** 큰 지도 진행: 있는 마을, 지난 날수, 끝낸 계약, 받아 둔 계약 (없으면 시작 상태) */
  trip?: TripState;
}

export interface TripState {
  townId: string;
  day: number;
  done: string[];
  contractId: string | null;
  /** 마을별 지금 나와 있는 생성 계약 (뽑은 날과 목록) */
  offers: Record<string, { day: number; list: ContractDef[] }>;
  /** 받아 둔 생성 계약 (목록이 새로 뽑혀도 남는다) */
  active: ContractDef | null;
}

/** 저장에서 읽은 생성 계약을 검사한다. 모양이 틀리거나 모르는 마을·테마면 버린다 (null) */
export function sanitizeOffer(data: GameData, raw: unknown): ContractDef | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const g = data.worldmap.generator;
  const gen = o.gen as Record<string, unknown> | undefined;
  const str = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length < 80;
  const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  if (!str(o.id) || !o.id.startsWith('g-') || (o.type !== 'hunt' && o.type !== 'escort') || !str(o.town) || !data.worldmap.towns.some((t) => t.id === o.town)) return null;
  if (!str(o.name) || !str(o.client) || typeof o.desc !== 'string' || !num(o.level) || !gen || !str(gen.theme) || !g.themes[gen.theme] || !num(gen.map) || !num(gen.seed)) return null;
  const level = Math.min(g.maxLevel, Math.max(1, Math.floor(o.level)));
  const map = Math.abs(Math.floor(gen.map)) % g.maps.length;
  return { id: o.id, type: o.type, town: o.town, name: o.name, client: o.client, desc: o.desc.slice(0, 200), level, stageId: `gen:${o.id}`, gen: { theme: gen.theme, map, seed: Math.floor(gen.seed) } };
}

/** 저장에서 읽은 큰 지도 진행을 데이터에 맞게 고친다 (모르는 마을·계약은 버린다) */
export function sanitizeTrip(data: GameData, raw: unknown): TripState {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const wm = data.worldmap;
  const contractIds = new Set(wm.contracts.map((c) => c.id));
  const townId = typeof o.townId === 'string' && wm.towns.some((t) => t.id === o.townId) ? o.townId : wm.start;
  const day = typeof o.day === 'number' && Number.isFinite(o.day) ? Math.max(1, Math.floor(o.day)) : 1;
  const done = Array.isArray(o.done) ? (o.done as unknown[]).filter((x): x is string => typeof x === 'string' && (contractIds.has(x) || (x.startsWith('g-') && x.length < 80))) : [];
  const active = sanitizeOffer(data, o.active);
  const fixedId = typeof o.contractId === 'string' && contractIds.has(o.contractId) ? o.contractId : null;
  const contractId = fixedId ?? (active && o.contractId === active.id ? active.id : null);
  const offers: TripState['offers'] = {};
  if (o.offers && typeof o.offers === 'object') {
    for (const [town, v] of Object.entries(o.offers as Record<string, unknown>)) {
      const e = v as { day?: unknown; list?: unknown };
      if (!wm.towns.some((t) => t.id === town) || !e || typeof e.day !== 'number' || !Number.isFinite(e.day) || !Array.isArray(e.list)) continue;
      const list = e.list.map((x) => sanitizeOffer(data, x)).filter((x): x is ContractDef => x !== null && x.town === town).slice(0, 8);
      offers[town] = { day: Math.floor(e.day), list };
    }
  }
  return { townId, day, done, contractId, offers, active };
}

/** 저장소 모양 (브라우저 localStorage가 그대로 맞는다) */
export interface SaveStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function newSaveData(data: GameData): SaveData {
  return {
    version: SAVE_VERSION,
    mercs: Object.fromEntries(data.mercenaries.map((m) => [m.id, newRecord(m)])),
    formation: structuredClone(data.presets.defaultFormation),
    seen: [],
    world: null,
    hero: null,
    bag: [],
    money: moneyRules(data).start,
    stash: [],
    trip: sanitizeTrip(data, null),
  };
}

export function serialize(save: SaveData): string {
  return JSON.stringify(save);
}

export type ParseResult = { ok: true; save: SaveData; repaired: string[] } | { ok: false; reason: string };

/** 버전 1(레벨당 성장량이 두 배였고 최고 50)의 레벨별 필요 경험치. 환산에만 쓴다. */
function oldXpToNext(level: number): number {
  const need = 40 + 6 * (level - 1) + 0.7 * (level - 1) ** 2;
  return Math.round([10, 25].includes(level + 1) ? need * 1.3 : need);
}

/**
 * 옛 버전의 저장을 현재 형식으로 이어받는다.
 * 1 → 2: 레벨 체계가 바뀌어(성장량 절반, 레벨 번호 2L−1) 레벨을 환산하고, 한 레벨 안의 진행도(경험치 비율)는 유지한다.
 */
function migrate(raw: Record<string, unknown>, data: GameData): Record<string, unknown> {
  if (raw.version === 1 && typeof raw.mercs === 'object' && raw.mercs !== null) {
    const mercs: Record<string, unknown> = {};
    for (const [id, v] of Object.entries(raw.mercs as Record<string, Record<string, unknown>>)) {
      const old = Math.max(1, Math.floor(Number(v?.level) || 1));
      const level = Math.min(data.progression.maxLevel, 2 * old - 1);
      const frac = Math.min(1, Math.max(0, (Number(v?.xp) || 0) / oldXpToNext(old)));
      mercs[id] = { ...v, level, xp: Math.round(frac * (Number.isFinite(xpToNext(data.progression, level)) ? xpToNext(data.progression, level) : 0)) };
    }
    return { ...raw, mercs, version: 2 };
  }
  return raw;
}

/**
 * 저장 문자열을 읽어 검사한다. 모르는 용병은 버리고, 빠진 용병은 새로 채우고,
 * 이상한 레벨은 범위 안으로 고친다. 고친 내용은 repaired에 적는다.
 */
export function parseSave(text: string, data: GameData): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: '저장 데이터를 읽을 수 없습니다' };
  }
  if (typeof raw !== 'object' || raw === null) return { ok: false, reason: '저장 데이터 형식이 이상합니다' };
  const obj = migrate(raw as Record<string, unknown>, data);
  if (typeof obj.version !== 'number') return { ok: false, reason: '저장 버전이 없습니다' };
  if (obj.version > SAVE_VERSION) return { ok: false, reason: '더 새로운 버전의 저장입니다 (게임을 업데이트하세요)' };

  const repaired: string[] = [];
  const fresh = newSaveData(data);
  const known = new Set(data.mercenaries.map((m) => m.id));
  const rules = data.progression;
  const mercsIn = (obj.mercs ?? {}) as Record<string, Partial<MercRecord>>;
  const mercs: Record<string, MercRecord> = {};
  for (const def of data.mercenaries) {
    const r = mercsIn[def.id];
    if (!r) {
      mercs[def.id] = fresh.mercs[def.id];
      repaired.push(`${def.name}: 기록이 없어 새로 만듦`);
      continue;
    }
    const level = Math.min(rules.maxLevel, Math.max(1, Math.floor(Number(r.level) || 1)));
    if (level !== r.level) repaired.push(`${def.name}: 레벨을 ${level}로 고침`);
    mercs[def.id] = {
      defId: def.id,
      level,
      xp: Math.max(0, Math.floor(Number(r.xp) || 0)),
      promotionStage: Math.min(rules.promotionLevels.length, Math.max(0, Math.floor(Number(r.promotionStage) || 0))),
      jobId: typeof r.jobId === 'string' ? r.jobId : null,
      ...(sanitizeGear(data, r.gear, def.classId) ? { gear: sanitizeGear(data, r.gear, def.classId)! } : {}),
      ...(sanitizeWeapon(r.weapon, data) ? { weapon: sanitizeWeapon(r.weapon, data)! } : {}),
    };
  }
  for (const id of Object.keys(mercsIn)) if (!known.has(id)) repaired.push(`모르는 용병 ${id} 기록을 버림`);

  // 편성: 모르는 용병이 있거나 형식이 이상하면 기본 편성으로
  let formation = fresh.formation;
  if (Array.isArray(obj.formation)) {
    const f = obj.formation as SquadSetup[];
    const ok = f.length === data.rules.squad.maxSquads && f.every((s) => Array.isArray(s?.members) && s.members.every((m) => known.has(m.merc)));
    if (ok) formation = f;
    else repaired.push('편성이 맞지 않아 기본 편성으로 되돌림');
  }
  const seen = Array.isArray(obj.seen) ? (obj.seen as unknown[]).filter((x): x is string => typeof x === 'string') : [];
  const world = isWorldSetup(obj.world) ? obj.world : null;
  return { ok: true, save: { version: SAVE_VERSION, mercs, formation, seen, world, hero: isHeroSetup(obj.hero, data.hero) ? obj.hero : null, bag: sanitizeBag(obj.bag, data, mercs), stash: sanitizeStash(data, obj.stash), trip: sanitizeTrip(data, obj.trip), money: typeof obj.money === 'number' && Number.isFinite(obj.money) ? Math.max(0, Math.floor(obj.money)) : moneyRules(data).start }, repaired };
}

export function saveGame(storage: SaveStorage, save: SaveData): void {
  storage.setItem(SAVE_KEY, serialize(save));
}

/** 저장된 게임을 불러온다. 없거나 못 읽으면 새 게임으로 시작한다. */
export function loadGame(storage: SaveStorage | null, data: GameData): { save: SaveData; note: string | null } {
  let text: string | null = null;
  try {
    text = storage?.getItem(SAVE_KEY) ?? null;
  } catch {
    text = null; // 저장소를 못 쓰는 환경(시크릿 창 등)에서도 게임은 돌아가야 한다
  }
  if (text === null) return { save: newSaveData(data), note: null };
  const r = parseSave(text, data);
  if (!r.ok) return { save: newSaveData(data), note: `${r.reason}. 새 게임으로 시작합니다.` };
  return { save: r.save, note: r.repaired.length ? `저장 일부를 고쳤습니다 (${r.repaired.length}건)` : null };
}

export interface LevelUp {
  defId: string;
  name: string;
  from: number;
  to: number;
  /** 새로 전직 선택을 기다리게 된 단계 (0=1차, 1=성장 2단계). 없으면 null. */
  promotion: number | null;
}

/** 전투 경험치를 성장 기록에 반영한다 (원본은 바꾸지 않는다). */
export function applyAwards(
  data: GameData,
  records: Record<string, MercRecord>,
  awards: XpAward[],
  levelCap?: number,
): { records: Record<string, MercRecord>; levelUps: LevelUp[] } {
  const next = { ...records };
  const levelUps: LevelUp[] = [];
  for (const a of awards) {
    const before = next[a.defId];
    if (!before) continue;
    const { record, levelsGained } = awardXp(data.progression, before, a.xp, levelCap);
    next[a.defId] = record;
    if (levelsGained.length > 0) {
      const wasPending = pendingPromotion(data.progression, before);
      const nowPending = pendingPromotion(data.progression, record);
      levelUps.push({
        defId: a.defId,
        name: a.name,
        from: before.level,
        to: record.level,
        promotion: wasPending === null ? nowPending : null,
      });
    }
  }
  return { records: next, levelUps };
}

/** 저장된 레전더리 무기 기록을 검사한다 (모르는 장비나 이상한 수치는 버린다) */
function sanitizeWeapon(w: unknown, data: GameData): LegendaryRecord | null {
  if (!w || typeof w !== 'object') return null;
  const o = w as Partial<LegendaryRecord>;
  if (typeof o.id !== 'string' || !data.legendaries.some((l) => l.id === o.id)) return null;
  const n = (v: unknown): number => Math.max(0, Math.floor(Number(v) || 0));
  return { id: o.id, stage: Math.min(5, Math.max(1, n(o.stage))), kills: n(o.kills), commanderKills: n(o.commanderKills), bossKills: n(o.bossKills) };
}

/** 가방의 레전더리 기록을 검사한다 (모르는 장비는 버리고, 이미 누가 낀 장비는 중복이라 버린다) */
function sanitizeBag(bag: unknown, data: GameData, mercs: Record<string, MercRecord>): LegendaryRecord[] {
  if (!Array.isArray(bag)) return [];
  const taken = new Set(Object.values(mercs).map((r) => r.weapon?.id).filter((x): x is string => !!x));
  const out: LegendaryRecord[] = [];
  for (const b of bag) {
    const w = sanitizeWeapon(b, data);
    if (w && !taken.has(w.id)) {
      taken.add(w.id);
      out.push(w);
    }
  }
  return out;
}
