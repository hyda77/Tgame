import { describe, expect, it } from 'vitest';
import { gameData } from '../src/data';
import { battlePayroll, battleReward, settleMoney, stageNumber } from '../src/core/money';
import { newSaveData, parseSave, serialize } from '../src/state/gameState';

describe('돈', () => {
  it('보수: 스테이지 번호 × 100, 패배 30%, 어려운 판 ×1.5', () => {
    expect(stageNumber(gameData, 'stage3')).toBe(3);
    expect(battleReward(gameData, 'stage3', true, false)).toBe(300);
    expect(battleReward(gameData, 'stage3', false, false)).toBe(90);
    expect(battleReward(gameData, 'stage3', true, true)).toBe(450);
  });
  it('급여: 나온 용병 레벨 합', () => {
    expect(battlePayroll(gameData, [10, 20, 30])).toBe(60);
  });
  it('정산: 돈은 0 밑으로 내려가지 않는다', () => {
    expect(settleMoney(500, 100, 160)).toEqual({ money: 440, paid: 160, short: 0 });
    expect(settleMoney(10, 20, 100)).toEqual({ money: 0, paid: 30, short: 70 });
  });
  it('저장: 시작 돈 500, 저장·불러오기 유지, 이상한 값은 고친다', () => {
    const s = newSaveData(gameData);
    expect(s.money).toBe(500);
    const r = parseSave(serialize({ ...s, money: 1234 }), gameData);
    expect(r.ok && r.save.money).toBe(1234);
    const bad = parseSave(JSON.stringify({ ...s, money: -50 }), gameData);
    expect(bad.ok && bad.save.money).toBe(0);
    const none = JSON.parse(serialize(s)); delete none.money;
    const old = parseSave(JSON.stringify(none), gameData);
    expect(old.ok && old.save.money).toBe(500);
  });
});
