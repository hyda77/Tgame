// 큰 지도 규칙: 마을 사이 최단 일수, 마을의 계약, 계약 보수 배율, 이동 급여. 화면을 모른다.
import { battlePayroll } from './money';
import type { ContractDef, GameData } from './types';
import { Rng } from './rng';

/** 두 마을 사이 최단 일수 (길이 없으면 null) */
export function travelDays(data: GameData, from: string, to: string): number | null {
  if (from === to) return 0;
  const { towns, roads } = data.worldmap;
  const dist = new Map<string, number>(towns.map((t) => [t.id, Infinity]));
  if (!dist.has(from) || !dist.has(to)) return null;
  dist.set(from, 0);
  const done = new Set<string>();
  for (;;) {
    let cur: string | null = null;
    for (const [id, d] of dist) if (!done.has(id) && d < Infinity && (cur === null || d < dist.get(cur)!)) cur = id;
    if (cur === null) break;
    done.add(cur);
    for (const r of roads) {
      const next = r.a === cur ? r.b : r.b === cur ? r.a : null;
      if (next && dist.get(cur)! + r.days < dist.get(next)!) dist.set(next, dist.get(cur)! + r.days);
    }
  }
  const d = dist.get(to)!;
  return d === Infinity ? null : d;
}

export type ContractStatus = 'open' | 'locked' | 'soon';

/** 계약 상태: 받을 수 있음 / 아직 안 열림 / 스테이지 준비 중 */
export function contractStatus(c: ContractDef, done: ReadonlySet<string>): ContractStatus {
  if (c.unlock && done.size < c.unlock.done) return 'locked';
  return c.stageId ? 'open' : 'soon';
}

/** 마을에서 보이는 계약 (끝낸 것, 아직 숨겨진 것은 뺀다) */
export function contractsAt(data: GameData, townId: string, done: ReadonlySet<string>): ContractDef[] {
  return data.worldmap.contracts.filter((c) => c.town === townId && !done.has(c.id) && !(c.unlock?.hidden && done.size < c.unlock.done));
}

/** 계약 종류별 보수 배율 */
export function contractMult(data: GameData, contract: ContractDef): number {
  return data.worldmap.types[contract.type].mult;
}

/** 이동 급여: 이번 전투 급여 × 비율 × 일수 (돈 규칙은 money.ts) */
export function travelCost(data: GameData, levels: number[], days: number): number {
  return Math.round(battlePayroll(data, levels) * data.worldmap.dayPayRatio * days);
}

/** 이동 중 습격이 있었는가: 하루마다 확률을 따로 굴린다 (같은 시드면 같은 결과). */
export function ambushRoll(data: GameData, days: number, seed: number): boolean {
  const rng = new Rng(seed);
  for (let i = 0; i < days; i++) if (rng.next() < data.worldmap.ambush.chancePerDay) return true;
  return false;
}
