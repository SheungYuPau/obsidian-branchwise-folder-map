import {edgeAlpha, edgeTheme} from './edge-theme.ts';
import {candidates, height, width, type Bounds, type Box, type Camera, type Layout, type Line, type Point} from './layout.ts';
import type {Overlay, Arrow} from './relations.ts';
import {route, caption, type Barrier} from './routes.ts';
type Ctx = CanvasRenderingContext2D;
const FONT = 'system-ui, "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
const light = {
  ink: '#182f3b', subdued: '#526c75', background: '#ffffff', root: '#143b45', rule: '#d3e1e4',
  accent: '#087e78', out: '#b84623', in: '#225bb4', link: '#7544aa', border: '#b4c3ca',
  colors: ['#087e78', '#4466b2', '#ac6021', '#8451ac', '#b44e6c', '#267c9c', '#558134', '#aa4c27'],
  fills: ['#e2f4f0','#e9effe','#fff1df','#f5ebff','#feeaf0','#e1f3fa','#edf5df','#fce9df'],
};
const dark = {
  ink: '#edf4f6', subdued: '#b6c9ce', background: '#233139', root: '#1a5558', rule: '#42545e',
  accent: '#61d9c7', out: '#ffab85', in: '#83b8ff', link: '#d0acff', border: '#526972',
  colors: ['#59d2be','#9bb7ff','#ffc079','#cda0f8','#ffa2bb','#81c5e4','#b2d98d','#ffa383'],
  fills: ['#193f40','#253755','#443526','#392f4c','#472e3c','#1b3d4c','#314331','#472d29'],
};
type Palette = typeof light;
const palette = (isDark: boolean) => isDark ? dark : light;
function color(p: Palette, branch: number) { return branch < 0 ? p.border : p.colors[branch % p.colors.length]; }
function rounded(ctx: Ctx, x: number, y: number, w: number, h: number, radius: number) {
  const r = Math.min(radius, h / 2, w / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function text(ctx: Ctx, label: string, available: number) {
  if (ctx.measureText(label).width <= available) return label;
  // Retain a distinguishing suffix for long, similarly prefixed note names.
  // Never substitute a standalone ellipsis for the only visible character.
  const chars = Array.from(label);
  const shorten = (n:number) => {
    const tail=Math.min(3,Math.floor(n/3));
    return chars.slice(0,n-tail).join('')+'…'+(tail ? chars.slice(-tail).join('') : '');
  };
  let lo = 0, hi = chars.length;
  while (lo + 1 < hi) {
    const mid = (hi + lo) >>> 1;
    if (ctx.measureText(shorten(mid)).width <= available) lo = mid;
    else hi = mid;
  }
  return lo ? shorten(lo) : chars[0] || '';
}
function inView(box: Box, v: Bounds) {
  return box.x + box.w / 2 >= v.left && box.x - box.w / 2 <= v.right &&
         box.y + box.h / 2 >= v.top && box.y - box.h / 2 <= v.bottom;
}
function trace(ctx: Ctx, l: Line, p: Palette, scale: number, v?: Bounds) {
  if (v && (Math.max(l.ax, l.bx) < v.left || Math.min(l.ax, l.bx) > v.right ||
      Math.max(l.ay, l.by) < v.top || Math.min(l.ay, l.by) > v.bottom)) return;
  ctx.strokeStyle = edgeTheme(p === dark).folder;
  ctx.lineWidth = Math.max(0.85 / scale,1.65);
  ctx.globalAlpha = edgeAlpha;
  ctx.beginPath();
  ctx.moveTo(l.ax, l.ay);
  if (l.curved) {
    const bend = (l.bx - l.ax) * 0.53;
    ctx.bezierCurveTo(l.ax + bend, l.ay, l.bx - bend, l.by, l.bx, l.by);
  } else ctx.lineTo(l.bx, l.by);
  ctx.stroke();
}
function compact(ctx: Ctx, b: Box, p: Palette, scale: number) {
  ctx.fillStyle = b.item.parent ? color(p, b.item.branch) : p.root;
  const isFolder = b.item.folder;
  if (scale > 0.13) {
    const w = b.w, h = b.h;
    rounded(ctx, b.x - w / 2, b.y - h / 2, w, h, 10);
    ctx.globalAlpha = isFolder ? 0.96 : 0.8;
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = 0.85 / scale;
    ctx.fillStyle = !b.item.parent ? p.root : isFolder ? p.fills[b.item.branch % p.fills.length] : p.background;
    ctx.fill();
    ctx.stroke();
    return;
  }
  const h = Math.max(isFolder ? 1.8 / scale : 0.6 / scale, b.h * (isFolder ? 0.75 : 0.39));
  const w = b.w * (isFolder ? 0.93 : 0.86);
  ctx.globalAlpha = isFolder ? 0.93 : 0.53;
  ctx.fillRect(b.x - w / 2, b.y - h / 2, w, h);
}
export interface Overview {
  image: HTMLCanvasElement;
  scale: number;
  dark: boolean;
  layout: Layout;
}
/** Cache only the low-zoom skeleton. All boxes are included, independently of
 * label density. Limit dimensions and pixel count for mobile Canvas limits. */
export function* overview(doc: Document, layout: Layout, isDark: boolean): Generator<void, Overview | null> {
  if (layout.boxes.length < 2400) return null;
  const r = layout.bounds, w = width(r), h = height(r);
  const scale = Math.min(0.44, 3800 / Math.max(w, h), Math.sqrt(2_800_000 / (w * h)));
  const image = doc.createElement('canvas');
  image.width = Math.ceil(w * scale);
  image.height = Math.ceil(h * scale);
  const ctx = image.getContext('2d');
  if (!ctx) return null;
  const p = palette(isDark);
  ctx.setTransform(scale, 0, 0, scale, -r.left * scale, -r.top * scale);
  let i = 0;
  for (const l of layout.lines) {
    trace(ctx, l, p, scale);
    if (++i % 256 === 0) yield;
  }
  for (const b of layout.boxes) {
    compact(ctx, b, p, scale);
    if (++i % 512 === 0) yield;
  }
  return {image, scale, layout, dark: isDark};
}
interface Label extends Bounds { box: Box }
export interface Scene {
  layout: Layout;
  expanded: ReadonlySet<string>;
  selected?: string;
  hover?: string;
  overlay: Overlay;
  dark: boolean;
  overview?: Overview | null;
  dock: Bounds;
}
function detailed(ctx: Ctx, b: Box, p: Palette, k: number, scene: Scene) {
  const {item, x, y, w, h} = b;
  const left = x - w / 2;
  const root = !item.parent;
  const selected = item.path === scene.selected, peer = scene.overlay.peers.has(item);
  const hover = item.path === scene.hover;
  const ink = root ? '#ffffff' : p.ink;
  const c = root ? p.accent : color(p, item.branch);
  if (selected || peer || hover) {
    const d = 4 / k;
    rounded(ctx, left - d, y - h / 2 - d, w + 2 * d, h + 2 * d, 14);
    ctx.fillStyle = selected ? p.accent : peer ? p.link : c;
    ctx.globalAlpha = selected ? 0.23 : 0.14;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  rounded(ctx, left, y - h / 2, w, h, root ? 16 : item.folder ? 11 : 9);
  ctx.fillStyle = root ? p.root : item.folder ? p.fills[item.branch % p.fills.length] : p.background;
  ctx.fill();
  ctx.lineWidth = (selected ? 2.4 : hover || peer ? 1.9 : 1) / Math.min(1.2, k);
  ctx.strokeStyle = selected ? p.accent : peer ? p.link : root || hover ? c : item.folder ? c + '8a' : p.rule;
  ctx.stroke();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  if (root) {
    ctx.fillStyle = ink;
    ctx.font = '650 ' + Math.max(16, 12 / k) + 'px ' + FONT;
    ctx.textAlign = 'center';
    ctx.fillText(text(ctx, item.title, w - 20), x, y - 9);
    ctx.font = '500 ' + Math.max(12, 9 / k) + 'px ' + FONT;
    ctx.fillStyle = '#c4eee8';
    ctx.fillText(item.notes.toLocaleString() + ' 篇笔记', x, y + 12);
    return;
  }
  let tx = left + 13, available = w - 24;
  if (item.folder) {
    ctx.fillStyle = c;
    if (item.children.length) {
      const px = left + 21;
      ctx.beginPath(); ctx.arc(px, y, 11.5, 0, 2 * Math.PI); ctx.fill();
      ctx.strokeStyle = scene.dark ? '#182730' : '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px - 5, y); ctx.lineTo(px + 5, y);
      if (!scene.expanded.has(item.path)) { ctx.moveTo(px, y - 5); ctx.lineTo(px, y + 5); }
      ctx.stroke();
    } else {
      rounded(ctx, left + 12, y - 5.5, 17, 12, 2); ctx.fill();
      rounded(ctx, left + 12, y - 8, 8, 5, 2); ctx.fill();
    }
    const count = String(item.notes);
    ctx.font = '600 ' + Math.max(12, 9.5 / k) + 'px ' + FONT;
    tx = left + 42;
    available = w - 54;
    const countWidth=ctx.measureText(count).width;
    if (available-countWidth-10 > 52/k) {
      ctx.fillText(count, left + w - 12 - countWidth, y);
      available -= countWidth+10;
    }
  } else {
    ctx.fillStyle = c;
    rounded(ctx, left + 12, y - 6, 4, 12, 2); ctx.fill();
    tx = left + 24;
    available = w - 34;
  }
  ctx.fillStyle = ink;
  const size = Math.max(item.folder ? 15 : 14, 11.5 / k);
  ctx.font = (item.folder ? '600 ' : '450 ') + size + 'px ' + FONT;
  if (ctx.measureText(item.title).width>available)
    ctx.font = (item.folder ? '600 ' : '450 ') + Math.max(10.5/k,size*0.88) + 'px ' + FONT;
  ctx.fillText(text(ctx, item.title, available), tx, y, available);
}
function arrow(ctx: Ctx, camera: Camera, a: Arrow, p: Palette, barriers: Barrier[]) {
  const k = camera.scale, s = camera.toScreen(a.from), t = camera.toScreen(a.to);
  const dx = t.x - s.x, dy = t.y - s.y, dist = Math.hypot(dx, dy);
  const c = edgeTheme(p === dark).reference;
  if (dist < 5 && a.from !== a.to) return;
  const loop = a.from === a.to;
  const q = route(camera, a, barriers);
  const {a:from, b:to, control} = q;
  let label: Point | undefined;
  let angle = Math.atan2(to.y - control.y, to.x - control.x);
  ctx.lineWidth = Math.max(0.85,1.65*k);
  ctx.globalAlpha = edgeAlpha;
  ctx.strokeStyle = ctx.fillStyle = c;
  ctx.setLineDash([]);
  ctx.beginPath();
  if (loop) {
    const x = s.x + a.from.w * k / 2;
    const d = Math.min(12, a.from.h * k / 3);
    ctx.moveTo(x, s.y - d);
    ctx.bezierCurveTo(x + 38, s.y - 32, x + 38, s.y + 32, x, s.y + d);
    to.x = x; to.y = s.y + d;
    angle = Math.atan2(d - 32, -38);
    label = {x: x + 28, y: s.y};
  } else {
    ctx.moveTo(from.x, from.y);
    ctx.quadraticCurveTo(control.x, control.y, to.x, to.y);
  }
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(to.x, to.y);
  ctx.lineTo(to.x - 9 * Math.cos(angle - 0.48), to.y - 9 * Math.sin(angle - 0.48));
  ctx.lineTo(to.x - 9 * Math.cos(angle + 0.48), to.y - 9 * Math.sin(angle + 0.48));
  ctx.closePath(); ctx.fill();
  ctx.globalAlpha = 1;
  if ((a.count > 1 || a.aggregate) && (dist >= 70 || loop)) {
    ctx.font = '600 11px ' + FONT;
    const str = '×' + a.count, w = ctx.measureText(str).width + 12;
    label ??= caption(q, w, camera, barriers);
    if (!label) return;
    rounded(ctx, label.x - w / 2, label.y - 9, w, 18, 7);
    ctx.fillStyle = p.background; ctx.fill();
    ctx.lineWidth = 1.1; ctx.stroke();
    ctx.fillStyle = c;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(str, label.x, label.y);
  }
}
export class Renderer {
  canvas: HTMLCanvasElement;
  camera: Camera;
  ctx: Ctx;
  labels: Label[] = [];
  ratio = 1;
  private backdrop?: HTMLCanvasElement;
  constructor(canvas: HTMLCanvasElement, camera: Camera) {
    this.canvas = canvas;
    this.camera = camera;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error('画布不可用，请关闭其他标签后重试。');
    this.ctx = ctx;
  }
  size(w: number, h: number) {
    this.camera.resize(w, h);
    const dpr = this.canvas.ownerDocument.defaultView!.devicePixelRatio || 1;
    this.ratio = Math.min(3, dpr, Math.sqrt(4_000_000 / (w * h)), 4096 / Math.max(w, h));
    const pw = Math.max(1, Math.round(w * this.ratio)), ph = Math.max(1, Math.round(h * this.ratio));
    if (this.canvas.width !== pw) this.canvas.width = pw;
    if (this.canvas.height !== ph) this.canvas.height = ph;
  }
  clear(keep = false) {
    if (!keep && this.backdrop) {
      this.backdrop.remove();
      this.backdrop = undefined;
    }
    this.labels = [];
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }
  draw(scene: Scene) {
    const {ctx, camera} = this;
    const {layout, overview: cache} = scene;
    const k = camera.scale, p = palette(scene.dark), view = camera.worldBounds();
    const ratio = this.ratio;
    this.clear(true);
    ctx.setTransform(ratio * k, 0, 0, ratio * k, ratio * camera.x, ratio * camera.y);
    ctx.lineCap = 'round';
    const tiny = k < 0.60;
    const cached = cache && cache.layout === layout && cache.dark === scene.dark &&
      k <= Math.min(0.56, Math.max(0.02, cache.scale * 1.6));
    let subset: Box[] = [];
    if (cached) {
      // Keep the expensive raster immutable. Let the compositor transform it
      // while the foreground draws just the visible labels and references.
      const r = layout.bounds;
      if (this.backdrop !== cache.image) {
        this.backdrop?.remove();
        this.backdrop = cache.image;
        this.backdrop.className = 'bf-overview';
        this.backdrop.setAttribute('aria-hidden', 'true');
        this.canvas.before(this.backdrop);
      }
      const x = camera.x + r.left * k, y = camera.y + r.top * k;
      this.backdrop.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) scale(' + k/cache.scale + ')';
    } else {
      this.backdrop?.remove();
      this.backdrop = undefined;
      for (const line of layout.lines) trace(ctx, line, p, k, view);
      ctx.globalAlpha = 1;
      subset = candidates(layout, view);
      if (tiny) for (const b of subset) if (inView(b, view)) compact(ctx, b, p, k);
    }
    ctx.globalAlpha = 1;
    if (scene.overlay.arrows.length) {
      const barriers: Barrier[] = [scene.dock];
      if (!cached && k >= 0.3 && scene.overlay.arrows.length <= 16) {
        for (const b of subset) {
          if (!inView(b,view)) continue;
          const pos = camera.toScreen(b);
          barriers.push({left:pos.x-b.w*k/2, top:pos.y-b.h*k/2,
                         right:pos.x+b.w*k/2, bottom:pos.y+b.h*k/2, box:b});
          if (barriers.length >= 240) break;
        }
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      for (const a of scene.overlay.arrows) arrow(ctx, camera, a, p, barriers);
    }
    if (tiny) {
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      this.drawLabels(scene, p, cached ? (k>=0.23 ? candidates(layout,view) : layout.folders) : subset);
    } else {
      // Text stays readable even when no collision-free curve exists.
      ctx.setTransform(ratio * k, 0, 0, ratio * k, ratio * camera.x, ratio * camera.y);
      for (const b of subset) if (inView(b, view)) detailed(ctx, b, p, k, scene);
    }
  }
  private drawLabels(scene: Scene, p: Palette, subset: Box[]) {
    const {ctx, camera, labels} = this, {layout} = scene;
    const k = camera.scale;
    // At usable zooms the card projection is the text boundary. No text
    // measurement feeds layout. Only overview landmarks use floating badges.
    const inside=k>=0.23;
    const maxLabels = inside ? 1400 : Math.max(8, Math.min(128, Math.floor(camera.w * camera.h / 4000)));
    const seen = new Set<Box>();
    const attempt = (b?: Box, force = false) => {
      if (!b || seen.has(b) || labels.length >= maxLabels) return;
      seen.add(b);
      const root = !b.item.parent, focus = scene.selected === b.item.path, peer = scene.overlay.peers.has(b.item);
      const pos = camera.toScreen(b);
      if (pos.x < -8 || pos.y < -8 || pos.x > camera.w + 8 || pos.y > camera.h + 8) return;
      if (inside) {
        const w=b.w*k, h=b.h*k;
        const available=w-Math.min(9,w*0.13);
        const size=Math.min(h*0.88,root?15:b.item.folder?13:12,Math.max(9,4+k*20)+(b.item.folder?1:0));
        const weight=b.item.folder ? '600 ' : '500 ';
        ctx.font=weight+size+'px '+FONT;
        if (size>9 && ctx.measureText(b.item.title).width>available)
          ctx.font=weight+Math.max(9,size*0.89)+'px '+FONT;
        const name=text(ctx,b.item.title,available);
        const left=pos.x-w/2, top=pos.y-h/2;
        ctx.save();
        ctx.beginPath(); ctx.rect(left,top,w,h); ctx.clip();
        rounded(ctx,left,top,w,h,Math.min(6,h/3));
        ctx.fillStyle=root ? p.root : b.item.folder ? p.fills[b.item.branch%p.fills.length] : p.background;
        ctx.fill();
        ctx.lineWidth=focus||peer ? 2 : 1;
        ctx.strokeStyle=focus?p.accent:peer?p.link:color(p,b.item.branch);
        ctx.stroke();
        ctx.fillStyle=root?'#ffffff':p.ink;
        ctx.textAlign='center'; ctx.textBaseline='middle';
        ctx.fillText(name,pos.x,pos.y,available);
        ctx.restore();
        labels.push({left,top,right:left+w,bottom:top+h,box:b});
        return;
      }
      const size = root ? 14 : b.item.folder ? 12 : 11;
      ctx.font = (b.item.folder ? '600 ' : '450 ') + size + 'px ' + FONT;
      const name = text(ctx, b.item.title, root ? 145 : force || b.item.level === 1 ? 113 : Math.max(54, b.w * k - 13));
      const w = Math.max(k > 0.13 ? k * b.w : 0, ctx.measureText(name).width + 12);
      const h = Math.max(k > 0.13 ? 0.82 * k * b.h : 0, root ? 27 : 20);
      const x = Math.min(camera.w - w / 2 - 4, Math.max(w / 2 + 4, pos.x));
      const y = Math.min(camera.h - h / 2 - 4, Math.max(h / 2 + 4, pos.y));
      const r = {left: x - w / 2, top: y - h / 2, right: x + w / 2, bottom: y + h / 2, box: b};
      if (labels.some(a => a.left < r.right + 4 && r.left < a.right + 4 && a.top < r.bottom + 4 && r.top < a.bottom + 4)) return;
      const c = color(p, b.item.branch);
      ctx.fillStyle = root ? p.root : b.item.folder ? p.fills[b.item.branch % p.fills.length] : p.background;
      ctx.strokeStyle = focus ? p.accent : peer ? p.link : c;
      ctx.lineWidth = focus || peer ? 2 : 1;
      rounded(ctx, r.left, r.top, w, h, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = root ? '#ffffff' : p.ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(name, x, y);
      labels.push(r);
    };
    if (scene.selected !== undefined) attempt(layout.byPath.get(scene.selected), true);
    if (scene.hover) attempt(layout.byPath.get(scene.hover), true);
    for (const peer of scene.overlay.peers) attempt(layout.byPath.get(peer.path), true);
    attempt(layout.boxes[0], true);
    // BFS order favours large-scale landmarks. When panned, tile queries
    // deliver the small local subset around the new viewport.
    for (const b of subset) {
      if (labels.length >= maxLabels) break;
      if (subset === layout.folders && k < 0.12 && b.item.level > 1) break;
      if (b.item.folder && (b.item.level <= 1 || k >= 0.12)) attempt(b);
    }
    if (inside || layout.boxes.length < 36) {
      for (const b of subset) {
        if (labels.length >= maxLabels) break;
        if (!b.item.folder) attempt(b);
      }
    }
  }
  hit(layout: Layout, point: Point, touch = false) {
    for (const r of this.labels) {
      if (r.left <= point.x && point.x <= r.right && r.top <= point.y && point.y <= r.bottom)
        return {box: r.box, fold: false};
    }
    const {camera} = this;
    const k = camera.scale, w = camera.toWorld(point);
    if (k < 0.22) return;
    const pad = touch ? 7 / k : 1;
    let best: Box | undefined, nearest = Infinity;
    for (const b of candidates(layout, {left: w.x - pad, right: w.x + pad, top: w.y - pad, bottom: w.y + pad})) {
      const dx = Math.abs(w.x - b.x), dy = Math.abs(w.y - b.y);
      if (dx > b.w / 2 + pad || dy > b.h / 2 + pad) continue;
      const d = dx * dx / (b.w * b.w) + dy * dy / (b.h * b.h);
      if (d < nearest) { best = b; nearest = d; }
    }
    if (!best) return;
    const fold = k >= 0.60 && !!best.item.parent && !!best.item.children.length &&
      w.x - best.x + best.w / 2 <= (touch ? 45 : 39);
    return {box: best, fold};
  }
}
