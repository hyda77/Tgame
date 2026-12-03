// 소환·분열 (13-enemies.md 행동 패턴): 교전 중 개체가 늘어난다. (규칙 코드, Phaser 없음)
// 소환체·분신은 승패에 세지 않고 교전이 끝나면 사라진다. 부대 최대 인원과 자리 규칙(cells.ts)을 지킨다.
import { cellErrors } from './cells';
import type { DataIndex } from './dataIndex';
import { buildSquad } from './formation';
import type { MercState, SquadState } from './types';

/** 규칙에 맞는 빈 자리를 찾는다 (선호 칸이 있으면 그 칸부터). 없으면 null */
export function freeCell(idx: DataIndex, squad: SquadState, merc: string, prefer?: { row: number; col: number }): { row: number; col: number } | null {
  const r = idx.data.rules.squad;
  if (squad.members.length >= r.maxMembers) return null;
  const bodyOf = (id: string) => idx.monster(id)?.body ?? 'medium';
  const cells: { row: number; col: number }[] = [];
  if (prefer) cells.push(prefer);
  for (let row = 0; row < r.rows; row++) for (let col = 0; col < r.cols; col++) cells.push({ row, col });
  for (const c of cells) {
    // 살아 있는 개체만 자리를 차지한다
    const others = squad.members.filter((m) => m.status === 'ok').map((m) => ({ merc: m.defId, row: m.row, col: m.col }));
    if (cellErrors('', [...others, { merc, ...c }], bodyOf, r.rows, r.cols).length === 0) return c;
  }
  return null;
}

/** 새 개체를 만들어 부대에 넣는다. 자리가 없으면 null. stats는 base의 maxHp·atk를 ratio배 한 것. */
export function spawnUnit(
  idx: DataIndex,
  squad: SquadState,
  parent: MercState,
  merc: string,
  ratio: number,
  serial: number,
  hp?: number,
): MercState | null {
  const cell = freeCell(idx, squad, merc, merc === parent.defId ? { row: parent.row, col: parent.col } : undefined);
  if (!cell) return null;
  const tmp = buildSquad(idx, squad.side, squad.id, squad.name, squad.pos, { members: [{ merc, ...cell }] }, { level: parent.level });
  const u = tmp.members[0];
  u.uid = `${parent.uid}#${serial}`;
  u.summoned = true;
  u.maxHp = Math.max(1, Math.round(u.maxHp * ratio));
  u.atk = Math.max(1, Math.round(u.atk * ratio));
  u.hp = hp ?? u.maxHp;
  squad.members.push(u);
  return u;
}
