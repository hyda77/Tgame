// 도감용 계산: 클래스·스킬을 데이터에서 설명 문장으로 바꾼다. (규칙 코드)
// 수치는 데이터에서 읽으므로 수치를 바꿔도 설명이 어긋나지 않는다.
import type { DataIndex } from './dataIndex';
import type { ClassDef, Reach, SkillDef } from './types';

export const REACH_TEXT: Record<Reach, { name: string; line: string }> = {
  melee: { name: '근접', line: '내 앞줄에서만 공격 (내 앞줄이 비면 뒷줄도) · 적 앞줄을 공격 (적 앞줄이 비면 뒷줄)' },
  mid: { name: '중거리', line: '어느 줄에서든 공격 · 적 앞줄을 공격 (적 앞줄이 비면 뒷줄)' },
  ranged: { name: '원거리', line: '어느 줄에서든 공격 · 적 어느 줄이든 공격' },
  infiltrate: { name: '침투', line: '어느 줄에서든 공격 · 적 앞줄·뒷줄을 자유롭게 공격' },
};

export type StatRange = [number, number];

export interface ClassGuide {
  cls: ClassDef;
  reachName: string;
  reachText: string;
  damageTypeText: string;
  stats: {
    hp: StatRange;
    atk: StatRange;
    def: StatRange;
    mdef: StatRange;
    spd: StatRange;
    move: StatRange;
    crit: StatRange;
    eva: StatRange;
  } | null;
  skills: { name: string; line: string; description: string }[];
  tactics: string[];
  members: string[];
}

export function skillLine(s: SkillDef): string {
  const parts: string[] = [];
  if (s.kind === 'heal') {
    parts.push('아군 회복', `회복량 공격력×${s.power}`, '마법 방어 영향 없음');
  } else {
    parts.push(REACH_TEXT[s.reach].name, s.damageType === 'magic' ? '마법 피해(마법 방어로 막음)' : '물리 피해(방어로 막음)', `위력 ×${s.power}`);
  }
  return parts.join(' · ');
}

export function classGuide(idx: DataIndex, classId: string): ClassGuide {
  const data = idx.data;
  const cls = idx.cls(classId);
  const mine = data.mercenaries.filter((x) => x.classId === classId);
  const range = (get: (s: (typeof mine)[number]['stats']) => number): StatRange => {
    const v = mine.map((x) => get(x.stats));
    return [Math.min(...v), Math.max(...v)];
  };
  const basic = idx.skill(cls.basicSkill);
  return {
    cls,
    reachName: REACH_TEXT[cls.reach].name,
    reachText: REACH_TEXT[cls.reach].line,
    damageTypeText: basic.kind === 'damage' ? (basic.damageType === 'magic' ? '마법' : '물리') : '-',
    stats: mine.length
      ? {
          hp: range((s) => s.maxHp),
          atk: range((s) => s.atk),
          def: range((s) => s.def),
          mdef: range((s) => s.mdef),
          spd: range((s) => s.spd),
          move: range((s) => s.move),
          crit: range((s) => s.crit),
          eva: range((s) => s.eva),
        }
      : null,
    skills: cls.skills.map((id) => {
      const s = idx.skill(id);
      return { name: s.name, line: skillLine(s), description: s.description };
    }),
    tactics: cls.tacticPool.map((t) => idx.tactic(t).name),
    members: mine.map((x) => x.name),
  };
}
