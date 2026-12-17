import type {Bounds, Box, Camera, Point} from './layout.ts';
import type {Arrow} from './relations.ts';

export interface Barrier extends Bounds {box?: Box}
export interface Route {
  a: Point;
  b: Point;
  control: Point;
}

export function sample(q: Route, t: number): Point {
  const v = 1 - t;
  return {x: v*v*q.a.x + 2*t*v*q.control.x + t*t*q.b.x,
          y: v*v*q.a.y + 2*t*v*q.control.y + t*t*q.b.y};
}

function blocked(r: Barrier, x: number, y: number, gap: number) {
  return x >= r.left-gap && x <= r.right+gap && y >= r.top-gap && y <= r.bottom+gap;
}

/** Try a handful of arcs, preferring the same handedness in each direction.
 * The endpoints never change. A node remains an opaque obstacle even when
 * every route crosses it. All calculations are in CSS pixels. */
export function route(camera: Camera, arrow: Arrow, barriers: Barrier[]): Route {
  const s = camera.toScreen(arrow.from), t = camera.toScreen(arrow.to);
  const dx = t.x-s.x, dy = t.y-s.y, d = Math.max(1, Math.hypot(dx,dy));
  const normal = {x:-dy/d, y:dx/d};
  function cut(b: Box, point: Point, c: Point) {
    const x = c.x - point.x, y = c.y - point.y;
    const r = Math.min(0.98, 1 / Math.max(Math.abs(x) / (b.w*camera.scale/2+2), Math.abs(y) / (b.h*camera.scale/2+2)));
    return {x: point.x+x*r, y: point.y+y*r};
  }
  function build(amount: number) {
    const control = {x: (s.x+t.x)/2 + normal.x*amount, y: (s.y+t.y)/2 + normal.y*amount};
    return {a:cut(arrow.from,s,control), b:cut(arrow.to,t,control), control};
  }
  const base = Math.min(115, Math.max(26, d*0.23));
  let best = build(base), score = Infinity;
  if (!barriers.length || d > Math.max(camera.w,camera.h)*1.8) return best;
  const boxes = barriers.filter(r => r.box !== arrow.from && r.box !== arrow.to);
  const steps = Math.max(8, Math.min(48, Math.ceil(d/18)));
  const medium = Math.max(base*1.55,105), high = Math.max(base*2,206);
  const options = [base, medium, high, high*1.42, base*0.48, -base, -medium, -high, -high*1.42];
  for (let i=0;i<options.length;i++) {
    const q = build(options[i]);
    let cost = i*0.7;
    for (let n=1;n<steps && cost<score;n++) {
      const pt = sample(q,n/steps);
      if (pt.x<4 || pt.y<4 || pt.x>camera.w-4 || pt.y>camera.h-4) { cost += 6; continue; }
      for (const r of boxes) if (blocked(r,pt.x,pt.y,5)) { cost += 8; break; }
    }
    if (cost < score) { score = cost; best = q; }
    if (!score) break;
  }
  return best;
}

export function caption(q: Route, w: number, camera: Camera, barriers: Barrier[]) {
  for (const t of [0.5, 0.38, 0.62, 0.28, 0.72, 0.2, 0.8]) {
    const p = sample(q,t);
    if (p.x < w/2 || p.y < 10 || p.x > camera.w-w/2 || p.y > camera.h-10) continue;
    const bounds = {left:p.x-w/2-2,right:p.x+w/2+2,top:p.y-11,bottom:p.y+11};
    if (barriers.some(b=>bounds.left < b.right && bounds.right > b.left && bounds.top < b.bottom && bounds.bottom > b.top)) continue;
    barriers.push(bounds);
    return p;
  }
}
