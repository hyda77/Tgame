// 도감용 계산: 클래스·스킬·상성을 데이터에서 설명 문장으로 바꾼다. (규칙 코드)
// 수치는 데이터에서 읽으므로 수치를 바꿔도 설명이 어긋나지 않는다.
import type { DataIndex } from './dataIndex';
import type { ClassDef, SkillDef } from './types';

export interface MatchupEntry {
  family: string;
  familyName: string;
  mult: number;
}

export interface ClassGuide {
  cls: ClassDef;
  reachText: string;
  familyName: string;
  /** 이 클래스가 공격할 때 유리/불리한 계열 */
  attackGood: MatchupEntry[];
  attackBad: MatchupEntry[];
  /** 이 클래스가 공격받을 때 (상대가 유리/불리) */
  defendBad: MatchupEntry[];
  defendGood: MatchupEntry[];
  stats: { hp: [number, number]; atk: [number, number]; def: [number, number]; spd: [number, number] } | null;
  skills: { name: string; line: string; description: string }[];
  tactics: string[];
  members: string[];
}

export function skillLine(s: SkillDef): string {
  const parts: string[] = [];
  if (s.kind === 'heal') parts.push('아군 회복', `회복량 공격력×${s.power}`);
  else parts.push(s.reach === 'melee' ? '근접(적 앞줄만)' : '원거리(어느 줄이든)', `위력 ×${s.power}`);
  if (s.defPierce) parts.push(`방어 ${Math.round(s.defPierce * 100)}% 무시`);
  parts.push(s.cooldown > 0 ? `쿨다운 ${s.cooldown}라운드` : '쿨다운 없음');
  return parts.join(' · ');
}

export function classGuide(idx: DataIndex, classId: string): ClassGuide {
  const data = idx.data;
  const cls = idx.cls(classId);
  const m = data.rules.matchup;
  const name = (f: string) => m.names[f] ?? f;
  const entries = (from: string, to: string): MatchupEntry => ({
    family: to,
    familyName: name(to),
    mult: m.enabled ? (m.table[from]?.[to] ?? 1) : 1,
  });
  const families = Object.keys(m.names);
  const atk = families.map((f) => entries(cls.family, f));
  const def = families.map((f) => {
    const e = entries(f, cls.family);
    return { ...e, family: f, familyName: name(f) };
  });
  const mine = data.mercenaries.filter((x) => x.classId === classId);
  const range = (get: (s: (typeof mine)[number]['stats']) => number): [number, number] => {
    const v = mine.map((x) => get(x.stats));
    return [Math.min(...v), Math.max(...v)];
  };
  return {
    cls,
    reachText: cls.reach === 'melee' ? '근접 (적 앞줄만 공격, 앞줄이 비면 뒷줄도)' : '원거리 (적 어느 줄이든 공격)',
    familyName: name(cls.family),
    attackGood: atk.filter((e) => e.mult > 1),
    attackBad: atk.filter((e) => e.mult < 1),
    defendBad: def.filter((e) => e.mult > 1),
    defendGood: def.filter((e) => e.mult < 1),
    stats: mine.length
      ? { hp: range((s) => s.maxHp), atk: range((s) => s.atk), def: range((s) => s.def), spd: range((s) => s.spd) }
      : null,
    skills: cls.skills.map((id) => {
      const s = idx.skill(id);
      return { name: s.name, line: skillLine(s), description: s.description };
    }),
    tactics: cls.tacticPool.map((t) => idx.tactic(t).name),
    members: mine.map((x) => x.name),
  };
}
