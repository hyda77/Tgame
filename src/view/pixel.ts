// 도트(픽셀아트) 캐릭터: 옥토패스 트래블러 같은 도트 스프라이트 방식.
// 머리는 몸에 합쳐 한 장으로 미리 구워 둔다 (tools/art/pixelize.py → public/art/pix/atlas.*).
// 그래서 머리가 따로 놀지 않는다. makePuppet과 같은 모양으로 쓸 수 있다.
import Phaser from 'phaser';
import data from '../data/modular.json';
import type { ModularPuppet, PoseName } from './modular';
import { snapScale } from './pixelNative';

const ATLAS = 'pix';
/** 한 장의 크기(도트) */
const PX = 78;
/** 머리 색 변형 수 (원본·어두운·밝은) */
export const HEAD_VARIANTS = 3;

type AnimTable = Record<string, Record<string, { frames: unknown[] }>>;

export function preloadPixel(scene: Phaser.Scene): void {
  scene.load.atlas(ATLAS, 'art/pix/atlas.png', 'art/pix/atlas.json');
}

export function hasPixel(scene: Phaser.Scene, classId: string): boolean {
  return scene.textures.exists(ATLAS) && scene.textures.get(ATLAS).has(`${classId}:idle:0:0`);
}

/** 발 아래 가운데가 (0,0), 키는 `height`인 도트 캐릭터 (머리·몸 한 장) */
export function makePixelPuppet(scene: Phaser.Scene, bodyId: string, headIdx: number, height: number, flip: boolean, variant = 0): ModularPuppet {
  const tex = scene.textures.get(ATLAS);
  tex.setFilter(Phaser.Textures.FilterMode.NEAREST); // 도트가 뭉개지지 않게
  const sc = snapScale(scene, height / (PX * 0.95));
  const h = headIdx % data.heads.length;
  const v = variant % HEAD_VARIANTS;
  const key = (name: string) => `${bodyId}:${name}:${h}:${v}`;
  const body = scene.add.image(0, 0, ATLAS, key('idle')).setOrigin(0.5, 0.96).setScale(sc).setFlipX(flip);
  // 머리는 몸에 합쳐져 있다. 아래 둘은 makePuppet과 모양을 맞추려는 빈 자리.
  const head = scene.add.image(0, 0, ATLAS, key('idle')).setVisible(false);
  const headBox = scene.add.container(0, 0);
  const puppet = scene.add.container(0, 0, [body]);
  const show = (name: string) => {
    if (tex.has(key(name))) body.setFrame(key(name));
  };
  const anims = (data.anims as AnimTable)[bodyId] ?? {};
  return {
    puppet,
    headBox,
    head,
    body,
    setPose: (pose: PoseName) => show(pose),
    setFrame: (anim: string, i: number) => {
      if (anims[anim]) show(`${anim}${i}`);
    },
  };
}
