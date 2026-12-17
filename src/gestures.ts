import {Camera, type Point} from './layout.ts';

const span = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a: Point, b: Point) => ({x: (a.x + b.x) / 2, y: (a.y + b.y) / 2});

export type Drag = {move(p: Point): void; end(): void};

export interface GestureEvents {
  press?(): void;
  grab?(p: Point, touch: boolean): Drag | undefined;
  change(): void;
  tap(p: Point, touch: boolean, inspect: boolean): void;
  hover(p?: Point): void;
}

/** Gesture state is isolated from layout and selection. One pointer after a
 * pinch may continue to pan but its release can never become a click. */
export function bindGestures(canvas: HTMLCanvasElement, camera: Camera, events: GestureEvents) {
  const win = canvas.ownerDocument.defaultView!;
  const touches = new Map<number, Point>();
  let start: Point | undefined;
  let moved = false;
  let drag: Drag | undefined;
  const release = () => {
    // A pressed node holds a snapshot even before the first movement.
    drag?.end();
    drag = undefined;
  };
  const point = (e: MouseEvent): Point => {
    const r = canvas.getBoundingClientRect();
    return {x: e.clientX - r.left, y: e.clientY - r.top};
  };
  const reset = () => {
    release();
    touches.clear();
    moved = false;
    start = undefined;
    canvas.classList.remove('bf-dragging');
    events.hover();
  };
  const down = (e: PointerEvent) => {
    if (e.button !== 0 && e.button !== 1) return;
    e.preventDefault();
    events.hover();
    canvas.focus({preventScroll: true});
    const p = point(e);
    if (!touches.size) {
      events.press?.();
      start = p; moved = e.button === 1;
      if (!moved) drag = events.grab?.(p,e.pointerType !== 'mouse');
    } else {
      release();
      moved = true;
    }
    touches.set(e.pointerId, p);
    try { canvas.setPointerCapture(e.pointerId); } catch { /* interrupted pointer */ }
  };
  const move = (e: PointerEvent) => {
    const prev = touches.get(e.pointerId);
    const p = point(e);
    if (!prev) {
      if (!touches.size && e.pointerType === 'mouse') events.hover(p);
      return;
    }
    e.preventDefault();
    if (touches.size > 2) { touches.set(e.pointerId, p); return; }
    if (touches.size === 2) {
      const other = [...touches].find(([id]) => id !== e.pointerId)![1];
      const distance = span(prev, other), next = span(p, other);
      if (distance >= 3 && next >= 3) camera.zoom(next / distance, mid(prev, other), mid(p, other));
      moved = true;
    } else {
      if (!moved && start && span(start, p) < (e.pointerType === 'touch' ? 7 : 4)) return;
      moved = true;
      if (drag) drag.move(p);
      else {
        camera.x += p.x - prev.x;
        camera.y += p.y - prev.y;
      }
    }
    touches.set(e.pointerId, p);
    canvas.classList.add('bf-dragging');
    events.change();
  };
  const up = (e: PointerEvent) => {
    if (!touches.has(e.pointerId)) return;
    const p = point(e);
    if (e.type === 'pointerup' && touches.size === 1 &&
        (moved || (start && span(start,p) >= (e.pointerType === 'touch' ? 7 : 4)))) move(e);
    touches.delete(e.pointerId);
    const tap = e.type === 'pointerup' && !moved && !touches.size && start && span(start, p) < 9;
    const origin = start ?? p;
    if (!touches.size) reset();
    if (tap) events.tap(origin, e.pointerType !== 'mouse', e.shiftKey || e.altKey || e.ctrlKey || e.metaKey);
  };
  const wheel = (e: WheelEvent) => {
    e.preventDefault();
    e.stopPropagation();
    events.hover();
    if (touches.size) return;
    events.press?.();
    const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? camera.h : 1);
    camera.zoom(Math.exp(Math.max(-0.55, Math.min(0.55, -delta * (e.ctrlKey ? 0.007 : 0.0022)))), point(e));
    events.change();
  };
  const leave = () => { if (!touches.size) events.hover(); };
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('lostpointercapture', up);
  canvas.addEventListener('pointerleave', leave);
  canvas.addEventListener('wheel', wheel, {passive: false});
  win.addEventListener('blur', reset);
  return () => {
    win.removeEventListener('blur', reset);
    canvas.removeEventListener('pointerdown', down);
    canvas.removeEventListener('pointermove', move);
    canvas.removeEventListener('pointerup', up);
    canvas.removeEventListener('pointercancel', up);
    canvas.removeEventListener('lostpointercapture', up);
    canvas.removeEventListener('pointerleave', leave);
    canvas.removeEventListener('wheel', wheel);
    reset();
  };
}
