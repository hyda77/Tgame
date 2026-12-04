// 주인공 시작 설문 (08-world.md). 화면을 모른다. 선택지는 hero.json, 결과는 저장된다.
import type { GameData, HeroEffects, HeroPools, HeroSetup, Stats } from './types';

/** 이름을 다듬는다: 앞뒤 공백 제거, 길이 제한, 비면 기본 이름 */
export function cleanHeroName(pools: HeroPools, raw: string, female: boolean): string {
  const name = raw.replace(/\s+/g, ' ').trim().slice(0, pools.maxNameLength);
  return name || (female ? pools.defaultNames.female : pools.defaultNames.male);
}

/** 저장에서 읽은 주인공이 쓸 수 있는 모양인지 (선택지 id가 지금 데이터에 있어야 한다) */
export function isHeroSetup(x: unknown, pools: HeroPools): x is HeroSetup {
  const h = x as HeroSetup | null;
  return (
    typeof h?.name === 'string' &&
    h.name.length > 0 &&
    typeof h.female === 'boolean' &&
    pools.origins.some((o) => o.id === h.origin) &&
    pools.reasons.some((o) => o.id === h.reason) &&
    pools.styles.some((o) => o.id === h.style)
  );
}

/**
 * 시작 설문의 선택을 게임 데이터에 반영한 새 데이터를 만든다 (원본은 바꾸지 않는다).
 * 지금 연결되는 효과: 주인공 이름, 주인공 능력치, 지휘력, 시작 병사 추가.
 * 돈·급여·호감도·장비 효과는 해당 시스템이 생길 때 연결한다 (TODO 기획 미정).
 */
export function withHero(data: GameData, hero: HeroSetup | null): GameData {
  if (!hero) return data;
  const picked = [
    data.hero.origins.find((c) => c.id === hero.origin),
    data.hero.reasons.find((c) => c.id === hero.reason),
    data.hero.styles.find((c) => c.id === hero.style),
  ];
  const fx = picked.map((c) => c?.effects).filter((e): e is HeroEffects => !!e);
  const mercs = data.mercenaries.map((m) => {
    if (!m.isHero) return m;
    const stats = { ...m.stats };
    for (const e of fx) for (const [k, v] of Object.entries(e.stats ?? {})) stats[k as keyof Stats] = Math.round(stats[k as keyof Stats] * (1 + (v ?? 0)));
    const command = (m.command ?? 0) + fx.reduce((a, e) => a + (e.command ?? 0), 0);
    return { ...m, name: hero.name, stats, command };
  });
  for (const e of fx) {
    const x = e.extraMerc;
    const base = x && mercs.find((m) => m.id === x.template);
    if (x && base && !mercs.some((m) => m.id === x.id)) mercs.push({ ...base, id: x.id, name: x.name });
  }
  return { ...data, mercenaries: mercs };
}
