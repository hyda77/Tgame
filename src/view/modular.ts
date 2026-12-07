// 모듈식 캐릭터: 머리 없는 몸 + 머리 부품을 겹쳐 그린다. (머리는 몸 뒤, 스카프가 목을 가린다)
import Phaser from 'phaser';
import data from '../data/modular.json';

type AnimTable = Record<string, Record<string, { frames: { file: string; head: { dx: number; dy: number; rot: number } }[]; windup: number[]; strike: number[]; recover: number[] }>>;

export const HEAD_COUNT = data.heads.length;

export function preloadModular(scene: Phaser.Scene): void {
  for (const [k, f] of Object.entries(data.bodies)) scene.load.image(`mod:body:${k}`, f);
  for (const h of data.heads) scene.load.image(`mod:${h.id}`, h.file);
  for (const [k, anims] of Object.entries(data.anims as AnimTable)) {
    for (const [name, a] of Object.entries(anims)) a.frames.forEach((f, i) => scene.load.image(`mod:anim:${k}:${name}:${i}`, f.file));
  }
  for (const [k, poses] of Object.entries(data.poses as Record<string, Record<string, { file: string }>>)) {
    for (const [pose, v] of Object.entries(poses)) scene.load.image(`mod:pose:${k}:${pose}`, v.file);
  }
}

export interface ModularChar {
  setHead(i: number): void;
  setPosition(x: number, y: number): void;
  setFlip(on: boolean): void;
  destroy(): void;
}

/** 발 아래 가운데가 (x, y)가 되도록 키 `height`로 그린다 */
export function drawModular(scene: Phaser.Scene, bodyId: string, headIdx: number, x: number, y: number, height: number): ModularChar {
  const canvas = data.canvas;
  const k = height / (canvas * 0.95);
  const ts = data.texScale;
  const t = data.headTransform;
  const body = scene.add.image(0, 0, `mod:body:${bodyId}`).setOrigin(0.5, 0.96).setScale(k / ts);
  const head = scene.add.image(0, 0, `mod:${data.heads[headIdx % data.heads.length].id}`).setOrigin(0, 0).setScale((k * t.scale) / ts);
  let flip = false;
  let px = x;
  let py = y;
  const place = () => {
    const sx = flip ? -1 : 1;
    body.setPosition(px, py).setFlipX(flip);
    // 몸 이미지: 가운데 가로 0.5, 세로 0.96이 (px, py). 머리는 원본 캔버스 좌표를 같은 기준으로 옮긴다.
    const hx = (t.x - canvas * 0.5) * k * sx;
    const hy = (t.y - canvas * 0.96) * k;
    const hw = canvas * t.scale * k;
    head.setFlipX(flip).setPosition(px + (flip ? hx - hw : hx), py + hy);
  };
  body.setDepth(10 + y * 0.001);
  head.setDepth(9.5 + y * 0.001);
  place();
  return {
    setHead(i: number) {
      head.setTexture(`mod:${data.heads[i % data.heads.length].id}`);
    },
    setPosition(nx: number, ny: number) {
      px = nx;
      py = ny;
      place();
    },
    setFlip(on: boolean) {
      flip = on;
      place();
    },
    destroy() {
      body.destroy();
      head.destroy();
    },
  };
}

export function hasBody(classId: string): boolean {
  return classId in data.bodies;
}

export type PoseName = 'idle' | 'windup' | 'strike' | 'hit' | 'dodge';

export interface ModularPuppet {
  /** 발 아래 가운데가 (0,0)인 묶음. 기울이기·늘이기는 여기에 한다 */
  puppet: Phaser.GameObjects.Container;
  /** 머리를 담은 상자 (숨쉬기 때 위아래로 까딱이는 건 이 상자) */
  headBox: Phaser.GameObjects.Container;
  head: Phaser.GameObjects.Image;
  body: Phaser.GameObjects.Image;
  /** 동작 그림으로 바꾼다. 없는 동작이면 기본 자세 */
  setPose(pose: PoseName): void;
  /** 이어진 동작 그림의 한 프레임을 보인다 */
  setFrame(anim: string, i: number, ms?: number): void;
  /** 도트 원화 인형만: 쓰러지는 동작을 재생한다 (instant면 쓰러진 모습으로 바로) */
  fall?(instant: boolean): void;
  /** 도트 원화 인형만: 다시 일어난다 */
  revive?(): void;
  /** 도트 원화 인형이면 true (숨쉬기·쓰러짐을 스스로 처리한다) */
  native?: boolean;
}

export type AnimInfo = { windup: number[]; strike: number[]; recover: number[] };

/** 이 직업에 이어진 동작 그림(예: 'attack')이 있으면 단계별 프레임 번호를 돌려준다 */
export function animFor(classId: string, name: string): AnimInfo | undefined {
  return (data.anims as AnimTable)[classId]?.[name];
}

type PoseTable = Record<string, Record<string, { file: string; head: { dx: number; dy: number; rot: number } }>>;

/** 컨테이너 안에 넣어 쓰는 모듈식 캐릭터. 발 아래 가운데가 (0,0), 키는 `height`. */
export function makePuppet(scene: Phaser.Scene, bodyId: string, headIdx: number, height: number, flip: boolean): ModularPuppet {
  const canvas = data.canvas;
  const k = height / (canvas * 0.95);
  const ts = data.texScale;
  const t = data.headTransform;
  const sx = flip ? -1 : 1;
  const hw = canvas * t.scale * k;
  const px = data.headPivot.x / canvas;
  const py = data.headPivot.y / canvas;
  const body = scene.add.image(0, 0, `mod:body:${bodyId}`).setOrigin(0.5, 0.96).setScale(k / ts).setFlipX(flip);
  const head = scene.add.image(0, 0, `mod:${data.heads[headIdx % data.heads.length].id}`).setOrigin(flip ? 1 - px : px, py).setScale((k * t.scale) / ts).setFlipX(flip);
  const headBox = scene.add.container(0, 0, [head]);
  const poses = (data.poses as PoseTable)[bodyId] ?? {};
  const place = (dx: number, dy: number, rot: number, smooth = false) => {
    const left = (t.x + dx - canvas * 0.5) * k * sx;
    const top = (t.y + dy - canvas * 0.96) * k;
    const x = flip ? left - hw + (1 - px) * hw : left + px * hw;
    const y = top + py * hw;
    const a = flip ? rot : -rot;
    scene.tweens.killTweensOf(head);
    if (!smooth) {
      head.setPosition(x, y).setAngle(a);
      return;
    }
    // 머리는 몸보다 살짝 늦게 따라오며 반동(튕김)이 있다: 뻣뻣하지 않게
    scene.tweens.add({ targets: head, x, y, angle: a, duration: 110, ease: 'Back.easeOut' });
  };
  place(0, 0, 0);
  const puppet = scene.add.container(0, 0, [headBox, body]);
  const setPose = (pose: PoseName) => {
    const p = pose === 'idle' ? undefined : poses[pose];
    body.setTexture(p ? `mod:pose:${bodyId}:${pose}` : `mod:body:${bodyId}`);
    if (p) place(p.head.dx, p.head.dy, p.head.rot, true);
    else place(0, 0, 0, true);
  };
  const anims = (data.anims as AnimTable)[bodyId] ?? {};
  const setFrame = (anim: string, i: number) => {
    const f = anims[anim]?.frames[i];
    if (!f) return;
    body.setTexture(`mod:anim:${bodyId}:${anim}:${i}`);
    place(f.head.dx, f.head.dy, f.head.rot, true);
  };
  return { puppet, headBox, head, body, setPose, setFrame };
}
