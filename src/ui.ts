import {measureHostGap,ZoomDock} from './zoom.ts';
import {add, button, clearContent, icon, kindText, listen, release} from './dom.ts';
import {Finder} from './finder.ts';
import {bindGestures} from './gestures.ts';
import {Inspector} from './inspector.ts';
import {arrange, both, Camera, card, type Layout, type Point} from './layout.ts';
import {ancestors, buildLinks, buildTree, consume, emptyLinks, pretty, renamePath, ROOT,
        type Edge, type Item, type Tree} from './model.ts';
import {overview, Renderer, type Overview} from './paint.ts';
import type {Input} from './network.ts';
import {blankOverlay} from './relations.ts';
/** Only the public read surface and navigation callbacks cross this boundary. */
export interface Host extends Input {
  name(): string;
  switchMode(): void;
  open(path: string): Promise<boolean>;
  close(): void;
}
type Goal = 'fit' | {path: string; where: 'focus' | 'branch' | 'peers'} |
  {path: string; where: 'pin'; screen: Point} | {where: 'pair'; from: string; to: string};
export class FolderMap {
  readonly el: HTMLElement;
  readonly camera = new Camera();
  private readonly host: Host;
  private readonly win: Window & typeof globalThis;
  private stage: HTMLElement;
  private canvas: HTMLCanvasElement;
  private zoomDock: ZoomDock;
  private status: HTMLElement;
  private counter: HTMLElement;
  private message: HTMLElement;
  private error: HTMLElement;
  private warning: HTMLElement;
  private linksButton: HTMLButtonElement;
  private renderer: Renderer;
  private inspector: Inspector;
  private finder: Finder;
  private observer: ResizeObserver;
  private unbind: () => void;
  private disposed = false;
  private raf = 0;
  private debounce = 0;
  private firstDirty = -1;
  private running = false;
  private resolveAgain = false;
  private busyTimer = 0;
  private messageTimer = 0;
  private needTree = true;
  private needLinks = true;
  private needLayout = true;
  private serial = 0;
  private goal?: Goal = 'fit';
  private autoFit = true;
  private all = false;
  private expanded = new Set<string>([ROOT]);
  private selected?: string;
  private hover?: string;
  private tree?: Tree;
  private layout?: Layout;
  private links = emptyLinks();
  private overlay = blankOverlay();
  private cache?: Overview | null;
  private firstJump?: string;
  private renames: [string, string][] = [];
  private pause = () => new Promise<void>(resolve => this.win.setTimeout(resolve, 0));
  constructor(container: HTMLElement, host: Host) {
    this.host = host;
    this.win = container.ownerDocument.defaultView!;
    const el = this.el = add(container, 'div', 'map');
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', 'Branchwise 目录树');
    const bar = add(el, 'div', 'toolbar');
    const brand = add(bar, 'div', 'brand');
    icon(brand, 'map');
    add(brand, 'strong', 'title', 'Branchwise 目录树');
    const nav = add(bar, 'div', 'tools');
    button(nav, '展开全部', 'expand-all', () => this.expandAll(true), 'expand').classList.add('bf-primary');
    button(nav, '折叠全部', 'collapse-all', () => this.expandAll(false), 'collapse');
    button(nav, '适应全图', 'fit', () => this.fit(), 'fit');
    const extra = add(bar, 'div', 'extra');
    this.linksButton = button(extra, '双链', 'links', () => {
      if (this.selected !== undefined) this.closeDetails();
      else if (this.tree) this.select(this.tree.root);
    }, 'link');
    this.linksButton.setAttribute('aria-pressed', 'false');
    button(extra, '查找', 'search', () => this.finder.open(), 'search');
    button(extra, '自由图谱', 'graph-mode', () => host.switchMode(), 'network');
    button(extra, '刷新地图', 'refresh', () => this.reload(), 'refresh', true);
    const body = add(el, 'div', 'body');
    this.stage = add(body, 'div', 'stage');
    const side = add(body, 'aside', 'inspector');
    side.hidden = true;
    this.canvas = add(this.stage, 'canvas', 'canvas');
    this.canvas.tabIndex = 0;
    this.canvas.setAttribute('aria-label', '目录与笔记。方向键平移，加减键缩放，0 适应全图，按 Ctrl+F 按路径定位。');
    this.renderer = new Renderer(this.canvas, this.camera);
    this.zoomDock = new ZoomDock(this.stage,factor=>this.zoom(factor),()=>this.camera.scale);
    const foot = add(el, 'div', 'footer');
    const legend = add(foot, 'div', 'legend');
    add(legend, 'span', 'legend-reference', '双链');
    add(legend, 'span', 'legend-folder', '层级');
    this.counter = add(foot, 'span', 'count');
    this.status = add(foot, 'span', 'status');
    this.status.setAttribute('role', 'status');
    this.warning = add(el, 'div', 'warning');
    this.warning.hidden = true;
    this.message = add(this.stage, 'div', 'toast');
    this.message.setAttribute('role', 'status');
    this.message.hidden = true;
    this.error = add(this.stage, 'div', 'error');
    this.error.setAttribute('role', 'alert');
    this.error.hidden = true;
    this.inspector = new Inspector(side, {
      pause: this.pause,
      close: () => this.closeDetails(),
      draw: overlay => { this.overlay = overlay; this.requestDraw(); },
      open: item => void this.open(item),
      focus: item => this.go({where: 'focus', path: item.path}),
      select: item => this.reveal(item),
      toggle: item => this.toggle(item),
      fitBranch: item => this.expandBranch(item),
      trace: edge => this.trace(edge),
      neighbors: item => this.neighbors(item),
      fail: e => this.fail(e),
    });
    this.finder = new Finder(el, this.pause, item => this.reveal(item));
    this.unbind = bindGestures(this.canvas, this.camera, {
      change: () => this.moved(),
      hover: p => this.hoverAt(p),
      tap: (p, touch) => this.tap(p, touch),
    });
    this.observer = new this.win.ResizeObserver(this.scheduleResize);
    this.win.visualViewport?.addEventListener('resize',this.scheduleResize);
    this.win.addEventListener('resize',this.scheduleResize);
    this.observer.observe(this.stage);
    this.observer.observe(el);
    listen(el,'keydown', e => this.key(e));
    this.resize();
    this.start();
  }
  private get dark() { return this.el.ownerDocument.body.classList.contains('theme-dark'); }
  private key(e: KeyboardEvent) {
    if (e.isComposing) return;
    if (e.key === 'Escape') {
      if (!this.finder.host.hidden) this.finder.hide();
      else this.closeDetails();
      this.canvas.focus({preventScroll: true});
      e.stopPropagation();
      return;
    }
    if (e.key.toLowerCase() === 'f' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault(); e.stopPropagation(); this.finder.open(); return;
    }
    if (e.target !== this.canvas || e.ctrlKey || e.metaKey || e.altKey) return;
    switch (e.key) {
      case '=': case '+': this.zoom(1.35); break;
      case '-': this.zoom(1 / 1.35); break;
      case '0': this.fit(); break;
      case 'ArrowLeft': this.camera.x += 60; this.moved(); break;
      case 'ArrowRight': this.camera.x -= 60; this.moved(); break;
      case 'ArrowUp': this.camera.y += 60; this.moved(); break;
      case 'ArrowDown': this.camera.y -= 60; this.moved(); break;
      default: return;
    }
    e.preventDefault(); e.stopPropagation();
  }
  private moved() {
    this.autoFit = false;
    this.goal = undefined;
    this.requestDraw();
  }
  private zoom(factor: number) {
    this.camera.zoom(factor);
    this.moved();
  }
  private fit() {
    if (!this.layout) return;
    this.go('fit');
  }
  private go(g: Goal) {
    const {layout, camera} = this;
    if (!layout) return;
    this.autoFit = g === 'fit';
    if (g === 'fit') camera.fit(layout.bounds);
    else if (g.where === 'pair') {
      const a = layout.byPath.get(g.from), b = layout.byPath.get(g.to);
      if (a && b) camera.fit(both(card(a), card(b)), 1.28);
    } else {
      const b = layout.byPath.get(g.path);
      if (!b) return;
      if (g.where === 'pin') camera.move(b, g.screen);
      else if (g.where === 'focus') camera.focus(layout, g.path);
      else if (g.where === 'peers') {
        let bounds = card(b);
        for (const e of this.links.incident.get(b.item) ?? []) {
          const other = layout.byPath.get(e.source === b.item ? e.target.path : e.source.path);
          if (other) bounds = both(bounds, card(other));
        }
        camera.fit(bounds, 1.16);
      } else camera.fit(b.subtree);
    }
    this.requestDraw();
  }
  private needsResize = false;
  private scheduleResize = () => {
    this.needsResize=true;
    this.requestDraw();
  };
  private resize() {
    if (this.disposed) return;
    this.needsResize=false;
    const el = this.el;
    measureHostGap(el);
    el.classList.toggle('bf-narrow', el.clientWidth < 1040);
    el.classList.toggle('bf-phone', el.clientWidth < 695);
    el.classList.toggle('bf-tight', el.clientWidth < 400);
    el.classList.toggle('bf-short', el.clientHeight < 470);
    const w = this.stage.clientWidth, h = this.stage.clientHeight;
    if (w < 2 || h < 2) return;
    this.renderer.size(w, h);
    this.zoomDock.place();
    if (this.autoFit && this.layout) this.camera.fit(this.layout.bounds);
    this.requestDraw();
  }
  private requestDraw() {
    if (this.raf || this.disposed) return;
    this.raf = this.win.requestAnimationFrame(() => {
      this.raf = 0;
      if (this.needsResize) this.resize();
      if (this.disposed || !this.layout || !this.error.hidden) return;
      try {
        this.renderer.draw({
          layout: this.layout, expanded: this.expanded, selected: this.selected, hover: this.hover,
          overlay: this.overlay, dark: this.dark, overview: this.cache, dock: this.zoomDock.bounds(),
        });
        const percent = this.camera.scale * 100;
        this.zoomDock.label.textContent = (percent < 0.1 ? '<0.1' : percent < 10 ? percent.toFixed(1) : Math.round(percent)) + '%';
        const hint = this.selected !== undefined ?
          (this.tree?.byPath.get(this.selected)?.folder ? '选中目录时按分支汇总引用' : '箭头指向被引笔记') :
          this.camera.scale < 0.60 ? '全局视图 · 放大查看笔记名' : '点 ± 收放目录 · 点名称看双链';
        if (this.status.textContent !== hint) this.status.textContent = hint;
      } catch (e) { this.fail(e); }
    });
  }
  private hoverAt(p?: Point) {
    const hit = p && this.layout ? this.renderer.hit(this.layout, p) : undefined;
    const item = hit?.box.item;
    if (this.hover === item?.path) return;
    this.hover = item?.path;
    this.canvas.title = item ? pretty(item.path) + (item.folder ? ' · ' + item.notes + ' 篇笔记' : '') : '';
    this.canvas.classList.toggle('bf-over-node', !!item);
    this.requestDraw();
  }
  private tap(p: Point, touch: boolean) {
    if (!this.finder.host.hidden) { this.finder.hide(); return; }
    if (!this.layout) return;
    const hit = this.renderer.hit(this.layout, p, touch);
    if (!hit) {
      if (this.selected !== undefined) this.closeDetails();
      else if (this.camera.scale < 0.32) { this.camera.zoom(2, p); this.moved(); }
      return;
    }
    const item = hit.box.item;
    if (hit.fold) this.toggle(item);
    else if (this.camera.scale < 0.60) this.reveal(item);
    else this.select(item);
  }
  private closeDetails() {
    this.selected = undefined;
    this.inspector.hide();
    this.linksButton.setAttribute('aria-pressed', 'false');
    this.resize();
  }
  private select(item: Item) {
    if (!this.layout) return;
    this.selected = item.path;
    this.linksButton.setAttribute('aria-pressed', 'true');
    this.inspector.show(item, this.links, this.layout, true);
    this.resize();
    const b = this.layout.byPath.get(item.path);
    if (!this.autoFit && b) {
      const s = this.camera.toScreen(b);
      if (s.x < 40 || s.x > this.camera.w - 40 || s.y < 30 || s.y > this.camera.h - 30) this.camera.move(b);
    }
    this.requestDraw();
  }
  private async open(item: Item) {
    try {
      if (!await this.host.open(item.path)) {
        this.note('这篇笔记已移动或删除，正在刷新。');
        this.reload();
      }
    } catch { this.note('无法打开笔记，请检查文件是否还在库中。'); }
  }
  private note(text: string) {
    this.win.clearTimeout(this.messageTimer);
    this.message.hidden = false;
    this.message.textContent = text;
    this.messageTimer = this.win.setTimeout(() => { this.message.hidden = true; }, 4000);
  }
  private expandAll(on: boolean) {
    this.finder.hide();
    this.closeDetails();
    this.expanded = new Set([ROOT]);
    this.all = on;
    this.goal = 'fit';
    this.needLayout = true;
    this.start();
  }
  private toggle(item: Item) {
    const box = this.layout?.byPath.get(item.path);
    if (!box || !item.parent || !item.children.length) return;
    this.all = false;
    if (this.expanded.has(item.path)) {
      this.expanded.delete(item.path);
      if (this.selected?.startsWith(item.path + '/')) this.select(item);
    } else this.expanded.add(item.path);
    this.goal = this.autoFit ? 'fit' : {where: 'pin', path: item.path, screen: this.camera.toScreen(box)};
    this.needLayout = true;
    this.start();
  }
  private expandBranch(item: Item) {
    if (!this.tree) return;
    if (!item.parent) { this.expandAll(true); return; }
    ancestors(item, this.expanded);
    for (let i = item.index; i < item.end; i++) {
      const child = this.tree.nodes[i];
      if (child?.children.length) this.expanded.add(child.path);
    }
    this.goal = {where: 'branch', path: item.path};
    this.needLayout = true;
    this.start();
  }
  private reveal(item: Item) {
    const count = this.expanded.size;
    ancestors(item, this.expanded);
    this.selected = item.path;
    if (this.layout?.byPath.has(item.path) && count === this.expanded.size) {
      this.select(item);
      this.go({where: 'focus', path: item.path});
      return;
    }
    this.goal = {where: 'focus', path: item.path};
    this.needLayout = true;
    this.start();
  }
  private neighbors(item: Item) {
    const visited = new Set<Item>();
    for (const e of this.links.incident.get(item) ?? []) {
      const peer = e.source === item ? e.target : e.source;
      for (let p = peer.parent; p && !visited.has(p); p = p.parent) {
        visited.add(p);
        this.expanded.add(p.path);
      }
    }
    this.goal = {where: 'peers', path: item.path};
    this.needLayout = true;
    this.start();
  }
  private trace(edge: Edge) {
    const goal: Goal = {where: 'pair', from: edge.source.path, to: edge.target.path};
    if (this.layout?.byPath.has(edge.source.path) && this.layout.byPath.has(edge.target.path)) {
      this.updateInspector();
      this.go(goal);
    } else {
      ancestors(edge.source, this.expanded);
      ancestors(edge.target, this.expanded);
      this.goal = goal;
      this.needLayout = true;
      this.start();
    }
  }
  private updateInspector() {
    const item = this.selected !== undefined && this.tree?.byPath.get(this.selected);
    if (item && this.layout) {
      this.linksButton.setAttribute('aria-pressed', 'true');
      this.inspector.show(item, this.links, this.layout);
    } else this.closeDetails();
  }
  locate(path: string) {
    if (!this.tree) { this.firstJump = path; return; }
    const item = this.tree.byPath.get(path);
    if (item) this.reveal(item);
    else this.note('未找到这篇笔记。');
  }
  /** Structure changes invalidate both indexes. Metadata-only updates reuse
   * the existing layout and camera, even during an external sync burst. */
  invalidate(structure: boolean, old?: string, next?: string) {
    if (this.disposed) return;
    if (!structure && this.running) {
      // Indexers can emit thousands of per-file resolve events. Let the
      // pending map finish, then reconcile once with the latest cache.
      this.resolveAgain = true;
      return;
    }
    if (old && next && old !== next) this.renames.push([old, next]);
    if (structure) this.needTree = this.needLayout = true;
    this.needLinks = true;
    this.serial++;
    this.running = false;
    const now = performance.now();
    if (this.firstDirty < 0) this.firstDirty = now;
    this.win.clearTimeout(this.debounce);
    const wait = Math.max(0, Math.min(170, 850 - (now - this.firstDirty)));
    this.debounce = this.win.setTimeout(() => this.start(), wait);
  }
  themeChanged() {
    if (this.disposed) return;
    if (this.cache?.dark !== this.dark && this.layout && this.layout.boxes.length >= 2400) this.start();
    else this.requestDraw();
  }
  private reload() {
    this.needTree = this.needLayout = this.needLinks = true;
    this.start();
  }
  private start() {
    if (this.disposed) return;
    this.win.clearTimeout(this.debounce);
    this.firstDirty = -1;
    this.running = true;
    this.resolveAgain = false;
    this.win.clearTimeout(this.busyTimer);
    this.error.hidden = true;
    this.el.setAttribute('aria-busy', 'true');
    this.busyTimer = this.win.setTimeout(() => {
      this.status.textContent = this.needTree ? '正在读取目录…' : '正在更新地图…';
      this.el.classList.add('bf-busy');
    }, 90);
    const serial = ++this.serial;
    void this.build(() => !this.disposed && serial === this.serial).catch(e => {
      if (this.serial === serial && !this.disposed) this.fail(e);
    });
  }
  private finish() {
    this.running = false;
    this.win.clearTimeout(this.busyTimer);
    this.el.classList.remove('bf-busy');
    this.el.setAttribute('aria-busy', 'false');
  }
  private fail(e: unknown) {
    if (this.disposed) return;
    this.serial++;
    this.finish();
    this.closeDetails();
    this.finder.hide();
    this.finder.setTree(undefined);
    this.renderer.clear();
    this.layout = this.tree = this.cache = undefined;
    this.links = emptyLinks();
    this.needTree = this.needLayout = this.needLinks = true;
    this.counter.textContent = '地图未完成';
    this.status.textContent = '';
    this.warning.hidden = true;
    this.error.hidden = false;
    this.error.replaceChildren();
    add(this.error, 'strong', 'name', '暂时无法显示地图');
    add(this.error, 'p', 'hint', e instanceof Error ? e.message : '读取失败，请稍后重试。');
    const actions = add(this.error, 'div', 'row');
    button(actions, '重新读取', 'retry', () => this.reload(), 'refresh');
    button(actions, '关闭地图', 'exit', () => this.host.close(), 'close');
  }
  private *expansion(tree: Tree): Generator<void, Set<string>> {
    const next = new Set([ROOT]);
    let work = 0;
    if (this.all) {
      for (const item of tree.nodes) {
        if (item.children.length) next.add(item.path);
        if (++work % 512 === 0) yield;
      }
    } else {
      for (const path of this.expanded) {
        let p = path;
        for (const [old, moved] of this.renames) p = renamePath(p, old, moved);
        if (tree.byPath.get(p)?.folder) next.add(p);
        if (++work % 512 === 0) yield;
      }
    }
    return next;
  }
  private async build(active: () => boolean) {
    const {host, pause} = this;
    const tree = !this.tree || this.needTree
      ? await consume(buildTree(host.source(), host.name()), active, pause) : this.tree;
    if (!tree || !active()) return;
    const links = this.needLinks ? await consume(buildLinks(tree, host.links()), active, pause) : this.links;
    if (!links || !active()) return;
    const expanded = this.needLayout ? await consume(this.expansion(tree), active, pause) : this.expanded;
    if (!expanded || !active()) return;
    const previousSelection = this.selected;
    let selected = previousSelection;
    if (selected !== undefined) {
      for (const [old, moved] of this.renames) selected = renamePath(selected, old, moved);
      const node = tree.byPath.get(selected);
      if (node) ancestors(node, expanded);
      else selected = undefined;
    }
    const layout = !this.layout || this.needLayout ? await consume(arrange(tree, expanded), active, pause) : this.layout;
    if (!layout || !active()) return;
    const cache = this.cache?.layout === layout && this.cache.dark === this.dark ? this.cache :
      await consume(overview(this.el.ownerDocument, layout, this.dark), active, pause);
    if (!active()) return;
    // A user may close the drawer or select another note while a large
    // snapshot is being prepared. The latest interaction takes priority.
    if (this.selected !== previousSelection) {
      selected = this.selected;
      if (selected !== undefined) {
        for (const [old, moved] of this.renames) selected = renamePath(selected, old, moved);
        if (!tree.byPath.has(selected)) selected = undefined;
        else if (!layout.byPath.has(selected)) {
          this.needLayout = true;
          this.start();
          return;
        }
      }
    }
    const goal = this.goal;
    const changed = this.layout !== layout;
    const wasRemoved = this.selected !== undefined && selected === undefined;
    const oldAnchor = this.selected === undefined ? undefined : this.layout?.byPath.get(this.selected);
    const newAnchor = selected === undefined ? undefined : layout.byPath.get(selected);
    this.tree = tree;
    this.layout = layout;
    this.cache = cache;
    this.links = links;
    this.expanded = expanded;
    this.selected = selected;
    this.renames = [];
    this.hover = undefined;
    this.canvas.title = '';
    this.finder.setTree(tree);
    this.needTree = this.needLayout = this.needLinks = false;
    this.goal = undefined;
    this.warning.hidden = !links.warning;
    this.warning.textContent = links.warning ?? '';
    this.counter.textContent = (tree.nodes.length - tree.root.notes - 1).toLocaleString() +
      ' 个文件夹 · ' + tree.root.notes.toLocaleString() + ' 篇笔记';
    this.counter.title = (layout.boxes.length - 1).toLocaleString() + ' 个已展开可见项 · ' +
      (links.warning ?? kindText(links.edges.length, links.count));
    this.overlay = blankOverlay();
    this.updateInspector();
    this.resize();
    if (goal) this.go(goal);
    else if (this.autoFit && changed) this.go('fit');
    else if (changed && oldAnchor && newAnchor) this.camera.move(newAnchor, this.camera.toScreen(oldAnchor));
    else if (changed) {
      const v = this.camera.worldBounds(), r = layout.bounds;
      if (v.left > r.right || v.top > r.bottom || v.right < r.left || v.bottom < r.top) this.go('fit');
    }
    if (wasRemoved) this.note('选中项已移动或删除，已刷新目录。');
    this.finish();
    this.requestDraw();
    if (this.resolveAgain) this.invalidate(false);
    if (this.firstJump !== undefined) {
      const jump = this.firstJump;
      this.firstJump = undefined;
      this.locate(jump);
    }
  }
  dispose() {
    this.disposed = true;
    this.serial++;
    this.win.cancelAnimationFrame(this.raf);
    this.win.clearTimeout(this.debounce);
    this.win.clearTimeout(this.busyTimer);
    this.win.clearTimeout(this.messageTimer);
    this.observer.disconnect();
    this.win.visualViewport?.removeEventListener('resize',this.scheduleResize);
    this.win.removeEventListener('resize',this.scheduleResize);
    this.unbind();
    this.finder.hide();
    this.finder.setTree(undefined);
    this.inspector.hide();
    this.layout = this.tree = this.cache = undefined;
    this.links = emptyLinks();
    this.expanded.clear();
    this.renderer.clear();
    this.canvas.width = this.canvas.height = 1;
    clearContent(this.el);
    release(this.el);
    this.el.remove();
  }
}
