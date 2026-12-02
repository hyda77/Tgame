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
  it('사거리와 피해 속성을 데이터에서 읽는다', () => {
    const w = classGuide(idx, 'warrior');
    expect(w.reachName).toBe('근접');
    expect(w.damageTypeText).toBe('물리');
    expect(classGuide(idx, 'spearman').reachName).toBe('중거리');
    expect(classGuide(idx, 'rogue').reachName).toBe('침투');
    expect(classGuide(idx, 'mage').damageTypeText).toBe('마법');
    expect(classGuide(idx, 'healer').damageTypeText).toBe('마법');
  });
  it('클래스별 능력치 범위(8종)와 스킬 설명을 만든다', () => {
    const g = classGuide(idx, 'tank');
    expect(g.stats!.hp[0]).toBeLessThanOrEqual(g.stats!.hp[1]);
    expect(g.stats!.mdef[1]).toBeLessThan(g.stats!.def[0]); // 탱커는 마법 방어가 물리 방어보다 훨씬 낮다
    expect(g.skills.map((s) => s.name)).toContain('베기');
    expect(classGuide(idx, 'healer').skills.map((s) => s.name)).toContain('치유');
    expect(skillLine(idx.skill('magic_bolt'))).toContain('마법 피해');
  });
  it('기본 클래스는 특수능력이 없다: 클래스 스킬은 기본 공격(과 치유사의 치유)뿐', () => {
    for (const c of gameData.classes) {
      const extra = c.skills.filter((s) => s !== c.basicSkill && idx.skill(s).kind !== 'heal');
      expect(extra, c.id).toEqual([]);
    }
  });
  it('클래스 7개이고 이동력은 05/11 확정과 같은 성향이다', () => {
    expect(gameData.classes.map((c) => c.id).sort()).toEqual(['archer', 'healer', 'mage', 'rogue', 'spearman', 'tank', 'warrior']);
    const avg = (cls: string) => {
      const m = gameData.mercenaries.filter((x) => x.classId === cls);
      return m.reduce((s, x) => s + x.stats.move, 0) / m.length;
    };
    expect(avg('rogue')).toBeGreaterThan(avg('warrior'));
    expect(avg('warrior')).toBeGreaterThan(avg('tank'));
    expect(avg('mage')).toBeLessThanOrEqual(avg('warrior'));
  });
});
