import { describe, expect, it } from 'vitest';
import { buildSquad } from '../src/core/formation';
import { idx } from './helpers';

const build = (members: string[]) =>
  buildSquad(idx, 'enemy', 'k', 'k', { x: 0, y: 0 }, {
    members: members.map((m, i) => ({ merc: m, row: i === 0 ? 0 : 1, col: i })),
  }, { level: 10 });

describe('왕국 지휘관 능력', () => {
  it('지휘관 3명은 고유 패시브를 가진다', () => {
    const want: Record<string, string> = { k_commander: 'kc_ironwall', k_general: 'kc_charge', k_court_mage: 'kc_barrage' };
    for (const [id, pid] of Object.entries(want)) {
      expect(idx.merc(id).passives).toEqual([pid]);
      expect(build([id]).members[0].passives).toContain(pid);
    }
  });
  it('철벽 진형: 아군 방어 +10%는 전투 시작 때 적용 대상(allies stat)이다', () => {
    const p = idx.passive('kc_ironwall');
    expect(p.effects.some((e) => e.type === 'stat' && e.who === 'allies' && e.stat === 'def')).toBe(true);
  });
});
