// 클래스 도감: 클래스마다 역할, 능력치 범위, 스킬, 상성, 고를 수 있는 전술을 보여준다.
// 내용은 모두 데이터에서 계산한다 (src/core/guide.ts).
import Phaser from 'phaser';
import { classGuide, type MatchupEntry } from '../core/guide';
import { drawArt } from './art';
import { data, idx } from './context';
import { C, H, T, W, txt } from './theme';
import { makeButton } from './ui';

const fmt = (list: MatchupEntry[]): string => (list.length ? list.map((e) => `${e.familyName} ×${e.mult}`).join(', ') : '없음');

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

    data.classes.forEach((c, i) => {
      const sel = c.id === current;
      const btn = makeButton(scene, 12 + i * 67.5, 36, 64, 26, c.name, () => {
        current = c.id;
        draw();
      }, { fill: sel ? C.accent : C.panel2, color: sel ? '#1a1208' : T.text, size: 12 });
      b.add([btn.box, btn.label]);
    });

    const g = classGuide(idx, current);
    let y = 74;
    const add = (t: Phaser.GameObjects.Text, gap = 8): void => {
      b.add(t);
      y += t.height + gap;
    };
    b.add(drawArt(scene, data, g.cls.art, 26, y + 14, 28));
    b.add(txt(scene, 48, y, g.cls.name, 18, T.text));
    b.add(txt(scene, 48 + g.cls.name.length * 19 + 6, y + 5, g.cls.role, 12, T.accent));
    y += 34;
    add(txt(scene, 12, y, `${g.reachText} · ${g.familyName} 계열`, 11, T.dim, { wordWrap: { width: W - 24 } }), 6);
    if (g.stats) {
      const r = (v: [number, number]) => (v[0] === v[1] ? `${v[0]}` : `${v[0]}~${v[1]}`);
      add(txt(scene, 12, y, `능력치 (이 클래스 용병 ${g.members.length}명 기준)\n체력 ${r(g.stats.hp)} · 공격 ${r(g.stats.atk)} · 방어 ${r(g.stats.def)} · 속도 ${r(g.stats.spd)}`, 11, T.text, { wordWrap: { width: W - 24 }, lineSpacing: 2 }), 10);
    }
    add(txt(scene, 12, y, g.cls.description, 12, T.text, { wordWrap: { width: W - 24 }, lineSpacing: 3 }), 12);

    add(txt(scene, 12, y, '스킬', 12, T.accent), 4);
    for (const s of g.skills) {
      add(txt(scene, 12, y, `${s.name}  ${s.line}\n${s.description}`, 10, T.dim, { wordWrap: { width: W - 24 }, lineSpacing: 2 }), 6);
    }
    y += 4;
    add(txt(scene, 12, y, '상성 (공격 피해 배율)', 12, T.accent), 4);
    add(
      txt(scene, 12, y, `내가 공격할 때  유리: ${fmt(g.attackGood)}  /  불리: ${fmt(g.attackBad)}\n내가 공격받을 때  피해 증가: ${fmt(g.defendBad)}  /  감소: ${fmt(g.defendGood)}`, 10, T.dim, { wordWrap: { width: W - 24 }, lineSpacing: 2 }),
      12,
    );
    add(txt(scene, 12, y, '고를 수 있는 전술', 12, T.accent), 4);
    add(txt(scene, 12, y, g.tactics.join(' · '), 10, T.dim, { wordWrap: { width: W - 24 }, lineSpacing: 2 }), 8);
    add(txt(scene, 12, y, `이 클래스 용병: ${g.members.join(', ')}`, 10, T.dim, { wordWrap: { width: W - 24 } }), 0);

    const close = makeButton(scene, 12, H - 44, W - 24, 34, '닫기', () => layer.destroy(), { fill: C.accent, color: '#1a1208', size: 14 });
    b.add([close.box, close.label]);
  };
  draw();
}
