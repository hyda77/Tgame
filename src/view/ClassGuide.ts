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
    // 두 칸: 왼쪽은 클래스 소개·사거리·능력치, 오른쪽은 기본 행동·전술
    const CW = (W - 36) / 2;
    const col = [{ x: 12, y: 70 }, { x: 24 + CW, y: 70 }];
    let c = 0;
    const wrap = { wordWrap: { width: CW }, lineSpacing: 2 };
    const add = (t: Phaser.GameObjects.Text, gap = 7): void => {
      b.add(t);
      col[c].y += t.height + gap;
    };
    const put = (text: string, size: number, color: string, gap: number, style: object = wrap): void => {
      add(txt(scene, col[c].x, col[c].y, text, size, color, style), gap);
    };
    b.add(drawArt(scene, data, g.cls.art, 26, col[0].y + 14, 28));
    b.add(txt(scene, 48, col[0].y, g.cls.name, 18, T.text));
    b.add(txt(scene, 48 + g.cls.name.length * 19 + 6, col[0].y + 5, g.cls.role, 12, T.accent));
    col[0].y += 34;
    put(g.cls.description, 11, T.text, 8, { wordWrap: { width: CW }, lineSpacing: 3 });
    put('줄과 사거리', 12, T.accent, 2);
    put(`${g.reachName}: ${g.reachText}\n피해 속성: ${g.damageTypeText} (${g.damageTypeText === '마법' ? '마법 방어로 막음' : '물리 방어로 막음'})`, 10, T.dim, 7);
    put('능력치', 12, T.accent, 2);
    put(`성향: ${g.cls.tendency}`, 10, T.dim, 2);
    if (g.stats) {
      const s = g.stats;
      put(`체력 ${r(s.hp)} · 공격 ${r(s.atk)} · 속도 ${r(s.spd)} · 이동력 ${r(s.move)}\n물리 방어 ${r(s.def)} · 마법 방어 ${r(s.mdef)} · 치명타 ${r(s.crit)}% · 회피 ${r(s.eva)}%\n(이 클래스 용병 ${g.members.length}명 기준)`, 10, T.text, 7);
    }

    c = 1;
    put('기본 행동 (특수능력은 전직에서)', 12, T.accent, 2);
    for (const sk of g.skills) put(`${sk.name}: ${sk.line}\n${sk.description}`, 10, T.dim, 5);
    put('고를 수 있는 전술', 12, T.accent, 2);
    put(g.tactics.join(' · '), 10, T.dim, 6);
    put(`이 클래스 용병: ${g.members.join(', ')}`, 10, T.dim, 0);

    const close = makeButton(scene, W - 92, 6, 80, 26, '닫기', () => layer.destroy(), { fill: C.accent, color: '#1a1208', size: 12 });
    b.add([close.box, close.label]);
  };
  draw();
}
