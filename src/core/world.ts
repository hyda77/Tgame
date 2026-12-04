// 시작 시 랜덤 세계 설정 (08-world.md). 화면을 모른다. 같은 시드 = 같은 세계.
// 상성 고리는 이름이 아니라 성향(방진 → 돌격 → 포격 → 방진)에 붙어 있어, 이름·배정이 바뀌어도 그대로다.
import { Rng } from './rng';
import type { Stance, WorldKingdom, WorldPerson, WorldPools, WorldSetup } from './types';

export const STANCES: Stance[] = ['phalanx', 'charge', 'barrage'];
export const STANCE_NAME: Record<Stance, string> = { phalanx: '방진', charge: '돌격', barrage: '포격' };
/** 이기는 쪽 → 지는 쪽 */
export const STANCE_BEATS: Record<Stance, Stance> = { phalanx: 'charge', charge: 'barrage', barrage: 'phalanx' };

/** 풀에서 겹치지 않게 n개를 뽑는다 */
function pick<T>(rng: Rng, pool: readonly T[], n: number): T[] {
  const left = [...pool];
  const out: T[] = [];
  for (let i = 0; i < n && left.length > 0; i++) out.push(left.splice(Math.floor(rng.next() * left.length), 1)[0]);
  return out;
}

/** 세계를 뽑는다: 왕국 3개(이름·성향), 왕국마다 군주·장군(이름+칭호)과 수도 */
export function rollWorld(pools: WorldPools, seed: number): WorldSetup {
  const rng = new Rng(seed);
  const names = pick(rng, pools.kingdoms, 3);
  const stances = pick(rng, STANCES, 3);
  const places = pick(rng, pools.places, 3);
  const used = new Set<string>();
  const person = (stance: Stance): WorldPerson => {
    const female = rng.next() < 0.5;
    const pool = (female ? pools.femaleNames : pools.maleNames).filter((n) => !used.has(n));
    const name = pick(rng, pool, 1)[0];
    used.add(name);
    return { title: pick(rng, pools.titles[stance], 1)[0], name, female };
  };
  const kingdoms: WorldKingdom[] = names.map((name, i) => ({
    name,
    stance: stances[i],
    capital: places[i],
    lord: person(stances[i]),
    general: person(stances[i]),
  }));
  return { kingdoms };
}

export const lordLabel = (p: WorldPerson): string => `${p.title}왕 ${p.name}`;
export const generalLabel = (p: WorldPerson): string => `${p.title} 장군 ${p.name}`;

/** 저장에서 읽은 세계가 쓸 수 있는 모양인지 */
export function isWorldSetup(x: unknown): x is WorldSetup {
  const w = x as WorldSetup | null;
  const person = (p: WorldPerson | undefined) => typeof p?.name === 'string' && typeof p?.title === 'string';
  return (
    Array.isArray(w?.kingdoms) &&
    w!.kingdoms.length === 3 &&
    w!.kingdoms.every((k) => typeof k.name === 'string' && STANCES.includes(k.stance) && typeof k.capital === 'string' && person(k.lord) && person(k.general)) &&
    new Set(w!.kingdoms.map((k) => k.stance)).size === 3
  );
}
