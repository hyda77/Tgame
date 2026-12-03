// 자리 규칙 (13-enemies.md 체형): 중형 한 칸 1마리, 소형 한 칸 2마리까지(소형끼리만),
// 대형은 앞줄(0)에 서며 같은 열의 뒷줄 칸까지 차지한다. (규칙 코드, Phaser 없음)
import type { BodyType } from './types';

export interface CellMember {
  merc: string;
  row: number;
  col: number;
}

/** 자리 규칙 위반 목록. bodyOf는 용병 id → 체형 (마물이 아니면 'medium'). */
export function cellErrors(label: string, members: CellMember[], bodyOf: (id: string) => BodyType, rows: number, cols: number): string[] {
  const errors: string[] = [];
  const cells = new Map<string, BodyType[]>();
  const push = (r: number, c: number, b: BodyType) => cells.set(`${r},${c}`, [...(cells.get(`${r},${c}`) ?? []), b]);
  for (const m of members) {
    const body = bodyOf(m.merc);
    if (m.row < 0 || m.row >= rows || m.col < 0 || m.col >= cols) {
      errors.push(`${label}: ${m.merc} 자리 범위 밖`);
      continue;
    }
    if (body === 'large') {
      if (m.row !== 0) errors.push(`${label}: 대형(${m.merc})은 앞줄에 서야 합니다`);
      for (let r = 0; r < rows; r++) push(r, m.col, body);
    } else {
      push(m.row, m.col, body);
    }
  }
  for (const [key, bodies] of cells) {
    if (bodies.length === 1) continue;
    if (bodies.length === 2 && bodies.every((b) => b === 'small')) continue;
    errors.push(`${label}: 자리 ${key} 중복`);
  }
  return errors;
}
