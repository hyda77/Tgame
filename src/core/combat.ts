// 자동 교전: 두 부대가 진형과 조건부 전술대로 라운드를 진행한다.
// 행동 순서: (패시브는 이후 단계) → 진영 무관 속도 높은 순, 속도가 같으면 공격 측 먼저.
import type { DataIndex } from './dataIndex';
import type { Rng } from './rng';
import { spawnUnit } from './summon';
import { FLYING_MELEE_EVA } from './monsters';
import { EngagementMods, type StatKey } from './passives';
import { canUseFromPosition, chooseAction, legalEnemyTargets, pickEnemy } from './tactics';
import type {
  AwakenCounter,
  JobDef,
  EngagementEvent,
  EffectDef,
  EngagementResult,
  MercState,
  MercStats,
  Pos,
  SkillDef,
  SquadState,
} from './types';

/** 유니크 각성 사전 행동 기록 (용병 한 명, 전투 전체 누적) */
export interface AwakenTrack {
  /** 공격한 횟수 (회피당해도 센다) */
  attacks: number;
  /** 아군을 돕는 스킬(치유·보호 등) 사용 횟수 */
  supports: number;
  hits: number;
  kills: number;
  dodges: number;
  redirects: number;
  critMagic: number;
  finishers: number;
  healed: number;
  /** 같은 부대·같은 열에서 공격한 서로 다른 적 (키: 부대id:열) */
  cols: Map<string, Set<string>>;
}

export interface CombatContext {
  idx: DataIndex;
  /** 칸 위치의 지형 id */
  terrainAt(pos: Pos): string;
  stats: Record<string, MercStats>;
  rng: Rng;
  /** 각성 사전 행동 기록 (전투 전체 누적). 없으면 교전마다 새로 센다 */
  tracks?: Map<string, AwakenTrack>;
  /** 이미 누군가 얻은 유니크 직업 id (한 판에 클래스당 1명). 없으면 제한 없음 */
  uniqueTaken?: Set<string>;
  /** 시뮬레이션 분석용: 교전이 끝날 때 용병별 각성 사전 행동 기록의 최댓값을 모아 둔다 (없으면 기록 안 함) */
  progress?: Record<string, Partial<Record<AwakenCounter, number>>>;
}

const alive = (m: MercState): boolean => m.status === 'ok';
/** 소환체·분신은 승패에 세지 않는다 */
const squadAlive = (s: SquadState): boolean => s.members.some((m) => alive(m) && !m.summoned);

export function emptyStats(): MercStats {
  return { kills: 0, damage: 0, taken: 0, healed: 0, downs: 0 };
}

function statsOf(ctx: CombatContext, uid: string): MercStats {
  return (ctx.stats[uid] ??= emptyStats());
}

export function resolveEngagement(
  ctx: CombatContext,
  attacker: SquadState,
  defender: SquadState,
): EngagementResult {
  const { idx, rng } = ctx;
  const rules = idx.data.rules;
  const events: EngagementEvent[] = [];
  const log: string[] = [];
  const squadOf = (m: MercState): SquadState => (m.side === attacker.side ? attacker : defender);
  const enemyOf = (s: SquadState): SquadState => (s === attacker ? defender : attacker);
  const all = [...attacker.members, ...defender.members];
  const find = (uid: string): MercState => all.find((m) => m.uid === uid)!;

  // 패시브: 교전 시작 시 효과 목록을 만든다 (양쪽 진영 모두)
  const mods = new EngagementMods(idx, attacker, defender);
  const startHp: Record<string, number> = {};
  for (const m of all) startHp[m.uid] = m.hp;

  const emit = (e: EngagementEvent): void => {
    events.push(e);
    log.push(e.line);
  };
  log.push(`${attacker.name} → ${defender.name} 교전 시작`);
  let reason: 'wiped' | 'rounds' = 'rounds';

  // 유니크 각성 사전 행동 기록: 이번 교전에서 용병마다 센다 (12-jobs.md)
  // 기록은 교전을 넘어 전투 전체에 누적된다 (ctx.tracks가 있으면 그것을 쓰고, 없으면 이번 교전에만)
  const tracks = ctx.tracks ?? new Map<string, AwakenTrack>();
  const trk = (uid: string): AwakenTrack => {
    let t = tracks.get(uid);
    if (!t) tracks.set(uid, (t = { attacks: 0, supports: 0, hits: 0, kills: 0, dodges: 0, redirects: 0, critMagic: 0, finishers: 0, healed: 0, cols: new Map() }));
    return t;
  };
  const awakenMet = (m: MercState, a: NonNullable<JobDef['awakening']>): boolean => {
    const t = trk(m.uid);
    if (a.counter === 'battle_kills') return statsOf(ctx, m.uid).kills >= a.min;
    if (a.counter === 'healed') return t.healed >= a.min * m.maxHp;
    if (a.counter === 'column_pair') return [...t.cols.values()].some((s) => s.size >= a.min);
    return t[a.counter] >= a.min;
  };
  /** 쓰러지는 타격을 받은 용병이 유니크로 각성하는가 (사전 조건을 채우고 확률 판정에 성공하면 체력 1로 생존) */
  const tryAwaken = (m: MercState): boolean => {
    const chance = rules.awakening?.chance ?? 0;
    if (chance <= 0 || m.side !== 'player' || m.monster || m.summoned || m.awakenedJob) return false;
    if (m.jobId && idx.job(m.jobId).unique) return false;
    const uj = idx.data.jobs.find((j) => j.unique && j.classId === m.classId);
    if (!uj?.awakening || ctx.uniqueTaken?.has(uj.id)) return false;
    if (!awakenMet(m, uj.awakening)) return false;
    if (rng.next() * 100 >= chance) return false;
    m.awakenedJob = uj.id;
    ctx.uniqueTaken?.add(uj.id);
    return true;
  };

  /** 받아치기 자세를 켠 용병 uid → 켠 라운드 */
  /** 보호막 남은 양 (용병 uid → 수치) */
  const shields = new Map<string, number>();
  const reviveUsed = new Set<string>();
  const volleyUsed = new Set<string>();
  const counters = new Map<string, number>();
  const counterPower = new Map<string, number>();

  /** 효과 목록에서 type이 같은 첫 효과 */
  const effOf = (skill: { effects?: EffectDef[] }, type: string): EffectDef | undefined =>
    skill.effects?.find((e) => e.type === type);
  const num = (v: unknown, d: number): number => (typeof v === 'number' ? v : d);

  /** 한 번의 공격: 회피 → 치명타 → 피해. 확률은 치명타·회피에만 있다 (피해 무작위 폭 없음). */
  const strike = (
    actor: MercState,
    target: MercState,
    skill: SkillDef,
    round: number,
    firstAttackThisRound: boolean,
    extra: boolean,
    opts: { power: number; tag?: string; counter?: boolean },
  ): { dealt: number; down: boolean } => {
    const evaded = effOf(skill, 'ignore_eva')
      ? false
      : rng.next() * 100 <
        Math.min(
          Math.max(0, mods.stat(target, 'eva', round) + mods.targetEvaAdd(actor) + (target.monster?.body === 'flying' && skill.reach !== 'ranged' ? FLYING_MELEE_EVA : 0)),
          rules.engagement.evaCap,
        );
    let crit = false;
    let dealt = 0;
    let down = false;
    let survived = false;
    let awakenedNow = false;
    trk(actor.uid).attacks += 1;
    if (evaded) trk(target.uid).dodges += 1;
    if (!evaded) {
      const critBonus = num(effOf(skill, 'crit_bonus')?.add, 0);
      crit = rng.next() * 100 < Math.min(mods.stat(actor, 'crit', round) + critBonus, rules.engagement.critCap);
      // TODO(기획 미정): 피해 공식은 시제품용 임시 공식
      // 공격 × 스킬배율 × K/(K+방어) × 지형 × 명령 × 패시브·스킬 보정 × 치명타 (방어는 속성에 따라 물리/마법, 방어 무시 적용)
      const K = rules.engagement.defConstant;
      const skillPierce = num(effOf(skill, 'pierce')?.amount, 0);
      const defense =
        mods.stat(target, skill.damageType === 'magic' ? 'mdef' : 'def', round) * (1 - Math.min(0.8, mods.pierce(actor) + skillPierce));
      const terrainMult = idx.terrain(ctx.terrainAt(squadOf(target).pos)).damageTakenMult;
      const orderMult = squadOf(actor).orderEffects.damageMult ?? 1;
      const takenMult = (squadOf(target).orderEffects.damageTakenMult ?? 1) * mods.takenMult(target, round) * mods.monsters.factionTakenMult(target);
      const passiveMult = mods.damageMult(actor, target, round, firstAttackThisRound) * mods.monsters.damageMult(actor, round, skill.reach);
      const raw =
        mods.stat(actor, 'atk', round) * opts.power * (K / (K + defense)) * terrainMult * orderMult * takenMult * passiveMult *
        (crit ? rules.engagement.critMultiplier : 1);
      let damage = Math.max(1, Math.round(raw * mods.takeFirstHit(target) * mods.monsters.firstHitMult(target)));
      // 보호막: 체력보다 먼저 피해를 흡수한다 (TODO(기획 미정): 지속은 이번 교전 동안, 겹치면 큰 쪽)
      const sh = shields.get(target.uid) ?? 0;
      if (sh > 0) {
        const soak = Math.min(sh, damage);
        shields.set(target.uid, sh - soak);
        damage -= soak;
      }
      // 쓰러지는 타격을 버틴다 (철옹성): 체력 1이 남는다
      if (damage >= target.hp && mods.trySurvive(target)) {
        damage = target.hp - 1;
        survived = true;
      }
      const hpBefore = target.hp;
      dealt = Math.min(damage, target.hp);
      target.hp -= dealt;
      down = target.hp <= 0;
      if (down && tryAwaken(target)) {
        target.hp = 1;
        dealt -= 1;
        down = false;
        awakenedNow = true;
      }
      if (down) target.status = 'wounded';
      const mine = trk(actor.uid);
      trk(target.uid).hits += 1;
      if (crit && skill.damageType === 'magic') mine.critMagic += 1;
      if (down) {
        mine.kills += 1;
        mods.onKill(actor);
        const ks = statsOf(ctx, actor.uid);
        ks.kills += 1;
        if (target.commander || target.monster?.leader) ks.commanderKills = (ks.commanderKills ?? 0) + 1;
        if (target.boss) ks.bossKills = (ks.bossKills ?? 0) + 1;
        if (hpBefore / target.maxHp <= 0.3) mine.finishers += 1;
      }
      const colKey = `${squadOf(target).id}:${target.col}`;
      (mine.cols.get(colKey) ?? mine.cols.set(colKey, new Set()).get(colKey)!).add(target.uid);
      statsOf(ctx, actor.uid).damage += dealt;
      statsOf(ctx, target.uid).taken += dealt;
      if (down) statsOf(ctx, target.uid).downs += 1;
    }
    const result = evaded ? ' 회피!' : `${crit ? ' 치명타!' : ''} -${dealt}${survived ? ' 버팀!' : ''}${down ? ' 중상!' : ''}${awakenedNow ? ' 각성!' : ''}`;
    emit({
      type: 'attack',
      line: `${actor.name}: ${skill.name}${opts.tag ?? ''} → ${target.name}${result}`,
      round,
      actor: actor.uid,
      target: target.uid,
      skill: skill.id,
      damage: dealt,
      ...(extra ? { extra: true } : {}),
      crit,
      evaded,
      targetHp: target.hp,
      down,
    });
    if (down) {
      // 어둠 동맹: 쓰러져도 한 번 되살아난다
      const back = mods.monsters.tryRevive(target);
      if (back > 0) {
        target.status = 'ok';
        target.hp = back;
        down = false;
        statsOf(ctx, target.uid).downs -= 1;
        emit({ type: 'note', line: `${target.name}: 되살아남! (체력 ${back})`, round, target: target.uid, targetHp: back, amount: back, heal: true, revive: true });
      }
    }
    if (!evaded) {
      mods.onAttackHit(actor, target);
      // 흡혈: 준 피해의 일부를 회복한다 (구울·흡혈귀)
      const drain = alive(actor) ? mods.monsters.lifestealAmount(actor, dealt) : 0;
      if (drain > 0) {
        const got = Math.min(drain, actor.maxHp - actor.hp);
        if (got > 0) {
          actor.hp += got;
          statsOf(ctx, actor.uid).healed += got;
          emit({ type: 'note', line: `${actor.name}: 흡혈 +${got}`, round, target: actor.uid, targetHp: actor.hp, amount: got, heal: true });
        }
      }
      // 분열 (슬라임): 맞고도 살아남으면 체력을 나눠 분신이 생긴다
      if (alive(target) && target.hp >= 2) trySplit(target, round);
      // 피해 반사 (속임수): 확률로 받은 피해를 공격자에게 되돌린다. 공격자가 쓰러지지는 않는다.
      const refl = dealt > 0 ? mods.reflectOf(target) : null;
      if (refl && refl.chance > 0 && alive(actor) && rng.next() * 100 < refl.chance) {
        const amount = Math.min(Math.max(1, Math.round(dealt * refl.ratio)), actor.hp - 1);
        if (amount > 0) {
          actor.hp -= amount;
          statsOf(ctx, actor.uid).taken += amount;
          emit({ type: 'note', line: `${target.name}: 반사 → ${actor.name} -${amount}`, round, target: actor.uid, targetHp: actor.hp, amount });
        }
      }
    } else if (!opts.counter && alive(target) && counters.get(target.uid) === round) {
      // 받아치기 자세: 회피하면 즉시 반격
      const basic = idx.skill(idx.cls(target.classId).basicSkill);
      if (basic.kind === 'damage' && canUseFromPosition(basic, target, squadOf(target)) && legalEnemyTargets(basic, squadOf(actor)).includes(actor)) {
        strike(target, actor, basic, round, false, false, { power: basic.power * counterPower.get(target.uid)!, tag: '[반격]', counter: true });
      }
    }
    // 첫 공격 대상에게 거는 디버프 (견제): 공격자의 첫 공격에서 한 번만
    if (!opts.counter) {
      for (const e of mods.firstTargetDebuffs(actor)) mods.addTempStat(target.uid, e.stat as StatKey, num(e.add, 0), round, 99);
    }
    return { dealt, down };
  };

  /** 소환·분열을 쓴 횟수 (개체 uid + 본능 종류 → 횟수). 교전마다 새로 센다 */
  const spawnCount = new Map<string, number>();
  let serial = 0;
  const announceSpawn = (source: MercState, unit: MercState, round: number, text: string): void => {
    all.push(unit);
    statsOf(ctx, unit.uid);
    emit({ type: 'spawn', line: `${source.name}: ${text} → ${unit.name} 등장`, round, source: source.uid, sourceHp: source.hp, unit: { ...unit } });
  };
  const trySplit = (target: MercState, round: number): void => {
    const ins = target.monster?.instincts.find((i) => i.type === 'split');
    if (!ins || ins.type !== 'split') return;
    const key = `${target.uid}:split`;
    if ((spawnCount.get(key) ?? 0) >= ins.max) return;
    const childHp = Math.floor(target.hp / 2);
    const u = spawnUnit(idx, squadOf(target), target, target.defId, 0.5, ++serial, childHp);
    if (!u) return;
    spawnCount.set(key, (spawnCount.get(key) ?? 0) + 1);
    u.monster = { ...u.monster!, instincts: [] }; // 분신은 다시 갈라지지 않는다
    u.maxHp = Math.max(u.maxHp, childHp);
    u.hp = childHp;
    target.hp -= childHp;
    announceSpawn(target, u, round, '분열');
  };
  const trySummon = (m: MercState, round: number): void => {
    const ins = m.monster?.instincts.find((i) => i.type === 'summon');
    if (!ins || ins.type !== 'summon') return;
    const key = `${m.uid}:summon`;
    while ((spawnCount.get(key) ?? 0) < ins.max + mods.monsters.summonExtra(m)) {
      const u = spawnUnit(idx, squadOf(m), m, ins.monster, ins.ratio, ++serial);
      if (!u) return; // 자리가 없으면 실패
      spawnCount.set(key, (spawnCount.get(key) ?? 0) + 1);
      u.monster = { ...u.monster!, instincts: [] };
      announceSpawn(m, u, round, '소환');
    }
  };

  /** 이번 라운드에 아직 행동하지 않은 용병 (속박·순서 조작용). 라운드마다 새로 채운다. */
  let queue: MercState[] = [];

  /** 피해 없는 스킬 (버프·디버프·자세) */
  const useSupport = (actor: MercState, skill: SkillDef, round: number): void => {
    const mine = squadOf(actor);
    const foe = enemyOf(mine);
    const mates = mine.members.filter(alive);
    let targets: MercState[] = [];
    switch (skill.targeting) {
      case 'self':
        targets = [actor];
        break;
      case 'line':
        targets = mates.filter((m) => m.row === actor.row);
        break;
      case 'ally_all':
        targets = mates;
        break;
      case 'ally_one': {
        // 자신을 뺀 가장 다친 아군. 혼자면 자신.
        const others = mates.filter((m) => m !== actor);
        const pool = others.length > 0 ? others : mates;
        targets = [pool.reduce((b, m) => (m.hp / m.maxHp < b.hp / b.maxHp ? m : b))];
        break;
      }
      case 'enemy_one': {
        // 아직 행동하지 않은 적 중 가장 빠른 적 (없으면 가장 빠른 적)
        const foes = foe.members.filter(alive);
        const waiting = foes.filter((m) => queue.includes(m));
        const pool = waiting.length > 0 ? waiting : foes;
        targets = pool.length > 0 ? [pool.reduce((b, m) => (mods.stat(m, 'spd', round) > mods.stat(b, 'spd', round) ? m : b))] : [];
        break;
      }
      default:
        targets = [];
    }
    for (const e of skill.effects ?? []) {
      for (const t of targets) {
        if (e.type === 'counter_on_dodge') {
          counters.set(t.uid, round);
          counterPower.set(t.uid, num(e.power, 1));
        } else if (e.type === 'mass_revive') {
          // 쓰러진 아군 전원을 되살린다 (시전자당 한 교전에 1회 — TODO(기획 미정))
          if (t !== actor || reviveUsed.has(actor.uid)) continue;
          reviveUsed.add(actor.uid);
          for (const m of mine.members) {
            if (m.status !== 'wounded' || m.summoned || m.monster) continue;
            const back = Math.max(1, Math.round(m.maxHp * num(e.ratio, 0.5)));
            m.status = 'ok';
            m.hp = back;
            statsOf(ctx, m.uid).downs = Math.max(0, statsOf(ctx, m.uid).downs - 1);
            emit({ type: 'note', line: `${m.name}: 되살아남! (${actor.name}: ${skill.name}, 체력 ${back})`, round, target: m.uid, targetHp: back, amount: back, heal: true, revive: true });
          }
        } else if (e.type === 'shield') {
          const amt = Math.round(actor.maxHp * num(e.ratio, 0));
          shields.set(t.uid, Math.max(shields.get(t.uid) ?? 0, amt));
        } else if (e.type === 'damage_taken_mult') mods.addTakenMult(t.uid, num(e.mult, 1), round, round + num(e.rounds, 1) - 1);
        else if (e.type === 'ally_stat') mods.addTempStat(t.uid, e.stat as StatKey, num(e.add, 0), round, round + num(e.rounds, 1) - 1);
        else if (e.type === 'push_back_order') {
          // 이번 라운드 행동 순서를 맨 뒤로
          const i = queue.indexOf(t);
          if (i >= 0) {
            queue.splice(i, 1);
            queue.push(t);
          }
        }
      }
    }
    emit({
      type: 'buff',
      line: `${actor.name}: ${skill.name} → ${targets.map((t) => t.name).join(', ') || '(대상 없음)'}`,
      round,
      actor: actor.uid,
      skill: skill.id,
      targets: targets.map((t) => t.uid),
    });
  };

  /** 피해 스킬의 대상 목록 (스킬의 대상 모양에 따라) */
  const damageTargets = (actor: MercState, skill: SkillDef, picked: MercState): MercState[] => {
    const foe = enemyOf(squadOf(actor));
    const living = foe.members.filter(alive);
    switch (skill.targeting) {
      case 'enemy_front': {
        const front = living.filter((m) => m.row === 0);
        return front.length > 0 ? front : living;
      }
      case 'enemy_all':
        return living;
      case 'enemy_random': {
        const pool = [...living];
        const out: MercState[] = [];
        for (let i = 0; i < (skill.targets ?? 1) && pool.length > 0; i++) {
          out.push(pool.splice(Math.floor(rng.next() * pool.length), 1)[0]);
        }
        return out;
      }
      default:
        return [picked];
    }
  };

  /** 행동 한 번: 전술로 스킬과 대상을 골라 실행한다. 공격이나 치유를 했으면 그 종류를, 아무것도 못 했으면 null. */
  const act = (actor: MercState, round: number, firstAttackThisRound: boolean, extra: boolean): 'attack' | 'heal' | null => {
    const mine = squadOf(actor);
    const foe = enemyOf(mine);
    const choice = chooseAction(idx, actor, mine, foe, round, mods.disabledSlots(actor));
    if (!choice) return null;
    const skill = idx.skill(choice.skillId);
    let target = find(choice.targetUid);
    // 집중 공격 명령: 피해를 주는 스킬은 모두 체력이 가장 낮은 적 한 명을 노린다
    if (skill.kind === 'damage' && mine.orderEffects.focusFire && (skill.targeting ?? 'single') === 'single') {
      target = pickEnemy('lowest_hp_enemy', legalEnemyTargets(skill, foe)) ?? target;
    }
    // 죽음의 행렬: 체력 비율이 가장 낮은 적을 노린다
    if (skill.kind === 'damage' && effOf(skill, 'target_lowest_ratio')) {
      const pool = legalEnemyTargets(skill, foe).filter((m) => alive(m) && !mods.untargetable(m, round));
      if (pool.length > 0) target = pool.reduce((b, m) => (m.hp / m.maxHp < b.hp / b.maxHp ? m : b));
    }
    if (skill.kind === 'heal' || skill.kind === 'buff') trk(actor.uid).supports += 1;
    let tag = extra ? '(추가)' : '';
    // 대신 맞기·도발: 단일 대상 공격의 대상이 바뀐다
    if (skill.kind === 'damage' && (skill.targeting ?? 'single') === 'single') {
      const legal = legalEnemyTargets(skill, foe);
      const taker = mods.redirectTarget(target, round, (m) => legal.includes(m));
      if (taker) {
        target = taker;
        trk(taker.uid).redirects += 1;
        tag += '[대신 맞기]';
      }
    }

    // 존재 말소: 대상 지정 불가인 적은 피하고 다른 적을 노린다 (다른 적이 없으면 그대로)
    if (skill.kind === 'damage' && (skill.targeting ?? 'single') === 'single' && mods.untargetable(target, round)) {
      const other = pickEnemy('lowest_hp_enemy', legalEnemyTargets(skill, foe).filter((m) => alive(m) && !mods.untargetable(m, round)));
      if (other) target = other;
    }

    if (skill.kind === 'heal') {
      const full = mods.stat(actor, 'atk', round) * skill.power * mods.healMult(actor);
      const heal = (who: MercState, base: number, label: string): void => {
        const amount = Math.max(0, Math.min(Math.round(base), who.maxHp - who.hp));
        who.hp += amount;
        statsOf(ctx, actor.uid).healed += amount;
        trk(actor.uid).healed += amount;
        emit({
          type: 'heal',
          line: `${actor.name}: ${skill.name}${label} → ${who.name} +${amount}`,
          round,
          actor: actor.uid,
          target: who.uid,
          skill: skill.id,
          amount,
          targetHp: who.hp,
        });
      };
      heal(target, full, '');
      // 광역 치유: 대상 외 아군 전체에게 일부 비율로 퍼진다 (TODO(기획 미정): 해석 확인 필요)
      const spread = mods.healSpread(actor);
      if (spread > 0) for (const m of mine.members) if (alive(m) && m !== target) heal(m, full * spread, '(광역)');
      return 'heal';
    }

    if (skill.kind !== 'damage') {
      useSupport(actor, skill, round);
      return null; // 공격도 치유도 아니므로 추가 공격 판정은 없다
    }

    const targets = damageTargets(actor, skill, target);
    const hits = skill.hits ?? 1;
    const splash = effOf(skill, 'column_splash');
    // 직업 규칙: 같은 열의 앞·뒤 적을 동시에 공격하되 위력이 낮다 (파이크맨)
    const colPierce =
      actor.attackRule?.type === 'column_pierce' && skill.id === idx.cls(actor.classId).basicSkill && (skill.targeting ?? 'single') === 'single'
        ? actor.attackRule.mult
        : null;
    const power = colPierce ?? 1;
    let totalDealt = 0;
    // 처치 시 연쇄: 쓰러뜨리면 다음 적에게 곧바로 추가 공격 (한 행동당 최대 max회, 연쇄로 쓰러뜨린 것은 새 연쇄를 만들지 않는다)
    const chain = effOf(skill, 'chain_on_kill');
    let chainsLeft = chain ? Math.max(0, Math.floor(num(chain.max, 1))) : 0;
    for (const t of targets) {
      for (let h = 0; h < hits; h++) {
        if (!alive(t) || !alive(actor)) break;
        const r = strike(actor, t, skill, round, firstAttackThisRound && h === 0, extra, {
          power: skill.power * power,
          tag: hits > 1 ? `${tag}(${h + 1}/${hits})` : tag,
        });
        totalDealt += r.dealt;
        if (colPierce !== null) {
          const other = squadOf(t).members.find((m) => alive(m) && m.col === t.col && m.row !== t.row);
          if (other && alive(actor)) strike(actor, other, skill, round, false, extra, { power: skill.power * power, tag: `${tag}(관통)` });
        }
        // 같은 열 뒷줄에 번지는 피해 (볼트 폭발)
        if (splash && t.row === 0) {
          const behind = squadOf(t).members.find((m) => alive(m) && m.row === 1 && m.col === t.col);
          if (behind) strike(actor, behind, skill, round, false, extra, { power: skill.power * num(splash.mult, 0.5), tag: `${tag}(번짐)` });
        }
        if (r.down && chainsLeft > 0) {
          while (chainsLeft > 0 && alive(actor)) {
            const next = pickEnemy('lowest_hp_enemy', legalEnemyTargets(skill, foe).filter((m) => alive(m) && !mods.untargetable(m, round)));
            if (!next) break;
            chainsLeft -= 1;
            const c = strike(actor, next, skill, round, false, true, { power: skill.power, tag: `${tag}[연쇄]` });
            totalDealt += c.dealt;
            if (!c.down) break;
          }
        }
        if (r.down) break;
      }
    }
    // 일제 공격 (군단관통): 아군 근접 전투원이 같은 열의 적에게 기본 공격을 한 번씩 더한다 (시전자당 한 교전 1회 — TODO(기획 미정))
    if (effOf(skill, 'volley') && alive(actor) && !volleyUsed.has(actor.uid)) {
      volleyUsed.add(actor.uid);
      for (const ally of squadOf(actor).members) {
        if (ally === actor || !alive(ally)) continue;
        const basic = idx.skill(idx.cls(ally.classId).basicSkill);
        if (basic.kind !== 'damage' || basic.reach !== 'melee') continue;
        const foes = targets.filter((m) => alive(m));
        const victim = pickEnemy('lowest_hp_enemy', foes.length > 0 ? foes : legalEnemyTargets(basic, foe).filter((m) => alive(m)));
        if (!victim) break;
        strike(ally, victim, basic, round, false, true, { power: basic.power, tag: '[일제]' });
      }
    }
    // 반동: 준 피해의 일부를 스스로 입는다 (쓰러지지는 않는다)
    const recoil = effOf(skill, 'recoil');
    if (recoil && totalDealt > 0 && alive(actor)) {
      const amount = Math.min(Math.max(1, Math.round(totalDealt * num(recoil.ratio, 0.2))), actor.hp - 1);
      if (amount > 0) {
        actor.hp -= amount;
        statsOf(ctx, actor.uid).taken += amount;
        emit({ type: 'note', line: `${actor.name}: 반동 -${amount}`, round, target: actor.uid, targetHp: actor.hp, amount });
      }
    }
    // 적 속도 감소 (일격): 남은 교전 동안
    const slow = effOf(skill, 'slow_target');
    if (slow && alive(target)) mods.addTempStat(target.uid, 'spd', num(slow.add, -2), round + 1, 99);
    return 'attack';
  };

  const ended = (): boolean => !squadAlive(attacker) || !squadAlive(defender);

  outer: for (let round = 1; round <= rules.engagement.rounds; round++) {
    emit({ type: 'round', round, line: `── ${round}라운드 ──` });
    // 마물 본능: 재생 (라운드 시작에 체력 회복)
    if (mods.monsters.any) {
      for (const m of all) {
        if (!alive(m) || !m.monster) continue;
        const got = Math.min(mods.monsters.regenAmount(m), m.maxHp - m.hp);
        if (got > 0) {
          m.hp += got;
          statsOf(ctx, m.uid).healed += got;
          emit({ type: 'note', line: `${m.name}: 재생 +${got}`, round, target: m.uid, targetHp: m.hp, amount: got, heal: true });
        }
      }
    }
    // 소환: 교전 시작(1라운드)에 부른다
    if (round === 1) for (const m of [...all]) if (alive(m) && m.monster) trySummon(m, round);
    // TODO(기획 미정): 행동 순서 규칙의 패시브 단계(교전 시작 시 발동)는 EngagementMods가 담당한다.
    // 속도 높은 순. 속도가 같으면 공격 측 먼저, 그다음은 편성 순서.
    queue = all
      .map((m, i) => ({ m, i, atk: m.side === attacker.side ? 0 : 1 }))
      .filter((x) => alive(x.m))
      .map((x) => ({ ...x, spd: mods.stat(x.m, 'spd', round) }))
      .sort((a, b) => b.spd - a.spd || a.atk - b.atk || a.i - b.i)
      .map((x) => x.m);

    while (queue.length > 0) {
      const actor = queue.shift()!;
      if (!alive(actor)) continue; // 먼저 움직인 쪽이 쓰러뜨리면 행동 불가
      const did = act(actor, round, true, false);
      if (ended()) {
        reason = 'wiped';
        break outer;
      }
      // 패시브: 매 라운드 첫 공격 뒤 확률로 추가 공격 (난무, 연속 사격). 확률이 없으면 난수를 쓰지 않는다.
      const chance = did === 'attack' ? mods.extraAttackChance(actor) : 0;
      if (chance > 0 && alive(actor) && rng.next() * 100 < chance) {
        act(actor, round, false, true);
        if (ended()) {
          reason = 'wiped';
          break outer;
        }
      }
    }
  }

  if (ctx.progress) {
    for (const [uid, t] of tracks) {
      const p = (ctx.progress[uid] ??= {});
      const colPair = Math.max(0, ...[...t.cols.values()].map((x) => x.size));
      const now: Record<AwakenCounter, number> = { kills: t.kills, dodges: t.dodges, redirects: t.redirects, critMagic: t.critMagic, finishers: t.finishers, healed: t.healed / (all.find((m) => m.uid === uid)?.maxHp ?? 1), column_pair: colPair, hits: t.hits, attacks: t.attacks, supports: t.supports, battle_kills: statsOf(ctx, uid).kills };
      for (const k of Object.keys(now) as AwakenCounter[]) p[k] = Math.max(p[k] ?? 0, now[k]);
    }
  }
  // 소환체·분신은 교전이 끝나면 사라진다
  for (const sq of [attacker, defender]) sq.members = sq.members.filter((m) => !m.summoned);
  const winner = !squadAlive(defender) ? attacker.id : !squadAlive(attacker) ? defender.id : null;
  emit({
    type: 'end',
    line: winner ? `${winner === attacker.id ? attacker.name : defender.name} 승리` : '결판 나지 않음',
    reason,
    winnerSquad: winner,
  });
  return { attackerSquad: attacker.id, defenderSquad: defender.id, startHp, events, log };
}
