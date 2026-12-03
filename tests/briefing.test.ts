import { describe, expect, it } from 'vitest';
import { gameData as data } from '../src/data';
import { idx } from './helpers';
import { instinctText, stageBrief } from '../src/core/briefing';

describe('전투 전 적 정보', () => {
  it('모든 스테이지의 적 부대와 마물 특성을 문장으로 만든다', () => {
    for (const st of data.stages) {
      const b = stageBrief(idx, st.id);
      expect(b.squads.length).toBe(st.enemySquads.length);
      expect(b.recommendedLevel).toBe(st.recommendedLevel ?? null);
    }
    const orc = stageBrief(idx, 'stage2').squads[0].members.find((m) => m.name === '오크')!;
    expect(orc.traits.some((t) => t.startsWith('돌진'))).toBe(true);
  });
  it('본능 문장', () => {
    expect(instinctText({ type: 'regen', ratio: 0.1 })).toContain('10%');
  });
});
