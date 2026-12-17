import {ROOT, type Item, type Tree} from './model.ts';

export interface Point {x: number; y: number}
export interface Bounds {left: number; top: number; right: number; bottom: number}
export interface Box extends Point {
  item: Item;
  w: number;
  h: number;
  side: number;
  subtree: Bounds;
}
export interface Line {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  branch: number;
  curved: boolean;
  major: boolean;
}
export interface Layout {
  bounds: Bounds;
  byPath: Map<string, Box>;
  boxes: Box[];
  lines: Line[];
  folders: Box[];
  tiles: Map<string, Box[]>;
}
export const width = (r: Bounds) => r.right - r.left;
export const height = (r: Bounds) => r.bottom - r.top;
export const center = (r: Bounds) => ({x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2});
export function both(a: Bounds, b: Bounds): Bounds {
  return {left: Math.min(a.left, b.left), right: Math.max(a.right, b.right),
          top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom)};
}
export function rect(p: Point, w: number, h: number): Bounds {
  return {left: p.x - w / 2, top: p.y - h / 2, right: p.x + w / 2, bottom: p.y + h / 2};
}
export const card = (box: Box) => rect(box, box.w, box.h);
const TILE = 768;
const GAP = 72;
const ROW = 14;

interface Column {width: number; height: number; entries: Measure[]; gap: number}
interface Pack {width: number; height: number; columns: Column[]}
interface Measure {
  item: Item;
  w: number;
  h: number;
  width: number;
  height: number;
  children: Measure[];
  right?: Pack;
  left?: Pack;
}
function make(item: Item): Measure {
  let units = 0;
  for (const char of item.title) { units += char.charCodeAt(0) < 128 ? 8.8 : 15.5; if (units >= 190) break; }
  const w = Math.ceil(!item.parent ? Math.min(230, Math.max(174, units + 34)) :
    item.folder ? Math.min(224, Math.max(154, units + 87)) : Math.min(206, Math.max(132, units + 41)));
  const h = !item.parent ? 58 : item.folder ? 48 : 38;
  return {item, w, h, width: w, height: h, children: []};
}

/** Pack adjacent subtrees into columns. Each extra column shares a bus above
 * the children, so connectors never cross a card or imply a note-to-note edge. */
function* pack(children: Measure[]): Generator<void, Pack | undefined> {
  if (!children.length) return;
  let area = 0, tallest = 0, widest = 0, work = 0;
  for (const child of children) {
    area += (child.width + GAP) * (child.height + ROW);
    tallest = Math.max(tallest, child.height);
    widest = Math.max(widest, child.width);
    if (++work % 512 === 0) yield;
  }
  const limit = Math.max(640, tallest, Math.sqrt(area * 1.18), widest * 1.05);
  const columns: Column[] = [];
  let current: Column | undefined;
  for (const child of children) {
    if (!current || current.height + ROW + child.height > limit) {
      current = {width: 0, height: 0, entries: [], gap: ROW};
      columns.push(current);
    }
    current.height += (current.height ? ROW : 0) + child.height;
    current.width = Math.max(current.width, child.width);
    current.entries.push(child);
    if (++work % 512 === 0) yield;
  }
  let width = 0, height = 0;
  for (const col of columns) {
    width += col.width + GAP;
    height = Math.max(height, col.height);
  }
  return {width, height: height + (columns.length > 1 ? 40 : 0), columns};
}

/** Deterministic, iterative layout. Viewport size and zoom are not inputs. */
export function* arrange(tree: Tree, expanded: ReadonlySet<string>): Generator<void, Layout> {
  const visible: Measure[] = [];
  const stack: Measure[] = [];
  let work = 0;
  for (let i = 0; i < tree.nodes.length;) {
    const item = tree.nodes[i], m = make(item);
    if (item.level) stack[item.level - 1].children.push(m);
    stack[item.level] = m;
    visible.push(m);
    i = !item.parent || expanded.has(item.path) ? i + 1 : item.end;
    if (++work % 256 === 0) yield;
  }
  for (let i = visible.length - 1; i >= 0; i--) {
    const m = visible[i];
    if (m.children.length) {
      if (i === 0) {
        let l = 0, r = 0;
        const left: Measure[] = [], right: Measure[] = [];
        for (const c of m.children) {
          // The assignment depends only on the full subtree. Expanding
          // one branch must not flip its neighbours to the opposite side.
          const weight = Math.min(6, Math.sqrt(c.item.end - c.item.index));
          if (l < r) { left.push(c); l += weight; }
          else { right.push(c); r += weight; }
          if (++work % 512 === 0) yield;
        }
        m.left = yield* pack(left);
        m.right = yield* pack(right);
      } else {
        m.right = yield* pack(m.children);
      }
      m.width += (m.left?.width ?? 0) + (m.right?.width ?? 0);
      // Add breathing room to a few sparse branches. This is world space,
      // independent of device orientation, camera scale and runtime resizing.
      for (const group of [m.left, m.right]) {
        if (!group || group.columns.length !== 1 || m.item.level > 1) continue;
        const col = group.columns[0], gaps = col.entries.length - 1;
        if (!gaps) continue;
        const desired = m.item.level === 0 ? Math.min(780, m.width * 0.49) : Math.min(310, m.width * 0.42);
        const amount = Math.max(0, Math.min(m.item.level === 0 ? 185 : 42, Math.floor((desired - col.height) / gaps)));
        col.gap += amount;
        col.height += amount * gaps;
        group.height = col.height;
      }
      m.height = Math.max(m.h, m.left?.height ?? 0, m.right?.height ?? 0);
    }
    if (++work % 256 === 0) yield;
  }

  const root = visible[0];
  const bounds = {left: -root.w / 2 - (root.left?.width ?? 0), right: root.w / 2 + (root.right?.width ?? 0),
                  top: -root.height / 2, bottom: root.height / 2};
  const byPath = new Map<string, Box>(), boxes: Box[] = [], folders: Box[] = [], lines: Line[] = [];
  const tiles = new Map<string, Box[]>();
  const pending = [{m: root, x: 0, y: 0, side: 1}];
  function line(ax: number, ay: number, bx: number, by: number, branch: number, major: boolean, curved = false) {
    lines.push({ax, ay, bx, by, branch, major, curved});
  }
  for (let i = 0; i < pending.length; i++) {
    const {m, x, y, side} = pending[i];
    const {w, h, item} = m;
    const start = x - side * w / 2;
    const end = start + side * m.width;
    const subtree = !item.parent ? bounds : {
      left: Math.min(start, end), right: Math.max(start, end),
      top: y - m.height / 2, bottom: y + m.height / 2,
    };
    const box = {item, w, h, x, y, side, subtree};
    byPath.set(item.path, box);
    boxes.push(box);
    if (item.folder) folders.push(box);
    const key = Math.floor(x / TILE) + ',' + Math.floor(y / TILE);
    if (!tiles.has(key)) tiles.set(key, []);
    tiles.get(key)!.push(box);
    if (++work % 256 === 0) yield;
    if (!m.children.length) continue;
    for (const dir of item.parent ? [side] : [1, -1]) {
      const group = !item.parent && dir < 0 ? m.left : m.right;
      if (!group) continue;
      const fan = group.columns.length === 1 && group.columns[0].entries.length <= 12;
      const multi = group.columns.length > 1;
      const origin = x + dir * w / 2;
      let edgeX = origin + dir * GAP;
      const railY = y - group.height / 2 + 10;
      const first = origin + dir * (GAP - 28);
      if (!fan) {
        line(origin, y, first, y, item.branch, true);
        if (multi) line(first, y, first, railY, item.branch, true);
      }
      let prev = first;
      for (const col of group.columns) {
        let top = multi ? railY + 30 : y - col.height / 2;
        const stem = edgeX - dir * 28;
        if (multi && stem !== first) line(prev, railY, stem, railY, item.branch, true);
        let a = Infinity, b = -Infinity;
        for (const c of col.entries) {
          const cy = top + c.height / 2;
          pending.push({m: c, x: edgeX + dir * c.w / 2, y: cy, side: dir});
          line(fan ? origin : stem, fan ? y : cy, edgeX, cy, c.item.branch, c.item.folder, fan);
          a = Math.min(a, cy);
          b = Math.max(b, cy);
          top += c.height + col.gap;
          if (++work % 256 === 0) yield;
        }
        if (!fan) line(stem, multi ? railY : Math.min(y, a), stem, multi ? b : Math.max(y, b), item.branch, true);
        prev = stem;
        edgeX += dir * (col.width + GAP);
      }
    }
  }
  return {bounds, boxes, byPath, lines, folders, tiles};
}

export function candidates(layout: Layout, bounds: Bounds): Box[] {
  const x1 = Math.floor((bounds.left - 120) / TILE), x2 = Math.floor((bounds.right + 120) / TILE);
  const y1 = Math.floor((bounds.top - 32) / TILE), y2 = Math.floor((bounds.bottom + 32) / TILE);
  if ((x2 - x1 + 1) * (y2 - y1 + 1) >= layout.tiles.size || layout.boxes.length < 800) return layout.boxes;
  const out: Box[] = [];
  for (let x = x1; x <= x2; x++) for (let y = y1; y <= y2; y++) {
    const matches = layout.tiles.get(x + ',' + y);
    if (matches) for (const box of matches) out.push(box);
  }
  return out;
}

export class Camera {
  x = 0;
  y = 0;
  scale = 1;
  w = 1;
  h = 1;
  floor = 0.00001;
  get middle() { return {x: this.w / 2, y: this.h / 2}; }
  toScreen(p: Point) { return {x: this.x + p.x * this.scale, y: this.y + p.y * this.scale}; }
  toWorld(p: Point) { return {x: (p.x - this.x) / this.scale, y: (p.y - this.y) / this.scale}; }
  resize(w: number, h: number) {
    this.x += (w - this.w) / 2;
    this.y += (h - this.h) / 2;
    this.w = w;
    this.h = h;
  }
  move(world: Point, screen: Point = this.middle) {
    this.x = screen.x - world.x * this.scale;
    this.y = screen.y - world.y * this.scale;
  }
  zoom(factor: number, before: Point = this.middle, after: Point = before) {
    if (!Number.isFinite(factor) || factor <= 0) return;
    const p = this.toWorld(before);
    this.scale = Math.max(this.floor, Math.min(3.2, this.scale * factor));
    this.move(p, after);
  }
  fit(r: Bounds, max = 1.08) {
    const padX = Math.min(55, this.w * 0.09);
    const padY = Math.min(50, this.h * 0.1);
    this.scale = Math.min(max, (this.w - 2 * padX) / Math.max(1, width(r)),
                               (this.h - 2 * padY) / Math.max(1, height(r)));
    this.floor = Math.min(this.floor, this.scale / 3);
    this.move(center(r));
  }
  focus(layout: Layout, path: string) {
    const box = layout.byPath.get(path) ?? layout.byPath.get(ROOT)!;
    this.scale = Math.min(1.4, Math.max(1, this.scale), this.w * 0.88 / box.w, this.h * 0.8 / box.h);
    this.move(box);
  }
  worldBounds(): Bounds {
    return {left: -this.x / this.scale, top: -this.y / this.scale,
            right: (this.w - this.x) / this.scale, bottom: (this.h - this.y) / this.scale};
  }
}
