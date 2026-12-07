// 화면 공통 설정: 크기, 색, 글자
import Phaser from 'phaser';

/** 논리 화면 크기 (PC·가로 16:9, 2026-12-07 결정). 모든 좌표는 이 크기 기준. */
export const W = 640;
export const H = 360;
/** 선명도: 실제 그리는 크기를 이 배수로 키운다 (폰 화면 해상도 대응) */
export const SCALE = Math.min(3, Math.max(2, Math.ceil(window.devicePixelRatio || 2)));

export const C = {
  bg: 0x14110f,
  panel: 0x241f1b,
  panel2: 0x302a24,
  line: 0x4a4037,
  accent: 0xd9a441,
  good: 0x6fbf6a,
  bad: 0xd9594c,
  player: 0x4f86c6,
  enemy: 0xc65a4f,
  hpBack: 0x3a1d1a,
  hpFill: 0x6fbf6a,
  hpLow: 0xd9594c,
  white: 0xffffff,
};

export const T = {
  text: '#efe6d8',
  dim: '#9a8f80',
  accent: '#e8b94f',
  good: '#8fd37f',
  bad: '#f0766a',
};

/** 지금 글자를 그릴 때 쓰는 선명도 (가로 무대에서는 창 크기에 맞춰 바뀐다) */
export const render = { scale: SCALE };

const FONT = '"Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif';

export function txt(
  scene: Phaser.Scene,
  x: number,
  y: number,
  s: string,
  size = 12,
  color = T.text,
  extra: Phaser.Types.GameObjects.Text.TextStyle = {},
): Phaser.GameObjects.Text {
  return scene.add.text(x, y, s, {
    fontFamily: FONT,
    fontSize: `${size}px`,
    color,
    resolution: render.scale,
    ...extra,
  });
}

/** 화면 크기를 SCALE배로 키워 그리되, 좌표는 W×H 기준으로 쓰게 카메라를 맞춘다. */
export function setupCamera(scene: Phaser.Scene): void {
  const cam = scene.cameras.main;
  cam.setZoom(SCALE);
  cam.centerOn(W / 2, H / 2);
  cam.setBackgroundColor(C.bg);
}
