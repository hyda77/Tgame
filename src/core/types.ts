// 데이터(JSON) 형식과 전투 중 상태의 타입 정의. (규칙 코드: Phaser를 import하지 않는다)

// ───────── 데이터 정의 (JSON으로 들어오는 것) ─────────

/** 용병 등급: 무명 / 숙련 / 정예 / 영웅 / 유니크 (01·05 기획). 코스트는 임시값. */
export interface GradeDef {
  id: string;
  name: string;
  cost: number;
}

/** 상성 계열. 클래스가 어느 계열인지에 따라 피해 배율이 달라진다. */
export type Family = string;

/** 사거리 구분: 근접은 적 앞줄만, 원거리는 어느 줄이든 공격할 수 있다. */
export type Reach = 'melee' | 'ranged';

export interface ClassDef {
  id: string;
  name: string;
  family: Family;
  reach: Reach;
  /** 그림 ID. 실제 그림/색은 assets.json에서 찾는다. */
  art: string;
  /** 한 줄 역할 설명 (예: 앞줄 방패) */
  role: string;
  /** 도감에 보여줄 설명 */
  description: string;
  basicSkill: string;
  skills: string[];
  /** 이 클래스 용병이 고를 수 있는 조건부 전술 목록 (tactics.json의 id) */
  tacticPool: string[];
}

export interface SkillDef {
  id: string;
  name: string;
  kind: 'damage' | 'heal';
  /** 능력치(atk) 대비 배율 */
  power: number;
  reach: Reach;
  /** 한 번 쓰면 몇 라운드 동안 못 쓰는지 (0이면 제한 없음) */
  cooldown: number;
  /** 방어 무시 비율 0~1 (선택) */
  defPierce?: number;
  description: string;
}

export type ConditionDef =
  | { type: 'always' }
  | { type: 'self_hp_below'; value: number }
  | { type: 'any_ally_hp_below'; value: number }
  | { type: 'round_at_least'; value: number };

export type TargetRule =
  | 'lowest_hp_enemy'
  | 'highest_atk_enemy'
  | 'front_row_enemy'
  | 'back_row_enemy'
  | 'any_enemy'
  | 'lowest_hp_ally';

export interface TacticDef {
  id: string;
  name: string;
  when: ConditionDef;
  /** 스킬 id. '@basic'은 그 용병 클래스의 기본 공격을 뜻한다. */
  skill: string;
  target: TargetRule;
}

export interface Stats {
  maxHp: number;
  atk: number;
  def: number;
  spd: number;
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
  engagement: {
    /** 한 번의 교전이 몇 라운드 진행되는지 */
    rounds: number;
    /** 피해 무작위 폭 (0.1 = ±10%) */
    damageVariance: number;
    /** 방어 계산용 상수: 피해 = 공격 × K / (K + 방어) */
    defConstant: number;
  };
  move: {
    base: number;
    /** 적과 맞닿아 있을 때의 이동력 */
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
  /** 상성: 공격 계열 → 방어 계열 → 피해 배율 */
  matchup: {
    enabled: boolean;
    /** 계열 이름 (도감 표시용) */
    names: Record<Family, string>;
    table: Record<Family, Record<Family, number>>;
  };
  /** 한 전투의 최대 턴 수 (넘으면 무승부=패배 취급) */
  maxTurns: number;
}

export interface FormationMember {
  merc: string;
  row: number; // 0 = 앞줄, 1 = 뒷줄
  col: number; // 0..2
  tactics?: string[];
}

export interface SquadSetup {
  members: FormationMember[];
}

export interface EnemySquadSetup extends SquadSetup {
  id: string;
  name: string;
  pos: Pos;
}

export interface Pos {
  x: number;
  y: number;
}

export interface StageDef {
  id: string;
  name: string;
  width: number;
  height: number;
  /** 지형 문자 그림. legend로 문자→지형 id */
  legend: Record<string, string>;
  tiles: string[];
  playerStarts: Pos[];
  enemySquads: EnemySquadSetup[];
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

export interface GameData {
  rules: Rules;
  grades: GradeDef[];
  classes: ClassDef[];
  skills: SkillDef[];
  tactics: TacticDef[];
  mercenaries: MercenaryDef[];
  enemies: MercenaryDef[];
  terrain: TerrainDef[];
  orders: OrderDef[];
  stages: StageDef[];
  presets: Presets;
  assets: AssetManifest;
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
  maxHp: number;
  hp: number;
  atk: number;
  def: number;
  spd: number;
  row: number;
  col: number;
  tactics: string[];
  /** 스킬 id → 남은 쿨다운 라운드 */
  cooldowns: Record<string, number>;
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
}

export interface MercStats {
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
      mult: number; // 상성·지형·명령 포함 최종 배율(표시용)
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
  | { type: 'end'; line: string; reason: 'wiped' | 'rounds'; winnerSquad: string | null };

export interface EngagementResult {
  attackerSquad: string;
  defenderSquad: string;
  /** 교전 시작 시점의 체력 (용병 uid → hp) */
  startHp: Record<string, number>;
  events: EngagementEvent[];
  log: string[];
}
