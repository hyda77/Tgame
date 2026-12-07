import { describe, expect, it } from 'vitest';
import { gameData } from '../src/data';
import { jobsOfClass } from '../src/core/jobs';
import { newRecord } from '../src/core/progression';
import { runSimulation } from '../src/core/simulate';
import type { MercRecord } from '../src/core/types';

/** sim 도구와 같은 가정: 전원이 그 레벨, 전직 레벨 이상이면 같은 클래스 직업을 번갈아 나눠 줌 */
function recordsAt(level: number): Record<string, MercRecord> {
  const records: Record<string, MercRecord> = {};
  const taken = new Map<string, number>();
  for (const m of gameData.mercenaries) {
    const rec = { ...newRecord(m), level };
    const jobs = jobsOfClass(gameData, m.classId);
    const n = taken.get(m.classId) ?? 0;
    taken.set(m.classId, n + 1);
    if (level >= gameData.progression.promotionLevels[0]) {
      rec.jobId = jobs[n % jobs.length].id;
      rec.promotionStage = level >= gameData.progression.promotionLevels[1] ? 2 : 1;
    }
    records[m.id] = rec;
  }
  return records;
}

// 일반 전투 난이도를 보는 시험이라 유니크 각성의 무작위는 끈다
const plainData = { ...gameData, rules: { ...gameData.rules, awakening: { chance: 0 } } };

describe('난이도 기준 (14-difficulty.md): 권장 레벨에서 보통 전투 승률 50~70%', () => {
  for (const st of gameData.stages) {
    if (!st.recommendedLevel || st.escort) continue; // 호위는 자동 지휘 시뮬레이션이 상단을 옮기지 못해 제외
    it(`${st.id} ${st.name}: Lv${st.recommendedLevel}`, () => {
      const r = runSimulation(plainData, st.id, gameData.presets.defaultFormation, 100, 1, recordsAt(st.recommendedLevel!));
      // 표본 오차를 감안해 45~75%까지 허용 (정확한 기준선은 npm run sim -- --scan 으로 본다)
      expect(r.winRate).toBeGreaterThanOrEqual(0.45);
      expect(r.winRate).toBeLessThanOrEqual(0.75);
    }, 30000);
  }

  it('권장 레벨이 있는 스테이지가 있다', () => {
    expect(gameData.stages.filter((s) => s.recommendedLevel).length).toBeGreaterThanOrEqual(2);
  });
});
