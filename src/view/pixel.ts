// 도트(픽셀아트) 캐릭터: 옥토패스 트래블러 같은 도트 스프라이트 방식.
// 그림은 tools/art/pixelize.py 가 고해상도 그림에서 만든다. makePuppet과 같은 모양으로 쓸 수 있다.
import Phaser from 'phaser';
import data from '../data/modular.json';
import type { ModularPuppet, PoseName } from './modular';

/** 도트 한 칸 = 원본 캔버스 몇 칸 (1254 / 78) */
const BODY_PX = 78;
const UNIT = data.canvas / BODY_PX;
const HEAD_PX = 40;

type Off = { dx: number; dy: number; rot: number };
type PoseTable = Record<string, Record<string, { file: string; head: Off }>>;
type AnimTable = Record<string, Record<string, { frames: { file: string; head: Off }[] }>>;

const pix = (file: string) => file.replace('art/modular/', 'art/pix/');

export function preloadPixel(scene: Phaser.Scene): void {
  for (const [k, f] of Object.entries(data.bodies)) scene.load.image(`pix:body:${k}`, pix(f));
  for (const h of data.heads) scene.load.image(`pix:${h.id}`, pix(h.file));
  for (const [k, poses] of Object.entries(data.poses as PoseTable)) {
    for (const [pose, v] of Object.entries(poses)) scene.load.image(`pix:pose:${k}:${pose}`, pix(v.file));
  }
  for (const [k, anims] of Object.entries(data.anims as AnimTable)) {
    for (const [name, a] of Object.entries(anims)) a.frames.forEach((f, i) => scene.load.image(`pix:anim:${k}:${name}:${i}`, pix(f.file)));
  }
}

/** 도트가 뭉개지지 않게 확대할 때 가장 가까운 칸 색을 쓴다 */
function crisp(scene: Phaser.Scene, key: string): string {
  if (scene.textures.exists(key)) scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST);
  return key;
}

export function hasPixel(scene: Phaser.Scene, classId: string): boolean {
  return scene.textures.exists(`pix:body:${classId}`);
}

/** 발 아래 가운데가 (0,0), 키는 `height`인 도트 캐릭터 */
export function makePixelPuppet(scene: Phaser.Scene, bodyId: string, headIdx: number, height: number, flip: boolean): ModularPuppet {
  const sc = height / (BODY_PX * 0.95);
  const sx = flip ? -1 : 1;
  const t = data.headTransform;
  const headKey = (i: number) => crisp(scene, `pix:${data.heads[i % data.heads.length].id}`);
  const body = scene.add.image(0, 0, crisp(scene, `pix:body:${bodyId}`)).setOrigin(0.5, 0.96).setScale(sc).setFlipX(flip);
  const head = scene.add.image(0, 0, headKey(headIdx)).setOrigin(0, 0).setScale(sc).setFlipX(flip);
  const headBox = scene.add.container(0, 0, [head]);
  const poses = (data.poses as PoseTable)[bodyId] ?? {};
  const anims = (data.anims as AnimTable)[bodyId] ?? {};
  // 머리는 도트 한 칸 단위로만 움직인다 (기울이기 없음)
  const place = (dx: number, dy: number) => {
    const col = Math.round((t.x + dx) / UNIT);
    const row = Math.round((t.y + dy) / UNIT);
    const left = (col - BODY_PX * 0.5) * sc * sx;
    const top = (row - BODY_PX * 0.96) * sc;
    head.setPosition(flip ? left - HEAD_PX * sc : left, top);
  };
  place(0, 0);
  const puppet = scene.add.container(0, 0, [headBox, body]);
  const setPose = (pose: PoseName) => {
    const p = pose === 'idle' ? undefined : poses[pose];
    body.setTexture(p ? crisp(scene, `pix:pose:${bodyId}:${pose}`) : `pix:body:${bodyId}`);
    place(p ? p.head.dx : 0, p ? p.head.dy : 0);
  };
  const setFrame = (anim: string, i: number) => {
    const f = anims[anim]?.frames[i];
    if (!f) return;
    body.setTexture(crisp(scene, `pix:anim:${bodyId}:${anim}:${i}`));
    place(f.head.dx, f.head.dy);
  };
  return { puppet, headBox, head, body, setPose, setFrame };
}
