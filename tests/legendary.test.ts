import { describe, expect, it } from 'vitest';
import { gameData } from '../src/data';
import { validateLegendaries, newLegendary, addKills, stageFor, equipLegendary, moveLegendary } from '../src/core/legendary';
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
