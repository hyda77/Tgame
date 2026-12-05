// 랜덤 영웅을 게임 데이터에 반영한다 (원본은 바꾸지 않는다). 화면을 모른다.
// stages.json에는 자리표시 영웅(hero_faction, hero_boss)이 들어 있고, 세계 설정이 있으면 그 자리에 만든 영웅이 선다.
import type { GameData, MercenaryDef, MonsterDef, Stats, WorldSetup } from './types';

export const HERO_FACTION_ID = 'hero_faction';
export const HERO_BOSS_ID = 'hero_boss';

const mul = (base: Stats, m: Partial<Stats> | undefined): Stats => {
  const out = { ...base };
  for (const [k, v] of Object.entries(m ?? {})) out[k as keyof Stats] = Math.max(1, Math.round(base[k as keyof Stats] * (v ?? 1)));
  return out;
};

export function withWorldHeroes(data: GameData, world: WorldSetup | null): GameData {
  if (!world?.heroes?.length) return data;
  const mult = data.world.heroPool?.classMult ?? {};
  let enemies = data.enemies;
  let monsters = data.monsters;
  for (const h of world.heroes) {
    const id = h.kind === 'faction' ? HERO_FACTION_ID : HERO_BOSS_ID;
    const holder = enemies.find((e) => e.id === id);
    if (!holder) continue;
    const name = `${h.title} ${h.name}`;
    if (h.kind === 'monster' && h.monsterId) {
      // 마물 영웅: 그 마물을 본뜨고 이름과 특성만 바꾼다 (자리표시 영웅 자리에 마물 영웅이 선다)
      const mon = data.monsters.find((m) => m.id === h.monsterId);
      if (!mon) continue;
      const copy: MonsterDef = { ...mon, id, name, passives: [...(mon.passives ?? []), h.trait], boss: true };
      monsters = [...monsters.filter((m) => m.id !== id), copy];
      enemies = enemies.filter((e) => e.id !== id);
      continue;
    }
    const classId = h.classId && data.classes.some((c) => c.id === h.classId) ? h.classId : holder.classId;
    const def: MercenaryDef = {
      ...holder,
      name,
      classId,
      stats: mul(holder.stats, mult[classId]),
      passives: [...(holder.passives ?? []), h.trait],
      ...(h.kind === 'faction' ? { commander: true } : { boss: true }),
    };
    enemies = enemies.map((e) => (e.id === id ? def : e));
  }
  return { ...data, enemies, monsters };
}
