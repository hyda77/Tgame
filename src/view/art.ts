// 그림 ID → 실제 표현. 코드는 그림 ID만 알고, 색/파일 경로는 데이터(assets.json)에서 찾는다.
// 그림 파일이 생기면 assets.json의 kind를 'image'로 바꾸고 여기서 이미지로 그리게 확장한다.
import Phaser from 'phaser';
import type { GameData } from '../core/types';

const FALLBACK = '#888888';

export function artColor(data: GameData, artId: string): number {
  const entry = data.assets[artId];
  return Phaser.Display.Color.HexStringToColor(entry?.color ?? FALLBACK).color;
}

/** 그림 ID로 네모를 그린다 (시제품 1차: 그림 없음). 중심 기준 좌표. */
export function drawArt(
  scene: Phaser.Scene,
  data: GameData,
  artId: string,
  x: number,
  y: number,
  size: number,
): Phaser.GameObjects.Rectangle {
  return scene.add.rectangle(x, y, size, size, artColor(data, artId));
}
