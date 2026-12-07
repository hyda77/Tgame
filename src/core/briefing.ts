// 전투 전 적 정보: 스테이지의 적 부대와 마물의 특성·행동 패턴을 문장으로 만든다. (규칙 코드, Phaser 없음)
// 13-enemies.md "전투 전 적 정보에 공개" 항목.
import type { DataIndex } from './dataIndex';
import type { BodyType, EngagementResult, Instinct, SquadState } from './types';

// TODO(기획 미정): 팩션 이름·체형 이름은 임시. 세계관(08) 확정 시 데이터로 옮긴다.
export const FACTION_NAME: Record<string, string> = {
  orc_goblin: '오크·고블린 연합',
  undead: '어둠 동맹(언데드)',
  wild: '야생 마물',
  dragonkin: '용족',
  empire_remnant: '제국 잔재',
  cult: '교단',
  swamp: '늪지 종족',
  kingdom: '왕국군',
  bandit: '도적단',
};
export const BODY_NAME: Record<BodyType, string> = { small: '소형', medium: '중형', large: '대형', flying: '비행' };
const STAT_NAME: Record<string, string> = { atk: '공격', def: '방어', mdef: '마법 방어', spd: '속도' };
const pct = (m: number): string => `${Math.round(Math.abs(m - 1) * 100)}%`;

let monsterNames: Record<string, string> = {};
const monsterName = (id: string): string => monsterNames[id] ?? id;

export function instinctText(i: Instinct): string {
  const when = 'hpBelow' in i && i.hpBelow !== undefined ? `체력 ${Math.round(i.hpBelow * 100)}% 이하일 때 ` : '';
  switch (i.type) {
    case 'charge':
      return `돌진: 첫 라운드 피해 ${pct(i.mult)} 증가`;
    case 'howl':
      return i.who === 'allies'
        ? `울부짖기: ${when}살아 있는 동안 아군 ${STAT_NAME[i.stat]} ${pct(i.mult)} 증가`
        : `위협: ${when}살아 있는 동안 우리 ${STAT_NAME[i.stat]} ${pct(i.mult)} 감소`;
    case 'regen':
      return `재생: ${when}매 라운드 시작에 최대 체력의 ${Math.round(i.ratio * 100)}% 회복`;
    case 'lifesteal':
      return `흡혈: 준 피해의 ${Math.round(i.ratio * 100)}% 회복`;
    case 'summon':
      return `소환: 교전 시작에 ${monsterName(i.monster)} ${i.max}마리를 불러냄 (소환체는 능력치 ${Math.round(i.ratio * 100)}%, 자리가 있을 때만)`;
    case 'split':
      return `분열: 맞고도 살아남으면 체력을 나눠 둘로 갈라짐 (교전당 ${i.max}번, 자리가 있을 때만)`;
  }
}

export interface BriefMember {
  name: string;
  /** 마물이면 마물 설명, 사람이면 직업 이름 */
  kind: string;
  level: number;
  /** 마물 특성 줄들 (체형·팩션·군집·본능). 사람은 빈 배열 */
  traits: string[];
  description: string;
}
export interface BriefSquad {
  name: string;
  level: number;
  members: BriefMember[];
}
export interface StageBrief {
  id: string;
  name: string;
  recommendedLevel: number | null;
  squads: BriefSquad[];
}

/** 승률을 구간으로 보여준다 (참고용). runs판 중 승률 p → 5% 단위로 어림한 [아래, 위] (%). */
/** 위험도 4단계 (04-core-loop.md, 2026-12-05 임시 수치): 예상 승률 기준 */
export type RiskTier = 'safe' | 'normal' | 'risky' | 'deadly';
export const RISK_NAMES: Record<RiskTier, string> = { safe: '안전', normal: '보통', risky: '위험', deadly: '매우 위험' };
export function riskTier(winRate: number): RiskTier {
  return winRate >= 0.75 ? 'safe' : winRate >= 0.5 ? 'normal' : winRate >= 0.3 ? 'risky' : 'deadly';
}

export function winRateRange(p: number, runs: number): [number, number] {
  const half = Math.max(0.05, 1.64 * Math.sqrt((p * (1 - p)) / Math.max(1, runs)));
  const lo = Math.max(0, Math.floor(((p - half) * 100) / 5) * 5);
  const hi = Math.min(100, Math.ceil(((p + half) * 100) / 5) * 5);
  return [lo, hi];
}

/** 교전에 나온 적 개체(부대원, 소환체·분신)의 종류 id. 한 번 만나면 정보가 공개된다. */
export function metEnemyIds(squads: SquadState[], result: EngagementResult): string[] {
  const out = new Set<string>();
  for (const sq of squads) {
    if (sq.id !== result.attackerSquad && sq.id !== result.defenderSquad) continue;
    if (sq.side === 'enemy') for (const m of sq.members) out.add(m.defId);
  }
  for (const e of result.events) if (e.type === 'spawn' && e.unit.side === 'enemy') out.add(e.unit.defId);
  return [...out];
}

// TODO(기획 미정): 숨김 규칙은 시제품용. 뒷줄 부대원과 마물 본능을, 아직 만난 적 없으면 ???로 가린다.
// 정찰 능력으로 공개 범위를 늘리는 것은 나중에 (설문 2026-12-03).
export function stageBrief(idx: DataIndex, stageId: string, seen: ReadonlySet<string> = new Set()): StageBrief {
  const st = idx.stage(stageId);
  monsterNames = Object.fromEntries(idx.data.monsters.map((m) => [m.id, m.name]));
  return {
    id: st.id,
    name: st.name,
    recommendedLevel: st.recommendedLevel ?? null,
    squads: st.enemySquads.map((sq) => ({
      name: sq.name,
      level: sq.level ?? 1,
      members: sq.members.map((m) => {
        if (m.row !== 0 && !seen.has(m.merc))
          return { name: '???', kind: '???', level: sq.level ?? 1, traits: [], description: '뒷줄에 있어 아직 알 수 없다. 한 번 싸워 보면 알 수 있다.' };
        const def = idx.merc(m.merc);
        const mon = idx.monster(m.merc);
        if (!mon) return { name: def.name, kind: idx.cls(def.classId).name, level: sq.level ?? 1, traits: [], description: '' };
        const traits = [`${BODY_NAME[mon.body]} · ${FACTION_NAME[mon.faction] ?? mon.faction}`];
        const fp = idx.data.factions.find((f) => f.id === mon.faction)?.passive;
        if (fp) traits.push(`팩션 패시브 [${fp.name}]: ${fp.description}`);
        if (mon.leader) traits.push('우두머리: 쓰러지면 부대의 같은 마물이 약해진다');
        if (mon.swarm) traits.push(`군집: 같은 종족 1마리당 공격·방어 +${Math.round(mon.swarm.perAlly * 100)}% (최대 +${Math.round(mon.swarm.max * 100)}%)`);
        if ((mon.instincts ?? []).length > 0) {
          if (seen.has(m.merc)) for (const i of mon.instincts ?? []) traits.push(instinctText(i));
          else traits.push('본능: ??? (싸워 보면 알 수 있다)');
        }
        return { name: mon.name, kind: '마물', level: sq.level ?? 1, traits, description: mon.description };
      }),
    })),
  };
}
