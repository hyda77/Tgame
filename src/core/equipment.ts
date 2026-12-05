// 일반 장비 (07-items.md). 화면을 모른다. 시제품: 3칸 × 등급 3, 고정 보너스, 무기는 클래스별.
import type { EquipSlot, GameData, MercRecord, Stats } from './types';

export const EQUIP_SLOTS: EquipSlot[] = ['weapon', 'offhand', 'armor'];

export interface ItemDef {
  id: string;
  name: string;
  slot: EquipSlot;
  /** 무기만: 이 클래스만 쓸 수 있다 */
  classId?: string;
  grade: string;
  gradeName: string;
  bonus: number;
  price: number;
}

/** 장비 id: 칸:클래스(또는 any):등급 */
export const itemId = (slot: EquipSlot, classId: string | null, grade: string): string => `${slot}:${classId ?? 'any'}:${grade}`;

/** 판매·장착 가능한 모든 장비 (무기는 클래스마다, 보조·갑옷은 공용) */
export function allItems(data: GameData): ItemDef[] {
  const eq = data.equipment;
  const out: ItemDef[] = [];
  for (const g of eq.grades) {
    const mk = (slot: EquipSlot, classId: string | null, base: string): ItemDef => ({
      id: itemId(slot, classId, g.id),
      name: `${g.prefix} ${base}`,
      slot,
      ...(classId ? { classId } : {}),
      grade: g.id,
      gradeName: g.name,
      bonus: g.bonus,
      price: g.price,
    });
    for (const [cid, base] of Object.entries(eq.weapons)) out.push(mk('weapon', cid, base));
    out.push(mk('offhand', null, eq.offhand));
    out.push(mk('armor', null, eq.armor));
  }
  return out;
}

export const findItem = (data: GameData, id: string): ItemDef | undefined => allItems(data).find((i) => i.id === id);

/** 이 클래스가 이 장비를 쓸 수 있나 (무기는 클래스 전용) */
export const canUse = (item: ItemDef, classId: string): boolean => !item.classId || item.classId === classId;

/** 장비 효과 한 줄 (예: 공격 +4%) */
export function itemEffectText(data: GameData, item: ItemDef): string {
  const NAME: Record<string, string> = { atk: '공격', def: '방어', mdef: '마법 방어', maxHp: '체력' };
  return data.equipment.slots[item.slot].stats.map((s) => `${NAME[s]} +${Math.round(item.bonus * 100)}%`).join(' · ');
}

/** 낀 장비들이 주는 능력치 배율 (공격·방어·마법 방어·체력만 오른다) */
export function gearMult(data: GameData, gear: MercRecord['gear'] | undefined): Partial<Record<'atk' | 'def' | 'mdef' | 'maxHp', number>> {
  const mult: Partial<Record<'atk' | 'def' | 'mdef' | 'maxHp', number>> = {};
  for (const id of Object.values(gear ?? {})) {
    const it = id ? findItem(data, id) : undefined;
    if (!it) continue;
    for (const s of data.equipment.slots[it.slot].stats) mult[s] = (mult[s] ?? 1) + it.bonus;
  }
  return mult;
}

/** 능력치에 장비 배율을 적용한다 */
export function applyGear(data: GameData, stats: Stats, gear: MercRecord['gear'] | undefined): Stats {
  const m = gearMult(data, gear);
  const out = { ...stats };
  for (const [k, v] of Object.entries(m)) out[k as keyof Stats] = Math.round(out[k as keyof Stats] * (v ?? 1));
  return out;
}

export interface GearState {
  records: Record<string, MercRecord>;
  /** 안 낀 장비 (같은 id가 여러 개일 수 있다) */
  stash: string[];
}

/** 장비를 산다: 돈이 모자라면 null */
export function buyItem(data: GameData, money: number, stash: string[], id: string): { money: number; stash: string[] } | null {
  const it = findItem(data, id);
  if (!it || money < it.price) return null;
  return { money: money - it.price, stash: [...stash, id] };
}

/** 장비를 끼운다. 그 칸에 이미 낀 것은 보관함으로 돌아간다. 못 끼면 null. */
export function equipGear(data: GameData, st: GearState, mercId: string, id: string): GearState | null {
  const rec = st.records[mercId];
  const it = findItem(data, id);
  const at = st.stash.indexOf(id);
  if (!rec || !it || at < 0) return null;
  const merc = data.mercenaries.find((m) => m.id === mercId);
  if (!merc || !canUse(it, merc.classId)) return null;
  const stash = [...st.stash.slice(0, at), ...st.stash.slice(at + 1)];
  const old = rec.gear?.[it.slot];
  if (old) stash.push(old);
  return { stash, records: { ...st.records, [mercId]: { ...rec, gear: { ...(rec.gear ?? {}), [it.slot]: id } } } };
}

/** 낀 장비를 벗어 보관함으로 보낸다. 안 꼈으면 null. */
export function unequipGear(st: GearState, mercId: string, slot: EquipSlot): GearState | null {
  const rec = st.records[mercId];
  const id = rec?.gear?.[slot];
  if (!rec || !id) return null;
  const gear = { ...(rec.gear ?? {}) };
  delete gear[slot];
  return { stash: [...st.stash, id], records: { ...st.records, [mercId]: { ...rec, gear } } };
}

/** 저장에서 읽은 장비 기록 검사: 모르는 장비·남의 클래스 무기는 버린다. 같은 장비가 여러 개 필요하지 않게 보관함과 합친다. */
export function sanitizeGear(data: GameData, gear: unknown, classId: string): MercRecord['gear'] | undefined {
  if (!gear || typeof gear !== 'object') return undefined;
  const out: NonNullable<MercRecord['gear']> = {};
  for (const slot of EQUIP_SLOTS) {
    const id = (gear as Record<string, unknown>)[slot];
    const it = typeof id === 'string' ? findItem(data, id) : undefined;
    if (it && it.slot === slot && canUse(it, classId)) out[slot] = it.id;
  }
  return Object.keys(out).length ? out : undefined;
}

export function sanitizeStash(data: GameData, stash: unknown): string[] {
  if (!Array.isArray(stash)) return [];
  return stash.filter((x): x is string => typeof x === 'string' && !!findItem(data, x)).slice(0, 500);
}
