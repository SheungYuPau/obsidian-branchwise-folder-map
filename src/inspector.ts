import {add, button, clearContent, icon, kindText, pages} from './dom.ts';
import {consume, kinds, labels, pretty, summarize, type Edge, type Group, type Item, type Kind, type Links, type Summary} from './model.ts';
import {blankOverlay, filtered, project, type Overlay} from './relations.ts';
import type {Layout} from './layout.ts';

interface Actions {
  pause(): Promise<void>;
  draw(view: Overlay): void;
  close(): void;
  focus(item: Item): void;
  select(item: Item): void;
  toggle(item: Item): void;
  fitBranch(item: Item): void;
  trace(edge: Edge): void;
  neighbors(item: Item): void;
  open(item: Item): void;
  fail(e: unknown): void;
}
const PER_PAGE = 12;
const tag = (node: Item) => node.parent ? node.path : '库根目录';

export class Inspector {
  private host: HTMLElement;
  private actions: Actions;
  private serial = 0;
  private scope?: Item;
  private links?: Links;
  private layout?: Layout;
  private summary?: Summary;
  private groups: Group[] = [];
  private filter?: Kind;
  private detail?: Group;
  private pair?: Edge;
  private groupPage = 0;
  private edgePage = 0;
  private projection = blankOverlay();

  constructor(host: HTMLElement, actions: Actions) {
    this.host = host;
    this.actions = actions;
    this.host.setAttribute('aria-label', '引用详情');
  }
  hide() {
    this.serial++;
    this.host.hidden = true;
    clearContent(this.host);
    this.scope = this.summary = this.layout = this.links = undefined;
    this.groups = [];
    this.reset();
    this.projection = blankOverlay();
    this.actions.draw(this.projection);
  }
  private reset() {
    this.detail = this.pair = this.filter = undefined;
    this.groupPage = this.edgePage = 0;
  }
  show(item: Item, links: Links, layout: Layout, reset = false) {
    this.host.hidden = false;
    if (item !== this.scope || links !== this.links || reset) {
      this.reset();
      this.summary = undefined;
      this.scope = item;
      this.links = links;
      this.actions.draw(blankOverlay());
      clearContent(this.host);
      const head = add(this.host, 'div', 'panel-header');
      add(head, 'strong', 'name', '正在汇总引用…');
      button(head, '关闭详情', 'close-panel', this.actions.close, 'close', true);
    }
    this.layout = layout;
    this.update();
  }

  private update() { void this.refresh().catch(this.actions.fail); }
  private async refresh() {
    const serial = ++this.serial;
    const active = () => serial === this.serial;
    const {scope, layout, links, actions} = this;
    if (!scope || !layout || !links) return;
    const summary = this.summary ?? await consume(summarize(scope, links), active, actions.pause);
    if (!summary || !active()) return;
    this.summary = summary;
    const groups = await consume(filtered(summary, this.filter), active, actions.pause);
    if (!groups || !active()) return;
    const view = await consume(project(layout, scope, groups, this.detail, this.pair), active, actions.pause);
    if (!view || !active()) return;
    this.groups = groups;
    this.projection = view;
    this.render();
    actions.draw(view);
  }
  private render() {
    const {scope: item, host, summary, layout, actions, projection: overlay, detail, links} = this;
    if (!item || !summary || !layout || !links) return;
    clearContent(host);
    const head = add(host, 'div', 'panel-header');
    icon(head, item.folder ? 'folder' : 'note');
    add(head, 'strong', 'name', item.title);
    button(head, '关闭详情', 'close-panel', actions.close, 'close', true);
    const body = add(host, 'div', 'panel-body');
    add(body, 'div', 'path', pretty(item.path));
    const buttons = add(body, 'div', 'row');
    if (!item.folder) {
      button(buttons, '打开笔记', 'open-note', () => actions.open(item), 'open').classList.add('bf-primary');
    } else if (item.parent && item.children.length) {
      const open = layout.byPath.has(item.children[0].path);
      button(buttons, open ? '收起目录' : '展开目录', 'toggle-folder', () => actions.toggle(item), open ? 'collapse' : 'expand');
    }
    button(buttons, '定位', 'locate', () => actions.focus(item), 'locate');
    if (item.folder && item.children.length)
      button(buttons, '看全分支', 'fit-branch', () => actions.fitBranch(item), 'fit');
    if (!item.folder && summary.total)
      button(buttons, '展开关联', 'neighbors', () => {
        this.reset();
        actions.neighbors(item);
      }, 'link');

    if (item.parent) {
      const parent = item.parent;
      const up = button(body, '上一级 · ' + parent.title, 'parent', () => actions.select(parent), 'back');
      up.classList.add('bf-flat');
    }
    if (item.folder) add(body, 'div', 'meta', item.notes.toLocaleString() + ' 篇笔记 · ' + item.children.length + ' 个直接子项');
    if (links.warning) { add(body, 'p', 'notice', links.warning); return; }
    add(body, 'div', 'summary', kindText(summary.total, summary.count));
    if (!summary.total) {
      add(body, 'p', 'hint', '当前缓存没有与此项相关的已解析笔记引用。');
      return;
    }

    if (detail && item.folder) {
      const back = button(body, '返回分支汇总', 'back-groups', () => {
        this.detail = this.pair = undefined;
        this.update();
      }, 'back');
      back.classList.add('bf-flat');
      add(body, 'div', 'detail-name', tag(detail.from) + ' → ' + tag(detail.to));
      add(body, 'div', 'meta', labels[detail.kind] + ' · ' + kindText(detail.edges.length, detail.count));
    } else {
      const filters = add(body, 'div', 'filters');
      const choose = (kind?: Kind) => {
        this.reset();
        this.filter = kind;
        this.update();
      };
      const chip = (title: string, k?: Kind) => {
        const b = button(filters, title, 'filter-' + (k ?? 'all'), () => choose(k));
        b.setAttribute('aria-pressed', String(k === this.filter));
      };
      chip('全部');
      for (const kind of kinds) {
        const s = summary.stats[kind];
        if (s.edges > 0) chip(labels[kind] + ' ' + s.edges, kind);
      }
    }
    if (this.pair) {
      button(body, '取消单条高亮', 'clear-pair', () => {
        this.pair = undefined;
        if (!item.folder) this.detail = undefined;
        this.update();
      }, 'close').classList.add('bf-flat');
    }
    const notes: string[] = [];
    if (!detail && item.folder) notes.push('按直接子项汇总，点一组看原笔记');
    else notes.push('箭头从引用者指向被引用者');
    if (overlay.hidden) notes.push(overlay.hidden + ' 项端点已折叠，可逐条查看');
    if (overlay.internal) notes.push(overlay.internal + ' 组在同一分支内');
    if (overlay.extra) notes.push('图上仅画前 ' + overlay.arrows.length + ' 条，另有 ' + overlay.extra + ' 条可在列表追踪');
    add(body, 'p', 'hint', notes.join('。') + '。');
    if (detail && item.folder) {
      for (const e of detail.edges.slice(this.edgePage * PER_PAGE, (this.edgePage + 1) * PER_PAGE)) this.edgeRow(body, detail, e);
      pages(body, PER_PAGE, detail.edges.length, this.edgePage, page => { this.edgePage = page; this.render(); });
    } else {
      for (const g of this.groups.slice(this.groupPage * PER_PAGE, (this.groupPage + 1) * PER_PAGE)) {
        if (item.folder) this.groupRow(body, g);
        else this.edgeRow(body, g, g.edges[0]);
      }
      pages(body, PER_PAGE, this.groups.length, this.groupPage, page => { this.groupPage = page; this.render(); });
    }
  }
  private groupRow(body: HTMLElement, group: Group) {
    const {kind, from, to, edges, count} = group;
    const name = tag(from) + ' → ' + tag(to);
    const row = button(body, name, 'group', () => {
      this.detail = group;
      this.pair = undefined;
      this.edgePage = 0;
      this.update();
    }, undefined, true);
    row.classList.add('bf-group');
    const data = add(row, 'span', 'group-info');
    add(data, 'span', 'kind bf-' + kind, labels[kind]);
    add(data, 'span', 'meta', edges.length + ' 条 · ' + count + ' 次');
    icon(data, 'right');
    add(row, 'span', 'route', name);
  }
  private edgeRow(body: HTMLElement, group: Group, edge: Edge) {
    const card = add(body, 'div', 'edge');
    if (this.pair === edge) card.classList.add('bf-active');
    const info = add(card, 'div', 'group-info');
    add(info, 'span', 'kind bf-' + group.kind, labels[group.kind]);
    add(info, 'span', 'meta', edge.count + ' 次引用');
    const show = button(info, '查看连线', 'trace', () => {
      this.detail = group;
      this.pair = edge;
      this.actions.trace(edge);
    }, 'link');
    show.classList.add('bf-flat');
    const endpoint = (item: Item, prefix: string) => {
      const row = add(card, 'div', 'endpoint');
      const locate = button(row, prefix + ' ' + item.path, 'show-end', () => this.actions.select(item));
      locate.classList.add('bf-end-path');
      button(row, '打开 ' + item.path, 'open-end', () => this.actions.open(item), 'open', true);
    };
    endpoint(edge.source, '源');
    endpoint(edge.target, '目标');
  }
}
