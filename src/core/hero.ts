// 주인공 시작 설문 (08-world.md). 화면을 모른다. 선택지는 hero.json, 결과는 저장된다.
import type { HeroPools, HeroSetup } from './types';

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
