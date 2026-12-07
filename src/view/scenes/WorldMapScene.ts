// 큰 지도: 마을을 눌러 이동하면 거리만큼 날이 흐르고 급여가 나간다. 마을에서 계약을 받으면 편성 화면으로 간다.
import Phaser from 'phaser';
import { battleReward } from '../../core/money';
import { validateFormation } from '../../core/formation';
import { completeTravel, offersAt } from '../../state/session';
import { buildStage } from '../../core/contractgen';
import { RISK_NAMES, riskTier, winRateRange } from '../../core/briefing';
import { runSimulation } from '../../core/simulate';
import { ambushRoll, contractMult, contractStatus, contractsAt, travelCost, travelDays } from '../../core/worldmap';
import { data, idx, save, session } from '../context';
import { C, H, T, W, setupCamera, txt } from '../theme';
import { makeButton } from '../ui';

const MAP_W = 380;
const PX = MAP_W + 20;
const K = 0.68; // 마을 좌표(데이터) → 지도 판 좌표

export class WorldMapScene extends Phaser.Scene {
  private layer!: Phaser.GameObjects.Container;
  private sel: string = '';
  private note = '';
  /** 계약 위험도 계산 결과 (편성·계약이 바뀌면 키가 달라져 무시된다) */
  private risk = new Map<string, string>();

  constructor() {
    super('WorldMap');
  }

  create(): void {
    setupCamera(this);
    this.sel = session.townId;
    this.render();
  }

  private levels(): number[] {
    return session.formation.flatMap((s) => s.members).map((m) => session.records[m.merc]?.level ?? 1);
  }

  private render(): void {
    this.layer?.destroy();
    const L = this.add.container(0, 0);
    this.layer = L;
    const wm = data.worldmap;
    const town = (id: string) => wm.towns.find((t) => t.id === id)!;

    L.add(txt(this, 12, 8, `${wm.region.name}`, 16, T.accent));
    L.add(txt(this, 12 + wm.region.name.length * 17 + 8, 12, `${wm.region.terrain} · ${session.day}일째 · ${session.money}G`, 11, T.dim));

    // 지도 판
    L.add(this.add.rectangle(8, 34, MAP_W, H - 42, 0x2a3326).setOrigin(0, 0).setStrokeStyle(1, C.line));
    const g = this.add.graphics();
    L.add(g);
    for (const r of wm.roads) {
      const a = town(r.a);
      const b = town(r.b);
      g.lineStyle(3, 0x8a7a55, 1).lineBetween(8 + a.x * K, a.y, 8 + b.x * K, b.y);
      L.add(txt(this, 8 + ((a.x + b.x) / 2) * K, (a.y + b.y) / 2 - 8, `${r.days}일`, 10, T.dim).setOrigin(0.5));
    }
    for (const t of wm.towns) {
      const x = 8 + t.x * K;
      const here = t.id === session.townId;
      const picked = t.id === this.sel;
      const dot = this.add.circle(x, t.y, here ? 13 : 10, here ? C.accent : C.panel2).setStrokeStyle(picked ? 3 : 1, picked ? 0xffffff : C.line).setInteractive({ useHandCursor: true });
      dot.on('pointerdown', () => {
        this.sel = t.id;
        this.note = '';
        this.render();
      });
      L.add(dot);
      L.add(txt(this, x, t.y + 18, t.name, 11, T.text).setOrigin(0.5, 0));
      const n = contractsAt(data, t.id, session.doneContracts).length + (session.offers[t.id] ? session.offers[t.id].list.filter((c) => !session.doneContracts.has(c.id)).length : wm.generator.towns[t.id]?.count ?? 0);
      if (n > 0) {
        L.add(this.add.circle(x + 11, t.y - 11, 8, C.bad).setStrokeStyle(1, 0xffffff));
        L.add(txt(this, x + 11, t.y - 11, String(n), 10, '#ffffff').setOrigin(0.5));
      }
    }

    // 오른쪽: 고른 마을 정보
    const t = town(this.sel);
    L.add(txt(this, PX, 36, t.name, 16, T.text));
    L.add(txt(this, PX, 60, t.desc, 11, T.dim, { wordWrap: { width: W - PX - 12 }, lineSpacing: 2 }));
    let y = 92;
    const mk = (label: string, fn: () => void, o: object = {}, h = 30) => {
      const b = makeButton(this, PX, y, W - PX - 12, h, label, fn, { size: 12, ...o });
      L.add([b.box, b.label]);
      y += h + 6;
    };
    if (this.sel === session.townId) {
      const cs = [...offersAt(session, data, this.sel), ...contractsAt(data, this.sel, session.doneContracts)];
      if (cs.length === 0) L.add(txt(this, PX, y, '지금 받을 수 있는 계약이 없습니다.', 11, T.dim));
      for (const c of cs) {
        if (c.gen) idx.registerStage(buildStage(data, c)); // 보수·위험도 계산에 스테이지가 필요하다
        const status = contractStatus(c, session.doneContracts);
        L.add(txt(this, PX, y, `[${wm.types[c.type].name}] ${c.name}`, 12, T.accent));
        y += 17;
        if (status !== 'open' || !c.stageId) {
          const why = status === 'locked' ? `계약 ${c.unlock!.done}개를 끝내면 열립니다. (지금 ${session.doneContracts.size}개)` : '준비 중인 계약입니다.';
          L.add(txt(this, PX, y, `${c.client} · 권장 Lv${c.level}\n${why}`, 10, T.dim, { lineSpacing: 2 }));
          y += 38;
          continue;
        }
        const stageId = c.stageId;
        const reward = Math.round(battleReward(data, stageId, true, false, contractMult(data, c)));
        L.add(txt(this, PX, y, `${c.client} · 권장 Lv${c.level} · 보수 약 ${reward}G`, 10, T.dim));
        y += 14;
        const rkey = `${c.id}|${JSON.stringify(session.formation)}`;
        L.add(txt(this, PX, y, this.risk.get(rkey) ?? '위험도: 아직 계산 안 함', 10, T.text));
        y += 16;
        const bw = W - PX - 12;
        const calc = makeButton(this, PX, y, Math.round(bw * 0.4), 24, '위험도 계산', () => {
          this.risk.set(rkey, '계산 중…');
          this.render();
          this.time.delayedCall(40, () => {
            const r = runSimulation(data, stageId, session.formation, 20, session.nextSeed, session.records);
            const [lo, hi] = winRateRange(r.winRate, 20);
            this.risk.set(rkey, `위험도: ${RISK_NAMES[riskTier(r.winRate)]} (승률 ${lo}~${hi}%${c.type === 'escort' ? ', 호위는 낮게 나옴' : ''})`);
            this.render();
          });
        }, { size: 11 });
        const take = makeButton(this, PX + Math.round(bw * 0.42), y, Math.round(bw * 0.58), 24, '이 계약 받기', () => {
          if (c.gen) {
            idx.registerStage(buildStage(data, c));
            session.active = c;
          }
          session.contractId = c.id;
          session.stageId = stageId;
          save();
          this.scene.start('Formation');
        }, { size: 12, fill: C.accent, color: '#1a1208' });
        L.add([calc.box, calc.label, take.box, take.label]);
        y += 36;
      }
    } else {
      const days = travelDays(data, session.townId, this.sel);
      const cost = days === null ? 0 : travelCost(data, this.levels(), days);
      if (days === null) L.add(txt(this, PX, y, '길이 이어져 있지 않습니다.', 11, T.bad));
      else {
        L.add(txt(this, PX, y, `${days}일 걸립니다. 급여 약 −${cost}G`, 12, T.text));
        y += 24;
        mk(`${t.name}(으)로 이동`, () => {
          // 길 위 습격: 하루마다 확률. 편성이 안 되어 있으면 싸울 수 없으니 습격은 피한 것으로 한다.
          const canFight = validateFormation(idx, session.formation).length === 0;
          if (canFight && ambushRoll(data, days, session.nextSeed + session.day * 31)) {
            session.ambush = { to: this.sel, days, cost };
            session.stageId = data.worldmap.ambush.stageId;
            session.contractId = null;
            session.nextSeed++;
            save();
            this.scene.start('Battle');
            return;
          }
          completeTravel(session, this.sel, days, cost);
          this.note = `${days}일 걸려 ${t.name}에 도착했습니다.`;
          save();
          this.render();
        }, { fill: C.accent, color: '#1a1208' });
      }
    }
    if (this.note) L.add(txt(this, PX, H - 76, this.note, 11, T.good, { wordWrap: { width: W - PX - 12 } }));
    const back = makeButton(this, PX, H - 40, W - PX - 12, 32, '편성 화면으로', () => this.scene.start('Formation'), { size: 12 });
    L.add([back.box, back.label]);
  }
}
