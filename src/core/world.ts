// 시작 시 랜덤 세계 설정 (08-world.md). 화면을 모른다. 같은 시드 = 같은 세계.
// 상성 고리는 이름이 아니라 성향(방진 → 돌격 → 포격 → 방진)에 붙어 있어, 이름·배정이 바뀌어도 그대로다.
import { Rng } from './rng';
import type { GameData, Stance, WorldHero, WorldKingdom, WorldPerson, WorldPools, WorldSetup } from './types';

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
  const heroes = rollHeroes(pools, seed, used);
  return heroes ? { kingdoms, heroes } : { kingdoms };
}

/** 랜덤 영웅 2명: 팩션 영웅(왕국 하나에 속한 직업 영웅)과, 마물 영웅 또는 재야 낭인 영웅. 왕국 뽑기와 따로 난수를 쓴다. */
export function rollHeroes(pools: WorldPools, seed: number, usedNames: Set<string>): WorldHero[] | null {
  const hp = pools.heroPool;
  if (!hp) return null;
  const rng = new Rng(seed * 7 + 13);
  const name = (female: boolean): string => {
    const pool = (female ? pools.femaleNames : pools.maleNames).filter((n) => !usedNames.has(n));
    const n = pick(rng, pool, 1)[0];
    usedNames.add(n);
    return n;
  };
  const fFemale = rng.next() < 0.5;
  const kingdom = Math.floor(rng.next() * 3);
  const faction: WorldHero = {
    kind: 'faction',
    name: name(fFemale),
    title: pick(rng, pools.titles[STANCES[Math.floor(rng.next() * 3)]], 1)[0],
    female: fFemale,
    classId: pick(rng, hp.classes, 1)[0],
    kingdom,
    trait: pick(rng, hp.traits, 1)[0],
  };
  const second: WorldHero = (() => {
    const female = rng.next() < 0.5;
    if (rng.next() < 0.5)
      return { kind: 'monster', name: name(female), title: pick(rng, hp.monsterTitles, 1)[0], female, monsterId: pick(rng, hp.monsters, 1)[0], trait: pick(rng, hp.traits, 1)[0] };
    return { kind: 'ronin', name: name(female), title: `${pick(rng, hp.ronin, 1)[0]} ${pick(rng, hp.roninTitles, 1)[0]}`, female, classId: pick(rng, hp.classes, 1)[0], trait: pick(rng, hp.traits, 1)[0] };
  })();
  return [faction, second];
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
    new Set(w!.kingdoms.map((k) => k.stance)).size === 3 &&
    (w!.heroes === undefined ||
      (Array.isArray(w!.heroes) &&
        w!.heroes.every(
          (h) => ['faction', 'monster', 'ronin'].includes(h.kind) && typeof h.name === 'string' && typeof h.title === 'string' && typeof h.trait === 'string',
        )))
  );
}

const HERO_KIND: Record<WorldHero['kind'], string> = { faction: '팩션 영웅', monster: '마물 영웅', ronin: '재야 낭인 영웅' };

/** 세계 설정 화면에 보일 영웅 한 줄 (종류, 이름, 소속·직업·특성) */
export function heroLine(data: GameData, world: WorldSetup, h: WorldHero): string {
  const cls = h.classId ? data.classes.find((c) => c.id === h.classId)?.name : undefined;
  const mon = h.monsterId ? data.monsters.find((m) => m.id === h.monsterId)?.name : undefined;
  const trait = data.passives.find((p) => p.id === h.trait);
  const where = h.kind === 'faction' && h.kingdom !== undefined ? `${world.kingdoms[h.kingdom]?.name ?? ''} 소속 · ` : '';
  return `${HERO_KIND[h.kind]}  ${h.title} ${h.name}\n${where}${cls ?? mon ?? ''} · 특성 ${trait?.name ?? ''}(${trait?.description ?? ''})`;
}
