import { describe, expect, it } from 'vitest';
import { gameData } from '../src/data';
import { indexData } from '../src/core/dataIndex';
import { buildStage, rewardNoOf, rollOffers } from '../src/core/contractgen';
import { validateGameData } from '../src/core/dataIndex';
import { Battle } from '../src/core/battle';
import { createSession, offersAt, completeTravel } from '../src/state/session';
import { parseSave, serialize, newSaveData } from '../src/state/gameState';
import { runSimulation } from '../src/core/simulate';

const d = gameData;
describe('계약 생성기', () => {
  it('같은 값이면 같은 계약, 다른 값이면 달라진다', () => {
    const a = rollOffers(d, 'mossroot', 5, 1, 7);
    expect(rollOffers(d, 'mossroot', 5, 1, 7)).toEqual(a);
    expect(JSON.stringify(rollOffers(d, 'mossroot', 5, 1, 8))).not.toEqual(JSON.stringify(a));
  });
  it('마을 틀을 지킨다: 개수, 종류, 테마, 레벨 범위(평균±2, 1~19)', () => {
    for (const [town, def] of Object.entries(d.worldmap.generator.towns)) {
      for (let s = 0; s < 40; s++) {
        const list = rollOffers(d, town, 9, 1 + s, s);
        expect(list).toHaveLength(def.count);
        for (const c of list) {
          expect(c.town).toBe(town);
          expect(def[c.type as 'hunt' | 'escort']).toContain(c.gen!.theme);
          expect(c.level).toBeGreaterThanOrEqual(7);
          expect(c.level).toBeLessThanOrEqual(11);
        }
      }
    }
    for (const c of rollOffers(d, 'grassford', 1, 1, 1)) expect(c.level).toBeGreaterThanOrEqual(1);
    for (const c of rollOffers(d, 'grassford', 19, 1, 1)) expect(c.level).toBeLessThanOrEqual(19);
  });
  it('스테이지: 같은 계약이면 같고, 전투가 시작되며, 보수 번호가 레벨을 따른다', () => {
    const data = structuredClone(d);
    const idx = indexData(data);
    for (const town of Object.keys(d.worldmap.generator.towns)) {
      for (const c of rollOffers(d, town, 9, 1, 3)) {
        const st = buildStage(d, c);
        expect(buildStage(d, c)).toEqual(st);
        expect(st.rewardNo).toBe(rewardNoOf(c.level));
        expect(st.enemySquads).toHaveLength(3);
        for (const row of st.tiles) expect(row.length).toBe(st.width);
        idx.registerStage(st);
        const b = new Battle(data, c.stageId!, d.presets.defaultFormation, 1);
        expect(b.squadsOf('enemy').length).toBe(3);
        expect(!!st.escort).toBe(c.type === 'escort');
      }
    }
  });
  it('데이터 검사를 통과한다', () => {
    expect(validateGameData(d)).toEqual([]);
  });
  it('시뮬레이터로 끝까지 돌아간다 (호위 제외)', () => {
    const data = structuredClone(d);
    const idx = indexData(data);
    const c = rollOffers(data, 'oakwatch', 3, 1, 1)[0];
    idx.registerStage(buildStage(data, c));
    expect(runSimulation(data, c.stageId!, data.presets.defaultFormation, 3, 1).runs).toBe(3);
  });
});

describe('생성 계약의 저장·갱신', () => {
  it('마을에 도착하면 새로 뽑히고, 일수가 지나도 새로 뽑힌다', () => {
    const s = createSession(d);
    const first = offersAt(s, d, 'grassford').map((c) => c.id);
    expect(offersAt(s, d, 'grassford').map((c) => c.id)).toEqual(first);
    s.day += d.worldmap.generator.refreshDays;
    expect(offersAt(s, d, 'grassford').map((c) => c.id)).not.toEqual(first);
    offersAt(s, d, 'oakwatch');
    completeTravel(s, 'oakwatch', 2, 0);
    expect(s.offers['oakwatch']).toBeUndefined();
  });
  it('저장했다 불러와도 계약 목록과 받아 둔 계약이 그대로다', () => {
    const save = newSaveData(d);
    const list = rollOffers(d, 'mossroot', 7, 4, 2);
    save.trip = { ...save.trip!, offers: { mossroot: { day: 4, list } }, active: list[0], contractId: list[0].id, done: ['g-x-1-0'] };
    const r = parseSave(serialize(save), d);
    expect(r.ok && r.save.trip!).toEqual(save.trip);
  });
  it('망가진 계약은 버린다', () => {
    const save = newSaveData(d);
    const good = rollOffers(d, 'mossroot', 7, 4, 2)[0];
    const raw = JSON.parse(serialize(save));
    raw.trip.offers = { mossroot: { day: 4, list: [good, { ...good, id: 'bad' }, { ...good, gen: { theme: 'nope', map: 0, seed: 1 } }, { ...good, town: 'zzz' }, 5] }, zzz: { day: 1, list: [] } };
    raw.trip.active = { ...good, level: 'x' };
    const r = parseSave(JSON.stringify(raw), d);
    expect(r.ok && r.save.trip!.offers['mossroot'].list.map((c) => c.id)).toEqual([good.id]);
    expect(r.ok && r.save.trip!.offers['zzz']).toBeUndefined();
    expect(r.ok && r.save.trip!.active).toBeNull();
  });
});

// 난이도: 테마별로 권장 레벨 전원 편성의 평균 승률이 너무 쉽거나 어렵지 않은지 본다 (맵 4개 평균, 표본이 작아 25~85%까지 허용)
import { jobsOfClass } from '../src/core/jobs';
import { newRecord } from '../src/core/progression';
import type { ContractDef, MercRecord } from '../src/core/types';

function recordsAt(level: number): Record<string, MercRecord> {
  const records: Record<string, MercRecord> = {};
  const taken = new Map<string, number>();
  for (const m of d.mercenaries) {
    const rec = { ...newRecord(m), level };
    const jobs = jobsOfClass(d, m.classId);
    const n = taken.get(m.classId) ?? 0;
    taken.set(m.classId, n + 1);
    if (level >= d.progression.promotionLevels[0]) {
      rec.jobId = jobs[n % jobs.length].id;
      rec.promotionStage = level >= d.progression.promotionLevels[1] ? 2 : 1;
    }
    records[m.id] = rec;
  }
  return records;
}
describe('생성 계약 난이도', () => {
  const plain = structuredClone({ ...d, rules: { ...d.rules, awakening: { chance: 0 } } });
  const idx = indexData(plain);
  for (const theme of Object.keys(d.worldmap.generator.themes)) {
    for (const level of [1, 5, 9, 13]) {
      it(`${theme} Lv${level}`, () => {
        let w = 0;
        for (let map = 0; map < 4; map++) {
          const c: ContractDef = { id: `t-${theme}-${level}-${map}`, type: 'hunt', town: 'x', name: 'n', client: 'c', desc: '', level, stageId: `gen:t-${theme}-${level}-${map}`, gen: { theme, map, seed: 7 + map } };
          idx.registerStage(buildStage(plain, c));
          w += runSimulation(plain, c.stageId!, d.presets.defaultFormation, 20, 1, recordsAt(level)).winRate;
        }
        expect(w / 4).toBeGreaterThanOrEqual(0.25);
        expect(w / 4).toBeLessThanOrEqual(0.85);
      }, 60000);
    }
  }
});
