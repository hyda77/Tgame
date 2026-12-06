// 도트 원화(PixelLab에서 직접 만든 스프라이트). 합성 없이 한 장씩 보여준다.
// 오른쪽을 보는 그림이고, 적(왼쪽을 보는 쪽)은 좌우 반전해서 쓴다.
import Phaser from 'phaser';
import data from '../data/pixel_native.json';
import { SCALE } from './theme';
import type { AnimInfo, ModularPuppet, PoseName } from './modular';

type NativeClass = { frames: Record<string, number>; idleMs: number; attack: AnimInfo; hurtHold: number };
const classes = data.classes as Record<string, NativeClass>;
const key = (cls: string, anim: string, i: number) => `nat:${cls}:${anim}:${i}`;

export function preloadNative(scene: Phaser.Scene): void {
  for (const [cls, c] of Object.entries(classes)) {
    for (const [anim, n] of Object.entries(c.frames)) {
      for (let i = 0; i < n; i++) scene.load.image(key(cls, anim, i), `art/pix/native/${cls}_${anim}_${i}.png`);
    }
  }
}

export function hasNative(scene: Phaser.Scene, classId: string): boolean {
  return classId in classes && scene.textures.exists(key(classId, 'idle', 0));
}

/** 근접 공격 동작의 단계별 프레임 번호 */
export function nativeAttack(classId: string): AnimInfo | undefined {
  return classes[classId]?.attack;
}

/** 키 `height`(논리 좌표)에 맞추되, 도트가 고르게 보이게 확대 배율을 도트 한 칸=정수 화면 픽셀로 맞춘다 */
function pixelScale(height: number): number {
  const art = 60; // 그림 속 캐릭터 키(도트)
  const want = height / art;
  return Math.max(1, Math.round(want * SCALE)) / SCALE;
}

export function makeNativePuppet(scene: Phaser.Scene, classId: string, height: number, flip: boolean): ModularPuppet {
  const c = classes[classId];
  const sc = data.scale ? Math.round(data.scale * SCALE) / SCALE : pixelScale(height);
  for (const [anim, n] of Object.entries(c.frames)) for (let i = 0; i < n; i++) scene.textures.get(key(classId, anim, i)).setFilter(Phaser.Textures.FilterMode.NEAREST);
  const body = scene.add.image(0, 0, key(classId, 'idle', 0)).setOrigin(0.5, data.feetY / data.canvas).setScale(sc).setFlipX(flip);
  const head = scene.add.image(0, 0, key(classId, 'idle', 0)).setVisible(false);
  const headBox = scene.add.container(0, 0);
  const puppet = scene.add.container(0, 0, [body]);
  let idling = true;
  let frame = Math.floor(Math.random() * c.frames.idle);
  let down = false;
  let seq = 0;
  const show = (anim: string, i: number) => {
    const k = key(classId, anim, i);
    if (scene.textures.exists(k)) body.setTexture(k);
  };
  const timer = scene.time.addEvent({
    delay: c.idleMs,
    loop: true,
    callback: () => {
      if (!idling || down) return;
      frame = (frame + 1) % c.frames.idle;
      show('idle', frame);
    },
  });
  body.once(Phaser.GameObjects.Events.DESTROY, () => timer.remove());
  const play = (anim: string, from: number, to: number, ms: number) => {
    const mine = ++seq;
    for (let i = from; i <= to; i++) {
      scene.time.delayedCall((i - from) * ms, () => {
        if (mine === seq) show(anim, i);
      });
    }
  };
  const setPose = (pose: PoseName) => {
    if (down) return;
    seq++;
    idling = pose === 'idle';
    if (pose === 'idle') show('idle', frame);
    else if (pose === 'windup') show('attack', 3);
    else if (pose === 'strike') show('attack', c.attack.strike.at(-1) ?? 6);
    else play('hurt', 1, c.hurtHold + 2, 40); // 'hit'
  };
  const setFrame = (anim: string, i: number) => {
    if (down) return;
    seq++;
    idling = false;
    show(anim, i);
  };
  const fall = (instant: boolean) => {
    down = true;
    idling = false;
    const last = c.frames.death - 1;
    if (instant) show('death', last);
    else play('death', 0, last, 70);
  };
  const revive = () => {
    down = false;
    idling = true;
  };
  return { puppet, headBox, head, body, setPose, setFrame, fall, revive, native: true };
}
