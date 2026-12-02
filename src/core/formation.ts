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
      mdef: def.stats.mdef,
      spd: def.stats.spd,
      move: def.stats.move,
      crit: def.stats.crit,
      eva: def.stats.eva,
      row: fm.row,
      col: fm.col,
      tactics: [...(fm.tactics ?? def.tactics)].slice(0, idx.data.rules.squad.tacticSlots),
      status: 'ok',
    };
  });
  return { id, name, side, pos: { ...pos }, members, moved: false, acted: false, orderEffects: {}, orderId: null };
}

// ───────── 편성 편집 (화면은 이 함수들만 호출한다) ─────────

export interface SlotRef {
  squad: number;
  row: number;
  col: number;
}

/** 용병이 지금 어느 자리에 있는지 */
export function findMerc(setups: SquadSetup[], mercId: string): SlotRef | null {
  for (let s = 0; s < setups.length; s++) {
    const m = setups[s].members.find((x) => x.merc === mercId);
    if (m) return { squad: s, row: m.row, col: m.col };
  }
  return null;
}

export function memberAt(setups: SquadSetup[], at: SlotRef) {
  return setups[at.squad]?.members.find((m) => m.row === at.row && m.col === at.col) ?? null;
}

/**
 * 용병을 한 자리에 배치한다 (새 편성을 돌려주고 원본은 바꾸지 않는다).
 * 이미 다른 자리에 있던 용병이면 옮기고, 목표 자리에 다른 용병이 있으면 서로 자리를 바꾼다.
 * 목표 자리에 있던 용병이 편성 밖에서 온 용병과 바뀌면 후보 명단으로 돌아간다.
 */
export function placeMerc(setups: SquadSetup[], mercId: string, to: SlotRef): SquadSetup[] {
  const next: SquadSetup[] = structuredClone(setups);
  const from = findMerc(next, mercId);
  const carried = from ? memberAt(next, from)! : { merc: mercId, row: 0, col: 0 };
  const occupant = memberAt(next, to);
  if (from) next[from.squad].members = next[from.squad].members.filter((m) => m !== carried);
  if (occupant) {
    next[to.squad].members = next[to.squad].members.filter((m) => m !== occupant);
    if (from) {
      next[from.squad].members.push({ ...occupant, row: from.row, col: from.col });
    }
  }
  next[to.squad].members.push({ ...carried, row: to.row, col: to.col });
  return next;
}

export function removeAt(setups: SquadSetup[], at: SlotRef): SquadSetup[] {
  const next: SquadSetup[] = structuredClone(setups);
  next[at.squad].members = next[at.squad].members.filter((m) => !(m.row === at.row && m.col === at.col));
  return next;
}

/** 전술 칸 하나를 이 클래스의 전술 목록에서 다음 것으로 바꾼다. 둘째 칸은 '없음'도 고를 수 있다. */
export function cycleTactic(idx: DataIndex, setups: SquadSetup[], at: SlotRef, slot: number): SquadSetup[] {
  const next: SquadSetup[] = structuredClone(setups);
  const m = memberAt(next, at);
  if (!m) return next;
  const def = idx.merc(m.merc);
  const pool = idx.cls(def.classId).tacticPool;
  const cur = [...(m.tactics ?? def.tactics)];
  const options: (string | null)[] = slot === 0 ? [...pool] : [null, ...pool];
  const now = cur[slot] ?? null;
  const at0 = options.indexOf(now);
  const pick = options[(at0 + 1) % options.length];
  while (cur.length <= slot) cur.push('');
  cur[slot] = pick ?? '';
  m.tactics = cur.filter((t) => t !== '');
  return next;
}
