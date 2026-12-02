import { describe, expect, it } from 'vitest';
import { gameData } from '../src/data';
import { validateGameData } from '../src/core/dataIndex';

describe('게임 데이터', () => {
  it('서로 가리키는 id가 모두 존재한다', () => {
    expect(validateGameData(gameData)).toEqual([]);
  });
});

import { classGuide, skillLine } from '../src/core/guide';
import { idx } from './helpers';

describe('도감', () => {
  it('상성 표는 데이터에서 읽는다 (근접은 궁병에게 유리, 마법에게 불리)', () => {
    const g = classGuide(idx, 'warrior');
    expect(g.attackGood.map((e) => e.familyName)).toEqual(['궁병']);
    expect(g.attackBad.map((e) => e.familyName)).toEqual(['마법']);
    expect(g.defendBad.map((e) => e.familyName)).toEqual(['마법']);
  });
  it('클래스별 능력치 범위와 스킬 설명을 만든다', () => {
    const g = classGuide(idx, 'tank');
    expect(g.stats!.hp[0]).toBeLessThanOrEqual(g.stats!.hp[1]);
    expect(g.skills.map((s) => s.name)).toContain('방패 강타');
    expect(skillLine(idx.skill('fireball'))).toContain('방어 50% 무시');
  });
});
