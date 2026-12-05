import { describe, expect, it } from 'vitest';
import { gameData } from '../src/data';
import type { GearState } from '../src/core/equipment';
import { allItems, applyGear, buyItem, canUse, equipGear, findItem, gearMult, itemId, unequipGear } from '../src/core/equipment';
import { buildSquad } from '../src/core/formation';
import { newSaveData, parseSave, serialize } from '../src/state/gameState';
import { idx } from './helpers';

describe('일반 장비', () => {
  it('무기 7종×3등급 + 보조 3 + 갑옷 3 = 27개, 가격 80/200/500', () => {
    const items = allItems(gameData);
    expect(items).toHaveLength(27);
    expect(items.filter((i) => i.slot === 'weapon' && i.classId === 'warrior').map((i) => i.price)).toEqual([80, 200, 500]);
    expect(new Set(items.map((i) => i.id)).size).toBe(27);
  });
  it('무기는 클래스 전용, 보조·갑옷은 공용', () => {
    const sword = findItem(gameData, itemId('weapon', 'warrior', 'skilled'))!;
    expect(canUse(sword, 'warrior')).toBe(true);
    expect(canUse(sword, 'mage')).toBe(false);
    expect(canUse(findItem(gameData, itemId('armor', null, 'elite'))!, 'mage')).toBe(true);
  });
  it('사기: 돈이 모자라면 못 산다', () => {
    const id = itemId('armor', null, 'elite');
    expect(buyItem(gameData, 499, [], id)).toBeNull();
    expect(buyItem(gameData, 600, [], id)).toEqual({ money: 100, stash: [id] });
  });
  it('끼우기·바꾸기·벗기: 같은 칸이면 옛 장비는 보관함으로', () => {
    const rec = newSaveData(gameData).mercs.leon;
    const cls = gameData.mercenaries.find((m) => m.id === 'leon')!.classId;
    const a = itemId('weapon', cls, 'nameless'), b = itemId('weapon', cls, 'elite');
    let st: GearState = { records: { leon: rec }, stash: [a, b] };
    st = equipGear(gameData, st, 'leon', a)!;
    expect(st.records.leon.gear?.weapon).toBe(a);
    expect(st.stash).toEqual([b]);
    st = equipGear(gameData, st, 'leon', b)!;
    expect(st.stash).toEqual([a]);
    st = unequipGear(st, 'leon', 'weapon')!;
    expect(st.records.leon.gear?.weapon).toBeUndefined();
    expect(st.stash.sort()).toEqual([a, b].sort());
    // 남의 클래스 무기·없는 장비는 못 낀다
    expect(equipGear(gameData, { ...st, stash: [itemId('weapon', cls === 'mage' ? 'warrior' : 'mage', 'elite')] }, 'leon', itemId('weapon', cls === 'mage' ? 'warrior' : 'mage', 'elite'))).toBeNull();
  });
  it('능력치: 무기 공격, 갑옷 방어·체력, 보조 방어·마법 방어가 오른다', () => {
    const gear = { weapon: itemId('weapon', 'warrior', 'elite'), armor: itemId('armor', null, 'skilled') };
    expect(gearMult(gameData, gear)).toEqual({ atk: 1.07, def: 1.04, maxHp: 1.04 });
    const out = applyGear(gameData, { maxHp: 100, atk: 100, def: 100, mdef: 100, spd: 5, move: 3, crit: 0, eva: 0 }, gear);
    expect(out).toMatchObject({ maxHp: 104, atk: 107, def: 104, mdef: 100, spd: 5 });
  });
  it('전투에 반영된다 (장비를 끼운 용병이 더 세다)', () => {
    const base = newSaveData(gameData).mercs;
    const cls = gameData.mercenaries.find((m) => m.id === 'leon')!.classId;
    const setup = { members: [{ merc: 'leon', row: 0, col: 0 }] };
    const plain = buildSquad(idx, 'player', 'p', 'p', { x: 0, y: 0 }, setup, { records: base }).members[0];
    const geared = buildSquad(idx, 'player', 'p', 'p', { x: 0, y: 0 }, setup, { records: { ...base, leon: { ...base.leon, gear: { weapon: itemId('weapon', cls, 'elite') } } } }).members[0];
    expect(geared.atk).toBeGreaterThan(plain.atk);
  });
  it('저장: 보관함·낀 장비가 유지되고, 이상한 장비는 버린다', () => {
    const s = newSaveData(gameData);
    const cls = gameData.mercenaries.find((m) => m.id === 'leon')!.classId;
    s.mercs.leon.gear = { weapon: itemId('weapon', cls, 'skilled'), armor: 'zzz' as never };
    s.stash = [itemId('armor', null, 'nameless'), 'bogus'];
    const r = parseSave(serialize(s), gameData);
    expect(r.ok && r.save.mercs.leon.gear).toEqual({ weapon: itemId('weapon', cls, 'skilled') });
    expect(r.ok && r.save.stash).toEqual([itemId('armor', null, 'nameless')]);
  });
});
