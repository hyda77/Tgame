// 돈 규칙 (04-core-loop.md). 화면을 모른다. 수치는 rules.json의 money (전부 임시).
import type { GameData } from './types';

export interface MoneyRules {
  start: number;
  stageReward: number;
  defeatRatio: number;
  payPerLevel: number;
  hardMult: number;
}

const DEFAULT: MoneyRules = { start: 0, stageReward: 0, defeatRatio: 0, payPerLevel: 0, hardMult: 1 };
export const moneyRules = (data: GameData): MoneyRules => ({ ...DEFAULT, ...(data.rules.money ?? {}) });

/** 스테이지 번호 (1부터). 모르면 1. */
export function stageNumber(data: GameData, stageId: string): number {
  const i = data.stages.findIndex((s) => s.id === stageId);
  return i < 0 ? 1 : data.stages[i].rewardNo ?? i + 1;
}

/** 전투 보수: 승리하면 스테이지 보수, 패배하면 일부. 어려운 판은 배율이 붙는다. */
export function battleReward(data: GameData, stageId: string, victory: boolean, hard: boolean, mult = 1): number {
  const r = moneyRules(data);
  const base = r.stageReward * stageNumber(data, stageId);
  return Math.round(base * (victory ? 1 : r.defeatRatio) * (hard ? r.hardMult : 1) * mult);
}

/** 급여: 이번 전투에 나온 용병 1명당 레벨 × 레벨당 급여 */
export function battlePayroll(data: GameData, levels: number[]): number {
  return levels.reduce((n, l) => n + l, 0) * moneyRules(data).payPerLevel;
}

/** 보수를 받고 급여를 낸다. 돈은 0 밑으로 내려가지 않는다(모자라면 낼 수 있는 만큼만). */
export function settleMoney(money: number, reward: number, payroll: number): { money: number; paid: number; short: number } {
  const have = money + reward;
  const paid = Math.min(have, payroll);
  return { money: have - paid, paid, short: payroll - paid };
}
