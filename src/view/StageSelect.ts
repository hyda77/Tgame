// 스테이지 선택 + 전투 전 적 정보 화면. 내용은 core/briefing.ts가 데이터에서 만든다.
import Phaser from 'phaser';
import { stageBrief } from '../core/briefing';
import { data, idx, session } from './context';
import { C, H, T, W, txt } from './theme';
import { makeButton } from './ui';

export function openStageSelect(scene: Phaser.Scene, onClose: () => void): void {
  const layer = scene.add.container(0, 0).setDepth(80);
  layer.add(scene.add.rectangle(0, 0, W, H, 0x0c0a08, 1).setOrigin(0, 0).setInteractive());
  let body: Phaser.GameObjects.Container | null = null;
  let squadSel = 0;

  const draw = (): void => {
    body?.destroy();
    const b = scene.add.container(0, 0);
    body = b;
    layer.add(b);
    b.add(txt(scene, 12, 10, '스테이지 선택 · 적 정보', 16, T.accent));

    const n = data.stages.length;
    const tabW = (W - 24 - (n - 1) * 4) / n;
    data.stages.forEach((s, i) => {
      const sel = s.id === session.stageId;
      const btn = makeButton(scene, 12 + i * (tabW + 4), 36, tabW, 40, `${s.name}\n권장 Lv${s.recommendedLevel ?? '?'}`, () => {
        session.stageId = s.id;
        squadSel = 0;
        draw();
      }, { fill: sel ? C.accent : C.panel2, color: sel ? '#1a1208' : T.text, size: 12 });
      b.add([btn.box, btn.label]);
    });

    const br = stageBrief(idx, session.stageId);
    if (squadSel >= br.squads.length) squadSel = 0;
    const sn = br.squads.length;
    const sw = (W - 24 - (sn - 1) * 4) / sn;
    br.squads.forEach((sq, i) => {
      const sel = i === squadSel;
      const btn = makeButton(scene, 12 + i * (sw + 4), 84, sw, 26, sq.name, () => {
        squadSel = i;
        draw();
      }, { fill: sel ? C.line : C.panel2, color: sel ? T.accent : T.text, size: 11 });
      b.add([btn.box, btn.label]);
    });
    const wrap = { wordWrap: { width: W - 36 }, lineSpacing: 2 };
    const sq = br.squads[squadSel];
    let y = 120;
    const add = (t: Phaser.GameObjects.Text, gap = 6): void => {
      b.add(t);
      y += t.height + gap;
    };
    add(txt(scene, 12, y, `${sq.name}  (적 Lv${sq.level})`, 13, T.accent), 6);
    for (const m of sq.members) {
      add(txt(scene, 14, y, `${m.name} · ${m.kind}`, 12, T.text), 1);
      if (m.description) add(txt(scene, 20, y, m.description, 10, T.dim, { ...wrap, wordWrap: { width: W - 44 } }), 1);
      for (const t of m.traits) add(txt(scene, 20, y, `· ${t}`, 10, T.dim, { ...wrap, wordWrap: { width: W - 44 } }), 1);
      y += 6;
    }

    const close = makeButton(scene, 12, H - 44, W - 24, 34, '이 스테이지로 결정', () => {
      scene.input.off('wheel');
      layer.destroy();
      onClose();
    }, { fill: C.accent, color: '#1a1208', size: 14 });
    b.add([close.box, close.label]);
  };
  draw();
}
