import { describe, expect, it } from 'vitest';
import { Battle } from '../src/core/battle';
import { xpToNext } from '../src/core/progression';
import { battleXpAwards } from '../src/core/rewards';
import { applyAwards, loadGame, newSaveData, parseSave, SAVE_KEY, SAVE_VERSION, saveGame, serialize, type SaveStorage } from '../src/state/gameState';
import { createSession, persistSession } from '../src/state/session';
import { gameData } from '../src/data';

function fakeStorage(init: Record<string, string> = {}): SaveStorage & { map: Map<string, string> } {
  const map = new Map(Object.entries(init));
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

describe('저장과 불러오기', () => {
  it('새 게임은 모든 용병이 1레벨로 시작하고 버전 번호가 있다', () => {
    const s = newSaveData(gameData);
    expect(s.version).toBe(SAVE_VERSION);
    expect(Object.keys(s.mercs).sort()).toEqual(gameData.mercenaries.map((m) => m.id).sort());
    expect(Object.values(s.mercs).every((r) => r.level === 1 && r.xp === 0 && r.jobId === null)).toBe(true);
  });

  it('저장했다가 불러오면 같다', () => {
    const st = fakeStorage();
    const s = newSaveData(gameData);
    s.mercs.leon.level = 7;
    s.mercs.leon.xp = 12;
    saveGame(st, s);
    const loaded = loadGame(st, gameData);
    expect(loaded.save).toEqual(s);
    expect(loaded.note).toBeNull();
  });

  it('저장이 없으면 새 게임, 저장소가 없거나 고장나도 게임은 돌아간다', () => {
    expect(loadGame(fakeStorage(), gameData).save).toEqual(newSaveData(gameData));
    expect(loadGame(null, gameData).save).toEqual(newSaveData(gameData));
    const broken: SaveStorage = { getItem: () => { throw new Error('막힘'); }, setItem: () => {}, removeItem: () => {} };
    expect(loadGame(broken, gameData).save).toEqual(newSaveData(gameData));
    expect(() => persistSession(createSession(gameData), broken as SaveStorage, SAVE_VERSION)).not.toThrow();
  });

  it('깨진 저장은 새 게임으로 시작하고 이유를 알려준다', () => {
    const r = loadGame(fakeStorage({ [SAVE_KEY]: '{깨짐' }), gameData);
    expect(r.save).toEqual(newSaveData(gameData));
    expect(r.note).toContain('새 게임');
  });

  it('더 새로운 버전의 저장은 덮어쓰지 않도록 거부한다', () => {
    const r = parseSave(JSON.stringify({ version: SAVE_VERSION + 1, mercs: {}, formation: [] }), gameData);
    expect(r.ok).toBe(false);
  });

  it('이상한 값은 고쳐서 읽는다 (레벨 범위, 모르는 용병, 빠진 용병)', () => {
    const s = newSaveData(gameData);
    s.mercs.leon.level = 999;
    delete (s.mercs as Record<string, unknown>).borg;
    (s.mercs as Record<string, unknown>).ghost = { defId: 'ghost', level: 3, xp: 0, promotionStage: 0, jobId: null };
    const r = parseSave(serialize(s), gameData);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.save.mercs.leon.level).toBe(gameData.progression.maxLevel);
      expect(r.save.mercs.borg.level).toBe(1);
      expect(r.save.mercs.ghost).toBeUndefined();
      expect(r.repaired.length).toBe(3);
    }
  });

  it('편성에 모르는 용병이 있으면 기본 편성으로 되돌린다', () => {
    const s = newSaveData(gameData);
    s.formation[0].members.push({ merc: 'ghost', row: 1, col: 2 });
    const r = parseSave(serialize(s), gameData);
    expect(r.ok && r.save.formation).toEqual(gameData.presets.defaultFormation);
  });

  it('세션은 저장된 성장 기록으로 시작한다', () => {
    const st = fakeStorage();
    const s = newSaveData(gameData);
    s.mercs.mira.level = 4;
    saveGame(st, s);
    expect(createSession(gameData, st).records.mira.level).toBe(4);
  });
});

describe('전투 보상과 성장 반영', () => {
  const setups = gameData.presets.defaultFormation;
  const done = () => {
    const b = new Battle(gameData, 'stage1', setups, 3);
    return b;
  };

  it('전투에 나온 아군 용병 모두가 경험치를 받는다 (승패 무관)', () => {
    const b = done();
    b.state.result = 'defeat';
    const awards = battleXpAwards(gameData, b.state);
    const ids = new Set(awards.map((a) => a.defId));
    expect([...ids].sort()).toEqual(setups.flatMap((s) => s.members.map((m) => m.merc)).sort());
    expect(awards.every((a) => a.xp >= 1)).toBe(true);
  });

  it('적 레벨이 높으면 같은 전투에서 경험치가 더 많다', () => {
    const lo = battleXpAwards(gameData, done().state)[0].xp;
    const d = structuredClone(gameData);
    for (const e of d.stages[0].enemySquads) e.level = 10;
    const hi = battleXpAwards(d, new Battle(d, 'stage1', setups, 3).state)[0].xp;
    expect(hi).toBeGreaterThan(lo);
  });

  it('경험치가 기록에 쌓이고 레벨업이 알려진다', () => {
    const s = newSaveData(gameData);
    const need = xpToNext(gameData.progression, 1);
    const { records, levelUps } = applyAwards(gameData, s.mercs, [{ defId: 'leon', name: '레온', level: 1, xp: need + 3 }]);
    expect(records.leon.level).toBe(2);
    expect(records.leon.xp).toBe(3);
    expect(levelUps).toEqual([{ defId: 'leon', name: '레온', from: 1, to: 2, promotion: null }]);
    expect(s.mercs.leon.level).toBe(1); // 원본은 그대로
  });

  it('전직 레벨(19)에 처음 닿으면 전직 대기가 알려진다', () => {
    const s = newSaveData(gameData);
    s.mercs.leon.level = 18;
    const need = xpToNext(gameData.progression, 18);
    const r = applyAwards(gameData, s.mercs, [{ defId: 'leon', name: '레온', level: 18, xp: need }]);
    expect(r.records.leon.level).toBe(19);
    expect(r.levelUps[0].promotion).toBe(0);
  });
});

describe('옛 저장(버전 1) 레벨 환산', () => {
  it('레벨을 2L−1로 바꾸고 진행도를 유지하며 버전을 올린다', () => {
    const old = { version: 1, mercs: { leon: { defId: 'leon', level: 12, xp: 0, promotionStage: 1, jobId: null }, mira: { defId: 'mira', level: 1, xp: 20, promotionStage: 0, jobId: null } }, formation: [] };
    const r = parseSave(JSON.stringify(old), gameData);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.save.version).toBe(SAVE_VERSION);
    expect(r.save.mercs.leon.level).toBe(23);
    expect(r.save.mercs.leon.promotionStage).toBe(1);
    expect(r.save.mercs.mira.level).toBe(1);
    expect(r.save.mercs.mira.xp).toBeGreaterThan(0);
    // 이미 새 버전이면 건드리지 않는다
    const again = parseSave(JSON.stringify(r.save), gameData);
    expect(again.ok && again.save.mercs.leon.level).toBe(23);
  });
  it('옛 최고 레벨 50은 새 최고 레벨을 넘지 않는다', () => {
    const r = parseSave(JSON.stringify({ version: 1, mercs: { leon: { defId: 'leon', level: 50, xp: 0, promotionStage: 2, jobId: null } }, formation: [] }), gameData);
    expect(r.ok && r.save.mercs.leon.level).toBe(gameData.progression.maxLevel);
  });
});

describe('큰 지도 진행 저장', () => {
  it('날짜·마을·끝낸 계약이 저장하고 불러와도 그대로다', () => {
    const mem = new Map<string, string>();
    const st = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
    const s = createSession(gameData, st);
    s.townId = 'oakwatch';
    s.day = 6;
    s.doneContracts = new Set(['final-stronghold']);
    persistSession(s, st, SAVE_VERSION);
    const again = createSession(gameData, st);
    expect([again.townId, again.day, [...again.doneContracts]]).toEqual(['oakwatch', 6, ['final-stronghold']]);
  });
  it('모르는 마을·계약이 들어 있으면 버리고 시작 상태로 고친다', () => {
    const r = parseSave(JSON.stringify({ version: SAVE_VERSION, mercs: {}, formation: [], trip: { townId: 'x', day: -3, done: ['nope', 'final-stronghold'], contractId: 'zzz' } }), gameData);
    if (!r.ok) throw new Error('parse failed');
    expect(r.save.trip).toEqual({ townId: gameData.worldmap.start, day: 1, done: ['final-stronghold'], contractId: null, offers: {}, active: null });
  });
});
