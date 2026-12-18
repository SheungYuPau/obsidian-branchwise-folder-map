import {edgeAlpha, edgeTheme} from './edge-theme.ts';
import type {Camera, Point} from './layout.ts';
import type {Arc, Network, Preferences, Vertex} from './network.ts';
const light = ['#007f7b','#5271bd','#b85b3c','#8753ad','#468052','#af7623','#397797','#b3517e'];
const deep = ['#5bcfc1','#8ea9f6','#f59870','#bf9ae1','#8ecb8d','#ecc16d','#7bc4e8','#e592bd'];
const limit = (v: number, a: number, b: number) => Math.max(a,Math.min(b,v));
const tau = Math.PI * 2;
export const folderColors = (g: Network) => {
  const ids = new Map<string, number>();
  for (const v of g.vertices) if (v.group && !ids.has(v.group)) ids.set(v.group, ids.size);
  return ids;
};
export function tint(v: Vertex, grouped: boolean, groups: Map<string, number>, dark: boolean) {
  if (v.kind === 'folder') return edgeTheme(dark).folder;
  if (v.color) return v.color;
  if (v.kind === 'missing') return dark ? '#ffb483' : '#b56028';
  if (v.kind === 'tag') return dark ? '#d1a4fb' : '#834db1';
  if (v.kind === 'attachment') return dark ? '#86bddd' : '#437ca1';
  if (grouped && v.group) return (dark ? deep : light)[(groups.get(v.group) ?? 0) % light.length];
  return dark ? '#b4becd' : '#61758c';
}
export function nodeRadius(v: Vertex, scale: number, size: number, floor=1.26) {
  const base = v.kind === 'note' ? 4.9 + Math.min(10, Math.sqrt(v.incoming)*1.85)
    : v.kind === 'folder' ? 7 : v.kind === 'tag' ? 5.5 : 4.6;
  return limit(base * size/100 * Math.pow(scale,0.72), floor, 35);
}
interface Caption {v: Vertex; x: number; y: number; w: number; h: number; text: string}
interface Layer {edges: Arc[]; ink: string; opacity: number; highlight: boolean}
/** Normal and selected edges are batched separately. Reciprocal arrows use
 * opposite arcs, and a self-reference has a loop with its own arrow tip. */
function line(ctx: CanvasRenderingContext2D, e: Arc, xy: Float64Array, arrows: boolean, width: number) {
  const a = e.source.index*3, b = e.target.index*3;
  const x = xy[a], y = xy[a+1], X = xy[b], Y = xy[b+1];
  let tipX: number, tipY: number, ux: number, uy: number;
  if (a === b) {
    const r = xy[a+2], d = Math.max(11, r*1.9);
    tipX = x+r; tipY = y;
    ctx.moveTo(x,y-r);
    ctx.bezierCurveTo(x-d*0.35,y-r-d*1.8, x+r+d*1.85,y-d*0.9, tipX,tipY);
    ux = -0.88; uy = 0.47;
  } else {
    const dx = X-x, dy = Y-y, length = Math.sqrt(dx*dx + dy*dy);
    if (!arrows || e.kind === 'folder' || e.kind === 'tag' || length < xy[a+2]+xy[b+2]+6) {
      ctx.moveTo(x,y);
      ctx.lineTo(X,Y);
      return false;
    }
    const curve = e.paired && arrows;
    const bend = curve ? Math.min(length*0.26,22)/length : 0;
    const cx = (X+x)/2 - dy*bend, cy = (Y+y)/2 + dx*bend;
    const span = Math.hypot(X-cx,Y-cy);
    ux = (X-cx)/span; uy = (Y-cy)/span;
    tipX = X - ux*(xy[b+2]+0.7); tipY = Y - uy*(xy[b+2]+0.7);
    ctx.moveTo(x,y);
    if (curve) ctx.quadraticCurveTo(cx,cy,tipX,tipY);
    else ctx.lineTo(tipX,tipY);
  }
  if (!arrows || e.kind === 'tag') return false;
  const d = 4.5 + width;
  ctx.moveTo(tipX-ux*d-uy*d*0.52,tipY-uy*d+ux*d*0.52);
  ctx.lineTo(tipX,tipY);
  ctx.lineTo(tipX-ux*d+uy*d*0.52,tipY-uy*d-ux*d*0.52);
  return true;
}
export class GraphPainter {
  readonly canvas: HTMLCanvasElement;
  readonly camera: Camera;
  readonly ctx: CanvasRenderingContext2D;
  private xy = new Float64Array();
  private cache?: Network;
  private previews = 0;
  private last?: {x:number; y:number; scale:number; w:number; h:number; complete:boolean};
  private previewTransform?: {x:number; y:number; scale:number};
  displayed: Arc[] = [];
  protectedEdges = new Set<Arc>();
  /** Preserve every sampled incident edge for the entire drag and after release.
   * A deliberate change of camera, filters or selection starts a new sample. */
  retain(v: Vertex) {
    this.protectedEdges = new Set(this.displayed.filter(e => e.source === v || e.target === v));
  }
  resample() { this.protectedEdges.clear(); }
  groups = new Map<string,number>();
  labels: Caption[] = [];
  groupLabels: {key:string; x:number; y:number; w:number; h:number}[] = [];
  metrics = {visible:0, clipped:0, candidates:0, drawn:0, arrows:0, font:0, line:0, alpha:0};
  constructor(canvas: HTMLCanvasElement, camera: Camera) {
    this.canvas = canvas;
    this.camera = camera;
    this.ctx = canvas.getContext('2d')!;
  }
  resize(w: number, h: number) {
    this.camera.resize(w,h);
    // Zoom and graph size never downsample the backing store. Bound both
    // the total pixels and the longest side on high-density devices.
    const ratio = Math.min(3,this.canvas.ownerDocument.defaultView!.devicePixelRatio || 1,
      Math.sqrt(4_000_000/(w*h)),4096/Math.max(w,h));
    const cw = Math.max(1,Math.round(w*ratio)), ch = Math.max(1,Math.round(h*ratio));
    if (cw !== this.canvas.width || ch !== this.canvas.height) {
      this.last = undefined;
      if (cw !== this.canvas.width) this.canvas.width = cw;
      if (ch !== this.canvas.height) this.canvas.height = ch;
    }
    this.ctx.setTransform(cw/w,0,0,ch/h,0,0);
  }
  clear() {
    this.ctx.clearRect(0,0,this.camera.w,this.camera.h);
    this.cache = this.last = this.previewTransform = undefined;
    this.canvas.style.removeProperty('transform');
    this.displayed = [];
    this.resample();
    this.labels = [];
    this.xy = new Float64Array();
    this.groupLabels = [];
    this.groups.clear();
  }
  /** Reproject the last full frame while a camera gesture is in progress.
   * Refuse if part of the new viewport would need previously clipped data.
   * Node drags always bypass this path and redraw their actual endpoints. */
  preview(graph: Network, rapidWheel=false) {
    const last = this.last, {x,y,w,h,scale} = this.camera;
    if (!last || graph !== this.cache || last.w !== w || last.h !== h || scale>=0.85) return false;
    // A quick wheel burst on a high-DPI display may reuse the source
    // longer. Keep at least 1.25 source pixels per CSS px in that case.
    // Touch, isolated ticks and low-density displays use stricter limits.
    const burst=rapidWheel && this.canvas.width>=1.75*w;
    const max=burst ? Math.min(1.7,this.canvas.width/(1.25*w)) : 1.24;
    const ratio = scale/last.scale, dx = x-last.x*ratio, dy = y-last.y*ratio;
    if (this.previews>=(burst?16:8) || ratio < (burst?0.64:0.76) || ratio > max) return false;
    if (!last.complete && (dx>0.01 || dy>0.01 || dx+w*ratio<w-0.01 || dy+h*ratio<h-0.01)) return false;
    this.previews++;
    this.transform(dx,dy,ratio);
    return true;
  }
  private transform(dx:number,dy:number,ratio:number) {
    this.previewTransform = {x:dx,y:dy,scale:ratio};
    // Let the compositor use the high-DPI frame directly. Never resample
    // an already scaled frame or duplicate a multi-megapixel pixel buffer.
    this.canvas.style.transform='translate3d('+dx+'px,'+dy+'px,0) scale('+ratio+')';
  }
  groupAt(p: Point) {
    const t = this.previewTransform;
    if (t) p = {x:(p.x-t.x)/t.scale, y:(p.y-t.y)/t.scale};
    return this.groupLabels.find(l=>p.x>=l.x && p.x<=l.x+l.w && p.y>=l.y && p.y<=l.y+l.h)?.key;
  }
  hit(graph: Network, p: Point, touch = false) {
    if (graph !== this.cache) return;
    const t = this.previewTransform;
    if (t) p = {x:(p.x-t.x)/t.scale, y:(p.y-t.y)/t.scale};
    let best = Infinity, found: Vertex | undefined;
    const {xy} = this;
    for (const v of graph.vertices) {
      const i = v.index*3;
      const dx = xy[i]-p.x, dy = xy[i+1]-p.y;
      const d = dx*dx + dy*dy;
      const threshold = Math.max(touch ? 19 : 9, xy[i+2]+3);
      if (d <= threshold*threshold && d < best) { best = d; found = v; }
    }
    if (found) return found;
    return this.labels.find(l => p.x >= l.x && p.x <= l.x+l.w && p.y >= l.y && p.y <= l.y+l.h)?.v;
  }
  draw(graph: Network, prefs: Preferences, dark: boolean, focus?: Vertex, trace?: Arc, moving=false) {
    if (this.cache !== graph) {
      this.cache = graph;
      this.resample();
      this.groups = folderColors(graph);
      this.xy = new Float64Array(graph.vertices.length*3);
    }
    const {ctx,camera,xy} = this;
    const {w,h} = camera;
    // A cropped frame cannot normally be reused while zooming out or
    // panning. Draw a small guard band in the same pixel budget when
    // refreshing that frame. Do not mutate the camera or node positions.
    const last=this.last;
    const leaving=moving && camera.scale<0.85 && last && !last.complete &&
      camera.scale<=last.scale*(this.previewTransform?.scale ?? 1);
    const margin=leaving ? 0.82 : 1;
    const scale=camera.scale*margin;
    const ox=(camera.x-w/2)*margin+w/2, oy=(camera.y-h/2)*margin+h/2;
    this.previews=0;
    this.canvas.style.removeProperty('transform');
    ctx.clearRect(0,0,w,h);
    this.previewTransform = undefined;
    if (leaving) this.transform(camera.x-ox/margin,camera.y-oy/margin,1/margin);
    const nearby = new Set<Vertex>();
    if (focus) {
      nearby.add(focus);
      for (const e of focus.edges) nearby.add(e.source === focus ? e.target : e.source);
    }
    const visible: Vertex[] = [];
    // Preserve a round footprint at 1x while leaving space between nodes
    // on high-DPI phones (at least six physical pixels across at 3x).
    const minRadius=limit(2.6*w/this.canvas.width,1,1.26);
    for (const v of graph.vertices) {
      const index = v.index*3;
      const x = xy[index] = ox + v.x*scale;
      const y = xy[index+1] = oy + v.y*scale;
      const r = xy[index+2] = nodeRadius(v,scale,prefs.size,minRadius);
      if (x >= -r && y >= -r && x <= w+r && y <= h+r) visible.push(v);
    }
    this.last = {x:ox,y:oy,w,h,scale,complete:visible.length === graph.vertices.length};
    const metrics = this.metrics = {visible:visible.length, clipped:0, candidates:0, drawn:0, arrows:0, font:0, line:0, alpha:0};
    const theme = edgeTheme(dark);
    const ink = dark ? '#edf4f6' : '#233544';
    const bg = theme.page;
    const accent = dark ? '#74dfcc' : '#027a72';
    const ordinary: Arc[] = [], highlighted: Arc[] = [];
    const retained: Arc[] = [];
    const inFrame = (i: number) => {
      const x = xy[i], y = xy[i+1], r = xy[i+2];
      return x>=-r && x<=w+r && y>=-r && y<=h+r;
    };
    for (const edge of graph.edges) {
      if (edge.kind === 'reference' && !prefs.references) continue;
      if (edge === trace || this.protectedEdges.has(edge)) { retained.push(edge); continue; }
      const i = edge.source.index*3, j = edge.target.index*3;
      if ((xy[i]<-48 && xy[j]<-48) || (xy[i]>w+48 && xy[j]>w+48) ||
          (xy[i+1]<-48 && xy[j+1]<-48) || (xy[i+1]>h+48 && xy[j+1]>h+48)) continue;
      // Long links with both endpoints off-screen make focused neighborhoods
      // unreadable in large networks. Selected and retained edges take priority.
      if (graph.edges.length>1100 && edge.source!==focus && edge.target!==focus &&
          !inFrame(i) && !inFrame(j)) { metrics.clipped++; continue; }
      if (edge.source === focus || edge.target === focus) highlighted.push(edge);
      else ordinary.push(edge);
    }
    const budget = scale < 0.3 ? 1600 : scale < 0.7 ? 3200 : 6000;
    // Reduce both inks together in crowded overviews. Keep the default
    // weight for smaller or zoomed-in neighborhoods.
    // WebViews can stroke device-pixel hairlines much faster than wide,
    // intersecting paths. Keep their contrast high and apply the same width
    // and opacity to both inks. User width still scales the result.
    const dense = ordinary.length>850 && scale<0.72;
    const density = limit(14/Math.sqrt(ordinary.length+1),dense?0.65:0.34,1);
    const low = (focus ? 0.22 : edgeAlpha)*density;
    const group = (color: string, opacity: number, highlight = false): Layer =>
      ({ink:color, opacity, highlight, edges:[]});
    const normal = group(theme.reference,low);
    const folders = group(theme.folder,low);
    const virtual = group(dark ? '#c6abd8' : '#866c91',Math.max(low,0.17));
    const active = group(theme.reference,1,true);
    const activeFolders = group(theme.folder,1,true);
    const other = group(dark ? '#d1a4fb' : '#834db1',1,true);
    const include = (e: Arc, strong: boolean) => {
      const layer = e.kind === 'reference' ? (strong ? active : normal) :
        e.kind === 'folder' ? (strong ? activeFolders : folders) : (strong ? other : virtual);
      layer.edges.push(e);
    };
    for (const e of retained) include(e,e === trace || e.source === focus || e.target === focus);
    const pick = (list: Arc[], count: number, strong: boolean) => {
      const draw = Math.max(0,Math.min(count,list.length));
      for (let i=0; i<draw; i++) include(list[Math.floor(i*list.length/draw)],strong);
      return draw;
    };
    const available = budget-retained.length;
    const priority = pick(highlighted,available,true);
    pick(ordinary,available-priority,false);
    this.displayed = [];
    metrics.candidates = ordinary.length + highlighted.length + retained.length;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const unitWidth = dense ? 0.98/Math.max(1,this.canvas.width/w,this.canvas.height/h)
      : limit(Math.sqrt(scale),0.72,1.45);
    metrics.line = prefs.width * unitWidth;
    for (const layer of [normal,folders,virtual,active,activeFolders,other]) {
      if (!layer.edges.length) continue;
      ctx.lineWidth = layer.highlight ? Math.max(metrics.line,prefs.width*0.72)*1.7 : metrics.line;
      ctx.globalAlpha = layer.opacity;
      ctx.strokeStyle = layer.ink;
      ctx.setLineDash([]);
      const arrows = prefs.arrows && (layer.highlight || scale >= 0.36);
      ctx.beginPath();
      let batch = 0;
      for (const edge of layer.edges) {
        if (line(ctx,edge,xy,arrows,ctx.lineWidth)) metrics.arrows++;
        this.displayed.push(edge);
        metrics.drawn++;
        // Huge intersecting paths are expensive to tessellate on CPU Canvas.
        if (++batch % 48 === 0) { ctx.stroke(); ctx.beginPath(); }
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // Batch by color and emphasis. Tiny marks keep a minimum screen footprint.
    const dots = new Map<string,Vertex[]>();
    for (const v of visible) {
      const color = tint(v,prefs.folders,this.groups,dark);
      const key = (focus && !nearby.has(v) ? '-' : '+') + v.kind + color;
      let set = dots.get(key);
      if (!set) dots.set(key,set = []);
      set.push(v);
    }
    for (const [key,vertices] of dots) {
      const color = key.slice(-7), kind = vertices[0].kind;
      ctx.globalAlpha = key[0] === '-' ? 0.21 : 0.98;
      ctx.fillStyle = kind === 'missing' ? bg : color;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      let batch = 0;
      for (const v of vertices) {
        if (++batch % 200 === 0) {
          ctx.fill();
          if (kind === 'missing') ctx.stroke();
          ctx.beginPath();
        }
        const i = v.index*3, x = xy[i], y = xy[i+1], r = xy[i+2];
        if (kind === 'folder') {
          ctx.moveTo(x-r,y-r*0.78); ctx.lineTo(x-r*0.15,y-r*0.78); ctx.lineTo(x+r*0.1,y-r*0.45);
          ctx.lineTo(x+r,y-r*0.45); ctx.lineTo(x+r,y+r*0.8); ctx.lineTo(x-r,y+r*0.8); ctx.closePath();
        } else if (kind === 'attachment') ctx.rect(x-r*0.84,y-r*0.84,r*1.68,r*1.68);
        else if (kind === 'tag') {
          ctx.moveTo(x,y-r); ctx.lineTo(x+r,y); ctx.lineTo(x,y+r); ctx.lineTo(x-r,y); ctx.closePath();
        } else { ctx.moveTo(x+r,y); ctx.arc(x,y,r,0,tau); }
      }
      ctx.fill();
      if (kind === 'missing') ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (const v of visible) {
      if (v !== focus && !v.fixed && v !== trace?.source && v !== trace?.target) continue;
      const i = v.index*3, x = xy[i], y = xy[i+1], r = xy[i+2]+3.5;
      ctx.strokeStyle = v.fixed ? ink : accent;
      ctx.lineWidth = v === focus ? 2 : 1.35;
      ctx.beginPath(); ctx.arc(x,y,r,0,tau); ctx.stroke();
      if (v.fixed) {
        ctx.fillStyle = ink; ctx.fillRect(x+r*0.67-2.5, y-r*0.67-2.5,5,5);
      }
    }
    this.labels = [];
    this.groupLabels = [];
    if (!prefs.labels || !prefs.opacity) return;
    // 100% camera zoom uses the chosen base size. At distance keep fewer
    // names rather than diluting the ink of every accepted caption.
    const font = metrics.font = Math.max(8,Math.round(prefs.font * (0.78+0.22*Math.pow(scale,0.84))));
    const alpha = metrics.alpha = prefs.opacity/100;
    const fade = limit((scale - prefs.threshold/100 + 0.14)/0.42, 0,1);
    const max = Math.max(4, Math.min(280, Math.round(w*h/4800 * Math.max(fade*(focus?0.55:1),0.035))));
    ctx.font = '500 ' + font + 'px system-ui, "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3;
    ctx.strokeStyle = bg;
    ctx.fillStyle = ink;
    // Greedy screen-space packing. Label rectangles cannot cover a previously
    // accepted name. In a dense overview reserve a few high-degree anchors.
    const unit = 5, cols = Math.ceil(w/unit)+1, rows = Math.ceil(h/unit)+1;
    const occupied = new Uint8Array(cols*rows);
    const rect = (x: number,y: number,width: number,height: number,put: number) => {
      const l = Math.max(0,Math.floor(x/unit)), r = Math.min(cols-1,Math.floor((x+width)/unit));
      const t = Math.max(0,Math.floor(y/unit)), b = Math.min(rows-1,Math.floor((y+height)/unit));
      for (let j=t; j<=b; j++) for (let i=l; i<=r; i++) {
        if (put) occupied[j*cols+i] = put;
        else if (occupied[j*cols+i]) return false;
      }
      return true;
    };
    const sparse = visible.length < 1500;
    const groups = prefs.folders && scale<0.45 && graph.vertices.length>300 && !focus;
    for (const v of visible) {
      const i = v.index*3, r = xy[i+2];
      if (sparse || groups || r >= 3) rect(xy[i]-r,xy[i+1]-r,r*2,r*2,1);
    }
    // At overview scale, label coherent groups instead of a block of tiny
    // arbitrary note names. Captions are a camera shortcut, not graph nodes.
    if (groups) {
      const centroids = new Map<string,{x:number; x2:number; y:number; y2:number; count:number}>();
      for (const v of graph.vertices) {
        if (!v.group) continue;
        let group = centroids.get(v.group);
        if (!group) centroids.set(v.group,group = {x:0,x2:0,y:0,y2:0,count:0});
        const x = xy[v.index*3], y = xy[v.index*3+1];
        group.x += x; group.x2 += x*x; group.y += y; group.y2 += y*y; group.count++;
      }
      const maxNames = limit(Math.round(w*h/24000),3,30);
      for (const [key,c] of centroids) {
        if (this.groupLabels.length >= maxNames) break;
        if (c.count < 4) continue;
        const cx = c.x/c.count, cy = c.y/c.count;
        const spread = Math.sqrt(Math.max(0,c.y2/c.count-cy*cy));
        if (spread > h*0.16 || cx<0 || cy<0 || cx>w || cy>h) continue;
        const chars = Array.from(key);
        const text = (chars.length>12 ? '…'+chars.slice(-11).join('') : key)+' · '+c.count;
        const width = Math.ceil(ctx.measureText(text).width)+14, height=font+7;
        // Look around the edge of the cluster, including both sides.
        // Avoid occupying the centres of groups when the dots are tiny.
        const dx=2.1*Math.sqrt(Math.max(0,c.x2/c.count-cx*cx))+9,dy=2.1*spread+9;
        const placements=[[cx-width/2,cy-dy-height],[cx-width/2,cy+dy],
          [cx-dx-width,cy-height/2],[cx+dx,cy-height/2]];
        for (const [x,y] of placements) {
          if (x<2 || x+width>w-2 || y<2 || y+height>h-2 || !rect(x,y,width,height,0)) continue;
          this.groupLabels.push({key,x,y,w:width,h:height});
          rect(x,y,width,height,2);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = bg;
          ctx.fillRect(x,y,width,height);
          ctx.fillStyle = (dark ? deep : light)[(this.groups.get(key) ?? 0)%light.length];
          ctx.fillRect(x,y+2,2,height-4);
          ctx.fillStyle = ink;
          ctx.fillText(text,x+6,y+height/2);
          break;
        }
      }
      if (this.groupLabels.length && scale<0.25) {ctx.globalAlpha=1;return;}
    }
    const visited = new Set<Vertex>();
    const caption = (v: Vertex, priority: boolean) => {
      if (visited.has(v) || this.labels.length >= max) return;
      visited.add(v);
      const i = v.index*3, x = xy[i], y = xy[i+1], pad = xy[i+2] + 7;
      if (x<0 || x>w || y<0 || y>h) return;
      const anchor = v === focus || v === trace?.source || v === trace?.target;
      if (!priority && focus && fade<=0.3) return;
      const chars = Array.from(v.title);
      const text = chars.length > 24 ? chars.slice(0,23).join('')+'…' : v.title;
      const width = Math.min(w-8,ctx.measureText(text).width+4);
      const height = font+4;
      const left = limit(x-width/2,3,w-width-3);
      const places = [[left,y+pad], [left,y-pad-height], [x+pad,y-height/2], [x-pad-width,y-height/2]];
      let position = places.find(([l,t]) => l>1 && t>1 && l+width<=w-2 && t+height<=h-2 && rect(l,t,width,height,0));
      if (!position && (anchor || (!sparse && !this.groupLabels.length)) && !this.labels.length) position = [left, limit(y+pad,2,h-height-2)];
      if (!position) return;
      const [l,t] = position;
      rect(l,t,width,height,2);
      ctx.globalAlpha = alpha;
      ctx.strokeText(text,l+2,t+height/2,width-4);
      ctx.fillText(text,l+2,t+height/2,width-4);
      this.labels.push({v,x:l,y:t,w:width,h:height,text});
    };
    if (focus) caption(focus,true);
    if (trace) { caption(trace.source,true); caption(trace.target,true); }
    if (focus) for (const v of nearby) {
      if (this.labels.length >= max || visited.size > 900) break;
      caption(v,true);
    }
    // A local view near the end of the path order may have no globally
    // prominent nodes. Rank that small on-screen set independently.
    const pool = visible.length<2000 && visible.length*2<graph.vertices.length ?
      visible.sort((a,b)=>b.edges.length-a.edges.length || a.index-b.index) : graph.hubs;
    if (!focus || fade > 0.3) for (const v of pool) {
      if (this.labels.length >= max || visited.size > 2400 && this.labels.length > 0) break;
      caption(v,false);
    }
    ctx.globalAlpha = 1;
  }
}
