import { describe, expect, it } from 'vitest';
import { headFor, pickHead } from '../src/core/appearance';

describe('용병 외모', () => {
  it('같은 용병은 같은 시드에서 항상 같은 머리다', () => {
    expect(headFor('leon', 7, 4)).toBe(headFor('leon', 7, 4));
  });
  it('범위 안의 번호를 고른다', () => {
    for (let i = 0; i < 200; i++) {
      const h = pickHead(i * 977, 4);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(4);
    }
  });
  it('여러 용병에게 머리가 골고루 나뉜다', () => {
    const ids = ['leon', 'borg', 'tam', 'rusk', 'hale', 'lance', 'kei', 'fin', 'mira', 'pip', 'elda', 'nox', 'sera', 'oli', 'vega', 'gar'];
    const used = new Set(ids.map((id) => headFor(id, 1, 4)));
    expect(used.size).toBeGreaterThanOrEqual(3);
  });
});
