// 교전 연출: 두 부대의 진형을 위아래로 보여주고, 교전 기록을 하나씩 재생한다.
// 규칙(core)이 이미 계산해 둔 결과(EngagementResult)를 보여주기만 한다.
import Phaser from 'phaser';
import type { EngagementEvent, EngagementResult, MercState, SquadState } from '../core/types';
import { drawArt } from './art';
import { data, idx } from './context';
import { C, H, T, W, txt } from './theme';
import { drawHpBar, makeButton } from './ui';

const CELL_W = 100;
const CELL_H = 62;
const GAP = 4;
const GRID_X = (W - (3 * CELL_W + 2 * GAP)) / 2;
// 위: 적 (뒷줄이 맨 위, 앞줄이 가운데 쪽) / 아래: 아군 (앞줄이 가운데 쪽, 뒷줄이 맨 아래)
const ROW_Y = { topBack: 70, topFront: 70 + CELL_H + GAP, bottomFront: 70 + 2 * (CELL_H + GAP) + 26, bottomBack: 70 + 3 * (CELL_H + GAP) + 26 };

interface Cell {
  m: MercState;
  box: Phaser.GameObjects.Container;
  rect: Phaser.GameObjects.Rectangle;
  hpG: Phaser.GameObjects.Graphics;
  hpText: Phaser.GameObjects.Text;
  hp: number;
  baseX: number;
  baseY: number;
  isTop: boolean;
}

export class EngagementView {
  private layer!: Phaser.GameObjects.Container;
  private cells = new Map<string, Cell>();
  private logText!: Phaser.GameObjects.Text;
  private roundText!: Phaser.GameObjects.Text;
  private logLines: string[] = [];
  private speed = 1;
  private skipping = false;

  constructor(
    private scene: Phaser.Scene,
    private result: EngagementResult,
    private attacker: SquadState,
    private defender: SquadState,
  ) {}

  /** 재생이 끝나고 사용자가 '확인'을 누르면 끝나는 약속 */
  async play(): Promise<void> {
    this.build();
    this.say(`${this.attacker.name} → ${this.defender.name} 교전 시작`);
    await this.wait(350);
    for (const e of this.result.events) {
      if (this.skipping) this.applyInstant(e);
      else await this.animate(e);
    }
    await this.showEnd();
  }

  // ───────── 화면 만들기 ─────────

  private build(): void {
    const s = this.scene;
    this.layer = s.add.container(0, 0).setDepth(60);
    const dim = s.add.rectangle(0, 0, W, H, 0x0c0a08, 1).setOrigin(0, 0).setInteractive();
    this.layer.add(dim);
    const enemy = this.attacker.side === 'enemy' ? this.attacker : this.defender;
    const player = this.attacker.side === 'enemy' ? this.defender : this.attacker;
    this.layer.add(txt(s, 12, 10, enemy.name, 14, T.bad));
    this.layer.add(txt(s, W - 12, 10, `${this.attacker.name} 공격`, 11, T.dim).setOrigin(1, 0));
    this.layer.add(txt(s, 12, ROW_Y.bottomBack + CELL_H + 8, player.name, 14, T.accent));
    this.roundText = txt(s, W / 2, ROW_Y.topFront + CELL_H + 8, '', 13, T.text).setOrigin(0.5, 0);
    this.layer.add(this.roundText);

    this.addSquad(enemy, true);
    this.addSquad(player, false);

    this.logText = txt(s, 12, 420, '', 11, T.dim, { wordWrap: { width: W - 24 }, lineSpacing: 2 });
    this.layer.add(this.logText);

    const speed = makeButton(s, 12, H - 40, 100, 30, '속도 ×1', () => {
      this.speed = this.speed === 1 ? 2 : this.speed === 2 ? 4 : 1;
      speed.setLabel(`속도 ×${this.speed}`);
    }, { size: 12 });
    const skip = makeButton(s, 120, H - 40, 100, 30, '건너뛰기', () => {
      this.skipping = true;
    }, { size: 12 });
    this.layer.add([speed.box, speed.label, skip.box, skip.label]);
  }

  private addSquad(sq: SquadState, isTop: boolean): void {
    const s = this.scene;
    for (const m of sq.members) {
      const row = isTop ? (m.row === 1 ? ROW_Y.topBack : ROW_Y.topFront) : m.row === 0 ? ROW_Y.bottomFront : ROW_Y.bottomBack;
      const x = GRID_X + m.col * (CELL_W + GAP);
      const bg = s.add.rectangle(0, 0, CELL_W, CELL_H, C.panel).setOrigin(0, 0).setStrokeStyle(1, C.line);
      const rect = drawArt(s, data, m.art, 18, 20, 26);
      const name = txt(s, 36, 6, `${m.isHero ? '★' : ''}${m.name}`, 12, T.text);
      const cls = txt(s, 36, 22, idx.cls(m.classId).name, 10, T.dim);
      const hpG = s.add.graphics();
      const hp = this.result.startHp[m.uid] ?? m.hp;
      const hpText = txt(s, CELL_W - 6, 36, '', 10, T.text).setOrigin(1, 0);
      const box = s.add.container(x, row, [bg, rect, name, cls, hpG, hpText]);
      this.layer.add(box);
      const cell: Cell = { m, box, rect, hpG, hpText, hp, baseX: x, baseY: row, isTop };
      this.cells.set(m.uid, cell);
      this.drawHp(cell);
    }
  }

  private drawHp(c: Cell): void {
    c.hpG.clear();
    drawHpBar(c.hpG, 6, 51, CELL_W - 12, 6, c.hp / c.m.maxHp);
    c.hpText.setText(c.hp > 0 ? `${c.hp}/${c.m.maxHp}` : '중상');
    c.hpText.setColor(c.hp > 0 ? T.text : T.bad);
    c.hpText.setPosition(CELL_W - 6, 36);
    c.box.setAlpha(c.hp > 0 ? 1 : 0.45);
  }

  private say(line: string): void {
    this.logLines.push(line);
    this.logText.setText(this.logLines.slice(-9).join('\n'));
  }

  // ───────── 재생 ─────────

  private wait(ms: number): Promise<void> {
    const t = this.skipping ? 0 : ms / this.speed;
    return new Promise((res) => this.scene.time.delayedCall(Math.max(1, t), res));
  }

  private tween(config: Phaser.Types.Tweens.TweenBuilderConfig): Promise<void> {
    return new Promise((res) => {
      this.scene.tweens.add({ ...config, duration: (config.duration as number) / this.speed, onComplete: () => res() });
    });
  }

  private async animate(e: EngagementEvent): Promise<void> {
    if (e.type === 'round') {
      this.roundText.setText(`${e.round}라운드`);
      this.say(e.line);
      await this.wait(300);
      return;
    }
    if (e.type === 'end') {
      this.say(e.line);
      return;
    }
    const actor = this.cells.get(e.actor)!;
    const target = this.cells.get(e.target)!;
    const dir = target.baseY === actor.baseY ? 0 : target.baseY > actor.baseY ? 1 : -1;
    // 공격 직전 짧은 멈춤 + 앞으로 내딛기
    actor.box.setDepth(2);
    await this.tween({ targets: actor.box, y: actor.baseY + dir * 12, duration: 110, ease: 'Sine.easeOut', yoyo: true });
    actor.box.setDepth(0);
    this.say(e.line);
    if (e.type === 'attack') {
      target.hp = e.targetHp;
      this.flash(target);
      this.popup(target, `-${e.damage}${e.mult > 1.001 ? '▲' : e.mult < 0.999 ? '▼' : ''}`, '#ff8a7a');
      this.drawHp(target);
      await this.shake(target);
    } else {
      target.hp = e.targetHp;
      this.popup(target, `+${e.amount}`, '#8fd37f');
      this.drawHp(target);
      await this.wait(200);
    }
    await this.wait(160);
  }

  private flash(c: Cell): void {
    const orig = c.rect.fillColor;
    c.rect.setFillStyle(0xffffff);
    this.scene.time.delayedCall(90 / this.speed, () => c.rect.setFillStyle(orig));
  }

  private shake(c: Cell): Promise<void> {
    return this.tween({ targets: c.box, x: c.baseX + 5, duration: 45, yoyo: true, repeat: 2, ease: 'Linear' }).then(() => {
      c.box.x = c.baseX;
    });
  }

  private popup(c: Cell, s: string, color: string): void {
    const t = txt(this.scene, c.baseX + CELL_W / 2, c.baseY + 14, s, 18, color, { fontStyle: 'bold', stroke: '#000000', strokeThickness: 3 }).setOrigin(0.5);
    this.layer.add(t);
    this.scene.tweens.add({ targets: t, y: t.y - 26, alpha: 0, duration: 650 / this.speed, ease: 'Cubic.easeOut', onComplete: () => t.destroy() });
  }

  /** 건너뛰기: 연출 없이 결과만 반영 */
  private applyInstant(e: EngagementEvent): void {
    this.say(e.line);
    if (e.type === 'attack' || e.type === 'heal') {
      const t = this.cells.get(e.target)!;
      t.hp = e.targetHp;
      this.drawHp(t);
    }
    if (e.type === 'round') this.roundText.setText(`${e.round}라운드`);
  }

  private showEnd(): Promise<void> {
    return new Promise((res) => {
      const end = this.result.events.at(-1)!;
      const label = end.type === 'end' ? end.line : '';
      this.layer.add(txt(this.scene, W / 2, 380, label, 14, T.accent, { fontStyle: 'bold' }).setOrigin(0.5, 0));
      const ok = makeButton(this.scene, W - 12 - 120, H - 40, 120, 30, '확인', () => {
        this.layer.destroy();
        res();
      }, { fill: C.accent, color: '#1a1208', size: 13 });
      this.layer.add([ok.box, ok.label]);
    });
  }
}
