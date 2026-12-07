// 데이터(JSON) 형식과 전투 중 상태의 타입 정의. (규칙 코드: Phaser를 import하지 않는다)

// ───────── 데이터 정의 (JSON으로 들어오는 것) ─────────

/** 용병 등급: 무명 / 숙련 / 정예 / 영웅 / 유니크 (01·05 기획). 코스트는 임시값. */
export interface GradeDef {
  id: string;
  name: string;
  cost: number;
}

/**
 * 사거리 4종 (05-combat.md)
 * - melee 근접: 내 앞줄에서만(내 앞줄이 비면 뒷줄도), 적 앞줄(적 앞줄이 비면 뒷줄)
 * - mid 중거리: 어느 줄에서든, 적 앞줄(적 앞줄이 비면 뒷줄)
 * - ranged 원거리: 어느 줄에서든, 적 어느 줄이든
 * - infiltrate 침투: 어느 줄에서든, 적 앞·뒷줄 자유롭게
 */
export type Reach = 'melee' | 'mid' | 'ranged' | 'infiltrate';

/** 피해 속성: 물리는 방어, 마법은 마법 방어로 막는다. */
export type DamageType = 'physical' | 'magic';

/** 레벨당 성장량 (잠재력 1.0 기준). 이 4가지만 레벨로 자란다 (06-progression.md). */
export interface StatGrowth {
  maxHp: number;
  atk: number;
  def: number;
  mdef: number;
}

export interface ClassDef {
  id: string;
  name: string;
  reach: Reach;
  /** 그림 ID. 실제 그림/색은 assets.json에서 찾는다. */
  art: string;
  /** 레벨당 능력치 성장량 */
  growth: StatGrowth;
  /** 한 줄 역할 설명 (예: 앞줄 방패) */
  role: string;
  /** 능력치 성향 설명 (도감용) */
  tendency: string;
  /** 도감에 보여줄 설명 */
  description: string;
  basicSkill: string;
  skills: string[];
  /** 이 클래스 용병이 고를 수 있는 조건부 전술 목록 (tactics.json의 id) */
  tacticPool: string[];
}

/** 스킬 종류: 피해, 치유, 아군 강화, 적 약화, 자세(조건부 반응) */
export type SkillKind = 'damage' | 'heal' | 'buff' | 'debuff' | 'stance';

/** 스킬이 노리는 대상의 모양 */
export type Targeting =
  | 'single' // 전술이 고른 한 명 (피해) 
  | 'enemy_front' // 적 전열 모두 (없으면 후열)
  | 'enemy_all' // 적 전체
  | 'enemy_random' // 무작위 적 여러 명 (targets명)
  | 'enemy_one' // 적 한 명
  | 'self'
  | 'line' // 자신의 줄 아군
  | 'ally_one'
  | 'ally_all';

/** 스킬·패시브의 부가 효과. type 문자열은 core/jobs.ts의 EFFECT_TYPES에 있는 것만 쓴다. */
export interface EffectDef {
  type: string;
  [key: string]: unknown;
}

export interface SkillDef {
  id: string;
  name: string;
  kind: SkillKind;
  /** 대상의 모양 (없으면 기본: 피해는 single, 치유는 ally_one) */
  targeting?: Targeting;
  /** 한 번의 행동에 공격하는 횟수 (기본 1) */
  hits?: number;
  /** enemy_random일 때 노리는 적 수 */
  targets?: number;
  effects?: EffectDef[];
  /** 전술 스킬(전직 액티브)을 자동으로 쓰는 조건. 전술 칸과 별개로 항상 켜져 있다. */
  useWhen?: ConditionDef;
  /** 전직 스킬이면 얻는 단계 (2 = 성장 2단계) */
  stage?: number;
  /** 능력치(atk) 대비 배율 */
  power: number;
  reach: Reach;
  /** 피해 스킬의 속성 (치유는 없음) */
  damageType?: DamageType;
  description: string;
}

export type ConditionDef =
  | { type: 'always' }
  | { type: 'self_hp_below'; value: number }
  | { type: 'any_ally_hp_below'; value: number }
  | { type: 'round_at_least'; value: number }
  /** 적 부대의 해당 줄에 특정 클래스가 살아 있으면 */
  | { type: 'enemy_has_class'; classId: string; row: 'front' | 'back' | 'any' }
  /** 속도 비교: 내가 살아 있는 모든 적보다 빠르면 / 한 명이라도 나보다 빠른 적이 있으면 */
  | { type: 'speed_vs_enemies'; mode: 'faster_than_all' | 'slower_than_any' }
  /** 내가 서 있는 줄 */
  | { type: 'self_row'; row: 'front' | 'back' }
  /** 우리 부대 중상자 수가 N명 이상이면 */
  | { type: 'ally_wounded_at_least'; value: number }
  /** 적 부대의 살아 있는 인원이 N명 이하이면 */
  | { type: 'enemy_alive_at_most'; value: number };

export type TargetRule =
  | 'lowest_hp_enemy'
  | 'highest_atk_enemy'
  | 'front_row_enemy'
  | 'back_row_enemy'
  | 'any_enemy'
  | 'lowest_hp_ally'
  | 'class_enemy'
  | 'fastest_enemy'
  | 'slowest_enemy'
  | 'lowest_def_enemy'
  | 'lowest_mdef_enemy';

export interface TacticDef {
  id: string;
  name: string;
  when: ConditionDef;
  /** 스킬 id. '@basic'은 그 용병 클래스의 기본 공격을 뜻한다. */
  skill: string;
  target: TargetRule;
  /** target이 class_enemy일 때 노릴 클래스 */
  targetClass?: string;
}

export interface Stats {
  maxHp: number;
  atk: number;
  /** 물리 방어 */
  def: number;
  /** 마법 방어 */
  mdef: number;
  /** 속도: 높을수록 교전에서 먼저 움직인다 */
  spd: number;
  /** 맵 이동력 (부대는 가장 느린 용병 기준) */
  move: number;
  /** 치명타 확률 (%) */
  crit: number;
  /** 회피 확률 (%) */
  eva: number;
}

export interface MercenaryDef {
  id: string;
  name: string;
  classId: string;
  grade: string;
  stats: Stats;
  /** 기본 전술 (최대 rules.squad.tacticSlots개). 순서대로 위에서부터 검사한다. */
  tactics: string[];
  /** 주인공이면 true. 주인공 부대가 무너지면 패배. */
  isHero?: boolean;
  /** 주인공의 지휘력: 부대 코스트 상한을 늘린다. */
  command?: number;
  /** 시작 레벨 (기본 1). 능력치(stats)는 1레벨 기준이다. */
  level?: number;
  /** 성장 잠재력: 클래스 성장량에 곱하는 배율 (기본 1). 용병마다 성장 방향이 조금씩 다르다. */
  potential?: Partial<StatGrowth>;
  /** 소속 팩션 (사람 적용. 마물은 MonsterDef.faction). 팩션 패시브가 붙는다 */
  faction?: string;
  /** 사람 적의 지휘관(보스급). 팩션 패시브 '지휘 체계'가 이 개체가 살아 있는지를 본다 */
  commander?: boolean;
  /** 보스급 적 (레전더리 5단계 해금 대상, TODO(기획 미정): 대상 목록은 임시) */
  boss?: boolean;
  /** 이 적이 처음부터 가진 고유 패시브 id (지휘관 능력 등) */
  passives?: string[];
}

// ───────── 마물 (13-enemies.md) ─────────

/** 체형. small/large의 칸 규칙은 아직 없고(데이터만), flying은 근접 명중 감소가 구현되어 있다. */
export type BodyType = 'medium' | 'small' | 'large' | 'flying';

/** 마물의 본능(행동 패턴). 발동 조건은 체력 비율(hpBelow: 이 비율 이하일 때, 없으면 항상)만 쓴다. */
export type Instinct =
  /** 돌진·강타: 1라운드 피해 배율 */
  | { type: 'charge'; mult: number }
  /** 울부짖기·위협: 살아 있는 동안 아군 강화(allies) 또는 적 약화(enemies) */
  | { type: 'howl'; who: 'allies' | 'enemies'; stat: 'atk' | 'def' | 'mdef' | 'spd'; mult: number; hpBelow?: number }
  /** 재생: 매 라운드 시작에 최대 체력의 ratio만큼 회복 */
  | { type: 'regen'; ratio: number; hpBelow?: number }
  /** 흡혈: 준 피해의 ratio만큼 회복 */
  | { type: 'lifesteal'; ratio: number }
  /** 소환: 교전 1라운드 시작에 다른 마물을 불러낸다 (소환체는 ratio만큼 약하다). 교전당 max번 */
  | { type: 'summon'; monster: string; ratio: number; max: number }
  /** 분열: 맞고도 살아남으면 체력을 반으로 나눈 분신이 나타난다. 교전당 max번 */
  | { type: 'split'; max: number };

export interface MonsterDef extends Omit<MercenaryDef, 'classId' | 'tactics'> {
  /** 종족 id. 같은 종족끼리만 군집 효과가 난다 (예: goblin) */
  species: string;
  /** 팩션 id (예: orc_goblin) */
  faction: string;
  body: BodyType;
  /** 기본 공격 */
  attack: { name: string; reach: Reach; damageType: DamageType; power: number; hits?: number };
  /** 레벨당 능력치 성장 (없으면 기본 성장) */
  growth?: StatGrowth;
  /** 그림 ID (없으면 unit_monster) */
  art?: string;
  /** 군집: 같은 종족 아군 1마리당 공격·방어 +perAlly, 최대 max */
  swarm?: { perAlly: number; max: number };
  /** 우두머리면 true. 부대의 우두머리가 모두 쓰러지면 나머지 마물이 약해진다 */
  leader?: boolean;
  instincts?: Instinct[];
  /** 한 줄 설명 (적 정보 표시용) */
  description: string;
}

/** 팩션 패시브: 같은 팩션 마물이 부대에 minMembers마리 이상이면 그 부대의 해당 팩션 마물에게 적용 */
export interface FactionDef {
  id: string;
  name: string;
  passive: {
    name: string;
    minMembers: number;
    /** 1라운드 피해 배율 */
    firstRoundDamage?: number;
    /** 부대에 우두머리가 살아 있는 동안의 능력치 배율 */
    leaderAliveMult?: { atk?: number; def?: number };
    /** 항상 적용되는 능력치 배율 (약점 등) */
    statMult?: { atk?: number; def?: number; mdef?: number; spd?: number };
    /** 방진: 앞줄(row 0)이 받는 피해 배율 */
    frontTakenMult?: number;
    /** 되살아남: 쓰러질 때 교전당 max번, 최대 체력의 hpRatio로 일어난다 (소환체 제외) */
    revive?: { hpRatio: number; max: number };
    /** 제물: 같은 부대에서 쓰러진 아군 1명당 공격 ×(1+perFallen), 최대 max */
    sacrifice?: { perFallen: number; max: number };
    /** 악마 소환 연결: 팩션 패시브가 켜져 있으면 소환 본능의 횟수가 +extra */
    summonExtra?: number;
    /** 고대 수호: 개체가 처음 맞는 피해 배율 */
    firstHitTakenMult?: number;
    /** 후퇴: 체력이 hpBelow 비율 이하면 회피 +add */
    lowHpEva?: { hpBelow: number; add: number };
    /** 왕국 성향 변형 (TODO(기획 미정): 수치는 임시). phalanx=방어, charge=1라운드 피해, barrage=원거리 피해 */
    stances?: { phalanx?: { defMult: number }; charge?: { firstRoundDamage: number }; barrage?: { rangedDamage: number } };
    description: string;
  };
}

/** 전투 중 용병이 가진 마물 정보 */
export interface MonsterInfo {
  species: string;
  faction: string;
  body: BodyType;
  swarm?: { perAlly: number; max: number };
  leader?: boolean;
  instincts: Instinct[];
}

export interface TerrainDef {
  id: string;
  name: string;
  passable: boolean;
  moveCost: number;
  /** 이 칸에 있는 부대가 받는 피해 배율 (1이면 그대로) */
  damageTakenMult: number;
  art: string;
}

export interface OrderEffects {
  /** 이번 턴 이동력 추가 */
  moveBonus?: number;
  /** 이번 턴 교전에서 주는 피해 배율 */
  damageMult?: number;
  /** 교전 중이어도 제한 없이 이동 */
  ignoreEngagedLimit?: boolean;
  /** 이번 턴 공격 불가 */
  noAttack?: boolean;
  /** 교전에서 부대 모두가 체력이 가장 낮은 적 한 명을 노린다 */
  focusFire?: boolean;
  /** 이 부대가 받는 피해 배율 */
  damageTakenMult?: number;
}

/** 전장 명령 */
export interface OrderDef {
  id: string;
  name: string;
  description: string;
  /** 전투당 사용 가능 횟수 */
  uses: number;
  effects: OrderEffects;
}

export interface Rules {
  /** 유니크 각성: 사전 조건을 채우고 쓰러질 위기에서 이 확률(%)로 각성 (TODO(기획 미정)) */
  awakening?: { chance: number };
  /** 어려운 판 (14-difficulty.md, TODO(기획 미정) 임시): 적 레벨 가산, 경험치 배율, 레전더리 드롭 배율 */
  /** 돈 (04-core-loop.md, TODO(기획 미정) 임시): 시작 돈, 스테이지 번호당 보수, 패배 시 보수 비율, 레벨당 급여, 어려운 판 보수 배율 */
  money?: { start: number; stageReward: number; defeatRatio: number; payPerLevel: number; hardMult: number };
  hard?: { enemyLevelAdd: number; enemyStatMult?: number; xpMult: number; legendaryDropMult: number };
  engagement: {
    /** 한 번의 교전이 몇 라운드 진행되는지 */
    rounds: number;
    /** 방어 계산용 상수: 피해 = 공격 × K / (K + 방어) */
    defConstant: number;
    /** 치명타 피해 배율 */
    critMultiplier: number;
    /** 치명타 확률 상한 (%) */
    critCap: number;
    /** 회피 확률 상한 (%) */
    evaCap: number;
  };
  move: {
    /** 적과 맞닿아 있을 때의 이동력 상한 */
    engaged: number;
  };
  squad: {
    maxMembers: number;
    rows: number;
    cols: number;
    tacticSlots: number;
    /** 코스트 상한 = base + 주인공 지휘력 × perCommand */
    costCapBase: number;
    costCapPerCommand: number;
    maxSquads: number;
  };
  /** 'squad_wiped': 주인공 부대 전원 중상 / 'hero_down': 주인공 본인 중상 */
  defeatOn: 'squad_wiped' | 'hero_down';
  /** 전술이 하나도 맞지 않을 때: 기본 공격을 이 순서의 대상 규칙으로 */
  fallbackTargets: TargetRule[];
  /** 한 전투의 최대 턴 수 (넘으면 무승부=패배 취급) */
  maxTurns: number;
}

/** 패시브의 발동 조건 (능력치 효과의 when) */
export type PassiveCondition =
  | { type: 'hp_below'; ratio: number } // 체력 비율이 ratio 이하
  | { type: 'round'; round: number } // 그 라운드에만
  | { type: 'enemy_alive_at_least'; value: number } // 상대 부대에 살아 있는 용병이 value명 이상
  | { type: 'enemy_front_present' }; // 상대 부대 전열에 살아 있는 용병이 있을 때

export interface FormationMember {
  merc: string;
  /** 적 용병에게 전직 직업을 줄 때 (아군은 성장 기록에서 온다) */
  job?: string;
  /** 적 용병의 전직 단계: 1 = 전직, 2 = 성장 2단계 (기본 1) */
  jobStage?: 1 | 2;
  row: number; // 0 = 앞줄, 1 = 뒷줄
  col: number; // 0..2
  tactics?: string[];
}

export interface SquadSetup {
  members: FormationMember[];
  /** 왕국군 부대의 왕국 성향 (방진·돌격·포격). 왕국 팩션 패시브가 이 성향 변형을 얹는다 (08-world.md) */
  stance?: Stance;
}

export interface EnemySquadSetup extends SquadSetup {
  id: string;
  name: string;
  pos: Pos;
  /** 이 적 부대의 레벨 (기본 1). 적의 능력치도 같은 성장 규칙을 따른다. */
  level?: number;
}

export interface Pos {
  x: number;
  y: number;
}

export interface StageDef {
  id: string;
  name: string;
  /** 권장 레벨: 기본 편성으로 보통 전투 승률 50~70%가 나오는 아군 레벨 (14-difficulty.md) */
  recommendedLevel?: number;
  width: number;
  height: number;
  /** 지형 문자 그림. legend로 문자→지형 id */
  legend: Record<string, string>;
  tiles: string[];
  playerStarts: Pos[];
  enemySquads: EnemySquadSetup[];
  /** 호위 스테이지: 플레이어가 직접 움직이는 상단 부대와 목적지 칸. 목적지에 닿으면 승리, 상단이 쓰러지면 패배 */
  escort?: { name: string; pos: Pos; members: FormationMember[]; goal: Pos[] };
  /** 스테이지 선택 목록에 보이지 않는 전용 전투 (예: 길목 습격) */
  hidden?: boolean;
  /** 보수 계산에 쓸 스테이지 번호 (없으면 목록 순서) */
  rewardNo?: number;
}

export interface Presets {
  /** 편성 화면의 시작 편성 / 시뮬레이터 기본 편성 */
  defaultFormation: SquadSetup[];
}

export interface AssetEntry {
  /** 'rect' = 시제품용 네모. 그림이 생기면 'image'를 추가한다. */
  kind: 'rect' | 'image';
  color?: string;
  path?: string;
}

export type AssetManifest = Record<string, AssetEntry>;

export interface ProgressionRules {
  maxLevel: number;
  /** 막별 레벨 상한 (1막부터). 마지막 값이 최고 레벨 */
  actLevelCaps: number[];
  /** 전직 레벨 (1차, 성장 2단계) */
  promotionLevels: number[];
  xp: {
    /** 1→2레벨에 필요한 경험치 */
    base: number;
    /** 레벨마다 필요량이 일정하게 늘어나는 양 */
    step: number;
    /** 제곱형 증가: (레벨-1)²에 곱하는 계수. 후반일수록 필요량이 크게 늘어난다 */
    quad: number;
    /** 전직 레벨 직전 레벨업에 곱하는 배율 (조금 더 오래 걸림) */
    beforePromotionMult: number;
  };
  award: {
    /** 전투에 참여만 해도 얻는 기본 경험치 */
    participation: number;
    /** 적 레벨이 1 높을 때마다 배율이 늘어나는 양 (낮으면 줄어든다) */
    enemyLevelStep: number;
    minFactor: number;
    maxFactor: number;
    /** 파티 최고 레벨보다 1 낮을 때마다 늘어나는 보정 */
    catchUpStep: number;
    maxCatchUp: number;
  };
}

/** 용병 한 명의 성장 기록 (저장 대상) */
export interface MercRecord {
  defId: string;
  level: number;
  xp: number;
  /** 지금까지 한 전직 횟수 (0, 1, 2) */
  promotionStage: number;
  /** 선택한 직업 id (전직 전에는 null) */
  jobId: string | null;
  /** 낀 레전더리 무기 (성장 기록은 장비에 붙어, 장비를 옮기면 함께 따라간다) */
  weapon?: LegendaryRecord;
  /** 낀 일반 장비 (칸 → 장비 id, 장비 id는 equipment.ts의 itemId) */
  gear?: Partial<Record<EquipSlot, string>>;
}

/** 일반 장비 칸 (07-items.md) */
export type EquipSlot = 'weapon' | 'offhand' | 'armor';

/** 일반 장비 데이터 (시제품 임시값) */
export interface EquipmentData {
  grades: { id: string; name: string; prefix: string; bonus: number; price: number }[];
  slots: Record<EquipSlot, { label: string; stats: ('atk' | 'def' | 'mdef' | 'maxHp')[] }>;
  weapons: Record<string, string>;
  offhand: string;
  armor: string;
  /** 전리품: 스테이지1·7의 등급 확률(무명/숙련/정예, 사이는 직선으로), 칸 확률, 어려운 판 정예 배율 (임시) */
  drop?: { stage1: number[]; stage7: number[]; slotChance: Record<EquipSlot, number>; hardEliteMult: number };
}

/** 레전더리 장비 한 개의 성장 기록 (07-items.md) */
export interface LegendaryRecord {
  id: string;
  /** 1~5단계 */
  stage: number;
  /** 이 장비로 쓰러뜨린 적 수 (2·3단계 해금) */
  kills: number;
  /** 지휘관급 처치 수 (4단계 해금) */
  commanderKills: number;
  /** 보스급 처치 수 (5단계 해금) */
  bossKills: number;
}

/** 레전더리 장비 정의 (이름 있는 고정 장비, 클래스 전용) */
export interface LegendaryDef {
  id: string;
  name: string;
  classId: string;
  slot: 'weapon';
  skillName: string;
  description: string;
  /** 단계별(1~5) 패시브 id. 단계가 오르면 그 단계의 패시브로 바뀐다 */
  stagePassives: string[];
}

export interface LegendaryRules {
  /** [2단계, 3단계] 해금에 필요한 누적 처치 수 (TODO(기획 미정): 임시값) */
  kills: number[];
  /** 4단계 해금에 필요한 지휘관급 처치 수 */
  commanderKills: number;
  /** 5단계 해금에 필요한 보스급 처치 수 */
  bossKills: number;
  /** 전투 승리당 드롭 확률(%) — 일반 적 / 지휘관·보스급 (TODO(기획 미정): 임시값) */
  dropChance: { normal: number; boss: number };
  /** 시험용 배율 (1 = 기본). 확률이 낮아 확인하기 어려울 때 올린다 */
  dropMult: number;
}

/** 전직으로 얻는 패시브 (교전 시작 시 발동하는 전술적 특수 능력) */
export interface PassiveDef {
  id: string;
  name: string;
  /** 얻는 단계: 1 = 전직, 2 = 성장 2단계 */
  stage: 1 | 2;
  description: string;
  effects: EffectDef[];
}

/** 전직 직업 (12-jobs.md) */
export interface JobDef {
  id: string;
  classId: string;
  name: string;
  description: string;
  /** 전직(1차) 때 얻는 패시브 */
  promotionPassive: string;
  /** 성장 2단계에서 얻는 특수 패시브와 액티브 스킬 */
  stage2Passive: string;
  stage2Active: string;
  /** 기본 공격 방식을 바꾸는 직업 규칙 (예: 파이크맨의 같은 열 동시 공격) */
  attackRule?: { type: 'column_pierce'; mult: number };
  /** 공격 능력이 없다 (방패사제) */
  noAttack?: boolean;
  /** 유니크 직업: 일반 전직 목록에 나오지 않고, 전투 중 각성으로만 얻는다 (12-jobs.md) */
  unique?: boolean;
  /** 각성 사전 조건: 이번 교전에서 counter 값이 min 이상이어야 사망 위기 때 각성 판정을 받는다 */
  awakening?: { counter: AwakenCounter; min: number };
}

/** 유니크 각성 사전 행동 기록 (교전마다 센다). healed는 min × 자기 최대 체력, column_pair는 같은 열의 서로 다른 적 수 */
export type AwakenCounter = 'kills' | 'dodges' | 'redirects' | 'critMagic' | 'finishers' | 'healed' | 'column_pair' | 'hits' | 'battle_kills' | 'attacks' | 'supports';

export interface GameData {
  rules: Rules;
  progression: ProgressionRules;
  passives: PassiveDef[];
  jobs: JobDef[];
  /** 레전더리 장비 (07-items.md) */
  legendaries: LegendaryDef[];
  legendaryRules: LegendaryRules;
  /** 일반 장비 (시제품 임시값) */
  equipment: EquipmentData;
  grades: GradeDef[];
  classes: ClassDef[];
  skills: SkillDef[];
  tactics: TacticDef[];
  mercenaries: MercenaryDef[];
  enemies: MercenaryDef[];
  monsters: MonsterDef[];
  /** 팩션 패시브 (13-enemies.md) */
  factions: FactionDef[];
  terrain: TerrainDef[];
  orders: OrderDef[];
  stages: StageDef[];
  presets: Presets;
  assets: AssetManifest;
  /** 시작 시 랜덤 세계 설정의 이름 후보 풀 (08-world.md) */
  world: WorldPools;
  /** 주인공 시작 설문 선택지 (08-world.md) */
  hero: HeroPools;
  /** 큰 지도: 지역·마을·길·계약 (04-core-loop.md, 시제품 임시값) */
  worldmap: WorldMapData;
}

export type ContractType = 'hunt' | 'escort' | 'defense' | 'treasure' | 'final';
export interface TownDef { id: string; name: string; x: number; y: number; desc: string }
export interface RoadDef { a: string; b: string; days: number }
export interface ContractDef {
  id: string; type: ContractType; town: string; name: string; client: string; desc: string;
  /** 계약 권장 레벨 (1막은 1·3·5…19) */
  level: number;
  /** 스테이지가 아직 없으면 비어 있다('준비 중') */
  stageId?: string;
  /** 끝낸 계약 수가 done 이상이어야 열린다. hidden이면 그전엔 보이지도 않는다 */
  unlock?: { done: number; hidden?: boolean };
  /** 생성기가 뽑은 계약이면 그 재료. 같은 값으로 스테이지를 다시 만들 수 있다 */
  gen?: { theme: string; map: number; seed: number };
}
export interface GenSquad { name: string; members: FormationMember[] }
export interface GenMap { name: string; tiles: string[]; slots: Pos[] }
export interface GeneratorDef {
  refreshDays: number;
  levelSpread: number;
  maxLevel: number;
  starts: Pos[];
  maps: GenMap[];
  escortMap: GenMap & { starts: Pos[]; escort: { name: string; pos: Pos; members: FormationMember[]; goal: Pos[] } };
  themes: Record<string, { name: string; /** 적 레벨 = 계약 권장 레벨 × levelScale + levelOffset */ levelScale: number; levelOffset: number; desc: string; leaders: GenSquad[]; squads: GenSquad[] }>;
  kinds: Record<'hunt' | 'escort', { names: Record<string, string[]>; desc: Record<string, string> }>;
  towns: Record<string, { count: number; hunt: string[]; escort: string[]; clients: string[] }>;
}
export interface WorldMapData {
  region: { id: string; name: string; terrain: string; act: number };
  start: string;
  /** 하루 이동할 때 나가는 급여 = 이번 전투 급여 × 이 비율 */
  dayPayRatio: number;
  types: Record<ContractType, { name: string; mult: number }>;
  towns: TownDef[];
  roads: RoadDef[];
  contracts: ContractDef[];
  /** 일반 계약을 뽑는 규칙 (틀 고정 + 내용 랜덤) */
  generator: GeneratorDef;
  /** 이동 중 습격: 하루마다 확률, 전투 스테이지, 이기면 받는 보수 배율, 지면 잃는 돈 비율 */
  ambush: { chancePerDay: number; stageId: string; rewardMult: number; loseMoneyRatio: number };
}

export interface HeroEffects {
  /** 주인공 능력치 비율 증가 (예: def 0.1 = +10%) */
  stats?: Partial<Record<'maxHp' | 'atk' | 'def' | 'mdef', number>>;
  /** 지휘력 증가 (코스트 상한) */
  command?: number;
  /** 시작 용병 1명 추가: 템플릿 용병을 복사해 새 id·이름으로 만든다 */
  extraMerc?: { template: string; id: string; name: string };
}

export interface HeroChoice {
  id: string;
  name: string;
  desc: string;
  effects?: HeroEffects;
}

export interface HeroPools {
  origins: HeroChoice[];
  reasons: HeroChoice[];
  styles: HeroChoice[];
  defaultNames: { male: string; female: string };
  maxNameLength: number;
}

/** 시작 설문에서 정한 주인공 (저장된다). 효과는 아직 연결 전 (TODO 기획 미정) */
export interface HeroSetup {
  origin: string;
  reason: string;
  style: string;
  name: string;
  female: boolean;
}

/** 왕국 성향: 방진 → 돌격 → 포격 → 방진 순으로 상성이 물린다 */
export type Stance = 'phalanx' | 'charge' | 'barrage';

export interface WorldPools {
  kingdoms: string[];
  /** 계약을 주는 도시국가 이름 후보 (랜덤 세계 설정에는 아직 안 쓴다) */
  citystates?: string[];
  maleNames: string[];
  femaleNames: string[];
  /** 성향별 칭호 후보 */
  titles: Record<Stance, string[]>;
  /** 수도·지역 이름 */
  places: string[];
  /** 랜덤 영웅 재료 (TODO(기획 미정) 임시 후보) */
  heroPool?: { classMult?: Record<string, Partial<Stats>>; classes: string[]; monsters: string[]; traits: string[]; ronin: string[]; roninTitles: string[]; monsterTitles: string[] };
}

export interface WorldPerson {
  title: string;
  name: string;
  female: boolean;
}

export interface WorldKingdom {
  name: string;
  stance: Stance;
  capital: string;
  lord: WorldPerson;
  general: WorldPerson;
}

/** 시작 때 무작위로 만든 영웅 (07-items.md: 레전더리 4·5단계 해금 보스 후보) */
export interface WorldHero {
  /** faction=팩션 영웅(4단계, 지휘관급), monster=마물 영웅·ronin=재야 낭인 영웅(5단계, 보스급) */
  kind: 'faction' | 'monster' | 'ronin';
  name: string;
  title: string;
  female: boolean;
  /** 사람 영웅의 직업(클래스 id) */
  classId?: string;
  /** 마물 영웅의 마물 id */
  monsterId?: string;
  /** 팩션 영웅이 속한 왕국 (WorldSetup.kingdoms 번호) */
  kingdom?: number;
  /** 무작위로 붙은 특성 (패시브 id) */
  trait: string;
}

/** 한 판 동안 고정되는 세계 설정 (저장된다) */
export interface WorldSetup {
  kingdoms: WorldKingdom[];
  /** 랜덤 영웅 2명: [팩션 영웅, 마물 또는 낭인 영웅]. 옛 저장에는 없다 */
  heroes?: WorldHero[];
}

// ───────── 전투 중 상태 ─────────

export type Side = 'player' | 'enemy';

export interface MercState {
  uid: string;
  defId: string;
  name: string;
  classId: string;
  art: string;
  side: Side;
  grade: string;
  isHero: boolean;
  level: number;
  /** 전직한 직업 (없으면 null) */
  jobId: string | null;
  /** 이번 전투에서 유니크로 각성했다면 그 직업 id (전투가 끝난 뒤 성장 기록에 반영) */
  awakenedJob?: string;
  /** 가진 패시브 id들 (전직·성장 2단계로 얻음) */
  passives: string[];
  /** 전직 액티브 스킬 id들 */
  actives: string[];
  /** 소속 팩션 (마물·사람 공통, 없으면 undefined) */
  faction?: string;
  /** 왕국군 부대의 성향 (부대 설정에서 옴) */
  stance?: Stance;
  /** 사람 적의 지휘관 여부 */
  commander?: boolean;
  /** 보스급 여부 */
  boss?: boolean;
  /** 마물이면 마물 정보 (체형, 군집, 본능). 사람이면 없다 */
  monster?: MonsterInfo;
  /** 직업의 기본 공격 방식 규칙 (파이크맨) */
  attackRule?: { type: 'column_pierce'; mult: number };
  /** 공격 능력이 없다 (방패사제) */
  noAttack?: boolean;
  maxHp: number;
  hp: number;
  atk: number;
  def: number;
  mdef: number;
  spd: number;
  move: number;
  crit: number;
  eva: number;
  row: number;
  col: number;
  tactics: string[];
  /** 교전 중 소환·분열로 생긴 개체 (승패에 세지 않고 교전이 끝나면 사라진다) */
  summoned?: boolean;
  /** 'ok' 또는 'wounded'(중상: 전투에서 빠진다) */
  status: 'ok' | 'wounded';
}

export interface SquadState {
  id: string;
  name: string;
  side: Side;
  pos: Pos;
  members: MercState[];
  /** 이번 턴에 이미 이동했는가 (이동은 턴당 한 번) */
  moved: boolean;
  /** 이번 턴 행동을 마쳤는가 (공격하거나 대기하면 true) */
  acted: boolean;
  /** 이번 턴에 이동력 보너스·피해 배율 등 명령 효과 */
  orderEffects: OrderEffects;
  /** 이번 턴에 받은 명령 id (없으면 null) */
  orderId: string | null;
  /** 호위 대상 상단 부대 (공격하지 못하고, 성장 기록·경험치 대상이 아님) */
  caravan?: boolean;
}

export interface MercStats {
  /** 이번 전투에서 쓰러뜨린 적 수 (교전을 넘어 누적, 유니크 각성 조건용) */
  kills: number;
  /** 지휘관급·보스급 처치 수 (레전더리 4·5단계 해금) */
  commanderKills?: number;
  bossKills?: number;
  damage: number;
  taken: number;
  healed: number;
  downs: number;
}

export interface BattleState {
  data: GameData;
  stageId: string;
  width: number;
  height: number;
  /** terrain id 2차원 배열 [y][x] */
  terrain: string[][];
  squads: SquadState[];
  turn: number;
  phase: Side;
  /** 전장 명령 남은 횟수 */
  orderUses: Record<string, number>;
  result: 'ongoing' | 'victory' | 'defeat';
  stats: Record<string, MercStats>;
  /** 지금까지의 교전 기록 (전투 기록 보기용) */
  history: EngagementResult[];
  seed: number;
  rngState: number;
}

// ───────── 교전 기록 (화면이 재생할 이벤트) ─────────

/** 모든 이벤트는 화면에 그대로 보여줄 기록 문장(line)을 갖는다. */
export type EngagementEvent =
  | { type: 'round'; round: number; line: string }
  | {
      type: 'attack';
      line: string;
      round: number;
      actor: string; // merc uid
      target: string;
      skill: string;
      damage: number;
      /** 패시브(난무·연속 사격)로 생긴 추가 공격인가 */
      extra?: boolean;
      /** 치명타였는가 */
      crit: boolean;
      /** 회피당했는가 (피해 0) */
      evaded: boolean;
      targetHp: number;
      down: boolean;
    }
  | {
      type: 'heal';
      line: string;
      round: number;
      actor: string;
      target: string;
      skill: string;
      amount: number;
      targetHp: number;
    }
  | {
      /** 버프·디버프·자세 등 피해가 없는 스킬 */
      type: 'buff';
      line: string;
      round: number;
      actor: string;
      skill: string;
      targets: string[];
    }
  | {
      /** 반동 같은 부가 피해. 대상 체력만 갱신한다 */
      type: 'note';
      line: string;
      round: number;
      target: string;
      targetHp: number;
      amount: number;
      /** true면 회복 (재생·흡혈). 아니면 피해 */
      heal?: boolean;
      /** true면 쓰러졌다가 되살아남 (화면에서 다시 세운다) */
      revive?: boolean;
    }
  | {
      /** 소환·분열로 새 개체가 나타남 */
      type: 'spawn';
      line: string;
      round: number;
      /** 만들어 낸 쪽 */
      source: string;
      /** 만든 쪽의 그 뒤 체력 (분열이면 줄어듦) */
      sourceHp: number;
      /** 나타난 개체의 모습 (그 시점의 복사본) */
      unit: MercState;
    }
  | { type: 'end'; line: string; reason: 'wiped' | 'rounds'; winnerSquad: string | null };

export interface EngagementResult {
  attackerSquad: string;
  defenderSquad: string;
  /** 교전 시작 시점의 체력 (용병 uid → hp) */
  startHp: Record<string, number>;
  events: EngagementEvent[];
  log: string[];
}
