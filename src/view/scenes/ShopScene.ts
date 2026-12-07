// 상점·장비 화면: 번 돈으로 일반 장비를 사고(사기 탭), 용병에게 끼운다(끼우기 탭).
// 규칙은 core/equipment.ts. 이 화면은 보여주고 누른 것을 규칙 함수에 넘길 뿐이다.
import Phaser from 'phaser';
import { EQUIP_SLOTS, allItems, buyItem, canUse, equipGear, findItem, itemEffectText, unequipGear, type ItemDef } from '../../core/equipment';
import type { EquipSlot } from '../../core/types';
import { data, idx, save, session } from '../context';
import { C, H, T, W, setupCamera, txt } from '../theme';
import { makeButton } from '../ui';

const PAGE = 8; // 가로 화면: 2열 x 4줄
const ROW_H = 54;
const LIST_Y = 76;
const COL_W = 308;
const ROW_X = (k: number): number => 12 + (k % 2) * (COL_W + 8);
const ROW_Y = (k: number): number => LIST_Y + Math.floor(k / 2) * ROW_H;

type Tab = 'buy' | 'equip';
type Filter = 'all' | EquipSlot;

export class ShopScene extends Phaser.Scene {
  private layer!: Phaser.GameObjects.Container;
  private tab: Tab = 'buy';
  private filter: Filter = 'all';
  private page = 0;
  /** 끼우기 탭: 고른 용병과 고른 칸 */
  private mercId: string | null = null;
  private slot: EquipSlot | null = null;
  private note = '';

  constructor() {
    super('Shop');
  }

  create(): void {
    setupCamera(this);
    this.render();
  }

  private render(): void {
    this.layer?.destroy();
    this.layer = this.add.container(0, 0);
    const add = <T extends Phaser.GameObjects.GameObject>(o: T): T => {
      this.layer.add(o);
      return o;
    };
    add(txt(this, 12, 10, '상점 · 장비', 18, T.accent));
    add(txt(this, W - 12, 12, `${session.money}G`, 14, T.good).setOrigin(1, 0));
    this.button(170, 6, 90, 28, '사기', () => this.go('buy'), this.tab === 'buy');
    this.button(264, 6, 90, 28, '끼우기', () => this.go('equip'), this.tab === 'equip');
    if (this.tab === 'buy') this.drawBuy(add);
    else if (this.mercId === null) this.drawMercList(add);
    else if (this.slot === null) this.drawMerc(add);
    else this.drawPicker(add);
    if (this.note) add(txt(this, 12, H - 62, this.note, 11, T.accent, { wordWrap: { width: W - 24 } }));
    this.button(12, H - 34, 160, 28, this.tab === 'equip' && this.mercId !== null ? (this.slot ? '← 칸 고르기' : '← 용병 고르기') : '편성 화면으로', () => {
      this.note = '';
      if (this.tab === 'equip' && this.mercId !== null) {
        if (this.slot) this.slot = null;
        else this.mercId = null;
        this.page = 0;
        this.render();
      } else this.scene.start('Formation');
    });
  }

  private button(x: number, y: number, w: number, h: number, label: string, fn: () => void, on = false, enabled = true): void {
    const b = makeButton(this, x, y, w, h, label, fn, { size: 12, fill: on ? C.accent : C.panel2, color: on ? '#1a1208' : T.text, enabled });
    this.layer.add([b.box, b.label]);
  }

  private go(tab: Tab): void {
    this.tab = tab;
    this.page = 0;
    this.mercId = null;
    this.slot = null;
    this.note = '';
    this.render();
  }

  private pager(total: number): void {
    const pages = Math.max(1, Math.ceil(total / PAGE));
    this.button(W - 12 - 70 - 60 - 70 - 8, H - 34, 70, 28, '◀ 이전', () => { this.page = Math.max(0, this.page - 1); this.render(); }, false, this.page > 0);
    const t = txt(this, W - 12 - 70 - 30 - 4, H - 28, `${this.page + 1} / ${pages}`, 12, T.dim).setOrigin(0.5, 0);
    this.layer.add(t);
    this.button(W - 82, H - 34, 70, 28, '다음 ▶', () => { this.page = Math.min(pages - 1, this.page + 1); this.render(); }, false, this.page < pages - 1);
  }

  // ───────── 사기 ─────────

  private drawBuy(add: <T extends Phaser.GameObjects.GameObject>(o: T) => T): void {
    const filters: [Filter, string][] = [['all', '전체'], ['weapon', '무기'], ['offhand', '보조'], ['armor', '갑옷']];
    filters.forEach(([f, label], i) => this.button(12 + i * 85, 42, 80, 24, label, () => { this.filter = f; this.page = 0; this.render(); }, this.filter === f));
    const items = allItems(data).filter((i) => this.filter === 'all' || i.slot === this.filter);
    items.slice(this.page * PAGE, this.page * PAGE + PAGE).forEach((it, k) => {
      const x = ROW_X(k);
      const y = ROW_Y(k);
      add(this.add.rectangle(x, y, COL_W, ROW_H - 4, C.panel).setOrigin(0, 0).setStrokeStyle(1, C.line));
      add(txt(this, x + 8, y + 6, `${it.name}  (${it.gradeName})`, 13, T.text));
      add(txt(this, x + 8, y + 24, `${data.equipment.slots[it.slot].label}${it.classId ? ` · ${idx.cls(it.classId).name} 전용` : ' · 공용'} · ${itemEffectText(data, it)}`, 9, T.dim, { wordWrap: { width: COL_W - 90 } }));
      this.button(x + COL_W - 80, y + 8, 72, 34, `${it.price}G`, () => this.buy(it), false, session.money >= it.price);
    });
    this.pager(items.length);
  }

  private buy(it: ItemDef): void {
    const r = buyItem(data, session.money, session.stash, it.id);
    if (!r) {
      this.note = '돈이 모자랍니다.';
    } else {
      session.money = r.money;
      session.stash = r.stash;
      save();
      this.note = `「${it.name}」을(를) 샀습니다. '끼우기' 탭에서 용병에게 끼우세요.`;
    }
    this.render();
  }

  // ───────── 끼우기 ─────────

  private gearText(id: string): string {
    const rec = session.records[id];
    const g = rec?.gear ?? {};
    return EQUIP_SLOTS.map((s) => `${data.equipment.slots[s].label}: ${g[s] ? findItem(data, g[s]!)?.name ?? '?' : '-'}`).join('  ');
  }

  private drawMercList(add: <T extends Phaser.GameObjects.GameObject>(o: T) => T): void {
    add(txt(this, 12, 48, `보관함 ${session.stash.length}개 · 용병을 눌러 장비를 끼웁니다`, 11, T.dim));
    const mercs = data.mercenaries.filter((m) => session.records[m.id]);
    mercs.slice(this.page * PAGE, this.page * PAGE + PAGE).forEach((m, k) => {
      const x = ROW_X(k);
      const y = ROW_Y(k);
      add(this.add.rectangle(x, y, COL_W, ROW_H - 4, C.panel).setOrigin(0, 0).setStrokeStyle(1, C.line));
      add(txt(this, x + 8, y + 6, `${m.isHero ? '★' : ''}${m.name}  ${idx.cls(m.classId).name} Lv${session.records[m.id].level}`, 13, T.text));
      add(txt(this, x + 8, y + 26, this.gearText(m.id), 10, T.dim, { wordWrap: { width: COL_W - 88 } }));
      this.button(x + COL_W - 70, y + 8, 62, 34, '장비 ▸', () => { this.mercId = m.id; this.page = 0; this.render(); });
    });
    this.pager(mercs.length);
  }

  private drawMerc(add: <T extends Phaser.GameObjects.GameObject>(o: T) => T): void {
    const m = idx.merc(this.mercId!);
    add(txt(this, 12, 48, `${m.name}  ${idx.cls(m.classId).name} Lv${session.records[m.id].level}`, 14, T.text));
    EQUIP_SLOTS.forEach((s, k) => {
      const x = ROW_X(k);
      const y = ROW_Y(k);
      const cur = session.records[m.id].gear?.[s];
      const it = cur ? findItem(data, cur) : undefined;
      add(this.add.rectangle(x, y, COL_W, ROW_H - 4, C.panel).setOrigin(0, 0).setStrokeStyle(1, C.line));
      add(txt(this, x + 8, y + 6, `${data.equipment.slots[s].label}: ${it ? it.name : '없음'}`, 13, it ? T.text : T.dim));
      add(txt(this, x + 8, y + 30, it ? itemEffectText(data, it) : '비어 있음', 9, T.dim, { wordWrap: { width: COL_W - 160 } }));
      this.button(x + COL_W - 148, y + 8, 70, 34, '바꾸기', () => { this.slot = s; this.page = 0; this.note = ''; this.render(); });
      this.button(x + COL_W - 74, y + 8, 66, 34, '벗기', () => this.take(m.id, s), false, !!it);
    });
  }

  private take(mercId: string, s: EquipSlot): void {
    const r = unequipGear({ records: session.records, stash: session.stash }, mercId, s);
    if (r) {
      session.records = r.records;
      session.stash = r.stash;
      save();
      this.note = '벗어서 보관함에 넣었습니다.';
    }
    this.render();
  }

  private drawPicker(add: <T extends Phaser.GameObjects.GameObject>(o: T) => T): void {
    const m = idx.merc(this.mercId!);
    const s = this.slot!;
    add(txt(this, 12, 48, `${m.name}의 ${data.equipment.slots[s].label} — 보관함에서 고르세요`, 12, T.dim));
    const owned = session.stash.map((id) => findItem(data, id)).filter((i): i is ItemDef => !!i && i.slot === s && canUse(i, m.classId));
    if (owned.length === 0) add(txt(this, 12, LIST_Y + 8, '끼울 수 있는 장비가 보관함에 없습니다.\n사기 탭에서 사 오세요.', 12, T.dim, { lineSpacing: 4 }));
    owned.slice(this.page * PAGE, this.page * PAGE + PAGE).forEach((it, k) => {
      const x = ROW_X(k);
      const y = ROW_Y(k);
      add(this.add.rectangle(x, y, COL_W, ROW_H - 4, C.panel).setOrigin(0, 0).setStrokeStyle(1, C.line));
      add(txt(this, x + 8, y + 6, `${it.name}  (${it.gradeName})`, 13, T.text));
      add(txt(this, x + 8, y + 26, itemEffectText(data, it), 9, T.dim, { wordWrap: { width: COL_W - 88 } }));
      this.button(x + COL_W - 70, y + 8, 62, 34, '끼우기', () => this.wear(m.id, it.id));
    });
    this.pager(owned.length);
  }

  private wear(mercId: string, id: string): void {
    const r = equipGear(data, { records: session.records, stash: session.stash }, mercId, id);
    if (r) {
      session.records = r.records;
      session.stash = r.stash;
      save();
      this.note = '장비를 끼웠습니다.';
      this.slot = null;
      this.page = 0;
    } else this.note = '끼울 수 없습니다.';
    this.render();
  }
}
