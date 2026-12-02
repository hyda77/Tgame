// 부대 편성: 코스트 계산, 편성 검사, 전투용 부대 만들기
import type { DataIndex } from './dataIndex';
import type { MercState, Pos, Side, SquadSetup, SquadState } from './types';

/** 주인공의 지휘력 (편성에 주인공이 없으면 0) */
export function heroCommand(idx: DataIndex, setups: SquadSetup[]): number {
  for (const s of setups) {
    for (const m of s.members) {
      const def = idx.merc(m.merc);
      if (def.isHero) return def.command ?? 0;
    }
  }
  return 0;
}

/** 부대 코스트 상한 = 기본 + 주인공 지휘력 × 배율 */
export function costCap(idx: DataIndex, setups: SquadSetup[]): number {
  const r = idx.data.rules.squad;
  return r.costCapBase + heroCommand(idx, setups) * r.costCapPerCommand;
}

export function squadCost(idx: DataIndex, setup: SquadSetup): number {
  return setup.members.reduce((sum, m) => sum + idx.grade(idx.merc(m.merc).grade).cost, 0);
}

/** 편성이 규칙에 맞는지 검사한다. 문제 목록(빈 배열이면 통과). */
export function validateFormation(idx: DataIndex, setups: SquadSetup[]): string[] {
  const errors: string[] = [];
  const r = idx.data.rules.squad;
  if (setups.length !== r.maxSquads) errors.push(`부대는 ${r.maxSquads}개여야 합니다`);
  const cap = costCap(idx, setups);
  const used = new Set<string>();
  let heroCount = 0;
  setups.forEach((s, i) => {
    const label = `${i + 1}부대`;
    if (s.members.length === 0) errors.push(`${label}: 용병이 없습니다`);
    if (s.members.length > r.maxMembers) errors.push(`${label}: 최대 ${r.maxMembers}명`);
    const cost = squadCost(idx, s);
    if (cost > cap) errors.push(`${label}: 코스트 ${cost}/${cap} 초과`);
    const seen = new Set<string>();
    for (const m of s.members) {
      if (used.has(m.merc)) errors.push(`${label}: ${idx.merc(m.merc).name} 중복 편성`);
      used.add(m.merc);
      if (idx.merc(m.merc).isHero) heroCount++;
      const k = `${m.row},${m.col}`;
      if (m.row < 0 || m.row >= r.rows || m.col < 0 || m.col >= r.cols) errors.push(`${label}: 자리 범위 밖`);
      if (seen.has(k)) errors.push(`${label}: 한 자리에 둘`);
      seen.add(k);
    }
  });
  if (heroCount !== 1) errors.push('주인공은 정확히 1명 편성해야 합니다');
  return errors;
}

/** 편성 정보로 전투용 부대(능력치 복사본)를 만든다. */
export function buildSquad(
  idx: DataIndex,
  side: Side,
  id: string,
  name: string,
  pos: Pos,
  setup: SquadSetup,
): SquadState {
  const members: MercState[] = setup.members.map((fm, i) => {
    const def = idx.merc(fm.merc);
    const cls = idx.cls(def.classId);
    return {
      uid: `${id}:${def.id}:${i}`,
      defId: def.id,
      name: def.name,
      classId: def.classId,
      art: cls.art,
      side,
      grade: def.grade,
      isHero: def.isHero === true,
      maxHp: def.stats.maxHp,
      hp: def.stats.maxHp,
      atk: def.stats.atk,
      def: def.stats.def,
      spd: def.stats.spd,
      row: fm.row,
      col: fm.col,
      tactics: [...(fm.tactics ?? def.tactics)].slice(0, idx.data.rules.squad.tacticSlots),
      cooldowns: {},
      status: 'ok',
    };
  });
  return { id, name, side, pos: { ...pos }, members, moved: false, acted: false, orderEffects: {} };
}
