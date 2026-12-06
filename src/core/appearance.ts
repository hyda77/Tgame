// 용병 외모(머리 부품) 정하기. 같은 시드 = 같은 얼굴이라 저장하지 않아도 항상 같게 나온다.
import { Rng } from './rng';

/** 문자열(용병 id 등)을 숫자 시드로 섞는다 */
export function hashSeed(s: string, salt = 0): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** 머리 부품 번호(0 ~ count-1)를 시드로 고른다 */
export function pickHead(seed: number, count: number): number {
  if (count <= 0) return 0;
  const r = new Rng(seed);
  r.next();
  return Math.floor(r.next() * count);
}

/** 용병 id와 세계 시드로 머리 번호를 정한다 */
export function headFor(mercId: string, worldSeed: number, count: number): number {
  return pickHead(hashSeed(mercId, worldSeed), count);
}
