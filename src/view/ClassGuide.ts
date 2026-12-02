// 클래스 도감: 클래스마다 사거리·줄 규칙, 능력치 성향과 범위, 기본 행동, 고를 수 있는 전술을 보여준다.
// 내용은 모두 데이터에서 계산한다 (src/core/guide.ts).
import Phaser from 'phaser';
import { classGuide, type StatRange } from '../core/guide';
import { drawArt } from './art';
import { data, idx } from './context';
import { C, H, T, W, txt } from './theme';
import { makeButton } from './ui';

const r = (v: StatRange): string => (v[0] === v[1] ? `${v[0]}` : `${v[0]}~${v[1]}`);

export function openClassGuide(scene: Phaser.Scene, startClassId?: string): void {
  const layer = scene.add.container(0, 0).setDepth(80);
  layer.add(scene.add.rectangle(0, 0, W, H, 0x0c0a08, 1).setOrigin(0, 0).setInteractive());
  let body: Phaser.GameObjects.Container | null = null;
  let current = startClassId && data.classes.some((c) => c.id === startClassId) ? startClassId : data.classes[0].id;

  const draw = (): void => {
    body?.destroy();
    const b = scene.add.container(0, 0);
    body = b;
    layer.add(b);
    b.add(txt(scene, 12, 10, '클래스 도감', 16, T.accent));

    const n = data.classes.length;
    const tabW = (W - 24 - (n - 1) * 2) / n;
    data.classes.forEach((c, i) => {
      const sel = c.id === current;
      const btn = makeButton(scene, 12 + i * (tabW + 2), 36, tabW, 26, c.name, () => {
        current = c.id;
        draw();
      }, { fill: sel ? C.accent : C.panel2, color: sel ? '#1a1208' : T.text, size: 11 });
      b.add([btn.box, btn.label]);
    });

    const g = classGuide(idx, current);
    let y = 74;
    const add = (t: Phaser.GameObjects.Text, gap = 8): void => {
      b.add(t);
      y += t.height + gap;
    };
    const wrap = { wordWrap: { width: W - 24 }, lineSpacing: 2 };
    b.add(drawArt(scene, data, g.cls.art, 26, y + 14, 28));
    b.add(txt(scene, 48, y, g.cls.name, 18, T.text));
    b.add(txt(scene, 48 + g.cls.name.length * 19 + 6, y + 5, g.cls.role, 12, T.accent));
    y += 34;
    add(txt(scene, 12, y, g.cls.description, 12, T.text, { wordWrap: { width: W - 24 }, lineSpacing: 3 }), 10);

    add(txt(scene, 12, y, '줄과 사거리', 12, T.accent), 3);
    add(txt(scene, 12, y, `${g.reachName}: ${g.reachText}\n피해 속성: ${g.damageTypeText} (${g.damageTypeText === '마법' ? '마법 방어로 막음' : '물리 방어로 막음'})`, 10, T.dim, wrap), 9);

    add(txt(scene, 12, y, '능력치', 12, T.accent), 3);
    add(txt(scene, 12, y, `성향: ${g.cls.tendency}`, 10, T.dim, wrap), 3);
    if (g.stats) {
      const s = g.stats;
      add(
        txt(scene, 12, y, `체력 ${r(s.hp)} · 공격 ${r(s.atk)} · 속도 ${r(s.spd)} · 이동력 ${r(s.move)}\n물리 방어 ${r(s.def)} · 마법 방어 ${r(s.mdef)} · 치명타 ${r(s.crit)}% · 회피 ${r(s.eva)}%\n(이 클래스 용병 ${g.members.length}명 기준)`, 10, T.text, wrap),
        9,
      );
    }

    add(txt(scene, 12, y, '기본 행동 (특수능력은 전직에서)', 12, T.accent), 3);
    for (const sk of g.skills) {
      add(txt(scene, 12, y, `${sk.name}: ${sk.line}\n${sk.description}`, 10, T.dim, wrap), 5);
    }
    y += 3;
    add(txt(scene, 12, y, '고를 수 있는 전술', 12, T.accent), 3);
    add(txt(scene, 12, y, g.tactics.join(' · '), 10, T.dim, wrap), 7);
    add(txt(scene, 12, y, `이 클래스 용병: ${g.members.join(', ')}`, 10, T.dim, { wordWrap: { width: W - 24 } }), 0);

    const close = makeButton(scene, 12, H - 44, W - 24, 34, '닫기', () => layer.destroy(), { fill: C.accent, color: '#1a1208', size: 14 });
    b.add([close.box, close.label]);
  };
  draw();
}
