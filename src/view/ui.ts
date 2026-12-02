// 버튼 등 작은 화면 부품
import Phaser from 'phaser';
import { C, T, txt } from './theme';

export interface Btn {
  box: Phaser.GameObjects.Rectangle;
  label: Phaser.GameObjects.Text;
  setEnabled(on: boolean): void;
  setLabel(s: string): void;
  destroy(): void;
}

export interface BtnOpts {
  fill?: number;
  size?: number;
  color?: string;
  enabled?: boolean;
  /** 버튼이 속할 컨테이너 (다시 그릴 때 한 번에 지우려고) */
  into?: Phaser.GameObjects.Container;
}

export function makeButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  onClick: () => void,
  o: BtnOpts = {},
): Btn {
  const fill = o.fill ?? C.panel2;
  const box = scene.add.rectangle(x, y, w, h, fill).setOrigin(0, 0).setStrokeStyle(1, C.line);
  const text = txt(scene, x + w / 2, y + h / 2, label, o.size ?? 12, o.color ?? T.text, { align: 'center' }).setOrigin(0.5);
  let enabled = o.enabled ?? true;
  const apply = () => {
    box.setAlpha(enabled ? 1 : 0.45);
    text.setAlpha(enabled ? 1 : 0.45);
  };
  box.setInteractive({ useHandCursor: true });
  box.on('pointerdown', () => {
    if (!enabled) return;
    box.setFillStyle(C.line);
    onClick();
  });
  box.on('pointerup', () => box.setFillStyle(fill));
  box.on('pointerout', () => box.setFillStyle(fill));
  apply();
  o.into?.add([box, text]);
  return {
    box,
    label: text,
    setEnabled(on) {
      enabled = on;
      apply();
    },
    setLabel(s) {
      text.setText(s);
    },
    destroy() {
      box.destroy();
      text.destroy();
    },
  };
}

/** 체력 막대. 중심이 아닌 왼쪽 위 기준. 비율은 0~1. */
export function drawHpBar(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  w: number,
  h: number,
  ratio: number,
): void {
  const r = Math.max(0, Math.min(1, ratio));
  g.fillStyle(C.hpBack, 1).fillRect(x, y, w, h);
  g.fillStyle(r > 0.35 ? C.hpFill : C.hpLow, 1).fillRect(x, y, Math.round(w * r), h);
}
