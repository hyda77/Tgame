import { describe, expect, it } from 'vitest';
import { gameData } from '../src/data';
import { Battle } from '../src/core/battle';
import { battleXpAwards } from '../src/core/rewards';
import { battleReward } from '../src/core/money';

const mk = () => new Battle(gameData, 'escort1', gameData.presets.defaultFormation, 1);

describe('호위 전투 (escort1)', () => {
  it('상단 부대가 아군 편에 서지만 지휘 부대 목록과 경험치 대상에는 들어가지 않는다', () => {
    const b = mk();
    const van = b.caravan()!;
    expect(van.side).toBe('player');
    expect(b.squadsOf('player').some((s) => s.id === van.id)).toBe(false);
    const xp = battleXpAwards(gameData, b.state);
    expect(xp.some((a) => a.defId === 'c_guard' || a.defId === 'c_merchant')).toBe(false);
  });
  it('상단은 공격하지 못한다', () => {
    const b = mk();
    const van = b.caravan()!;
    van.pos = { x: 1, y: 2 }; // 매복 산적 바로 옆
    expect(b.attackableTargets(van)).toEqual([]);
  });
  it('상단이 출구 칸에 닿으면 승리 (적이 남아 있어도)', () => {
    const b = mk();
    const van = b.caravan()!;
    van.pos = { x: 3, y: 1 };
    expect(b.moveSquad(van.id, { x: 3, y: 0 }).ok).toBe(true);
    expect(b.state.result).toBe('victory');
  });
  it('상단이 쓰러지면 즉시 패배', () => {
    const b = mk();
    const van = b.caravan()!;
    for (const m of van.members) m.status = 'wounded';
    van.pos = { x: 3, y: 7 };
    // 이동으로 판정이 도는 경로: 다른 부대가 한 칸 움직여도 패배가 확인된다
    const mine = b.squadsOf('player')[0];
    const to = [...b.legalMoves(mine).keys()][0].split(',').map(Number);
    b.moveSquad(mine.id, { x: to[0], y: to[1] });
    expect(b.state.result).toBe('defeat');
  });
  it('적을 다 잡아도 상단이 출구에 닿기 전에는 승리가 아니다', () => {
    const b = mk();
    for (const s of b.squadsOf('enemy')) for (const m of s.members) m.status = 'wounded';
    const mine = b.squadsOf('player')[0];
    const to = [...b.legalMoves(mine).keys()][0].split(',').map(Number);
    b.moveSquad(mine.id, { x: to[0], y: to[1] });
    expect(b.state.result).toBe('ongoing');
  });
  it('보수는 번호 1 기준이고 호위 배율이 붙는다', () => {
    expect(battleReward(gameData, 'escort1', true, false, 1.2)).toBe(120);
  });
  it('호위 스테이지는 스테이지 선택 목록용 권장 레벨 시험에서 제외해도 데이터 검증을 통과한다', () => {
    expect(gameData.stages.find((s) => s.id === 'escort1')!.escort!.goal.length).toBeGreaterThan(0);
  });
});
