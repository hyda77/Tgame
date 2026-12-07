// 용병 정보 창: 레벨·경험치·능력치, 전직 상태, 전직 선택(되돌릴 수 없음)
import Phaser from 'phaser';
import { abilitiesOf, jobOf, jobsOfClass, passiveReady, promote, skillReady } from '../core/jobs';
import { newRecord, pendingPromotion, statsAtLevel, xpToNext } from '../core/progression';
import { equipFromBag, legendaryOf, nextStageHint, unequipToBag } from '../core/legendary';
import type { JobDef, MercRecord } from '../core/types';
import { data, idx, save, session } from './context';
import { C, H, T, W, txt } from './theme';
import { makeButton } from './ui';

const READY_TAG = '  (효과 준비 중)';

/** 받침에 맞는 조사: 받침이 없거나 ㄹ이면 '로', 그 밖에는 '으로' */
function euro(word: string): string {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (code < 0 || code > 11171) return '(으)로';
  const jong = code % 28;
  return jong === 0 || jong === 8 ? '로' : '으로';
}

/** 테스트용: 레벨을 바로 바꿔 전직을 시험해 볼 수 있게 한다. (TODO: 정식 버전에서는 없앤다) */
function testSetLevel(rec: MercRecord, level: number): MercRecord {
  const rules = data.progression;
  const next = { ...rec, level, xp: 0 };
  if (level < rules.promotionLevels[0]) {
    next.promotionStage = 0;
    next.jobId = null;
  } else if (level < rules.promotionLevels[1]) {
    next.promotionStage = Math.min(next.promotionStage, 1);
  }
  return next;
}

export function openMercInfo(scene: Phaser.Scene, defId: string, onClose: () => void): void {
  const layer = scene.add.container(0, 0).setDepth(90);
  layer.add(scene.add.rectangle(0, 0, W, H, 0x0c0a08, 1).setOrigin(0, 0).setInteractive());
  let body: Phaser.GameObjects.Container | null = null;
  /** 전직 확인 단계: 고른 직업 (null이면 목록 단계) */
  let confirming: JobDef | null = null;
  let message = '';

  const close = (): void => {
    layer.destroy();
    onClose();
  };
  const commit = (rec: MercRecord): void => {
    session.records = { ...session.records, [defId]: rec };
    save();
    draw();
  };

  const draw = (): void => {
    body?.destroy();
    const b = scene.add.container(0, 0);
    body = b;
    layer.add(b);
    const def = idx.merc(defId);
    const cls = idx.cls(def.classId);
    const rec = session.records[defId] ?? newRecord(def);
    const st = statsAtLevel(idx, def, rec.level);
    const pending = pendingPromotion(data.progression, rec);
    const job = jobOf(idx, rec);
    const need = xpToNext(data.progression, rec.level);
    let y = 10;
    let X = 12;
    const CWd = (W - 36) / 2;
    const add = (t: Phaser.GameObjects.Text, gap = 6): void => {
      b.add(t);
      y += t.height + gap;
    };
    const wrap = { wordWrap: { width: CWd }, lineSpacing: 2 };

    add(txt(scene, X, y, `${def.isHero ? '★' : ''}${def.name}  ${cls.name}${job ? ' · ' + job.name : ''}`, 17, def.isHero ? T.accent : T.text), 2);
    add(txt(scene, X, y, `Lv${rec.level}   경험치 ${need === Infinity ? '최고 레벨' : `${rec.xp} / ${need}`}`, 12, T.dim), 6);
    add(txt(scene, X, y, `체력 ${st.maxHp} · 공격 ${st.atk} · 방어 ${st.def} · 마법 방어 ${st.mdef}\n속도 ${st.spd} · 이동력 ${st.move} · 치명타 ${st.crit}% · 회피 ${st.eva}%${def.isHero ? `\n지휘력 ${def.command ?? 0}` : ''}`, 11, T.text, wrap), 10);

    // ── 전직 상태 ──
    const ab = abilitiesOf(idx, rec);
    if (job) {
      add(txt(scene, X, y, `전직: ${job.name}`, 12, T.accent), 2);
      add(txt(scene, X, y, job.description, 10, T.dim, wrap), 4);
      for (const p of ab.passives) {
        add(txt(scene, X, y, `패시브 ${p.name}${passiveReady(p) ? '' : READY_TAG}\n${p.description}`, 10, passiveReady(p) ? T.text : T.dim, wrap), 3);
      }
      for (const s of ab.actives) {
        add(txt(scene, X, y, `전술 스킬 ${s.name}${skillReady(s) ? '' : READY_TAG}\n${s.description}\n(전투 중 조건이 맞으면 자동으로 사용)`, 10, skillReady(s) ? T.text : T.dim, wrap), 3);
      }
      if (rec.promotionStage < 2) {
        const nextLv = data.progression.promotionLevels[rec.promotionStage];
        add(txt(scene, X, y, `Lv${nextLv}에 성장 2단계: ${idx.passive(job.stage2Passive).name} (패시브), ${idx.skill(job.stage2Active).name} (전술 스킬)`, 10, T.dim, wrap), 6);
      }
    } else {
      add(txt(scene, X, y, `전직 전 · Lv${data.progression.promotionLevels[0]}에 ${jobsOfClass(data, def.classId).map((j) => j.name).join(' / ')} 중 하나로 전직 (되돌릴 수 없음)`, 10, T.dim, wrap), 6);
    }

    // ── 전직 선택 (오른쪽 칸) ──
    X = 24 + CWd;
    y = 10;
    if (pending === 0 && !job) {
      if (confirming) {
        const j = confirming;
        add(txt(scene, X, y, `정말 ${j.name}${euro(j.name)} 전직할까요?`, 13, T.accent), 2);
        add(txt(scene, X, y, '한 번 고르면 되돌릴 수 없습니다.', 11, T.bad), 8);
        const yes = makeButton(scene, X, y, 150, 32, `${j.name}${euro(j.name)} 전직`, () => {
          const r = promote(idx, rec, j.id);
          confirming = null;
          if (r.ok) {
            message = `${j.name}${euro(j.name)} 전직했습니다!`;
            commit(r.record);
          } else {
            message = r.reason;
            draw();
          }
        }, { fill: C.accent, color: '#1a1208', size: 12 });
        const no = makeButton(scene, X + 158, y, CWd - 158, 32, '다시 고르기', () => {
          confirming = null;
          draw();
        }, { size: 12 });
        b.add([yes.box, yes.label, no.box, no.label]);
        y += 40;
      } else {
        add(txt(scene, X, y, '전직 선택 (되돌릴 수 없음)', 13, T.accent), 4);
        for (const j of jobsOfClass(data, def.classId)) {
          const p1 = idx.passive(j.promotionPassive);
          const btn = makeButton(scene, X, y, CWd, 62, '', () => {
            confirming = j;
            draw();
          }, { fill: C.panel2 });
          btn.label.setVisible(false);
          b.add([btn.box, btn.label]);
          b.add(txt(scene, X + 8, y + 4, `${j.name}${j.noAttack ? '  (공격 능력 없음)' : ''}`, 13, T.text));
          b.add(txt(scene, X + 8, y + 21, j.description, 9, T.dim, { wordWrap: { width: CWd - 16 } }));
          b.add(txt(scene, X + 8, y + 44, `패시브 ${p1.name}: ${p1.description}${passiveReady(p1) ? '' : READY_TAG}`, 9, passiveReady(p1) ? T.good : T.dim, { wordWrap: { width: CWd - 16 } }));
          y += 68;
        }
      }
    } else if (pending === 1 && job) {
      add(txt(scene, X, y, '성장 2단계를 받을 수 있습니다!', 13, T.accent), 4);
      const go = makeButton(scene, X, y, CWd, 32, '성장 2단계 받기', () => {
        const r = promote(idx, rec);
        if (r.ok) {
          message = '성장 2단계: 특수 패시브와 전술 스킬을 얻었습니다!';
          commit(r.record);
        } else {
          message = r.reason;
          draw();
        }
      }, { fill: C.accent, color: '#1a1208', size: 13 });
      b.add([go.box, go.label]);
      y += 40;
    }
    // ── 레전더리 무기 (07-items.md): 성장 기록은 장비에 붙는다 ──
    const lgBtn = (label: string, onClick: () => void, w = CWd): void => {
      const bt = makeButton(scene, X, y, w, 26, label, onClick, { size: 11 });
      b.add([bt.box, bt.label]);
      y += 30;
    };
    if (rec.weapon) {
      const ld = legendaryOf(data, rec.weapon.id);
      add(txt(scene, X, y, `레전더리 ${ld.name}  ${rec.weapon.stage}단계  · ${nextStageHint(data, rec.weapon)}`, 11, T.accent, wrap), 1);
      add(txt(scene, X, y, `${ld.skillName}: ${idx.passive(ld.stagePassives[rec.weapon.stage - 1]).description}`, 10, T.text, wrap), 3);
      lgBtn('장비 벗기 (기록은 장비에 남음)', () => {
        const r = unequipToBag(session.records, session.bag, defId);
        if (r) {
          session.bag = r.bag;
          message = `${ld.name}을(를) 벗었습니다. 성장 기록은 그대로 남습니다.`;
          commit(r.records[defId]);
        }
      });
    } else {
      for (const w of session.bag.filter((x) => legendaryOf(data, x.id).classId === def.classId)) {
        const ld = legendaryOf(data, w.id);
        lgBtn(`${ld.name} 끼기 (${w.stage}단계 · ${ld.skillName})`, () => {
          const r = equipFromBag(data, session.records, session.bag, defId, def.classId, w.id);
          if (r) {
            session.bag = r.bag;
            message = `${ld.name}을(를) 꼈습니다.`;
            commit(r.records[defId]);
          }
        });
      }
    }
    if (message) b.add(txt(scene, X, y, message, 11, T.good, wrap));

    // ── 아래(오른쪽 칸): 테스트 도구와 닫기 ──
    const RX = 24 + CWd;
    const ty = H - 84;
    b.add(txt(scene, RX, H - 142, '테스트용 (정식 버전에서는 없어집니다)', 9, T.dim));
    const levels = [1, data.progression.promotionLevels[0], data.progression.promotionLevels[1]];
    const lw = (CWd - 8) / 3;
    levels.forEach((lv, i) => {
      const t = makeButton(scene, RX + i * (lw + 4), ty, lw, 26, `레벨 ${lv}로`, () => {
        confirming = null;
        message = `레벨을 ${lv}로 바꿨습니다.`;
        commit(testSetLevel(rec, lv));
      }, { size: 11, color: T.dim });
      b.add([t.box, t.label]);
    });
    const giveBtn = makeButton(scene, RX, H - 120, CWd, 26, '[시험] 레전더리 7종 모두 받기', () => {
      const owned = new Set([...session.bag.map((x) => x.id), ...Object.values(session.records).flatMap((r) => (r.weapon ? [r.weapon.id] : []))]);
      for (const l of data.legendaries) if (!owned.has(l.id)) session.bag = [...session.bag, { id: l.id, stage: 1, kills: 0, commanderKills: 0, bossKills: 0 }];
      message = '레전더리 7종을 가방에 넣었습니다.';
      commit(rec);
    }, { size: 11, color: T.dim });
    b.add([giveBtn.box, giveBtn.label]);
    const done = makeButton(scene, RX, H - 46, CWd, 36, '닫기', close, { fill: C.accent, color: '#1a1208', size: 14 });
    b.add([done.box, done.label]);
  };
  draw();
}
