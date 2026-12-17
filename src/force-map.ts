import {add,button,clearContent,listen,release,icon} from './dom.ts';
import {bindGestures,type Drag} from './gestures.ts';
import {GraphPainter} from './graph-paint.ts';
import {GraphSide} from './graph-side.ts';
import {Camera,type Point} from './layout.ts';
import {consume,renamePath} from './model.ts';
import {buildNetwork,mapId,type Arc,type Network,type Positions,type Preferences,type Vertex} from './network.ts';
import {duration,extent,seed,step} from './physics.ts';
import {Settings,type Change} from './settings.ts';
import type {Host} from './ui.ts';

type Reason = 'start' | 'filter' | 'color' | 'cache' | 'refresh' | 'restart';
type Panel = 'none' | 'inspect' | 'settings' | 'search';
const fmt = (n: number) => n.toLocaleString();

export class ForceMap {
  readonly el: HTMLElement;
  readonly camera = new Camera();
  private readonly host: Host;
  private readonly win: Window & typeof globalThis;
  private readonly prefs: Preferences;
  private readonly pins: Positions;
  private readonly canvas: HTMLCanvasElement;
  private readonly stage: HTMLElement;
  private readonly side: HTMLElement;
  private readonly status: HTMLElement;
  private readonly counter: HTMLElement;
  private readonly zoomText: HTMLElement;
  private readonly legend: HTMLElement;
  private readonly message: HTMLElement;
  private readonly warning: HTMLElement;
  private readonly error: HTMLElement;
  private readonly layoutButton: HTMLButtonElement;
  private readonly settingsButton: HTMLButtonElement;
  private readonly renderer: GraphPainter;
  private readonly settings: Settings;
  private readonly drawer: GraphSide;
  private readonly observer: ResizeObserver;
  private readonly unbind: () => void;
  private graph?: Network;
  private selected?: string;
  private hover?: string;
  private route?: Arc;
  private panel: Panel = 'none';
  private disposed = false;
  private raf = 0;
  private timer = 0;
  private tooltipTimer = 0;
  private previewTimer = 0;
  private preview = false;
  private dirtySince = -1;
  private pending = false;
  private running = false;
  private serial = 0;
  private renames: [string,string][] = [];
  private jump?: string;
  private autoFit = true;
  private held?: Vertex;
  private dragging = false;
  private removed = new Set<string>();
  private interacting = 0;
  private frames = 0;
  private cycles = 0;
  private solver?: Generator<void,void>;
  private dirty = true;
  private reason: Reason = 'start';
  private pause = () => new Promise<void>(resolve => this.win.setTimeout(resolve,0));

  constructor(container: HTMLElement, host: Host, prefs: Preferences, pins: Positions, clickOpen: boolean) {
    this.host = host;
    this.prefs = prefs;
    this.pins = pins;
    this.win = container.ownerDocument.defaultView!;
    const el = this.el = add(container,'div','map');
    el.classList.add('bf-free');
    el.setAttribute('role','region');
    el.setAttribute('aria-label','Branchwise 关系图谱 · 自由图谱');
    const bar = add(el,'div','toolbar');
    const brand = add(bar,'div','brand');
    icon(brand,'network');
    add(brand,'strong','title','Branchwise 关系图谱');
    const nav = add(bar,'div','tools');
    button(nav,'适应全图','fit',() => this.fit(),'fit');
    this.layoutButton = button(nav,'运行','simulate',() => this.play(),'play');
    const extra = add(bar,'div','extra');
    button(extra,'目录树','tree-mode',() => host.switchMode(),'folder');
    button(extra,'查找','search',() => this.show('search'),'search');
    this.settingsButton = button(extra,'设置','settings',() =>
      this.show(this.panel === 'settings' ? 'none' : 'settings'),'settings');
    const body = add(el,'div','body');
    this.stage = add(body,'div','stage');
    this.side = add(body,'aside','inspector');
    this.side.hidden = true;
    const canvas = this.canvas = add(this.stage,'canvas','canvas');
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label','可拖动图谱。拖节点固定位置，拖空白平移，双指或加减键缩放，按 0 适应全图，Ctrl+F 查找，回车打开选中笔记。');
    this.renderer = new GraphPainter(canvas,this.camera);
    this.message = add(this.stage,'div','toast');
    this.message.hidden = true;
    this.message.setAttribute('role','status');
    this.error = add(this.stage,'div','error');
    this.error.hidden = true;
    this.error.setAttribute('role','alert');
    const zoom = add(this.stage,'div','zoom');
    button(zoom,'缩小','minus',() => this.zoom(1/1.4),'minus',true);
    this.zoomText = button(zoom,'原始大小','actual',() => this.zoom(1/this.camera.scale),undefined,true);
    button(zoom,'放大','plus',() => this.zoom(1.4),'plus',true);
    const foot = add(el,'div','footer');
    this.legend = add(foot,'div','legend');
    this.counter = add(foot,'span','count');
    this.status = add(foot,'span','status');
    this.status.setAttribute('role','status');
    this.warning = add(el,'div','warning');
    this.warning.hidden = true;
    this.settings = new Settings(this.side,prefs,clickOpen,{
      close: () => this.show('none'),
      release: () => this.releaseAll(),
      restart: () => this.start('restart'),
      refresh: () => this.start('refresh'),
      change: (type,delay) => this.changed(type,delay),
    });
    this.drawer = new GraphSide(this.side,{
      close: () => this.show('none'),
      pin: v => this.pin(v),
      open: v => void this.open(v),
      focus: v => this.locate(v.id),
      neighbors: v => {
        this.stop();
        this.autoFit = false;
        this.route = undefined;
        this.camera.fit(extent([v,...v.edges.map(e => e.source === v ? e.target : e.source)]),1.85);
        this.requestDraw();
      },
      trace: edge => {
        this.stop();
        this.autoFit = false;
        this.route = edge;
        this.camera.fit(extent([edge.source,edge.target]),1.9);
        this.requestDraw();
      },
    });
    this.unbind = bindGestures(canvas,this.camera,{
      press: () => { this.interacting++; this.stop(); },
      grab: (p,touch) => this.grab(p,touch),
      change: () => this.moved(),
      tap: (p,touch,inspect) => this.tap(p,touch,inspect),
      hover: p => this.over(p),
    });
    listen(canvas,'contextmenu',e => {
      e.preventDefault();
      if (this.dragging) return;
      const r = canvas.getBoundingClientRect();
      this.tap({x:e.clientX-r.left,y:e.clientY-r.top},false,true);
    });
    listen(el,'keydown',e => this.key(e));
    this.observer = new this.win.ResizeObserver(() => this.resize());
    this.observer.observe(this.stage);
    this.observer.observe(el);
    this.resize();
    this.start('start');
  }
  private get dark() { return this.el.ownerDocument.body.classList.contains('theme-dark'); }

  private resize() {
    if (this.disposed) return;
    const el = this.el;
    el.classList.toggle('bf-narrow',el.clientWidth<735);
    el.classList.toggle('bf-phone',el.clientWidth<580);
    el.classList.toggle('bf-short',el.clientHeight<470);
    const w = this.stage.clientWidth, h = this.stage.clientHeight;
    if (w < 2 || h < 2) return;
    this.renderer.resize(w,h);
    if (this.autoFit && this.graph) this.fitBounds();
    this.requestDraw();
  }
  private fitBounds() {
    if (this.graph) this.camera.fit(extent(this.graph.vertices),1.9);
  }
  private fit() {
    this.autoFit = true;
    this.renderer.resample();
    this.route = undefined;
    this.fitBounds();
    this.requestDraw();
  }
  private moved() {
    this.autoFit = false;
    this.preview = !this.dragging && !!this.graph && (this.graph.edges.length>1100 || this.graph.vertices.length>3500);
    if (!this.dragging) this.renderer.resample();
    this.win.clearTimeout(this.previewTimer);
    this.previewTimer = 0;
    if (this.preview) {
      this.previewTimer = this.win.setTimeout(() => {
        this.previewTimer = 0;
        this.preview = false;
        this.requestDraw();
      },125);
    }
    this.requestDraw();
  }
  private zoom(factor: number) {
    this.interacting++;
    this.stop();
    this.camera.zoom(factor);
    this.moved();
  }
  private key(e: KeyboardEvent) {
    if (e.isComposing) return;
    if (e.key === 'Escape') {
      this.show('none');
      this.canvas.focus({preventScroll:true});
      e.stopPropagation();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault(); e.stopPropagation(); this.show('search'); return;
    }
    if (e.target !== this.canvas || e.altKey || e.metaKey || e.ctrlKey) return;
    const d = e.shiftKey ? 150 : 55;
    switch (e.key) {
      case '+': case '=': this.zoom(1.4); break;
      case '-': this.zoom(1/1.4); break;
      case '0': this.fit(); break;
      case ' ': this.play(); break;
      case 'Enter': {
        const v = this.selected && this.graph?.byId.get(this.selected);
        if (v) void this.open(v);
        break;
      }
      case 'ArrowLeft': this.stop(); this.camera.x+=d; this.moved(); break;
      case 'ArrowRight': this.stop(); this.camera.x-=d; this.moved(); break;
      case 'ArrowUp': this.stop(); this.camera.y+=d; this.moved(); break;
      case 'ArrowDown': this.stop(); this.camera.y-=d; this.moved(); break;
      default: return;
    }
    e.preventDefault(); e.stopPropagation();
  }
  private grab(p: Point, touch: boolean): Drag | undefined {
    const graph = this.graph;
    if (this.renderer.groupAt(p)) return;
    const v = graph && this.renderer.hit(graph,p,touch);
    if (!v) return;
    // Protect the exact visible set before clearing hover can resample it.
    // A slow press may outlast a metadata debounce.
    this.held = v;
    this.renderer.retain(v);
    if (this.running) {
      this.serial++;
      this.pending = true;
      this.finish();
    }
    const origin = this.camera.toWorld(p);
    const offset = {x:v.x-origin.x, y:v.y-origin.y};
    return {
      move: q => {
        if (this.graph !== graph || this.disposed) return;
        if (!this.dragging) {
          this.renderer.retain(v);
          this.dragging = true;
          this.selected = v.id;
          this.route = undefined;
          this.autoFit = false;
        }
        const world = this.camera.toWorld(q);
        v.x = world.x+offset.x; v.y = world.y+offset.y;
        v.fixed = true;
        v.vx = v.vy = 0;
      },
      end: () => {
        const dragged = this.dragging;
        this.held = undefined;
        this.dragging = false;
        if (this.disposed) return;
        if (dragged) {
          this.rememberPin(v);
          if (this.panel === 'inspect') this.drawer.inspect(v,this.prefs.references);
        } else this.renderer.resample();
        this.requestDraw();
        if (this.pending) this.invalidate(false);
      },
    };
  }
  private over(p?: Point) {
    if (this.disposed) return;
    const key = p && this.renderer.groupAt(p);
    const v = p && !key && this.graph ? this.renderer.hit(this.graph,p) : undefined;
    this.canvas.classList.toggle('bf-over-node',!!(key || v));
    this.canvas.title = key ? '聚焦 '+key : v?.path || v?.title || '';
    if (v?.id === this.hover) return;
    this.hover = v?.id;
    this.requestDraw();
  }
  private tap(p: Point, touch: boolean, inspect: boolean) {
    this.stop();
    const key = this.renderer.groupAt(p);
    if (key && this.graph) {
      this.show('none');
      this.autoFit = false;
      this.camera.fit(extent(this.graph.vertices.filter(v=>v.group===key)),1.9);
      this.requestDraw();
      return;
    }
    const v = this.graph && this.renderer.hit(this.graph,p,touch);
    this.renderer.resample();
    if (!v) { this.show('none'); return; }
    this.selected = v.id;
    this.route = undefined;
    this.show('inspect');
    if (!inspect && v.kind === 'note' && this.prefs.clickOpen) void this.open(v);
  }
  private async open(v: Vertex) {
    if (v.kind !== 'note' || this.graph?.byId.get(v.id) !== v) return;
    try {
      if (await this.host.open(this.remap(v.id))) return;
    } catch { /* a file may have disappeared during navigation */ }
    this.toast('笔记已移动或暂时无法打开，请刷新图谱。');
    this.invalidate(true);
  }
  private rememberPin(v: Vertex) {
    // The displayed snapshot can predate a rename or a deletion. Commit only
    // the final position under its current ID, never the obsolete source ID.
    const id = this.remap(v.id);
    if (!v.fixed) { this.pins.delete(id); return; }
    let gone = false;
    if (this.removed.size) mapId(id,path => {
      for (const old of this.removed) if (path === old || path.startsWith(old+'/')) {
        gone = true;
        break;
      }
      return path;
    });
    if (!gone) this.pins.set(id,{x:v.x,y:v.y,fixed:true});
  }
  private pin(v: Vertex) {
    this.stop();
    v.fixed = !v.fixed;
    this.rememberPin(v);
    this.drawer.inspect(v,this.prefs.references);
    this.requestDraw();
  }
  private releaseAll() {
    this.pins.clear();
    for (const v of this.graph?.vertices ?? []) v.fixed = false;
    this.run();
  }
  private show(panel: Panel) {
    if (panel === 'search' && !this.graph && !this.error.hidden) {
      this.toast('请先调整筛选条件，恢复图谱后再查找。');
      panel = 'settings';
    }
    if (panel === 'none' && this.side.contains(this.el.ownerDocument.activeElement))
      this.canvas.focus({preventScroll:true});
    this.panel = panel;
    this.side.hidden = panel === 'none';
    this.settingsButton.setAttribute('aria-pressed',String(panel === 'settings'));
    this.hover = undefined;
    this.route = undefined;
    if (panel === 'none') {
      this.selected = undefined;
      clearContent(this.side);
      this.renderer.resample();
    }
    if (panel === 'settings') this.settings.show();
    if (panel === 'search' && this.graph) this.drawer.search(this.graph);
    if (panel === 'inspect') {
      const v = this.selected && this.graph?.byId.get(this.selected);
      if (v) this.drawer.inspect(v,this.prefs.references);
      else { this.show('none'); return; }
    }
    this.resize();
    if (panel === 'inspect' && !this.autoFit && this.selected) {
      const v = this.graph?.byId.get(this.selected);
      if (v) {
        const p = this.camera.toScreen(v);
        if (p.x<20 || p.y<20 || p.x>this.camera.w-20 || p.y>this.camera.h-65) this.camera.move(v);
      }
    }
    this.requestDraw();
  }
  locate(path: string) {
    if (!this.graph || this.running) { this.jump = path; return; }
    const v = this.graph.byId.get(path);
    if (!v) { this.toast('未找到节点，请检查筛选条件。'); return; }
    this.stop();
    this.autoFit = false;
    this.renderer.resample();
    this.selected = path;
    this.show('inspect');
    this.camera.scale = Math.max(this.camera.scale,1.28);
    this.camera.move(v);
    this.requestDraw();
  }
  private toast(text: string) {
    if (this.disposed) return;
    this.win.clearTimeout(this.tooltipTimer);
    this.message.hidden = false;
    this.message.textContent = text;
    this.tooltipTimer = this.win.setTimeout(() => this.message.hidden = true,2400);
  }
  private updateButton() {
    const active = this.frames > 0;
    const b = this.layoutButton;
    const label = active ? '暂停' : '运行';
    if (b.title === label) return;
    b.replaceChildren();
    b.title = label;
    b.setAttribute('aria-label',label);
    icon(b,active ? 'pause' : 'play');
    add(b,'span','button-label',label);
  }
  private stop() {
    this.solver?.return();
    this.solver = undefined;
    this.frames = 0;
    this.updateButton();
    this.requestDraw();
  }
  private play() { if (this.frames) this.stop(); else this.run(); }
  private run() {
    if (!this.graph || this.disposed || this.held || !this.graph.vertices.length) return;
    this.renderer.resample();
    this.solver?.return();
    this.solver = undefined;
    this.frames = this.cycles = duration(this.graph);
    this.updateButton();
    this.requestDraw();
  }
  private requestDraw() {
    if (this.disposed) return;
    this.dirty = true;
    this.queue();
  }
  private queue() {
    if (!this.raf && !this.disposed) this.raf = this.win.requestAnimationFrame(() => {
      this.raf = 0;
      if (this.disposed || !this.graph || !this.error.hidden) return;
      try {
        const graph = this.graph;
        if (this.frames && this.stage.clientWidth > 1 && this.stage.clientHeight > 1) {
          const deadline = performance.now()+6;
          let iterations = 0;
          do {
            this.solver ??= step(graph,this.prefs,0.08+0.92*this.frames/this.cycles);
            if (this.solver.next().done) {
              this.solver = undefined;
              iterations++;
              this.frames--;
              this.dirty = true;
              if (this.autoFit) this.fitBounds();
              if (!this.frames) this.updateButton();
            }
          } while (this.frames && iterations < 3 && performance.now()<deadline);
          if (this.frames) this.queue();
        }
        if (this.dirty) {
          this.dirty = false;
          const key = this.hover ?? this.selected;
          const focus = this.held ?? (key ? graph.byId.get(key) : undefined);
          const fast = this.preview && !this.frames && !this.held && this.renderer.preview(graph);
          this.preview = false;
          if (!fast) this.renderer.draw(graph,this.prefs,this.dark,focus,this.route);
          this.updateStatus(graph);
        }
      } catch (e) { this.fail(e); }
    });
  }
  private updateLegend() {
    const legend = this.legend;
    legend.replaceChildren();
    if (this.prefs.references) add(legend,'span','legend-reference','双链');
    if (this.prefs.hierarchy) add(legend,'span','legend-folder','层级');
    if (this.prefs.tags || !this.prefs.existing)
      add(legend,'span','legend-virtual',this.prefs.tags ? (this.prefs.existing ? '标签' : '标签 / 未解析') : '未解析');
  }
  private updateStatus(graph: Network) {
    const {drawn,candidates,clipped} = this.renderer.metrics;
    const percent = this.camera.scale*100;
    this.zoomText.textContent = (percent < 10 ? percent.toFixed(1) : Math.round(percent))+'%';
    const selected = this.selected && graph.byId.get(this.selected);
    const info = selected ? selected.title+(selected.fixed ? ' · 已固定' : '')+(clipped ? ' · 已略去两端均在屏外的旁支' : '') :
      this.frames ? '布局中 · 拖动或缩放可暂停' : this.renderer.groupLabels.length ? '点分组名聚焦 · 双指缩放' : '拖节点固定 · 拖空白平移 · 双指缩放';
    if (this.status.textContent !== info) this.status.textContent = info;
    const warning = candidates>drawn ? '概览抽线 · 当前绘制 '+fmt(drawn)+' / '+fmt(candidates)+' 条候选连接，点节点可查完整列表。' : '';
    if (this.warning.textContent !== warning) this.warning.textContent = warning;
    this.warning.hidden = !warning;
  }
  themeChanged() { this.requestDraw(); }
  private changed(type: Change, delay = 0) {
    if (type === 'display') {
      this.renderer.resample();
      this.updateLegend();
      this.requestDraw();
    } else if (type === 'forces') {
      this.run();
    } else {
      this.reason = type === 'color' && this.reason !== 'filter' ? 'color' : 'filter';
      this.serial++;
      this.running = false;
      this.win.clearTimeout(this.timer);
      this.el.setAttribute('aria-busy','true');
      if (delay) this.timer = this.win.setTimeout(() => this.start(this.reason),delay);
      else this.start(this.reason);
    }
  }
  invalidate(structure: boolean, old?: string, next?: string) {
    if (this.disposed) return;
    if (old && next && old !== next) this.renames.push([old,next]);
    if (old && !next) this.removed.add(old);
    if (this.held || (!structure && this.running)) { this.pending = true; return; }
    if (structure) { this.serial++; this.running = false; }
    const now = performance.now();
    if (this.dirtySince < 0) this.dirtySince = now;
    this.win.clearTimeout(this.timer);
    this.timer = this.win.setTimeout(() => this.start(this.reason),
      Math.max(0,Math.min(180,900-(now-this.dirtySince))));
  }
  private start(reason: Reason) {
    if (this.disposed) return;
    this.reason = reason;
    if (this.held) { this.pending = true; return; }
    this.win.clearTimeout(this.timer);
    this.dirtySince = -1;
    this.pending = false;
    this.running = true;
    this.stop();
    this.el.setAttribute('aria-busy','true');
    this.el.classList.add('bf-busy');
    this.error.hidden = true;
    this.status.textContent = '正在读取图谱…';
    const version = ++this.serial;
    const active = () => !this.disposed && this.serial === version;
    void this.build(reason,active).catch(e => { if (active()) this.fail(e); });
  }
  private remap(id: string) {
    return mapId(id,path => {
      for (const [old,next] of this.renames) path = renamePath(path,old,next);
      return path;
    });
  }
  private *snapshot(reason: Reason): Generator<void,Network> {
    const positions: Positions = new Map(this.pins);
    let work = 0;
    if (this.graph && reason !== 'restart') for (const v of this.graph.vertices) {
      if (++work % 512 === 0) yield;
      if (!v.fixed) positions.set(this.remap(v.id),v);
    }
    const graph = yield* buildNetwork(this.host,this.prefs,positions);
    yield* seed(graph.vertices,this.prefs.folders);
    return graph;
  }
  private async build(reason: Reason, active: () => boolean) {
    const inputVersion = this.interacting;
    const graph = await consume(this.snapshot(reason),active,this.pause);
    if (!graph || !active()) return;
    if (this.selected) this.selected = this.remap(this.selected);
    if (this.jump) this.jump = this.remap(this.jump);
    this.renames = [];
    this.removed.clear();
    const first = !this.graph;
    this.graph = graph;
    this.route = undefined;
    this.hover = undefined;
    this.canvas.title = '';
    if (this.selected && !graph.byId.has(this.selected)) {
      this.selected = undefined;
      if (this.panel === 'inspect') this.show('none');
    }
    if (this.panel === 'inspect' && this.selected)
      this.drawer.inspect(graph.byId.get(this.selected)!,this.prefs.references);
    if (this.panel === 'search') this.drawer.search(graph,true);
    const {totals} = graph;
    this.counter.textContent = fmt(graph.vertices.length)+' 节点 · '+fmt(graph.references)+' 条双链';
    this.counter.title = fmt(totals.note)+' 篇笔记 · '+fmt(totals.folder)+' 个文件夹 · '+fmt(totals.attachment)+
      ' 个附件 · '+fmt(totals.tag)+' 个标签 · '+fmt(totals.missing)+' 个未解析目标 · '+
      fmt(graph.occurrences)+' 次已解析引用 · '+fmt(graph.hierarchy)+' 条层级线';
    this.updateLegend();
    this.finish();
    this.reason = 'cache';
    if (first || reason === 'filter' || reason === 'restart') this.autoFit = true;
    this.resize();
    if (!graph.vertices.length) {
      this.message.hidden = false;
      this.win.clearTimeout(this.tooltipTimer);
      this.message.textContent = '没有符合条件的节点，请检查设置中的筛选条件。';
    } else {
      this.message.hidden = true;
      if (this.interacting === inputVersion && (first || reason === 'filter' || reason === 'restart')) this.run();
    }
    if (this.jump !== undefined) {
      const id = this.jump;
      this.jump = undefined;
      this.locate(id);
    }
    this.requestDraw();
    if (this.pending) this.invalidate(false);
  }
  private finish() {
    this.running = false;
    this.el.classList.remove('bf-busy');
    this.el.setAttribute('aria-busy','false');
  }
  private fail(e: unknown) {
    this.serial++;
    this.finish();
    this.stop();
    this.graph = this.route = undefined;
    this.renderer.clear();
    this.warning.hidden = this.message.hidden = true;
    this.counter.textContent = '图谱未完成';
    this.status.textContent = '';
    if (this.panel !== 'settings') this.show('none');
    this.error.hidden = false;
    clearContent(this.error);
    add(this.error,'strong','name','暂时无法显示图谱');
    add(this.error,'p','hint',e instanceof Error ? e.message : '请刷新后重试。');
    const buttons = add(this.error,'div','row');
    button(buttons,'重新读取','retry',() => this.start('start'),'refresh');
    button(buttons,'筛选','limit-filter',() => {this.show('settings'); this.settings.show(0);},'settings');
    button(buttons,'关闭图谱','exit',this.host.close,'close');
  }
  dispose() {
    this.disposed = true;
    this.serial++;
    this.solver?.return();
    this.win.cancelAnimationFrame(this.raf);
    this.win.clearTimeout(this.tooltipTimer);
    this.win.clearTimeout(this.timer);
    this.win.clearTimeout(this.previewTimer);
    this.observer.disconnect();
    this.unbind();
    this.renderer.clear();
    this.graph = this.route = undefined;
    this.canvas.width = this.canvas.height = 1;
    clearContent(this.el);
    release(this.el);
    this.el.remove();
  }
}
