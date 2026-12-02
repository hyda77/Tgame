import { describe, expect, it } from 'vitest';
import { gameData } from '../src/data';
import { validateGameData } from '../src/core/dataIndex';

describe('게임 데이터', () => {
  it('서로 가리키는 id가 모두 존재한다', () => {
    expect(validateGameData(gameData)).toEqual([]);
  });
});
