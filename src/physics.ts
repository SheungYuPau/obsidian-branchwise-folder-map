import type {Bounds, Point} from './layout.ts';
import type {Forces, Network, Vertex} from './network.ts';

const golden = Math.PI * (3 - Math.sqrt(5));
export function extent(vertices: Iterable<Point>): Bounds {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const v of vertices) {
    left = Math.min(left,v.x); top = Math.min(top,v.y);
    right = Math.max(right,v.x); bottom = Math.max(bottom,v.y);
  }
  return left === Infinity ? {left:-50,right:50,top:-50,bottom:50} :
    {left:left-24, right:right+24, top:top-28, bottom:bottom+36};
}
/** Seed only new points, preserving existing positions during a cache refresh.
 * A folder is a soft attractor to its members' moving mean, never a graph edge. */
export function* seed(vertices: Vertex[], grouped: boolean, restart = false): Generator<void, void> {
  const groups = new Map<string, Point & {count: number}>();
  let work = 0;
  if (grouped) for (const v of vertices) {
    if (v.group && !groups.has(v.group)) groups.set(v.group,{x:0, y:0, count:0});
    if (++work % 512 === 0) yield;
  }
  const stride = 74 * Math.sqrt(vertices.length / Math.max(1,groups.size));
  let index = 0;
  for (const group of groups.values()) {
    const r = groups.size === 1 ? 0 : stride * Math.sqrt(index + 0.4);
    group.x = Math.cos(index * golden) * r;
    group.y = Math.sin(index * golden) * r;
    index++;
    if (++work % 512 === 0) yield;
  }
  for (const v of vertices) {
    if (++work % 512 === 0) yield;
    const group = groups.get(v.group);
    const n = group ? group.count++ : v.index;
    if (Number.isFinite(v.x) && Number.isFinite(v.y) && (v.fixed || !restart)) continue;
    const jitter = vertices.length > 400 ? Math.sin((v.index+3)*17.218)*0.27 : 0;
    const angle = n * golden + (group ? v.index * 0.002 : 0) + jitter;
    const radius = (group ? 40 : 55) * Math.sqrt(n + 0.2);
    v.x = (group?.x ?? 0) + Math.cos(angle) * radius;
    v.y = (group?.y ?? 0) + Math.sin(angle) * radius;
    v.vx = v.vy = 0;
  }
}
interface Quad {
  cx: number; cy: number; span: number;
  x: number; y: number; mass: number;
  children?: Quad[];
  members: Vertex[];
}
function cell(cx: number, cy: number, span: number): Quad {
  return {cx, cy, span, x:0, y:0, mass:0, members:[]};
}
/** Iterative Barnes–Hut tree. Small coincident buckets use a stable separation
 * direction. Large degenerate buckets collapse to their aggregate mass. */
function* buildCells(vertices: Vertex[]): Generator<void,Quad> {
  const b = extent(vertices);
  const root = cell((b.left + b.right)/2, (b.top + b.bottom)/2, Math.max(b.right-b.left,b.bottom-b.top));
  root.members = vertices;
  const stack = [root];
  let work = 0;
  while (stack.length) {
    const q = stack.pop()!;
    q.mass = q.members.length;
    const split = q.mass > 6 && q.span > 0.1;
    const quads: Quad[] = [];
    for (const v of q.members) {
      q.x += v.x; q.y += v.y;
      if (split) {
        const right = v.x >= q.cx, lower = v.y >= q.cy;
        const i = (right ? 1 : 0) + (lower ? 2 : 0);
        if (!quads[i]) quads[i] = cell(q.cx + (right ? 0.25 : -0.25)*q.span,
          q.cy + (lower ? 0.25 : -0.25)*q.span, q.span/2);
        quads[i].members.push(v);
      }
      if (++work % 1024 === 0) yield;
    }
    q.x /= q.mass; q.y /= q.mass;
    if (split) {
      q.children = quads.filter(Boolean);
      q.members = [];
      for (const child of q.children) stack.push(child);
    }
  }
  return root;
}
/** Cooling is only a damping schedule. Rest requires *measured* low motion
 * for several complete steps, including the fastest unfixed vertex. */
export class Relaxation {
  heat = 1;
  private quiet = 0;
  private decay: number;
  constructor(graph: Network) {
    // Spend fewer iterations at high heat on very large networks.
    const cost = graph.vertices.length + graph.edges.length * 0.35;
    this.decay = cost < 300 ? 0.955 : cost < 4000 ? 0.91 : 0.85;
  }
  settled(vertices: Vertex[], scale: number) {
    let sum = 0, peak = 0, count = 0;
    for (const v of vertices) {
      if (v.fixed) continue;
      const d = v.vx*v.vx + v.vy*v.vy;
      sum += d;
      peak = Math.max(peak,d);
      count++;
    }
    if (!Number.isFinite(sum)) throw Error('布局数值异常，请重新布局。');
    this.heat *= this.decay;
    // Clamp the observation scale so extreme zoom cannot end the solver
    // prematurely, or keep it working on imperceptible subpixel motion.
    const px = Math.max(0.08,Math.min(2,scale));
    const still = !count || (sum*px*px < count*0.09**2 && peak*px*px < 0.45**2);
    this.quiet = still ? this.quiet+1 : 0;
    return this.quiet>=5;
  }
}

/** Ignore cache notifications that only replaced object identities. */
export function layoutChanged(before: Network | undefined, after: Network) {
  if (!before || before.vertices.length!==after.vertices.length || before.edges.length!==after.edges.length)
    return true;
  for (const v of after.vertices) {
    const old=before.byId.get(v.id);
    if (!old || old.group!==v.group || old.fixed!==v.fixed) return true;
  }
  return after.edges.some((edge,i)=>{
    const old=before.edges[i];
    return old.source.id!==edge.source.id || old.target.id!==edge.target.id ||
      old.kind!==edge.kind || old.count!==edge.count;
  });
}
/** A discarded step has no effect on coordinates. Compute forces cooperatively,
 * then integrate a whole step atomically so a pinch can stop the motion safely. */
export function* step(graph: Network, f: Forces, heat: number): Generator<void,void> {
  const {vertices, edges} = graph;
  if (!vertices.length) return;
  const n = vertices.length;
  const forceX = new Float64Array(n), forceY = new Float64Array(n);
  let work = 0;
  const centers = new Map<string, Point & {count:number}>();
  if (f.folders) for (const v of vertices) {
    if (++work % 512 === 0) yield;
    if (!v.group) continue;
    let c = centers.get(v.group);
    if (!c) centers.set(v.group,c = {x:0,y:0,count:0});
    c.x += v.x; c.y += v.y; c.count++;
  }
  const root = f.repel > 0 ? yield* buildCells(vertices) : undefined;
  const theta2 = n > 4000 ? 1.44 : 0.72;
  const push = f.repel * 1.3;
  const gravity = f.center * 0.00054;
  const stack: Quad[] = [];
  for (const v of vertices) {
    if (++work % 64 === 0) yield;
    if (v.fixed) continue;
    let fx = -v.x * gravity, fy = -v.y * gravity;
    const c = centers.get(v.group);
    if (c && c.count > 1) {
      fx += (c.x/c.count - v.x)*0.060;
      fy += (c.y/c.count - v.y)*0.060;
    }
    if (root) stack.push(root);
    while (stack.length) {
      const q = stack.pop()!;
      let dx = v.x - q.x, dy = v.y - q.y;
      const d2 = dx*dx + dy*dy;
      const far = q.span*q.span < theta2*d2 &&
        (Math.abs(v.x-q.cx)>q.span/2 || Math.abs(v.y-q.cy)>q.span/2);
      if (!far && q.children) {
        for (const child of q.children) stack.push(child);
      } else if (!far && q.mass <= 16) {
        for (const u of q.members) {
          if (u === v) continue;
          dx = v.x-u.x; dy = v.y-u.y;
          if (Math.abs(dx)+Math.abs(dy)<0.001) {
            const angle = (v.index + u.index)*golden;
            const sign = u.index < v.index ? 1 : -1;
            dx = sign * Math.cos(angle); dy = sign * Math.sin(angle);
          }
          const factor = push / Math.max(12, dx*dx + dy*dy);
          fx += dx*factor; fy += dy*factor;
        }
      } else {
        if (d2 < 0.00001 && !far) {
          dx = Math.cos(v.index*golden); dy = Math.sin(v.index*golden);
        }
        const factor = push*q.mass / Math.max(12,d2);
        fx += dx*factor; fy += dy*factor;
      }
    }
    forceX[v.index] = fx;
    forceY[v.index] = fy;
  }
  if (f.pull) for (const e of edges) {
    if (++work % 512 === 0) yield;
    const a = e.source, b = e.target;
    if (a === b) continue;
    const dx = b.x - a.x, dy = b.y - a.y;
    const length = Math.max(0.01, Math.sqrt(dx*dx+dy*dy));
    const k = f.pull * (e.kind === 'folder' ? 0.0016 : 0.0028) * (length-f.distance) / length;
    const k1 = k / Math.max(1,a.edges.length*0.45);
    const k2 = k / Math.max(1,b.edges.length*0.45);
    forceX[a.index] += dx*k1;
    forceY[a.index] += dy*k1;
    forceX[b.index] -= dx*k2;
    forceY[b.index] -= dy*k2;
  }
  const cap = Math.min(550, 28 + Math.sqrt(n)*1.8);
  for (const v of vertices) {
    if (v.fixed) { v.vx = v.vy = 0; continue; }
    let dx = v.vx * 0.72 + forceX[v.index]*heat;
    let dy = v.vy * 0.72 + forceY[v.index]*heat;
    const size = Math.sqrt(dx*dx+dy*dy);
    if (size > cap) { dx *= cap / size; dy *= cap / size; }
    v.x += v.vx = dx;
    v.y += v.vy = dy;
  }
}
