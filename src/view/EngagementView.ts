// 교전 연출 (횡스크롤): 왼쪽에 아군, 오른쪽에 적이 마주 서서 싸운다. (유니콘 오버로드식)
// 앞줄이 가운데에 가깝고, 3칸은 위아래로 엇갈려 선다.
// 규칙(core)이 이미 계산해 둔 결과(EngagementResult)를 보여주기만 한다.
// 좌표는 전부 아래 상수에서 나온다 (나중에 가로 화면으로 바꿀 때 여기만 고치면 된다).
import Phaser from 'phaser';
import type { EngagementEvent, EngagementResult, MercState, SquadState } from '../core/types';
import { artColor } from './art';
import { data, idx } from './context';
import { C, H, SCALE, T, W, render, txt } from './theme';
import { headFor } from '../core/appearance';
import { HEAD_COUNT, animFor, hasBody, makePuppet, type ModularPuppet } from './modular';
import { HEAD_VARIANTS, hasPixel, makePixelPuppet } from './pixel';
import { hasNative, makeNativePuppet, nativeAttack } from './pixelNative';
import { drawHpBar, makeButton } from './ui';
import { STAGE_TINT, addBloom, buildStage } from './stage';

/** 교전 무대는 가로 화면(PC 목표). 교전 중에만 화면을 가로로 바꾸고, 끝나면 세로로 되돌린다. */
const SW = 640;
const SH = 360;
const SCENE_H = SH;
const UNIT_W = 30;
const UNIT_H = 36;
/** 체력 줄은 발 바로 아래에 둔다 (칸 중심 기준). 이름은 그림이 가려지지 않게 화면에 그리지 않는다 */
const LAB_Y = 20;
/** 그림이 있는 용병의 키(칸 중심 기준 위로 얼마나 솟는지는 SPR_TOP) */
const SPR_H = 74;
const SPR_TOP = -54;
/** 도트 원화(키가 더 큼)의 머리 위 끝 */
const NATIVE_TOP = -64;
/** 칸별 자리 [x, 발 y]: 줄 맞추지 않고 앞뒤 깊이와 간격을 일부러 들쭉날쭉하게 둔다. 아군은 왼쪽, 적은 오른쪽(서로 다르게). */
/** 발 위치(무대 좌표). 팀이 앞쪽을 향한 대각선 화살표 모양으로 서고, 앞뒤로 조금 겹쳐도 된다 */
const SLOTS: Record<'left'|'right', Array<Array<[number,number]>>> = {
  left:  [[[246,214],[212,282],[266,342]], [[98,186],[68,252],[100,336]]],
  right: [[[394,222],[428,290],[374,346]], [[544,182],[572,248],[540,338]]],
};
/** 공격 때 적 앞에 서는 거리: 근접은 바싹, 중거리(창)는 떨어져서, 침투(도적)는 파고들어 */
const MAX_RENDER_H = 1440;
const STRIKE_GAP: Record<string, number> = { melee: 58, mid: 100, infiltrate: 44 };

type Side = 'left' | 'right';

interface Cell {
  m: MercState;
  side: Side;
  box: Phaser.GameObjects.Container;
  body: Phaser.GameObjects.Rectangle;
  /** 그림(모듈식 캐릭터)이 있으면 네모 대신 이걸 움직인다 */
  pup?: ModularPuppet;
  /** 칸 중심에서 머리 위 끝까지(음수). 체력바·글자 위치 기준 */
  top: number;
  /** 이름·체력 표시: 유닛 그림 위에 겹치지 않게 따로 맨 위 층에 둔다 */
  lab: Phaser.GameObjects.Container;
  hpG: Phaser.GameObjects.Graphics;
  hpText: Phaser.GameObjects.Text;
  hp: number;
  baseX: number;
  baseY: number;
  color: number;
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
    this.landscape();
    this.build();
    this.say(`${this.attacker.name} → ${this.defender.name} 교전 시작`);
    await this.wait(400);
    for (const e of this.result.events) {
      if (this.skipping) this.applyInstant(e);
      else await this.animate(e);
    }
    await this.showEnd();
  }

  private zoom = SCALE;
  private removeBloom?: () => void;
  private onWindowResize = (): void => this.fitStage();

  /** 창의 실제 화면 픽셀 크기에 맞춰 16:9 무대를 그린다 (늘리지 않아서 도트가 깨지지 않는다) */
  private fitStage(): void {
    const dpr = window.devicePixelRatio || 1;
    const availW = Math.floor(window.innerWidth * dpr);
    const availH = Math.floor(window.innerHeight * dpr);
    // 4K 같은 아주 큰 화면은 1440 높이까지만 그리고 브라우저가 늘려 보여준다 (그래픽 부담을 덜기 위해)
    const h = Math.max(SH, Math.min(MAX_RENDER_H, availH, Math.floor((availW * SH) / SW)));
    const w = Math.round((h * SW) / SH);
    this.zoom = h / SH;
    this.portraitMul = availH > availW * 1.1 ? 1.45 : 1;
    render.scale = Math.max(1, Math.ceil(this.zoom));
    this.scene.scale.setGameSize(w, h);
    this.scene.cameras.main.setZoom(this.zoom).setSize(w, h).centerOn(SW / 2, SH / 2);
  }

  /** 화면을 가로 무대로 바꾼다 */
  private landscape(): void {
    this.fitStage();
    this.removeBloom = addBloom(this.scene);
    window.addEventListener('resize', this.onWindowResize);
  }

  /** 교전이 끝나면 원래 세로 화면으로 되돌린다 */
  private portrait(): void {
    window.removeEventListener('resize', this.onWindowResize);
    this.removeBloom?.();
    render.scale = SCALE;
    this.scene.scale.setGameSize(W * SCALE, H * SCALE);
    this.scene.cameras.main.setZoom(SCALE).setSize(W * SCALE, H * SCALE).centerOn(W / 2, H / 2);
  }

  // ───────── 화면 만들기 ─────────

  /** 가장자리 어둠(비네트) */
  private vignette(): Phaser.GameObjects.Graphics {
    const g = this.scene.add.graphics();
    // 위쪽 글자가 밝은 하늘에서도 읽히게 위를 살짝 어둡게
    for (let i = 0; i < 30; i++) g.fillStyle(0x0a0c14, 0.018).fillRect(0, 0, SW, 8 + i * 2);
    for (let i = 0; i < 8; i++) {
      const a = 0.09 * (1 - i / 8);
      g.fillStyle(0x000000, a).fillRect(0, 0, 10 + i * 6, SCENE_H).fillRect(SW - 10 - i * 6, 0, 10 + i * 6, SCENE_H);
      g.fillStyle(0x000000, a * 0.8).fillRect(0, SCENE_H - 8 - i * 5, SW, 8 + i * 5);
    }
    return g;
  }

  private build(): void {
    const s = this.scene;
    this.layer = s.add.container(0, 0).setDepth(60);
    this.layer.add(s.add.rectangle(0, 0, SW, SH, 0x0c0a08, 1).setOrigin(0, 0).setInteractive());

    // 배경: 하늘·원경·땅·앞쪽 장식 (stage.ts) + 가장자리 어둠
    const stage = buildStage(s, this.layer);
    const bg = s.add.graphics();
    this.layer.add(bg);
    this.layer.add(this.vignette());

    const player = this.attacker.side === 'player' ? this.attacker : this.defender;
    const enemy = this.attacker.side === 'player' ? this.defender : this.attacker;
    const atkMark = (sq: SquadState) => (sq === this.attacker ? '⚔ ' : '');
    const nameL = txt(s, 10, 8, `${atkMark(player)}${player.name}`, 13, T.accent);
    const nameR = txt(s, SW - 124, 8, `${atkMark(enemy)}${enemy.name}`, 13, T.bad).setOrigin(1, 0);
    this.layer.add([nameL, nameR]);
    this.roundText = txt(s, SW / 2, 6, '', 16, T.text, { fontStyle: 'bold' }).setOrigin(0.5, 0);
    this.layer.add(this.roundText);

    this.addSquad(player, 'left');
    this.addSquad(enemy, 'right');
    // 앞에 선 유닛(y가 큰 쪽)이 위로 오게 쌓고, 이름·체력 → 앞쪽 장식 순으로 위에 얹는다
    const sorted = [...this.cells.values()].sort((a, b) => a.baseY - b.baseY);
    for (const c of sorted) this.layer.bringToTop(c.box);
    for (const c of sorted) this.layer.bringToTop(c.lab);
    this.layer.add(stage.front);
    // 글자는 앞쪽 장식 위로
    for (const t of [nameL, nameR, this.roundText]) this.layer.bringToTop(t);

    this.logText = txt(s, SW / 2, 28, '', 10, T.dim, { wordWrap: { width: 300 }, lineSpacing: 1, align: 'center' }).setOrigin(0.5, 0);
    this.layer.add(this.logText);

    const speed = makeButton(s, SW - 12 - 100, 8, 100, 26, '속도 ×1', () => {
      this.speed = this.speed === 1 ? 2 : this.speed === 2 ? 4 : 1;
      speed.setLabel(`속도 ×${this.speed}`);
    }, { size: 12 });
    const skip = makeButton(s, SW - 12 - 100, 38, 100, 26, '건너뛰기', () => {
      this.skipping = true;
    }, { size: 12 });
    this.layer.add([speed.box, speed.label, skip.box, skip.label]);
  }

  private pos(m: MercState, side: Side, sq?: SquadState): { x: number; y: number } {
    const [sx, feet] = SLOTS[side][m.row === 0 ? 0 : 1][m.col];
    let x = sx;
    let y = feet - (UNIT_H / 2 - 2);
    // 소형 두 마리가 한 칸에 서면 위아래로 살짝 어긋나게 그린다
    const mates = sq?.members.filter((o) => o.row === m.row && o.col === m.col) ?? [];
    if (mates.length > 1) {
      const k = mates.indexOf(m);
      y += (k === 0 ? -1 : 1) * 14;
      x += (side === 'left' ? -1 : 1) * (k === 0 ? 0 : 10);
    }
    return { x, y };
  }

  private addSquad(sq: SquadState, side: Side): void {
    for (const m of sq.members) this.addUnit(m, side, this.pos(m, side, sq), this.result.startHp[m.uid] ?? m.hp);
  }

  private addUnit(m: MercState, side: Side, at: { x: number; y: number }, hp: number): Cell {
    const s = this.scene;
    {
      const { x, y } = at;
      const color = artColor(data, m.art);
      // 달빛은 왼쪽 위에서 오니, 그림자는 오른쪽 아래로 길게 눕는다
      // 발에 딱 붙는 도트풍 그림자: 가장자리가 또렷한 계단식 타원 두 겹(바깥 옅게, 안쪽 짙게)
      const shadow = s.add.graphics();
      const ring = (hw: number, hh: number, a: number) => {
        shadow.fillStyle(0x0a0806, a);
        for (let dy = -hh; dy <= hh; dy++) {
          const w = Math.round(hw * Math.sqrt(1 - (dy / (hh + 0.5)) ** 2));
          shadow.fillRect(3 - w, UNIT_H / 2 - 3 + dy, w * 2, 1);
        }
      };
      ring(26, 5, 0.22);
      ring(18, 4, 0.4);
      const body = s.add.rectangle(0, 0, UNIT_W, UNIT_H, color).setStrokeStyle(1, 0x000000, 0.6);
      const seedId = side === 'left' ? m.defId : m.uid;
      const headNo = headFor(seedId, 0, HEAD_COUNT);
      const pup = hasNative(s, m.classId)
        ? makeNativePuppet(s, m.classId, SPR_H, side === 'right')
        : hasPixel(s, m.classId)
        ? makePixelPuppet(s, m.classId, headNo, SPR_H, side === 'right', headFor(seedId, 1, HEAD_VARIANTS))
        : hasBody(m.classId)
          ? makePuppet(s, m.classId, headNo, SPR_H, side === 'right')
          : undefined;
      if (pup) {
        if (pup.native) (pup.body as Phaser.GameObjects.Image).setTint(STAGE_TINT);
        pup.puppet.setPosition(0, UNIT_H / 2 - 2);
        body.setVisible(false);
      }
      const top = pup ? (pup.native ? NATIVE_TOP : SPR_TOP) : -UNIT_H / 2;
      const name = txt(s, 0, LAB_Y, `${m.isHero ? '★' : ''}${m.name}`, 9, T.text).setOrigin(0.5, 0).setVisible(false);
      const hpG = s.add.graphics();
      const hpText = txt(s, 23, LAB_Y + 2, '', 8, T.dim).setOrigin(0, 0.5);
      const box = s.add.container(x, y, pup ? [shadow, body, pup.puppet] : [shadow, body]);
      const lab = s.add.container(x, y, [name, hpG, hpText]);
      this.layer.add([box, lab]);
      const cell: Cell = { m, side, box, lab, body, hpG, hpText, pup, top, hp, baseX: x, baseY: y, color };
      this.cells.set(m.uid, cell);
      this.drawHp(cell);
      if (pup) this.startIdle(cell);
      if (cell.hp <= 0) this.setFallen(cell, true);
      return cell;
    }
  }

  /** 소환·분열로 나타난 개체를 화면에 만든다 (같은 칸의 개체와는 겹치지 않게 어긋나게) */
  private spawnUnit(e: Extract<EngagementEvent, { type: 'spawn' }>, animate: boolean): void {
    const src = this.cells.get(e.source)!;
    const u = e.unit;
    const mates = [...this.cells.values()].filter((c) => c.side === src.side && c.m.row === u.row && c.m.col === u.col).length;
    const base = this.pos(u, src.side);
    const dir = src.side === 'left' ? -1 : 1;
    const c = this.addUnit(u, src.side, { x: base.x + (mates > 0 ? 10 * dir : 0), y: base.y + (mates > 0 ? 14 : 0) }, u.hp);
    src.hp = e.sourceHp;
    this.drawHp(src);
    if (animate) {
      c.box.setAlpha(0);
      c.lab.setAlpha(0);
      this.scene.tweens.add({ targets: [c.box, c.lab], alpha: 1, duration: 300 / this.speed });
    }
  }

  private drawHp(c: Cell): void {
    c.hpG.clear();
    drawHpBar(c.hpG, -20, LAB_Y, 40, 4, c.hp / c.m.maxHp);
    c.hpText.setText(c.hp > 0 ? `${c.hp}` : '중상');
    c.hpText.setColor(c.hp > 0 ? T.dim : T.bad);
  }

  private setFallen(c: Cell, instant = false): void {
    if (c.pup?.fall) {
      // 도트 원화: 쓰러지는 동작을 그대로 재생하고, 몸통은 돌리지 않는다
      c.pup.fall(instant);
      this.scene.tweens.add({ targets: c.pup.puppet, alpha: 0.65, duration: instant ? 1 : 500 / this.speed });
      return;
    }
    if (instant) {
      c.box.setAngle(c.side === 'left' ? -80 : 80).setAlpha(0.4);
      return;
    }
    this.scene.tweens.add({ targets: c.box, angle: c.side === 'left' ? -80 : 80, alpha: 0.4, duration: 260 / this.speed, ease: 'Quad.easeIn' });
  }

  private say(line: string): void {
    this.logLines.push(line);
    this.logText.setText(this.logLines.slice(-2).join('\n'));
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
    if (e.type === 'spawn') {
      this.say(e.line);
      this.spawnUnit(e, true);
      await this.wait(350);
      return;
    }
    if (e.type === 'note') {
      // 반동 같은 부가 피해: 체력만 갱신하고 숫자를 띄운다
      const c = this.cells.get(e.target)!;
      this.say(e.line);
      c.hp = e.targetHp;
      this.drawHp(c);
      if (e.revive) {
        c.pup?.revive?.();
        c.pup?.setPose('idle');
        if (c.pup?.native) this.scene.tweens.add({ targets: c.pup.puppet, alpha: 1, duration: 200 });
        this.scene.tweens.killTweensOf(c.box);
        c.box.setAngle(0).setAlpha(1).setPosition(c.baseX, c.baseY);
      }
      this.flash(c, e.heal ? 0x9af0b0 : 0xffa060);
      this.popup(c.baseX, c.baseY + c.top - 2, `${e.heal ? '+' : '-'}${e.amount}`, e.heal ? '#8fd37f' : '#ffb070', 15);
      await this.wait(220);
      return;
    }
    if (e.type === 'buff') {
      // 피해 없는 스킬: 쓴 사람이 스킬 이름을 띄우고, 받은 사람이 반짝인다
      const caster = this.cells.get(e.actor)!;
      this.popup(caster.baseX, caster.baseY + caster.top - 20, idx.skill(e.skill).name, T.accent, 11);
      this.say(e.line);
      await this.windup(caster, caster.side === 'left' ? 1 : -1);
      caster.pup?.setPose('idle');
      for (const uid of e.targets) {
        const c = this.cells.get(uid);
        if (c) this.flash(c, 0x9ec9ff);
      }
      await this.wait(260);
      return;
    }
    const actor = this.cells.get(e.actor)!;
    const target = this.cells.get(e.target)!;
    const skill = idx.skill(e.skill);
    const dir = actor.side === 'left' ? 1 : -1;
    this.layer.bringToTop(actor.box);
    this.popup(actor.baseX, actor.baseY + actor.top - 20, skill.name, T.accent, 11);

    // 공격 직전 짧은 멈춤: 몸을 살짝 부풀린다 (그림 캐릭터는 웅크렸다 펴며 뒤로 젖힘)
    const melee = e.type !== 'heal' && skill.reach !== 'ranged';
    const anim = melee ? (actor.pup?.native ? nativeAttack(actor.m.classId) : animFor(actor.m.classId, 'attack')) : undefined;
    // 도트 원화는 원거리·치유도 같은 '공격' 그림을 시전 동작으로 쓴다
    const cast = !melee && actor.pup?.native ? nativeAttack(actor.m.classId) : undefined;
    if (melee) {
      // 크게 웅크려 뒤로 빠졌다가 튀어나간다
      void this.tween({ targets: actor.box, x: actor.baseX - dir * 18, duration: 260, ease: 'Quad.easeOut' });
      if (actor.pup) void this.tween({ targets: actor.pup.puppet, scaleY: 0.9, scaleX: 1.06, duration: 220, ease: 'Quad.easeOut' });
    }
    if (anim && actor.pup) await this.playFrames(actor, anim.windup, anim.windup.map((_, i, a) => (i === a.length - 1 ? 200 : 55)));
    else if (cast) await this.playFrames(actor, cast.windup, cast.windup.map((_, i, a) => (i === a.length - 1 ? 120 : 55)));
    else await this.windup(actor, dir);
    if (e.type === 'heal' || skill.reach === 'ranged') {
      if (cast) await this.playFrames(actor, cast.strike, cast.strike.map(() => 45));
      else actor.pup?.setPose('idle');
    }

    if (e.type === 'heal') {
      this.castGlow(actor, 0x8dffb0);
      await this.projectile(actor, target, 0x6fe08a, 'orb');
      this.say(e.line);
      target.hp = e.targetHp;
      this.drawHp(target);
      this.flash(target, 0x9af0b0);
      this.healFx(target);
      this.popup(target.baseX, target.baseY + target.top - 2, `+${e.amount}`, '#8fd37f', 18);
      this.castRecover(actor, cast);
      await this.wait(260);
      return;
    }

    if (skill.reach === 'ranged') {
      // 원거리: 제자리에서 투사체를 쏜다 (물리는 화살, 마법은 구슬)
      this.focus((actor.baseX + target.baseX) / 2, (actor.baseY + target.baseY) / 2 - 24, 1.08, 240);
      if (actor.pup) void this.tween({ targets: actor.pup.puppet, angle: -dir * 9, scaleX: 0.94, scaleY: 1.04, duration: 150, ease: 'Quad.easeOut' });
      await this.tween({ targets: actor.box, x: actor.baseX - dir * 26, duration: 190, ease: 'Quad.easeOut' });
      // 놓는 순간 앞으로 튕긴다
      if (actor.pup) void this.tween({ targets: actor.pup.puppet, angle: dir * 7, scaleX: 1.2, scaleY: 0.95, duration: 70, ease: 'Quad.easeOut', yoyo: true }).then(() => actor.pup && (actor.pup.puppet.angle = 0));
      void this.tween({ targets: actor.box, x: actor.baseX + dir * 6, duration: 70, ease: 'Quad.easeOut' }).then(() => this.tween({ targets: actor.box, x: actor.baseX, duration: 160 }));
      if (skill.damageType === 'magic') this.castGlow(actor, 0xc58aff);
      await this.projectile(actor, target, skill.damageType === 'magic' ? 0xc58aff : 0xe8d9a0, skill.damageType === 'magic' ? 'orb' : 'arrow');
      this.hit(actor, target, e);
      this.castRecover(actor, cast);
      await this.wait(200);
      this.unfocus(260);
      if (actor.pup) actor.pup.puppet.setScale(1).setAngle(0);
    } else {
      // 근접·중거리·침투: 적 앞까지 달려가 때리고 돌아온다 (창은 떨어져서, 도적은 파고들어)
      const tx = target.baseX - dir * (STRIKE_GAP[skill.reach] ?? 36);
      this.focus((actor.baseX + target.baseX) / 2, (actor.baseY + target.baseY) / 2 - 24, 1.14, 260);
      if (actor.pup) void this.tween({ targets: actor.pup.puppet, angle: dir * 16, scaleX: 1.22, scaleY: 0.94, y: -12, duration: 150, ease: 'Quad.easeOut' });
      this.dust(actor, -dir);
      this.speedLines(actor, dir);
      const gh = this.scene.time.addEvent({ delay: 30 / this.speed, repeat: 5, callback: () => this.ghost(actor, 0xbfd8ff, -dir * 20) });
      await this.tween({ targets: actor.box, x: tx + dir * 10, y: target.baseY, duration: 150, ease: 'Expo.easeIn' });
      gh.remove();
      this.dust(actor, -dir);
      if (anim && actor.pup) this.swingTrail(actor, dir);
      if (anim && actor.pup) await this.playFrames(actor, anim.strike.slice(0, -1), anim.strike.map(() => 40));
      else actor.pup?.setPose('strike');
      if (actor.pup) void this.tween({ targets: actor.box, x: tx + dir * 18, duration: 80, ease: 'Quad.easeOut' });
      if (actor.pup) void this.tween({ targets: actor.pup.puppet, angle: dir * -12, scaleX: 1.32, scaleY: 0.92, y: 0, duration: 90, ease: 'Quad.easeOut', yoyo: true });
      if (anim && actor.pup) actor.pup.setFrame('attack', anim.strike.at(-1)!);
      this.hit(actor, target, e);
      if (actor.m.classId === 'tank' && !this.skipping) {
        // 묵직한 한 방: 땅이 울리고 먼지가 크게 인다
        this.scene.cameras.main.shake(160 / this.speed, 0.007);
        this.dust(target, -dir);
        this.dust(target, dir);
      }
      await this.wait(220);
      if (anim && actor.pup) void this.playFrames(actor, anim.recover, anim.recover.map(() => 75)).then(() => actor.pup?.setPose('idle'));
      else actor.pup?.setPose('idle');
      if (actor.pup) void this.tween({ targets: actor.pup.puppet, angle: 0, scaleX: 1, scaleY: 1, y: 0, duration: 220 });
      this.unfocus(300);
      await this.tween({ targets: actor.box, x: actor.baseX, y: actor.baseY, duration: 230, ease: 'Quad.easeInOut' });
    }
  }

  /** 시전·발사 동작을 마무리하고 서 있는 자세로 돌아온다 */
  private castRecover(c: Cell, cast: { recover: number[] } | undefined): void {
    if (cast) void this.playFrames(c, cast.recover, cast.recover.map(() => 70)).then(() => c.pup?.setPose('idle'));
  }

  private hit(actor: Cell, target: Cell, e: Extract<EngagementEvent, { type: 'attack' }>): void {
    this.say(e.line);
    target.hp = e.targetHp;
    this.drawHp(target);
    const away = actor.side === 'left' ? 1 : -1;
    if (e.evaded) {
      // 회피: 옆으로 슥 피한다
      this.popup(target.baseX, target.baseY + target.top - 2, '회피!', '#9ec9ff', 15);
      if (target.pup?.native) {
        // 도트 원화: 회피 동작 그림을 재생하며 뒤로 살짝 물러났다 돌아온다
        target.pup.setPose('dodge');
        const gh = this.scene.time.addEvent({ delay: 40 / this.speed, repeat: 5, callback: () => this.ghost(target, 0x9ec9ff, away * 14) });
        void this.tween({ targets: target.pup.puppet, y: -22, angle: -away * 16, duration: 170, yoyo: true, ease: 'Quad.easeOut' });
        void this.tween({ targets: target.box, x: target.baseX + away * 40, duration: 190, yoyo: true, ease: 'Sine.easeOut' }).then(() => {
          target.box.x = target.baseX;
          gh.remove();
        });
        this.scene.time.delayedCall(560 / this.speed, () => target.pup?.setPose('idle'));
        return;
      }
      void this.tween({ targets: target.box, y: target.baseY - 14, duration: 90, yoyo: true, ease: 'Sine.easeOut' }).then(() => {
        target.box.y = target.baseY;
      });
      return;
    }
    this.flash(target, e.crit ? 0xffe066 : 0xffffff);
    this.impactFx(actor, target, e.crit, idx.skill(e.skill).damageType === 'magic');
    this.popup(target.baseX, target.baseY + target.top - 2, `-${e.damage}`, e.crit ? '#ffd84a' : '#ff8a7a', e.crit ? 24 : 18);
    if (e.crit) this.popup(target.baseX, target.baseY + 6, '치명타!', '#ffd84a', 12);
    if (target.pup) {
      target.pup.setPose('hit');
      this.scene.time.delayedCall(650 / this.speed, () => target.pup?.setPose('idle'));
    }
    if (target.pup) void this.tween({ targets: target.pup.puppet, angle: away * (e.crit ? 34 : 22), scaleX: 0.84, scaleY: 1.14, duration: 90, yoyo: true, ease: 'Quad.easeOut' });
    // 밀려났다가 제자리로: 크게 한 번 튕기고 떨린다
    void this.tween({ targets: target.box, x: target.baseX + away * (e.crit ? 46 : 30), y: target.baseY - (e.crit ? 16 : 8), duration: 110, yoyo: true, ease: 'Quad.easeOut' }).then(() =>
      this.tween({ targets: target.box, x: target.baseX + away * 6, duration: 55, yoyo: true, repeat: 2, ease: 'Linear' }).then(() => {
        target.box.x = target.baseX;
        target.box.y = target.baseY;
      }),
    );
    this.hitStop(e.crit || e.down ? 150 : 90);
    if (e.down) {
      this.setFallen(target);
      this.finisher(target);
      if (!this.skipping) this.scene.cameras.main.shake(150 / this.speed, 0.011);
    } else if (e.crit && !this.skipping) {
      this.scene.cameras.main.shake(120 / this.speed, 0.009);
      const cam = this.scene.cameras.main;
      const base = this.zoom * this.focusZ; // 겹쳐 맞아도 확대가 쌓이지 않게 현재 배율 고정
      cam.zoomTo(base * 1.1, 80 / this.speed, 'Sine.easeOut', true, (_c: unknown, t: number) => {
        if (t >= 1) cam.zoomTo(base, 140 / this.speed);
      });
    } else if (!this.skipping) {
      this.scene.cameras.main.shake(70 / this.speed, 0.004);
    }
  }

  /** 투사체: 화살(가는 막대) 또는 구슬. 날아가는 동안 기다린다. */
  private projectile(from: Cell, to: Cell, color: number, kind: 'arrow' | 'orb'): Promise<void> {
    const s = this.scene;
    const x0 = from.baseX + (from.side === 'left' ? 28 : -28);
    const y0 = from.baseY - 52;
    const x1 = to.baseX;
    const y1 = to.baseY - 46;
    const obj =
      kind === 'arrow'
        ? s.add.rectangle(x0, y0, 38, 5, color).setRotation(Math.atan2(y1 - y0, x1 - x0))
        : s.add.circle(x0, y0, 13, color, 0.95).setStrokeStyle(3, 0xffffff, 0.7);
    this.layer.add(obj);
    // 날아가는 동안 꼬리(잔상)를 남긴다
    const tail = this.scene.time.addEvent({
      delay: 28 / this.speed,
      repeat: 12,
      callback: () => {
        if (this.skipping) return;
        const t = kind === 'arrow' ? s.add.rectangle(obj.x, obj.y, 26, 3, color, 0.5).setRotation((obj as Phaser.GameObjects.Rectangle).rotation) : s.add.circle(obj.x, obj.y, 9, color, 0.5);
        this.layer.add(t);
        s.tweens.add({ targets: t, alpha: 0, scale: 0.4, duration: 200 / this.speed, onComplete: () => t.destroy() });
      },
    });
    return this.tween({ targets: obj, x: x1, y: y1, duration: 260, ease: 'Sine.easeIn' }).then(() => {
      tail.remove();
      obj.destroy();
    });
  }

  private focusZ = 1;
  private holdCam = false;
  /** 세로로 든 휴대폰: 무대가 작아지므로 싸우는 동안 카메라가 더 가까이 다가간다 */
  private portraitMul = 1;

  /** 카메라가 싸우는 자리로 다가간다 (mul = 확대 배율) */
  private focus(x: number, y: number, mul: number, ms: number): void {
    if (this.skipping) return;
    const cam = this.scene.cameras.main;
    const m = mul * this.portraitMul;
    // 무대 밖(아래 장면)이 보이지 않게 가장자리에서 멈춘다
    const hx = SW / (2 * m);
    const hy = SH / (2 * m);
    cam.pan(Math.min(SW - hx, Math.max(hx, x)), Math.min(SH - hy, Math.max(hy, y)), ms / this.speed, 'Sine.easeInOut', true);
    cam.zoomTo(this.zoom * m, ms / this.speed, 'Sine.easeInOut', true);
    this.focusZ = m;
  }

  /** 카메라를 처음 자리로 되돌린다 */
  private unfocus(ms: number): void {
    if (this.holdCam) return;
    const cam = this.scene.cameras.main;
    cam.pan(SW / 2, SH / 2, ms / this.speed, 'Sine.easeInOut', true);
    cam.zoomTo(this.zoom, ms / this.speed, 'Sine.easeInOut', true);
    this.focusZ = 1;
  }

  /** 마지막 일격: 잠깐 멈췄다가 느리게 흐르며 쓰러지는 쪽으로 확 다가간다 */
  private finisher(t: Cell): void {
    if (this.skipping) return;
    this.holdCam = true;
    this.focus(t.baseX, t.baseY - 40, 1.5, 120);
    window.setTimeout(() => {
      this.scene.tweens.timeScale = 0.28;
    }, 150 / this.speed);
    window.setTimeout(() => {
      this.scene.tweens.timeScale = 1;
      this.holdCam = false;
      this.unfocus(260);
    }, 850 / this.speed);
  }

  /** 시전 빛: 지팡이 끝에 빛이 모였다가 커지며 사라진다 */
  private castGlow(c: Cell, color: number): void {
    if (this.skipping) return;
    const s = this.scene;
    const dir = c.side === 'left' ? 1 : -1;
    const x = c.box.x + dir * 30;
    const y = c.box.y - 72;
    const g = s.add.circle(x, y, 10, color, 0.85).setStrokeStyle(3, 0xffffff, 0.8);
    this.layer.add(g);
    s.tweens.add({ targets: g, scale: 2.6, alpha: 0, duration: 340 / this.speed, ease: 'Cubic.easeOut', onComplete: () => g.destroy() });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const p = s.add.circle(x + Math.cos(a) * 34, y + Math.sin(a) * 34, 3.5, color, 0.9);
      this.layer.add(p);
      s.tweens.add({ targets: p, x, y, alpha: 0, duration: 300 / this.speed, ease: 'Cubic.easeIn', onComplete: () => p.destroy() });
    }
  }

  /** 치유 빛: 발밑에서 고리가 번지고 초록 빛 알갱이가 위로 떠오른다 */
  private healFx(t: Cell): void {
    if (this.skipping) return;
    const s = this.scene;
    const ring = s.add.ellipse(t.baseX, t.baseY - 4, 40, 14, 0x8dffb0, 0.35).setStrokeStyle(3, 0xd8ffe4, 0.9);
    this.layer.add(ring);
    s.tweens.add({ targets: ring, scaleX: 2.6, scaleY: 2.2, alpha: 0, duration: 520 / this.speed, ease: 'Cubic.easeOut', onComplete: () => ring.destroy() });
    const pillar = s.add.rectangle(t.baseX, t.baseY - 52, 46, 100, 0x8dffb0, 0.28);
    this.layer.add(pillar);
    s.tweens.add({ targets: pillar, scaleX: 0.3, alpha: 0, duration: 480 / this.speed, ease: 'Cubic.easeIn', onComplete: () => pillar.destroy() });
    for (let i = 0; i < 9; i++) {
      const x = t.baseX + (Math.random() - 0.5) * 56;
      const p = s.add.rectangle(x, t.baseY - 6 - Math.random() * 20, 5, 5, i % 2 ? 0xd8ffe4 : 0x8dffb0).setRotation(Math.PI / 4);
      this.layer.add(p);
      s.tweens.add({ targets: p, y: p.y - 60 - Math.random() * 40, alpha: 0, duration: (520 + Math.random() * 300) / this.speed, delay: Math.random() * 160, ease: 'Sine.easeOut', onComplete: () => p.destroy() });
    }
  }

  /** 맞는 순간 화면이 잠깐 멈칫한다 (연출 전체가 아주 느려졌다 돌아옴) */
  private hitStop(ms: number): void {
    if (this.skipping) return;
    this.scene.tweens.timeScale = 0.06;
    window.setTimeout(() => {
      this.scene.tweens.timeScale = 1;
    }, ms / this.speed);
  }

  /** 타격 효과: 근접은 베기 선, 마법은 빛 터짐, 모두 파편이 튄다 */
  private impactFx(actor: Cell, target: Cell, crit: boolean, magic: boolean): void {
    if (this.skipping) return;
    const s = this.scene;
    const dir = actor.side === 'left' ? 1 : -1;
    const cx = target.baseX;
    const cy = target.baseY - 50;
    const col = magic ? 0xc58aff : crit ? 0xffe066 : 0xffffff;
    if (!magic) {
      const g = s.add.graphics().setPosition(cx, cy);
      g.lineStyle(crit ? 10 : 6, col, 1);
      g.beginPath();
      g.arc(0, 0, crit ? 62 : 46, dir > 0 ? -1.1 : Math.PI - 0.5, dir > 0 ? 0.5 : Math.PI + 1.1, false);
      g.strokePath();
      g.setAngle(dir * -25);
      this.layer.add(g);
      s.tweens.add({ targets: g, alpha: 0, scale: 1.6, angle: dir * 25, duration: 260 / this.speed, ease: 'Cubic.easeOut', onComplete: () => g.destroy() });
    } else {
      const c = s.add.circle(cx, cy, 16, col, 0.9).setStrokeStyle(3, 0xffffff, 0.8);
      this.layer.add(c);
      s.tweens.add({ targets: c, scale: crit ? 4 : 3, alpha: 0, duration: 320 / this.speed, ease: 'Cubic.easeOut', onComplete: () => c.destroy() });
    }
    const n = crit ? 16 : 10;
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4 + (dir > 0 ? 0.5 : -0.5);
      const d = 34 + Math.random() * 40;
      const p = s.add.rectangle(cx, cy, 7, 7, col).setRotation(Math.random() * 3);
      this.layer.add(p);
      s.tweens.add({ targets: p, x: cx + Math.cos(a) * d * dir, y: cy + Math.sin(a) * d + 18, alpha: 0, duration: 380 / this.speed, ease: 'Cubic.easeOut', onComplete: () => p.destroy() });
    }
  }

  /** 달리기 시작·착지 때 발밑에 먼지 */
  private dust(c: Cell, dirBack: number): void {
    if (this.skipping) return;
    const s = this.scene;
    const x = c.box.x;
    const y = c.box.y + UNIT_H / 2 - 2;
    for (let i = 0; i < 3; i++) {
      const d = s.add.ellipse(x + dirBack * i * 6, y, 16, 9, 0xc8b898, 0.55);
      this.layer.add(d);
      s.tweens.add({ targets: d, x: x + dirBack * (20 + i * 14), y: y - 8 - i * 4, alpha: 0, scaleX: 2, duration: 320 / this.speed, onComplete: () => d.destroy() });
    }
  }

  private flash(c: Cell, color: number): void {
    if (c.pup) {
      const imgs = [c.pup.body, c.pup.head];
      imgs.forEach((i) => i.setTint(color).setTintMode(Phaser.TintModes.FILL));
      this.scene.time.delayedCall(100 / this.speed, () => imgs.forEach((i) => i.clearTint()));
      return;
    }
    c.body.setFillStyle(color);
    this.scene.time.delayedCall(100 / this.speed, () => c.body.setFillStyle(c.color));
  }

  /** 가만히 있을 때: 숨쉬듯 몸이 살짝 늘었다 줄고, 머리는 조금 늦게 까딱인다 */
  private startIdle(c: Cell): void {
    const p = c.pup!;
    const delay = Math.floor(Math.random() * 700);
    if (p.native) return; // 도트 원화는 스스로 숨쉰다
    const sy = p.body.scaleY;
    this.scene.tweens.add({ targets: p.body, scaleY: sy * 1.03, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut', delay });
    this.scene.tweens.add({ targets: p.headBox, y: 1.6, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut', delay: delay + 120 });
  }

  /** 이어진 동작 그림을 정해진 간격으로 한 장씩 보인다 */
  private async playFrames(c: Cell, frames: number[], ms: number[]): Promise<void> {
    for (let k = 0; k < frames.length; k++) {
      const t = ms[k] ?? ms.at(-1) ?? 80;
      c.pup?.setFrame('attack', frames[k], t);
      await this.wait(t);
    }
  }

  /** 잔상: 지금 모습을 복사해 두고 옅어지며 사라지게 한다 (휘두르는 궤적처럼 보임) */
  private ghost(c: Cell, tint: number, dx: number): void {
    if (!c.pup || this.skipping) return;
    const b = c.pup.body;
    const g = this.scene.add.image(c.box.x + c.pup.puppet.x, c.box.y + c.pup.puppet.y, b.texture.key).setOrigin(b.originX, b.originY).setScale(b.scaleX, b.scaleY).setFlipX(b.flipX).setAngle(c.pup.puppet.angle).setAlpha(0.45);
    g.setTint(tint).setTintMode(Phaser.TintModes.FILL);
    this.layer.add(g);
    this.layer.moveTo(g, Math.max(0, this.layer.getIndex(c.box)));
    this.scene.tweens.add({ targets: g, alpha: 0, x: g.x + dx, duration: 220 / this.speed, onComplete: () => g.destroy() });
  }

  /** 휘두르는 궤적: 어깨 뒤쪽 위에서 앞쪽 아래로 호를 그리며 끝이 가늘어진다 */
  private swingTrail(c: Cell, dir: number, color = 0xffffff): void {
    if (this.skipping) return;
    const s = this.scene;
    const cx = c.box.x + dir * 4;
    const cy = c.box.y - 60;
    const R = 76;
    const a0 = (-140 * Math.PI) / 180;
    const a1 = (35 * Math.PI) / 180;
    const g = s.add.graphics();
    this.layer.add(g);
    const st = { p: 0 };
    const draw = () => {
      g.clear();
      const steps = 18;
      const end = a0 + (a1 - a0) * st.p;
      for (let i = 0; i < steps; i++) {
        const t0 = i / steps;
        const t1 = (i + 1) / steps;
        const aa = a0 + (end - a0) * t0;
        const bb = a0 + (end - a0) * t1;
        g.lineStyle(2 + 13 * t1, color, 0.15 + 0.75 * t1);
        g.lineBetween(cx + dir * Math.cos(aa) * R, cy + Math.sin(aa) * R, cx + dir * Math.cos(bb) * R, cy + Math.sin(bb) * R);
      }
    };
    s.tweens.add({
      targets: st,
      p: 1,
      duration: 110 / this.speed,
      ease: 'Cubic.easeIn',
      onUpdate: draw,
      onComplete: () => {
        s.tweens.add({ targets: g, alpha: 0, duration: 160 / this.speed, onComplete: () => g.destroy() });
      },
    });
  }

  /** 속도선: 달리는 쪽 뒤로 짧은 가로선 몇 개 */
  private speedLines(c: Cell, dir: number): void {
    if (this.skipping) return;
    for (let i = 0; i < 4; i++) {
      const y = c.box.y - 8 - i * 18 + Math.random() * 6;
      const l = this.scene.add.rectangle(c.box.x - dir * 24, y, 50 + Math.random() * 26, 3, 0xffffff, 0.7).setOrigin(dir > 0 ? 1 : 0, 0.5);
      this.layer.add(l);
      this.scene.tweens.add({ targets: l, x: l.x - dir * 40, alpha: 0, scaleX: 0.3, duration: 180 / this.speed, onComplete: () => l.destroy() });
    }
  }

  /** 공격 직전 준비 동작 */
  private windup(c: Cell, dir: number): Promise<void> {
    if (!c.pup) return this.tween({ targets: c.box, scaleX: 1.15, scaleY: 1.15, duration: 90, yoyo: true });
    c.pup.setPose('windup');
    return this.tween({ targets: c.pup.puppet, scaleY: 0.96, scaleX: 1.03, angle: -dir * 4, duration: 220, yoyo: true, ease: 'Sine.easeOut' });
  }

  private popup(x: number, y: number, s: string, color: string, size: number): void {
    const t = txt(this.scene, x, y, s, size, color, { fontStyle: 'bold', stroke: '#000000', strokeThickness: 3 }).setOrigin(0.5);
    this.layer.add(t);
    this.scene.tweens.add({ targets: t, y: y - 26, alpha: 0, duration: 700 / this.speed, ease: 'Cubic.easeOut', onComplete: () => t.destroy() });
  }

  /** 건너뛰기: 연출 없이 결과만 반영 */
  private applyInstant(e: EngagementEvent): void {
    this.say(e.line);
    if (e.type === 'spawn') {
      this.spawnUnit(e, false);
      return;
    }
    if (e.type === 'attack' || e.type === 'heal' || e.type === 'note') {
      const t = this.cells.get(e.target)!;
      t.hp = e.targetHp;
      this.drawHp(t);
      if (e.type === 'attack' && e.down) this.setFallen(t, true);
      if (e.type === 'note' && e.revive) {
        t.pup?.revive?.();
        t.pup?.setPose('idle');
        t.pup?.puppet.setAlpha(1);
        t.box.setAngle(0).setAlpha(1);
      }
    }
    if (e.type === 'round') this.roundText.setText(`${e.round}라운드`);
  }

  private showEnd(): Promise<void> {
    return new Promise((res) => {
      const end = this.result.events.at(-1)!;
      const label = end.type === 'end' ? end.line : '';
      this.layer.add(txt(this.scene, SW / 2, 70, label, 14, T.accent, { fontStyle: 'bold', stroke: '#000000', strokeThickness: 3 }).setOrigin(0.5, 0));
      const ok = makeButton(this.scene, SW - 12 - 120, SH - 40, 120, 30, '확인', () => {
        this.layer.destroy();
        this.portrait();
        res();
      }, { fill: C.accent, color: '#1a1208', size: 13 });
      this.layer.add([ok.box, ok.label]);
    });
  }
}
