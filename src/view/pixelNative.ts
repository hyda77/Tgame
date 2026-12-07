// 도트 원화(PixelLab에서 직접 만든 스프라이트). 합성 없이 한 장씩 보여준다.
// 오른쪽을 보는 그림이고, 적(왼쪽을 보는 쪽)은 좌우 반전해서 쓴다.
import Phaser from 'phaser';
import data from '../data/pixel_native.json';
import type { AnimInfo, ModularPuppet, PoseName } from './modular';

type NativeClass = { frames: Record<string, number>; idleMs: number; attack: AnimInfo; hurtHold: number; canvas?: number; feetY?: number; scale?: number };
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

/** 도트 한 칸이 화면 픽셀 정수개가 되도록 배율을 맞춘다 (창이 어떤 크기여도 도트가 고르게 보인다) */
export function snapScale(scene: Phaser.Scene, want: number): number {
  const zoom = scene.cameras.main.zoom;
  return Math.max(1, Math.round(want * zoom)) / zoom;
}

export function makeNativePuppet(scene: Phaser.Scene, classId: string, _height: number, flip: boolean): ModularPuppet {
  const c = classes[classId];
  const sc = snapScale(scene, c.scale ?? data.scale);
  for (const [anim, n] of Object.entries(c.frames)) for (let i = 0; i < n; i++) scene.textures.get(key(classId, anim, i)).setFilter(Phaser.Textures.FilterMode.NEAREST);
  const body = scene.add.image(0, 0, key(classId, 'idle', 0)).setOrigin(0.5, (c.feetY ?? data.feetY) / (c.canvas ?? data.canvas)).setScale(sc).setFlipX(flip);
  const head = scene.add.image(0, 0, key(classId, 'idle', 0)).setVisible(false);
  const headBox = scene.add.container(0, 0);
  // 잔상: 직전 그림을 옅게 남겨 프레임 사이를 부드럽게 이어 보이게 한다
  const trail = scene.add.image(0, 0, key(classId, 'idle', 0)).setOrigin(0.5, (c.feetY ?? data.feetY) / (c.canvas ?? data.canvas)).setScale(sc).setFlipX(flip).setAlpha(0);
  const puppet = scene.add.container(0, 0, [trail, body]);
  let idling = true;
  let frame = Math.floor(Math.random() * c.frames.idle);
  let down = false;
  let seq = 0;
  // 프레임이 바뀔 때 앞 그림 위로 다음 그림이 서서히 겹쳐 나타난다(크로스페이드): 장수가 적어도 끊기지 않고 이어진다
  const show = (anim: string, i: number, ms = 60) => {
    const k = key(classId, anim, i);
    if (!scene.textures.exists(k) || body.texture.key === k) return;
    scene.tweens.killTweensOf(body);
    scene.tweens.killTweensOf(trail);
    trail.setTexture(body.texture.key).setAlpha(1);
    body.setTexture(k).setAlpha(0);
    scene.tweens.add({ targets: body, alpha: 1, duration: Math.max(30, ms), onComplete: () => trail.setAlpha(0) });
  };
  const timer = scene.time.addEvent({
    delay: c.idleMs,
    loop: true,
    callback: () => {
      if (!idling || down) return;
      frame = (frame + 1) % c.frames.idle;
      show('idle', frame, c.idleMs);
    },
  });
  body.once(Phaser.GameObjects.Events.DESTROY, () => timer.remove());
  const play = (anim: string, from: number, to: number, ms: number) => {
    const mine = ++seq;
    for (let i = from; i <= to; i++) {
      scene.time.delayedCall((i - from) * ms, () => {
        if (mine === seq) show(anim, i, ms);
      });
    }
  };
  const setPose = (pose: PoseName) => {
    if (down) return;
    seq++;
    idling = pose === 'idle';
    if (pose === 'idle') show('idle', frame);
    else if (pose === 'windup') show('attack', c.attack.windup.at(-1) ?? 3);
    else if (pose === 'strike') show('attack', c.attack.strike.at(-1) ?? 6);
    else if (pose === 'dodge') play('dodge', 0, (c.frames.dodge ?? 1) - 1, 36);
    else play('hurt', 0, (c.frames.hurt ?? 1) - 1, 42); // 'hit'
  };
  const setFrame = (anim: string, i: number, ms?: number) => {
    if (down) return;
    seq++;
    idling = false;
    show(anim, i, ms);
  };
  const fall = (instant: boolean) => {
    down = true;
    idling = false;
    const last = c.frames.death - 1;
    if (instant) show('death', last);
    else play('death', 0, last, 75);
  };
  const revive = () => {
    down = false;
    idling = true;
  };
  return { puppet, headBox, head, body, setPose, setFrame, fall, revive, native: true };
}
