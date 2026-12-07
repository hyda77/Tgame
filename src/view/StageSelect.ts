// 스테이지 선택 + 전투 전 적 정보 화면. 내용은 core/briefing.ts가 데이터에서 만든다.
import Phaser from 'phaser';
import { stageBrief, winRateRange } from '../core/briefing';
import { validateFormation } from '../core/formation';
import { runSimulation } from '../core/simulate';
import { data, idx, session } from './context';
import { C, H, T, W, txt } from './theme';
import { makeButton } from './ui';

export function openStageSelect(scene: Phaser.Scene, onClose: () => void): void {
  const layer = scene.add.container(0, 0).setDepth(80);
  layer.add(scene.add.rectangle(0, 0, W, H, 0x0c0a08, 1).setOrigin(0, 0).setInteractive());
  let body: Phaser.GameObjects.Container | null = null;
  let squadSel = 0;
  let risk: { key: string; text: string } | null = null;

  const draw = (): void => {
    body?.destroy();
    const b = scene.add.container(0, 0);
    body = b;
    layer.add(b);
    b.add(txt(scene, 12, 10, '스테이지 선택 · 적 정보', 16, T.accent));

    // 왼쪽: 스테이지 목록 / 오른쪽: 적 부대 정보
    const LW = 188;
    const RX = LW + 24;
    const RW = W - RX - 12;
    const tabH = 26;
    data.stages.filter((s) => !s.escort && !s.hidden).forEach((s, i) => {
      const sel = s.id === session.stageId;
      const btn = makeButton(scene, 12, 36 + i * (tabH + 2), LW, tabH, `${s.name}  · 권장 Lv${s.recommendedLevel ?? '?'}`, () => {
        session.stageId = s.id;
        session.contractId = null; // 계약 없이 고른 스테이지
        squadSel = 0;
        draw();
      }, { fill: sel ? C.accent : C.panel2, color: sel ? '#1a1208' : T.text, size: 12 });
      b.add([btn.box, btn.label]);
    });

    const br = stageBrief(idx, session.stageId, session.seen);
    if (squadSel >= br.squads.length) squadSel = 0;
    const sn = br.squads.length;
    const sw = (RW - (sn - 1) * 4) / sn;
    br.squads.forEach((sq, i) => {
      const sel = i === squadSel;
      const btn = makeButton(scene, RX + i * (sw + 4), 36, sw, 26, sq.name, () => {
        squadSel = i;
        draw();
      }, { fill: sel ? C.line : C.panel2, color: sel ? T.accent : T.text, size: 11 });
      b.add([btn.box, btn.label]);
    });
    const wrap = { wordWrap: { width: RW - 12 }, lineSpacing: 2 };
    const sq = br.squads[squadSel];
    let y = 70;
    const add = (t: Phaser.GameObjects.Text, gap = 6): void => {
      b.add(t);
      y += t.height + gap;
    };
    add(txt(scene, RX, y, `${sq.name}  (적 Lv${sq.level})`, 13, T.accent), 6);
    for (const m of sq.members) {
      add(txt(scene, RX + 2, y, `${m.name} · ${m.kind}`, 12, T.text), 1);
      if (m.description) add(txt(scene, RX + 8, y, m.description, 10, T.dim, wrap), 1);
      for (const t of m.traits) add(txt(scene, RX + 8, y, `· ${t}`, 10, T.dim, wrap), 1);
      y += 4;
    }

    // 위험도: 지금 편성으로 자동 지휘 전투를 돌려 승률 구간을 보여준다 (참고용)
    const key = `${session.stageId}|${JSON.stringify(session.formation)}`;
    const ok = validateFormation(idx, session.formation).length === 0;
    b.add(txt(scene, 12, H - 116, risk && risk.key === key ? risk.text : ok ? '위험도: 아직 계산 안 함' : '위험도: 편성을 먼저 완성하세요', 11, T.text, { wordWrap: { width: LW } }));
    const rb = makeButton(scene, 12, H - 80, LW, 30, '위험도 계산', () => {
      risk = { key, text: '계산 중…' };
      draw();
      scene.time.delayedCall(40, () => {
        const r = runSimulation(data, session.stageId, session.formation, 20, session.nextSeed, session.records);
        const [lo, hi] = winRateRange(r.winRate, 20);
        risk = { key, text: `위험도: 예상 승률 ${lo}~${hi}% (자동 지휘 20판 기준, 직접 지휘하면 더 유리)` };
        draw();
      });
    }, { size: 11, enabled: ok });
    b.add([rb.box, rb.label]);

    const close = makeButton(scene, 12, H - 42, LW, 34, '이 스테이지로 결정', () => {
      scene.input.off('wheel');
      layer.destroy();
      onClose();
    }, { fill: C.accent, color: '#1a1208', size: 14 });
    b.add([close.box, close.label]);
  };
  draw();
}
