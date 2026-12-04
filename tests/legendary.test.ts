import { describe, expect, it } from 'vitest';
import { gameData } from '../src/data';
import { unequipToBag, equipFromBag, rollLegendaryDrop, applyLegendaryKills, validateLegendaries, newLegendary, addKills, stageFor, equipLegendary, moveLegendary } from '../src/core/legendary';
import { abilitiesOf } from '../src/core/jobs';
import { newRecord } from '../src/core/progression';
import { resolveEngagement } from '../src/core/combat';
import { buildSquad } from '../src/core/formation';
import { ctx, idx, squad } from './helpers';

describe('레전더리 장비', () => {
  it('7종 데이터가 맞다 (클래스당 1종, 5단계 패시브)', () => {
    expect(validateLegendaries(gameData)).toEqual([]);
    expect(gameData.legendaries.length).toBe(7);
    expect(new Set(gameData.legendaries.map((l) => l.classId)).size).toBe(7);
  });

  it('누적 처치로 2·3단계, 지휘관급으로 4단계, 보스급으로 5단계가 열린다', () => {
    let w = newLegendary('belcarion');
    expect(w.stage).toBe(1);
    w = addKills(gameData, w, { kills: 29 });
    expect(w.stage).toBe(1);
    w = addKills(gameData, w, { kills: 1 });
    expect(w.stage).toBe(2);
    w = addKills(gameData, w, { kills: 70 });
    expect(w.stage).toBe(3);
    // 보스급을 먼저 잡아도 지휘관급을 채우기 전에는 5단계가 안 열린다
    w = addKills(gameData, w, { kills: 0, boss: 1 });
    expect(w.stage).toBe(3);
    w = addKills(gameData, w, { kills: 0, commander: 1 });
    expect(w.stage).toBe(5);
    expect(stageFor(gameData, w)).toBe(5);
  });

  it('단계는 내려가지 않는다', () => {
    const w = addKills(gameData, { ...newLegendary('belcarion'), stage: 3 }, { kills: 0 });
    expect(w.stage).toBe(3);
  });

  it('어울리는 클래스만 낄 수 있다', () => {
    const recs = { rusk: newRecord(gameData.mercenaries.find((m) => m.id === 'rusk')!), sera: newRecord(gameData.mercenaries.find((m) => m.id === 'sera')!) };
    const rusk = gameData.mercenaries.find((m) => m.id === 'rusk')!;
    const sera = gameData.mercenaries.find((m) => m.id === 'sera')!;
    expect(equipLegendary(gameData, recs, 'rusk', newLegendary('belcarion'), rusk.classId)).not.toBeNull();
    expect(equipLegendary(gameData, recs, 'sera', newLegendary('belcarion'), sera.classId)).toBeNull();
  });

  it('성장 기록은 장비에 붙어 있어 다른 용병에게 옮겨도 이어진다', () => {
    const warriors = gameData.mercenaries.filter((m) => m.classId === 'warrior');
    expect(warriors.length).toBeGreaterThanOrEqual(2);
    const [a, b] = warriors;
    const recs = { [a.id]: newRecord(a), [b.id]: newRecord(b) };
    const grown = addKills(gameData, newLegendary('belcarion'), { kills: 40 });
    const eq = equipLegendary(gameData, recs, a.id, grown, 'warrior')!;
    const moved = moveLegendary(gameData, eq, a.id, b.id, 'warrior')!;
    expect(moved[a.id].weapon).toBeUndefined();
    expect(moved[b.id].weapon?.stage).toBe(2);
    expect(moved[b.id].weapon?.kills).toBe(40);
  });

  it('낀 레전더리의 현재 단계 패시브를 얻는다 (직업이 없어도)', () => {
    const rusk = gameData.mercenaries.find((m) => m.id === 'rusk')!;
    const rec = { ...newRecord(rusk), weapon: { ...newLegendary('belcarion'), stage: 3 } };
    const ab = abilitiesOf(idx, rec);
    expect(ab.passives.map((p) => p.id)).toEqual(['lg_belcarion_3']);
  });

  it('단계가 오를수록 효과가 커진다 (카르나크 방어 무시)', () => {
    const amt = (n: number) => idx.passive(`lg_karnak_${n}`).effects[0].amount as number;
    expect(amt(5)).toBeGreaterThan(amt(1));
  });

  it('전투에 실제로 반영된다 (카르나크 5단계가 1단계보다 방어 높은 적에게 더 아프다)', () => {
    const spear = gameData.mercenaries.find((m) => m.classId === 'spearman')!;
    const dmg = (stage: number) => {
      const rec = { ...newRecord(spear), level: 20, weapon: { ...newLegendary('karnak'), stage } };
      const a = buildSquad(idx, 'player', 'a', 'a', { x: 0, y: 0 }, { members: [{ merc: spear.id, row: 0, col: 1 }] }, { records: { [spear.id]: rec } });
      const d = squad('enemy', 'd', { members: [{ merc: 'borg', row: 0, col: 1 }] });
      d.members[0].def = 60;
      d.members[0].hp = d.members[0].maxHp = 999999;
      resolveEngagement(ctx(3), a, d);
      return 999999 - d.members[0].hp;
    };
    expect(dmg(5)).toBeGreaterThan(dmg(1));
  });
});

describe('전투 처치 → 장비 기록', () => {
  it('전투 처치 수가 장비에 더해지고 단계가 오르면 알려준다', () => {
    const m = gameData.mercenaries.find((x) => x.classId === 'warrior')!;
    const rec = { ...newRecord(m), weapon: { ...newLegendary('belcarion'), kills: 25 } };
    const r = applyLegendaryKills(gameData, { [m.id]: rec }, [{ defId: m.id, name: m.name, uid: 'u1' }], { u1: { kills: 6 } });
    expect(r.records[m.id].weapon?.kills).toBe(31);
    expect(r.records[m.id].weapon?.stage).toBe(2);
    expect(r.grown).toEqual([{ mercName: m.name, legendaryName: '벨카리온', from: 1, to: 2 }]);
  });
  it('장비가 없으면 아무 일도 없다', () => {
    const m = gameData.mercenaries.find((x) => x.classId === 'warrior')!;
    const r = applyLegendaryKills(gameData, { [m.id]: newRecord(m) }, [{ defId: m.id, name: m.name, uid: 'u1' }], { u1: { kills: 9 } });
    expect(r.grown).toEqual([]);
  });
  it('지휘관급·보스급 처치가 전투에서 센다 (산적 두목은 보스급)', () => {
    expect(gameData.enemies.find((e) => e.id === 'e_boss')?.boss).toBe(true);
  });
});

describe('저장', () => {
  it('저장했다 불러와도 레전더리 기록이 유지되고, 이상한 기록은 버린다', async () => {
    const { parseSave, newSaveData } = await import('../src/state/gameState');
    const base = newSaveData(gameData);
    const m = gameData.mercenaries.find((x) => x.classId === 'warrior')!;
    base.mercs[m.id] = { ...base.mercs[m.id], weapon: { id: 'belcarion', stage: 3, kills: 120, commanderKills: 0, bossKills: 0 } };
    const ok = parseSave(JSON.stringify(base), gameData);
    expect(ok.ok && ok.save.mercs[m.id].weapon).toEqual({ id: 'belcarion', stage: 3, kills: 120, commanderKills: 0, bossKills: 0 });
    const bad = JSON.parse(JSON.stringify(base));
    bad.mercs[m.id].weapon = { id: '없는장비', stage: 9, kills: -4 };
    const r = parseSave(JSON.stringify(bad), gameData);
    expect(r.ok && r.save.mercs[m.id].weapon).toBeUndefined();
  });
});

describe('드롭', () => {
  const rngOf = (v: number) => ({ next: () => v });
  it('확률 안이면 아직 없는 레전더리가 나온다', () => {
    const id = rollLegendaryDrop(gameData, rngOf(0), [{}], new Set());
    expect(id).not.toBeNull();
  });
  it('확률 밖이면 나오지 않는다 (일반 0.5% / 보스 5%)', () => {
    expect(rollLegendaryDrop(gameData, rngOf(0.01), [{}], new Set())).toBeNull(); // 1% > 0.5%
    expect(rollLegendaryDrop(gameData, rngOf(0.01), [{ boss: true }], new Set())).not.toBeNull(); // 1% < 5%
  });
  it('이미 가진 장비는 나오지 않는다', () => {
    const all = new Set(gameData.legendaries.map((l) => l.id));
    expect(rollLegendaryDrop(gameData, rngOf(0), [{ boss: true }], all)).toBeNull();
    const rest = new Set([...all].filter((x) => x !== 'zephyrion'));
    expect(rollLegendaryDrop(gameData, rngOf(0), [{ boss: true }], rest)).toBe('zephyrion');
  });
});

describe('가방과 장비 교체', () => {
  it('벗으면 가방에 기록째 들어가고, 다른 용병에게 낄 수 있다', () => {
    const [a, b] = gameData.mercenaries.filter((m) => m.classId === 'warrior');
    const grown = addKills(gameData, newLegendary('belcarion'), { kills: 40 });
    const recs = { [a.id]: { ...newRecord(a), weapon: grown }, [b.id]: newRecord(b) };
    const off = unequipToBag(recs, [], a.id)!;
    expect(off.records[a.id].weapon).toBeUndefined();
    expect(off.bag[0].kills).toBe(40);
    const on = equipFromBag(gameData, off.records, off.bag, b.id, 'warrior', 'belcarion')!;
    expect(on.records[b.id].weapon?.stage).toBe(2);
    expect(on.bag).toEqual([]);
  });
  it('클래스가 안 맞거나 이미 낀 장비가 있으면 낄 수 없다', () => {
    const w = gameData.mercenaries.find((m) => m.classId === 'warrior')!;
    const bag = [newLegendary('belcarion')];
    expect(equipFromBag(gameData, { [w.id]: newRecord(w) }, bag, w.id, 'mage', 'belcarion')).toBeNull();
    expect(equipFromBag(gameData, { [w.id]: { ...newRecord(w), weapon: newLegendary('belcarion') } }, bag, w.id, 'warrior', 'belcarion')).toBeNull();
  });
});

describe('지휘관급·보스급 대상', () => {
  it('마물 보스(와이번·히드라·오크 군주·리치·죽음의 기사·제국 유령 장군)가 보스급으로 표시된다', () => {
    for (const id of ['wyvern', 'hydra', 'orc_warlord', 'lich', 'death_knight', 'imperial_ghost_general']) {
      expect(idx.merc(id).boss, id).toBe(true);
    }
  });
  it('보스급·우두머리를 쓰러뜨리면 장비의 지휘관급·보스급 처치로 센다', () => {
    const a = squad('player', 'a', { members: [{ merc: 'rusk', row: 0, col: 1 }] });
    const d = squad('enemy', 'd', { members: [{ merc: 'wyvern', row: 0, col: 1 }, { merc: 'orc_chief', row: 0, col: 0 }] });
    a.members[0].atk = 9999;
    a.members[0].spd = 99;
    const c = ctx(1);
    for (let i = 0; i < 3; i++) resolveEngagement(c, a, d);
    const st = c.stats[a.members[0].uid];
    expect(st.bossKills ?? 0).toBeGreaterThan(0);
    expect(st.commanderKills ?? 0).toBeGreaterThan(0);
  });
});
