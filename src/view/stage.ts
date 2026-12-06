// 전투 무대 배경 (옥토패스 HD-2D풍): 겹겹의 원경, 안개, 땅의 질감, 앞쪽 나무, 빛줄기와 먼지.
// 그림 파일 없이 코드로 그린다. 무대 크기 SW×SH 좌표계를 쓴다.
// 블러·블룸은 WebGL에서만 켠다 (캔버스 렌더러에서는 그냥 건너뛴다).
import Phaser from 'phaser';

export const STAGE_W = 640;
export const STAGE_H = 360;
export const HORIZON = 110;

/** 항상 같은 결과가 나오는 난수 (무대가 매번 달라 보이지 않게) */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function mix(a: number, b: number, t: number): number {
  const ca = Phaser.Display.Color.ValueToColor(a);
  const cb = Phaser.Display.Color.ValueToColor(b);
  const c = Phaser.Display.Color.Interpolate.ColorWithColor(ca, cb, 100, t * 100);
  return Phaser.Display.Color.GetColor(c.r, c.g, c.b);
}

function isWebGL(scene: Phaser.Scene): boolean {
  return scene.renderer.type === Phaser.WEBGL;
}

/** 필터(흐림)를 켤 수 있으면 켠다 */
function blur(scene: Phaser.Scene, g: Phaser.GameObjects.Graphics, x: number, y: number, strength = 1): void {
  if (!isWebGL(scene)) return;
  g.enableFilters();
  g.filters!.internal.addBlur(1, x, y, strength);
}

/** 산등성이: 들쭉날쭉한 능선을 따라 아래까지 채운다 */
function ridge(g: Phaser.GameObjects.Graphics, rnd: () => number, base: number, amp: number, step: number, color: number, alpha = 1): void {
  g.fillStyle(color, alpha).beginPath().moveTo(-20, HORIZON + 4);
  let y = base;
  for (let x = -20; x <= STAGE_W + 20; x += step) {
    y = Phaser.Math.Clamp(y + (rnd() - 0.5) * amp, base - amp * 2, base + amp * 2);
    g.lineTo(x, y);
  }
  g.lineTo(STAGE_W + 20, HORIZON + 4).closePath().fillPath();
}

/** 소나무 한 그루 (겹친 삼각형) */
function pine(g: Phaser.GameObjects.Graphics, x: number, y: number, h: number, color: number): void {
  const w = h * 0.42;
  g.fillStyle(color, 1);
  for (let i = 0; i < 4; i++) {
    const ty = y - h + (i * h) / 4.4;
    const bw = w * (0.45 + i * 0.28);
    g.fillTriangle(x, ty, x - bw, ty + h * 0.34, x + bw, ty + h * 0.34);
  }
  g.fillRect(x - 1.5, y - h * 0.12, 3, h * 0.12);
}


/** 빛줄기와 떠다니는 먼지 */
function lightFx(scene: Phaser.Scene, R: () => number): Phaser.GameObjects.GameObject[] {
  const rays = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD);
  // 옅은 땅안개
  for (let i = 0; i < 6; i++) rays.fillStyle(0xdfe6ee, 0.02).fillEllipse(STAGE_W / 2, 250 + i * 8, 640 - i * 40, 36 + i * 8);

  // 떠다니는 먼지 / 반딧불: 천천히 위아래로 흔들린다
  const motes: Phaser.GameObjects.GameObject[] = [];
  for (let i = 0; i < 28; i++) {
    const dot = scene.add.circle(R() * STAGE_W, 40 + R() * (STAGE_H - 70), 0.8 + R() * 0.8, i % 3 === 0 ? 0xffe9a8 : 0xffffff, 0.4).setBlendMode(Phaser.BlendModes.ADD);
    scene.tweens.add({ targets: dot, y: dot.y - 10 - R() * 14, x: dot.x + (R() - 0.5) * 24, alpha: 0.12, duration: 2600 + R() * 2600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut', delay: R() * 2000 });
    motes.push(dot);
  }

  return [rays, ...motes];
}

export interface Stage {
  /** 유닛 위에 덮이는 앞쪽 장식 (나무 둥치, 풀숲, 빛줄기) */
  front: Phaser.GameObjects.GameObject[];
}

const BG_KEY = 'stage:bg';
/** 장면의 푸른 달빛에 맞춰 캐릭터 색에 곱하는 색 (밝고 따뜻한 원래 색을 차갑고 어둡게) */
export const STAGE_TINT = 0xf2f0f6;
export function preloadStage(scene: Phaser.Scene): void {
  scene.load.image(BG_KEY, 'art/bg/battle_plaza_pixel.png');
}

/** PixelLab 배경 그림 */
function paintedBackdrop(scene: Phaser.Scene, host: Phaser.GameObjects.Container): void {
  // 배경 그림은 캐릭터와 같은 도트 크기(1배)로 그대로 깐다. 흐림 없이 또렷하게.
  // 원경(하늘·산)은 한 장 전체를 깔고 천천히 좌우로 흔들고, 땅은 고정해서 위에 덮는다 (겹쳐 움직이는 깊이감)
  const SPLIT = 150;
  const far = scene.add.image(-8, 0, BG_KEY).setOrigin(0, 0).setScale(1.04, 1);
  scene.tweens.add({ targets: far, x: 0, duration: 9000, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  const ground = scene.add.image(0, 0, BG_KEY).setOrigin(0, 0).setCrop(0, SPLIT, STAGE_W, STAGE_H - SPLIT);
  host.add([far, ground]);
  // 천천히 흘러가는 안개 띠
  const fog = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD);
  for (let i = 0; i < 14; i++) fog.fillStyle(0xe6dcd8, 0.011).fillEllipse(0, 0, 440 - i * 28, 50 - i * 3);
  fog.setPosition(140, 214);
  scene.tweens.add({ targets: fog, x: 500, duration: 24000, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  host.add(fog);
  // 땅 쪽을 살짝 어둡게 눌러 발밑 그림자와 글자가 잘 보이게
  const shade = scene.add.graphics();
  for (let y = 120; y < STAGE_H; y += 4) shade.fillStyle(0x1a1208, 0.02 + 0.08 * ((y - 120) / (STAGE_H - 120))).fillRect(0, y, STAGE_W, 4);
  host.add(shade);
}

/** 배경을 host(컨테이너)에 쌓는다. 반환값 front는 유닛을 올린 뒤 위에 얹는다. */
export function buildStage(scene: Phaser.Scene, host: Phaser.GameObjects.Container): Stage {
  const R = rng(20260);
  if (scene.textures.exists(BG_KEY)) {
    paintedBackdrop(scene, host);
    return { front: [...lightFx(scene, R)] };
  }

  // 1) 하늘 + 해
  const sky = scene.add.graphics();
  for (let y = 0; y < HORIZON + 6; y += 2) sky.fillStyle(mix(0x141a34, 0xd98a52, Math.pow(y / HORIZON, 1.5)), 1).fillRect(0, y, STAGE_W, 2);
  // 구름: 길쭉한 줄무늬
  for (let i = 0; i < 9; i++) {
    const cy = 24 + R() * 62;
    const cx = R() * STAGE_W;
    const cw = 70 + R() * 130;
    sky.fillStyle(mix(0x6a5a78, 0xf0a870, cy / HORIZON), 0.28).fillEllipse(cx, cy, cw, 5 + R() * 5);
  }
  // 해와 후광
  for (let i = 0; i < 6; i++) sky.fillStyle(0xffd9a0, 0.07).fillCircle(470, HORIZON - 34, 14 + i * 16);
  sky.fillStyle(0xfff0cc, 0.95).fillCircle(470, HORIZON - 34, 9);
  host.add(sky);

  // 2) 먼 산 세 겹: 멀수록 하늘색에 가깝고 흐릿하다
  const far = scene.add.graphics();
  ridge(far, R, 78, 10, 14, 0x6b5870, 1);
  ridge(far, R, 88, 9, 12, 0x4d4560, 1);
  blur(scene, far, 1.5, 0.6, 1);
  host.add(far);
  const mid = scene.add.graphics();
  ridge(mid, R, 98, 8, 10, 0x343a4c, 1);
  // 숲 띠: 작은 소나무가 줄지어
  for (let x = -10; x < STAGE_W + 10; x += 7 + R() * 7) pine(mid, x, HORIZON + 4, 16 + R() * 14, mix(0x1d2a2a, 0x28362f, R()));
  blur(scene, mid, 0.8, 0.4, 1);
  host.add(mid);

  // 지평선 안개 (가로 띠)
  const haze = scene.add.graphics();
  for (let i = 0; i < 10; i++) haze.fillStyle(0xe8a878, 0.05).fillRect(0, HORIZON - 26 + i * 3, STAGE_W, 8);
  host.add(haze);

  // 3) 땅: 풀빛 바탕 + 가까울수록 어둡게 + 빛 얼룩 + 풀잎 + 돌 + 흙길
  const ground = scene.add.graphics();
  for (let y = HORIZON; y < STAGE_H; y += 2) {
    const t = (y - HORIZON) / (STAGE_H - HORIZON);
    ground.fillStyle(mix(0x4a5a34, 0x1b2a1a, Math.pow(t, 0.8)), 1).fillRect(0, y, STAGE_W, 2);
  }
  // 흙길: 세 줄의 완만한 띠
  for (const ly of [196, 270, 342]) {
    for (let i = 0; i < 6; i++) ground.fillStyle(0x6a5238, 0.07).fillEllipse(STAGE_W / 2, ly, 560 - i * 50, 26 - i * 3);
  }
  // 해가 비추는 땅의 빛 얼룩
  for (let i = 0; i < 7; i++) ground.fillStyle(0xffd08a, 0.035).fillEllipse(470, HORIZON + 40, 80 + i * 50, 16 + i * 10);
  // 풀 무더기 (멀리 있는 건 작고 옅게)
  for (let i = 0; i < 260; i++) {
    const x = R() * STAGE_W;
    const y = HORIZON + 6 + R() * (STAGE_H - HORIZON - 6);
    const t = (y - HORIZON) / (STAGE_H - HORIZON);
    const len = 1.5 + t * 4;
    const c = mix(0x7a9a52, 0x2f4a2a, R());
    ground.lineStyle(1, c, 0.35 + t * 0.35);
    ground.lineBetween(x, y, x - 1, y - len).lineBetween(x + 2, y, x + 3, y - len * 0.8);
  }
  // 돌멩이
  for (let i = 0; i < 18; i++) {
    const x = R() * STAGE_W;
    const y = HORIZON + 20 + R() * (STAGE_H - HORIZON - 30);
    const s = 2 + ((y - HORIZON) / (STAGE_H - HORIZON)) * 4;
    ground.fillStyle(0x000000, 0.25).fillEllipse(x + 1, y + s * 0.5, s * 2.2, s * 0.8);
    ground.fillStyle(mix(0x6a6a68, 0x3a3a3c, R()), 1).fillEllipse(x, y, s * 2, s * 1.3);
    ground.fillStyle(0xffffff, 0.15).fillEllipse(x - s * 0.3, y - s * 0.3, s * 0.8, s * 0.4);
  }
  host.add(ground);

  // 4) 앞쪽 장식 (유닛 위): 양끝의 큰 나무와 풀숲. 흐리게 해서 초점이 캐릭터에 가게 한다.
  const front = scene.add.graphics();
  const trunk = (x: number, w: number, c: number) => {
    front.fillStyle(c, 1).fillRect(x - w / 2, -10, w, STAGE_H + 20);
    front.fillStyle(0xffffff, 0.05).fillRect(x - w / 2, -10, w * 0.25, STAGE_H + 20);
  };
  trunk(-6, 44, 0x120f0d);
  trunk(STAGE_W + 6, 52, 0x120f0d);
  // 잎 덩어리
  for (let i = 0; i < 9; i++) {
    front.fillStyle(0x0d1a12, 0.95).fillEllipse(8 + R() * 40, 8 + i * 12 + R() * 8, 50 + R() * 30, 30);
    front.fillStyle(0x0d1a12, 0.95).fillEllipse(STAGE_W - 8 - R() * 40, 12 + i * 12 + R() * 8, 54 + R() * 30, 30);
  }
  // 아래쪽 풀숲
  for (let i = 0; i < 26; i++) {
    const x = R() * STAGE_W;
    const hh = 10 + R() * 16;
    front.fillStyle(mix(0x0e1c10, 0x1a2e16, R()), 1).fillTriangle(x - 4, STAGE_H + 2, x, STAGE_H - hh, x + 4, STAGE_H + 2);
  }
  blur(scene, front, 1.6, 1.2, 1);

  const fx = lightFx(scene, R);
  return { front: [front, ...fx] };
}

/** 카메라 전체에 빛 번짐(블룸)을 은은하게 건다. WebGL에서만 동작한다. */
export function addBloom(scene: Phaser.Scene): (() => void) | undefined {
  if (!isWebGL(scene)) return undefined;
  try {
    const [fx] = Phaser.Actions.AddEffectBloom(scene.cameras.main, { blurSteps: 3, blurQuality: 1, blendAmount: 0.3, threshold: 0.93 } as never) as unknown as Array<{ parallelFilters: { destroy(): void } }>;
    return () => fx.parallelFilters.destroy();
  } catch {
    return undefined; // 지원하지 않는 환경이면 효과 없이 진행
  }
}
