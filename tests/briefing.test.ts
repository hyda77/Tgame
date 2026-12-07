import { describe, expect, it } from 'vitest';
import { gameData as data } from '../src/data';
import { idx } from './helpers';
import { instinctText, metEnemyIds, stageBrief, winRateRange } from '../src/core/briefing';

describe('전투 전 적 정보', () => {
  it('모든 스테이지의 적 부대와 마물 특성을 문장으로 만든다', () => {
    for (const st of data.stages) {
      const b = stageBrief(idx, st.id);
      expect(b.squads.length).toBe(st.enemySquads.length);
      expect(b.recommendedLevel).toBe(st.recommendedLevel ?? null);
    }
    const orc = stageBrief(idx, 'stage2', new Set(['orc'])).squads[0].members.find((m) => m.name === '오크')!;
    expect(orc.traits.some((t) => t.startsWith('돌진'))).toBe(true);
  });
  it('본능 문장', () => {
    expect(instinctText({ type: 'regen', ratio: 0.1 })).toContain('10%');
  });

  it('만나기 전에는 본능과 뒷줄 부대원이 ???로 가려지고, 만나면 공개된다', () => {
    const hidden = stageBrief(idx, 'stage2');
    const chief = hidden.squads[0].members.find((m) => m.name === '오크 우두머리')!;
    expect(chief.traits.some((t) => t.includes('???'))).toBe(true);
    expect(chief.traits.some((t) => t.startsWith('돌진'))).toBe(false);
    expect(hidden.squads.flatMap((s) => s.members).some((m) => m.name === '???')).toBe(true);
    const shown = stageBrief(idx, 'stage2', new Set(['orc_chief', 'orc', 'goblin_archer', 'goblin', 'skeleton', 'ghoul', 'imp']));
    expect(shown.squads.flatMap((s) => s.members).some((m) => m.name === '???')).toBe(false);
    expect(shown.squads[0].members.find((m) => m.name === '오크 우두머리')!.traits.some((t) => t.startsWith('돌진'))).toBe(true);
  });
  it('승률 구간은 5% 단위이고 승률을 포함한다', () => {
    for (const p of [0, 0.3, 0.55, 1]) {
      const [lo, hi] = winRateRange(p, 20);
      expect(lo % 5).toBe(0);
      expect(hi % 5).toBe(0);
      expect(lo).toBeLessThanOrEqual(p * 100);
      expect(hi).toBeGreaterThanOrEqual(p * 100);
    }
  });
  it('교전에서 만난 적 종류를 모은다', () => {
    expect(typeof metEnemyIds).toBe('function');
  });
});

import { riskTier } from '../src/core/briefing';
describe('계약 위험도 4단계', () => {
  it('승률 경계: 75 안전 / 50 보통 / 30 위험 / 그 밑 매우 위험', () => {
    expect([0.9, 0.75, 0.74, 0.5, 0.49, 0.3, 0.29, 0].map(riskTier)).toEqual(['safe', 'safe', 'normal', 'normal', 'risky', 'risky', 'deadly', 'deadly']);
  });
});
