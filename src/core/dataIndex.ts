// 데이터 조회 도우미와 데이터 검사 (규칙 코드)
import { validateJobs } from './jobs';
import { validateLegendaries } from './legendary';
import { cellErrors } from './cells';
import type {
  ClassDef,
  GameData,
  GradeDef,
  JobDef,
  MercenaryDef,
  MonsterDef,
  OrderDef,
  PassiveDef,
  SkillDef,
  StageDef,
  TacticDef,
  TerrainDef,
} from './types';

function mapById<T extends { id: string }>(list: T[]): Map<string, T> {
  return new Map(list.map((x) => [x.id, x]));
}

export interface DataIndex {
  data: GameData;
  grade(id: string): GradeDef;
  cls(id: string): ClassDef;
  skill(id: string): SkillDef;
  tactic(id: string): TacticDef;
  /** 아군 용병과 적 용병을 모두 찾는다. */
  merc(id: string): MercenaryDef;
  /** 마물이면 마물 정의, 사람이면 undefined */
  monster(id: string): MonsterDef | undefined;
  terrain(id: string): TerrainDef;
  order(id: string): OrderDef;
  stage(id: string): StageDef;
  /** 생성된 스테이지를 등록한다 (같은 id면 바꿔 넣는다) */
  registerStage(stage: StageDef): void;
  job(id: string): JobDef;
  passive(id: string): PassiveDef;
}

function need<T>(m: Map<string, T>, kind: string, id: string): T {
  const v = m.get(id);
  if (!v) throw new Error(`데이터에 ${kind} '${id}'가 없습니다`);
  return v;
}

/** 마물이 쓰는 기본 성장 (TODO(기획 미정): 시제품용 임시값) */
const MONSTER_GROWTH = { maxHp: 4, atk: 0.6, def: 0.4, mdef: 0.2 };

/** 마물의 가상 클래스 id / 기본 공격 스킬 id (마물은 클래스를 쓰지 않지만 전투 코드가 클래스를 통해 기본 공격을 찾는다) */
export const monsterClassId = (monsterId: string): string => `monster:${monsterId}`;
export const monsterSkillId = (monsterId: string): string => `attack:${monsterId}`;

export function indexData(data: GameData): DataIndex {
  const grades = mapById(data.grades);
  const monsters = mapById(data.monsters);
  // 마물마다 가상 클래스와 기본 공격 스킬을 만든다 (data.classes에는 들어가지 않으므로 도감·직업 검사에 나오지 않는다)
  const virtualClasses: ClassDef[] = data.monsters.map((m) => ({
    id: monsterClassId(m.id),
    name: m.name,
    reach: m.attack.reach,
    art: m.art ?? 'unit_monster',
    growth: m.growth ?? MONSTER_GROWTH,
    role: '마물',
    tendency: '',
    description: m.description,
    basicSkill: monsterSkillId(m.id),
    skills: [monsterSkillId(m.id)],
    tacticPool: [],
  }));
  const virtualSkills: SkillDef[] = data.monsters.map((m) => ({
    id: monsterSkillId(m.id),
    name: m.attack.name,
    kind: 'damage',
    power: m.attack.power,
    reach: m.attack.reach,
    damageType: m.attack.damageType,
    description: m.description,
    targeting: 'single',
    ...(m.attack.hits ? { hits: m.attack.hits } : {}),
  }));
  const virtualMercs: MercenaryDef[] = data.monsters.map((m) => ({
    id: m.id,
    name: m.name,
    classId: monsterClassId(m.id),
    grade: m.grade,
    stats: m.stats,
    tactics: [],
    ...(m.boss ? { boss: true } : {}),
    ...(m.passives ? { passives: m.passives } : {}),
    ...(m.level ? { level: m.level } : {}),
    ...(m.potential ? { potential: m.potential } : {}),
  }));
  const classes = mapById([...data.classes, ...virtualClasses]);
  const skills = mapById([...data.skills, ...virtualSkills]);
  const tactics = mapById(data.tactics);
  const mercs = mapById([...data.mercenaries, ...data.enemies, ...virtualMercs]);
  const terrain = mapById(data.terrain);
  const orders = mapById(data.orders);
  const stages = mapById(data.stages);
  const jobs = mapById(data.jobs);
  const passives = mapById(data.passives);
  return {
    data,
    grade: (id) => need(grades, '등급', id),
    cls: (id) => need(classes, '클래스', id),
    skill: (id) => need(skills, '스킬', id),
    tactic: (id) => need(tactics, '전술', id),
    merc: (id) => need(mercs, '용병', id),
    monster: (id) => monsters.get(id),
    terrain: (id) => need(terrain, '지형', id),
    order: (id) => need(orders, '명령', id),
    stage: (id) => need(stages, '스테이지', id),
    registerStage: (stage) => {
      const i = data.stages.findIndex((x) => x.id === stage.id);
      if (i >= 0) data.stages[i] = stage;
      else data.stages.push(stage);
      stages.set(stage.id, stage);
    },
    job: (id) => need(jobs, '직업', id),
    passive: (id) => need(passives, '패시브', id),
  };
}

/** 데이터끼리 서로 가리키는 id가 모두 존재하는지 검사한다. 문제 목록을 돌려준다. */
export function validateGameData(data: GameData): string[] {
  const errors: string[] = [];
  const ids = {
    grade: new Set(data.grades.map((x) => x.id)),
    cls: new Set(data.classes.map((x) => x.id)),
    skill: new Set(data.skills.map((x) => x.id)),
    tactic: new Set(data.tactics.map((x) => x.id)),
    merc: new Set([...data.mercenaries, ...data.enemies, ...data.monsters].map((x) => x.id)),
    terrain: new Set(data.terrain.map((x) => x.id)),
  };
  const tacticDefs = new Map(data.tactics.map((t) => [t.id, t]));
  const classDefs = new Map(data.classes.map((c) => [c.id, c]));

  for (const c of data.classes) {
    if (!c.role || !c.description || !c.tendency) errors.push(`클래스 ${c.id}: 역할/설명/성향이 비어 있음`);
    if (!ids.skill.has(c.basicSkill)) errors.push(`클래스 ${c.id}: 기본 스킬 ${c.basicSkill} 없음`);
    if (!c.skills.includes(c.basicSkill)) errors.push(`클래스 ${c.id}: 기본 스킬이 skills에 없음`);
    for (const s of c.skills) if (!ids.skill.has(s)) errors.push(`클래스 ${c.id}: 스킬 ${s} 없음`);
    for (const t of c.tacticPool) {
      const td = tacticDefs.get(t);
      if (!td) {
        errors.push(`클래스 ${c.id}: 전술 ${t} 없음`);
        continue;
      }
      if (td.skill !== '@basic' && !c.skills.includes(td.skill))
        errors.push(`클래스 ${c.id}: 전술 ${t}의 스킬 ${td.skill}을(를) 이 클래스가 못 씀`);
    }
    if (!data.assets[c.art]) errors.push(`클래스 ${c.id}: 그림 ID ${c.art}가 assets에 없음`);
  }
  for (const m of data.monsters) {
    if (!m.species || !m.faction || !m.description) errors.push(`마물 ${m.id}: 종족/팩션/설명이 비어 있음`);
    if (!ids.grade.has(m.grade)) errors.push(`마물 ${m.id}: 등급 ${m.grade} 없음`);
    if (!data.assets[m.art ?? 'unit_monster']) errors.push(`마물 ${m.id}: 그림 ID ${m.art ?? 'unit_monster'}가 assets에 없음`);
    const st = m.stats;
    if (st.maxHp <= 0 || st.move < 1 || st.crit < 0 || st.eva < 0) errors.push(`마물 ${m.id}: 능력치 값이 이상함`);
    if (!(m.attack.power > 0)) errors.push(`마물 ${m.id}: 기본 공격 위력이 이상함`);
    if (m.swarm && !(m.swarm.perAlly > 0 && m.swarm.max >= m.swarm.perAlly)) errors.push(`마물 ${m.id}: 군집 값이 이상함`);
  }
  if (new Set([...data.mercenaries, ...data.enemies, ...data.monsters].map((x) => x.id)).size !== data.mercenaries.length + data.enemies.length + data.monsters.length)
    errors.push('용병·적·마물 id가 겹칩니다');
  const pr = data.progression;
  if (pr.promotionLevels.some((l, i) => l < 2 || l > pr.maxLevel || (i > 0 && l <= pr.promotionLevels[i - 1])))
    errors.push('progression: 전직 레벨은 오름차순이어야 하고 2~최고 레벨 사이여야 함');
  if (pr.actLevelCaps.length === 0 || pr.actLevelCaps[pr.actLevelCaps.length - 1] !== pr.maxLevel || pr.actLevelCaps.some((c, i) => i > 0 && c <= pr.actLevelCaps[i - 1]))
    errors.push('progression: 막별 레벨 상한은 오름차순이고 마지막 값이 최고 레벨이어야 함');
  for (const c of data.classes) {
    const g = c.growth;
    if (!g || [g.maxHp, g.atk, g.def, g.mdef].some((v) => !(v >= 0))) errors.push(`클래스 ${c.id}: growth가 없거나 이상함`);
  }
  for (const sk of data.skills) if (!sk.description) errors.push(`스킬 ${sk.id}: 설명이 비어 있음`);
  for (const t of data.terrain) if (!data.assets[t.art]) errors.push(`지형 ${t.id}: 그림 ID ${t.art} 없음`);
  for (const t of data.tactics) {
    if (t.skill !== '@basic' && !ids.skill.has(t.skill)) errors.push(`전술 ${t.id}: 스킬 ${t.skill} 없음`);
    if (t.target === 'class_enemy' && (!t.targetClass || !ids.cls.has(t.targetClass)))
      errors.push(`전술 ${t.id}: class_enemy 대상에 올바른 targetClass가 필요함`);
    if (t.when.type === 'enemy_has_class' && !ids.cls.has(t.when.classId))
      errors.push(`전술 ${t.id}: 조건의 클래스 ${t.when.classId} 없음`);
  }
  for (const m of [...data.mercenaries, ...data.enemies]) {
    if (!ids.grade.has(m.grade)) errors.push(`용병 ${m.id}: 등급 ${m.grade} 없음`);
    const cls = classDefs.get(m.classId);
    if (!cls) {
      errors.push(`용병 ${m.id}: 클래스 ${m.classId} 없음`);
      continue;
    }
    if (m.tactics.length > data.rules.squad.tacticSlots) errors.push(`용병 ${m.id}: 전술이 너무 많음`);
    const st = m.stats;
    if (st.maxHp <= 0 || st.move < 1 || st.crit < 0 || st.eva < 0) errors.push(`용병 ${m.id}: 능력치 값이 이상함`);
    for (const t of m.tactics) {
      if (!ids.tactic.has(t)) errors.push(`용병 ${m.id}: 전술 ${t} 없음`);
      else if (!cls.tacticPool.includes(t)) errors.push(`용병 ${m.id}: 전술 ${t}은(는) ${cls.id}의 전술 목록에 없음`);
    }
  }
  const jobIds = new Set(data.jobs.map((j) => j.id));
  const checkSetup = (label: string, members: { merc: string; row: number; col: number; job?: string }[]) => {
    if (members.length > data.rules.squad.maxMembers) errors.push(`${label}: 인원 초과`);
    for (const mem of members) {
      if (!ids.merc.has(mem.merc)) errors.push(`${label}: 용병 ${mem.merc} 없음`);
      if (mem.job && !jobIds.has(mem.job)) errors.push(`${label}: 직업 ${mem.job} 없음`);
    }
    errors.push(...cellErrors(label, members, (id) => data.monsters.find((x) => x.id === id)?.body ?? 'medium', data.rules.squad.rows, data.rules.squad.cols));
  };
  for (const st of data.stages) {
    if (st.tiles.length !== st.height) errors.push(`스테이지 ${st.id}: 지도 줄 수가 height와 다름`);
    for (const row of st.tiles) {
      if (row.length !== st.width) errors.push(`스테이지 ${st.id}: 지도 폭이 width와 다름`);
      for (const ch of row) {
        const tid = st.legend[ch];
        if (!tid || !ids.terrain.has(tid)) errors.push(`스테이지 ${st.id}: 지도 문자 '${ch}' 지형 없음`);
      }
    }
    if (st.playerStarts.length < data.rules.squad.maxSquads) errors.push(`스테이지 ${st.id}: 아군 시작 위치 부족`);
    for (const e of st.enemySquads) checkSetup(`스테이지 ${st.id}/${e.id}`, e.members);
  }
  data.presets.defaultFormation.forEach((s, i) => checkSetup(`기본 편성 ${i + 1}`, s.members));
  errors.push(...validateJobs(data));
  errors.push(...validateLegendaries(data));
  for (const o of data.orders) if (o.uses < 0) errors.push(`명령 ${o.id}: 횟수가 음수`);
  return errors;
}
