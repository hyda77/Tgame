// 전투 전 적 정보: 스테이지의 적 부대와 마물의 특성·행동 패턴을 문장으로 만든다. (규칙 코드, Phaser 없음)
// 13-enemies.md "전투 전 적 정보에 공개" 항목.
import type { DataIndex } from './dataIndex';
import type { BodyType, Instinct } from './types';

// TODO(기획 미정): 팩션 이름·체형 이름은 임시. 세계관(08) 확정 시 데이터로 옮긴다.
export const FACTION_NAME: Record<string, string> = {
  orc_goblin: '오크·고블린 연합',
  undead: '어둠 동맹(언데드)',
  wild: '야생 마물',
  dragonkin: '용족',
  empire_remnant: '제국 잔재',
  cult: '교단',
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

export function stageBrief(idx: DataIndex, stageId: string): StageBrief {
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
        const def = idx.merc(m.merc);
        const mon = idx.monster(m.merc);
        if (!mon) return { name: def.name, kind: idx.cls(def.classId).name, level: sq.level ?? 1, traits: [], description: '' };
        const traits = [`${BODY_NAME[mon.body]} · ${FACTION_NAME[mon.faction] ?? mon.faction}`];
        if (mon.leader) traits.push('우두머리: 쓰러지면 부대의 같은 마물이 약해진다');
        if (mon.swarm) traits.push(`군집: 같은 종족 1마리당 공격·방어 +${Math.round(mon.swarm.perAlly * 100)}% (최대 +${Math.round(mon.swarm.max * 100)}%)`);
        for (const i of mon.instincts ?? []) traits.push(instinctText(i));
        return { name: mon.name, kind: '마물', level: sq.level ?? 1, traits, description: mon.description };
      }),
    })),
  };
}
