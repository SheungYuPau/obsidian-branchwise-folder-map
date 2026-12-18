import {EDGE_LIMIT, NODE_LIMIT, sorted, type Resolved, type Source} from './model.ts';
import type {Point} from './layout.ts';
export type Kind = 'folder' | 'note' | 'attachment' | 'tag' | 'missing';
export const kindName = {folder:'文件夹', note: '笔记', attachment: '附件', tag: '标签', missing: '未解析'};
export interface Rule {query: string; color: string}
export interface Filters {
  query: string;
  hierarchy: boolean;
  tags: boolean;
  attachments: boolean;
  existing: boolean;
  orphans: boolean;
}
export interface Forces {
  center: number;
  repel: number;
  pull: number;
  distance: number;
  folders: boolean;
  depth: number;
}
export interface Display {
  references: boolean;
  arrows: boolean;
  labels: boolean;
  opacity: number;
  threshold: number;
  font: number;
  size: number;
  width: number;
  clickOpen: boolean;
}
export interface Preferences extends Filters, Forces, Display {rules: Rule[]; paused?: boolean}
export const defaults = (clickOpen = false): Preferences => ({
  query: '', hierarchy: false, tags: false, attachments: false, existing: true, orphans: true,
  folders: true, depth: 1, center: 28, repel: 55, pull: 48, distance: 104,
  references: true, arrows: false, labels: true, opacity: 96, threshold: 40, font: 14,
  size: 100, width: 1, clickOpen, rules: [],
});
export interface Vertex extends Point {
  id: string;
  path: string;
  title: string;
  kind: Kind;
  group: string;
  color?: string;
  edges: Arc[];
  incoming: number;
  fixed: boolean;
  vx: number;
  vy: number;
  index: number;
}
export interface Arc {
  source: Vertex;
  target: Vertex;
  kind: 'reference' | 'missing' | 'tag' | 'folder';
  count: number;
  paired: boolean;
}
export interface Network {
  vertices: Vertex[];
  byId: Map<string, Vertex>;
  edges: Arc[];
  hubs: Vertex[];
  totals: Record<Kind, number>;
  references: number;
  occurrences: number;
  missing: number;
  memberships: number;
  hierarchy: number;
}
export interface Input {
  source(): Source;
  name?(): string;
  links(): Resolved;
  missing(): Resolved;
  tags(item: Source): readonly string[];
}
export interface Position extends Point {fixed: boolean}
export type Positions = Map<string, Position>;
export const virtualId = (kind: 'tag' | 'missing' | 'folder', key: string) =>
  '\0' + kind + ':' + (kind === 'tag' ? key.toLowerCase() : key);
export function folderKey(path: string, depth: number) {
  const index = path.lastIndexOf('/');
  if (index === -1) return '';
  return path.slice(0, index).split('/', depth).join('/');
}
/** A documented AND-only matcher. Never read file bodies or execute user regexes. */
export function compile(query: string) {
  const terms = (query.toLowerCase().match(/(?:[^\s"]|"[^"]*")+/g) ?? []).map(token => {
    const exclude = token.startsWith('-') && token.length > 1;
    const value = token.slice(exclude ? 1 : 0).replace(/"/g, '');
    const prefix = /^(file|path|tag):/.exec(value);
    const type = prefix?.[1] ?? (value.startsWith('#') ? 'tag' : 'path');
    const target = value.slice(prefix?.[0].length ?? 0);
    return {type, exclude, target: type === 'tag' ? target.replace(/^#/, '') : target.replace(/\\/g, '/')};
  }).filter(t => t.target.length > 0);
  return {
    needsTags: terms.some(t => t.type === 'tag'),
    test(path: string, file: string, tags: readonly string[]) {
      return terms.every(({type, target, exclude}) => {
        const match = type === 'tag'
          ? tags.some(tag => {
              const key = tag.replace(/^#/, '').toLowerCase();
              return key === target || key.startsWith(target + '/');
            })
          : (type === 'file' ? file : path).toLowerCase().includes(target);
        return match !== exclude;
      });
    },
  };
}
function* files(root: Source, folders?: Source[]): Generator<void, Source[]> {
  if (!root.children) throw Error('无法读取库目录，请刷新。');
  const stack: {items: readonly Source[]; index: number}[] = [{items: root.children, index: 0}];
  const all: Source[] = [];
  let work = 0;
  while (stack.length) {
    const head = stack[stack.length - 1];
    if (head.index >= head.items.length) { stack.pop(); continue; }
    const file = head.items[head.index++];
    if (file.children) {
      folders?.push(file);
      stack.push({items: file.children, index: 0});
    }
    else all.push(file);
    if (++work % 512 === 0) yield;
  }
  return yield* sorted(all, (a,b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
}
/** Only existing files can be sources. Virtual objects never enter the Vault path namespace.
 * Edge counts include only the endpoints in this filtered snapshot. */
export function* buildNetwork(input: Input, options: Preferences, positions: Positions,
                              nodeLimit = NODE_LIMIT, edgeLimit = EDGE_LIMIT): Generator<void, Network> {
  const byId = new Map<string, Vertex>();
  const edges: Arc[] = [];
  const totals = {folder:0, note: 0, attachment: 0, missing: 0, tag: 0};
  let references = 0, occurrences = 0, missing = 0, memberships = 0, hierarchy = 0;
  const query = compile(options.query);
  const rules = options.rules.filter(rule => rule.query.trim() && /^#[0-9a-f]{6}$/i.test(rule.color))
    .map(rule => ({...compile(rule.query), color: rule.color}));
  const needTags = options.tags || query.needsTags || rules.some(rule => rule.needsTags);
  const create = (id: string, kind: Kind, path: string, title: string, color?: string) => {
    if (byId.size >= nodeLimit) throw Error('候选节点超过 ' + nodeLimit.toLocaleString() +
      '，已停止构图。请用路径筛选或关闭附件、标签后重试。');
    const previous = positions.get(id);
    const v: Vertex = {
      id, path, title, kind, edges: [], color, incoming: 0,
      group: kind === 'note' || kind === 'attachment' ? folderKey(path, options.depth) : '',
      x: previous?.x ?? NaN, y: previous?.y ?? NaN, fixed: previous?.fixed ?? false,
      vx: 0, vy: 0, index: byId.size,
    };
    byId.set(id,v);
    return v;
  };
  const directions = new Map<number, Arc>();
  const connect = (source: Vertex, target: Vertex, kind: Arc['kind'], count: number) => {
    if (edges.length >= edgeLimit) throw Error('连接超过 ' + edgeLimit.toLocaleString() +
      '，已停止构图。请缩小筛选范围，或切换到目录树。');
    const edge: Arc = {source,target,kind,count,paired:false};
    if (kind === 'reference') {
      references++;
      occurrences += count;
      target.incoming++;
      if (source !== target) {
        const stride = nodeLimit + 1;
        const reverse = directions.get(target.index * stride + source.index);
        if (reverse) reverse.paired = edge.paired = true;
        directions.set(source.index * stride + target.index, edge);
      }
    } else if (kind === 'tag') memberships++;
    else if (kind === 'folder') hierarchy++;
    else missing++;
    edges.push(edge);
    source.edges.push(edge);
    if (source !== target) target.edges.push(edge);
  };
  let work = 0;
  const real: Vertex[] = [];
  const dirs: Source[] = [];
  for (const file of yield* files(input.source(),options.hierarchy ? dirs : undefined)) {
    if (++work % 256 === 0) yield;
    const md = file.extension?.toLowerCase() === 'md';
    if (!md && !options.attachments) continue;
    const tags = md && needTags ? input.tags(file) : [];
    if (!query.test(file.path, file.name, tags)) continue;
    if (byId.has(file.path)) throw Error('目录正在变化，发现重复路径。请刷新。');
    const color = rules.find(rule => rule.test(file.path, file.name, tags))?.color;
    const v = create(file.path, md ? 'note' : 'attachment', file.path,
      md ? file.name.slice(0,-3) || file.name : file.name, color);
    real.push(v);
    if (!options.tags) continue;
    const seen = new Set<string>();
    for (const tag of tags) {
      if (++work % 256 === 0) yield;
      if (!tag || tag === '#') continue;
      const name = tag.startsWith('#') ? tag : '#' + tag;
      const id = virtualId('tag',name);
      if (seen.has(id)) continue;
      seen.add(id);
      connect(v, byId.get(id) ?? create(id,'tag',name,name), 'tag',1);
    }
  }
  const resolved = input.links();
  const unresolved = options.existing ? undefined : input.missing();
  for (const source of real) {
    if (++work % 512 === 0) yield;
    if (source.kind !== 'note') continue;
    for (const pending of [false,true]) {
      const table = pending ? unresolved : resolved;
      if (!table || !Object.prototype.hasOwnProperty.call(table,source.path)) continue;
      const row = table[source.path];
      for (const path in row) {
        if (++work % 256 === 0) yield;
        if (!path || !Object.prototype.hasOwnProperty.call(row,path)) continue;
        const count = row[path];
        if (!Number.isSafeInteger(count) || count <= 0) continue;
        if (pending) {
          const id = virtualId('missing',path);
          connect(source,byId.get(id) ?? create(id,'missing',path,path),'missing',count);
        } else {
          const target = byId.get(path);
          if (target && (target.kind === 'note' || target.kind === 'attachment'))
            connect(source,target,'reference',count);
        }
      }
    }
  }
  // A folder must never make an otherwise isolated file pass the orphan filter.
  if (!options.orphans) for (const v of byId.values()) {
    if (++work % 512 === 0) yield;
    if (!v.edges.length) byId.delete(v.id);
  }
  if (options.hierarchy) {
    const parent = (path: string) => path.slice(0,Math.max(0,path.lastIndexOf('/')));
    const includeEmpty = !options.query.trim() && options.orphans;
    const needed = new Set<string>();
    if (!includeEmpty) for (const v of real) {
      if (++work % 256 === 0) yield;
      if (!byId.has(v.id)) continue;
      for (let p = parent(v.path); !needed.has(p); p = parent(p)) {
        needed.add(p);
        if (!p) break;
      }
    }
    if (includeEmpty || needed.size) {
      create(virtualId('folder',''),'folder','',input.name?.() || '库根目录');
      const ordered = yield* sorted(dirs,(a,b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
      for (const dir of ordered) {
        if (++work % 512 === 0) yield;
        if (!includeEmpty && !needed.has(dir.path)) continue;
        const id = virtualId('folder',dir.path);
        if (byId.has(id)) throw Error('文件夹正在变化，发现重复路径。请刷新。');
        create(id,'folder',dir.path,dir.name);
      }
      for (const v of byId.values()) {
        if (++work % 512 === 0) yield;
        if (v.kind === 'tag' || v.kind === 'missing' || !v.path) continue;
        const container = byId.get(virtualId('folder',parent(v.path)));
        if (!container) throw Error('目录正在变化，未找到父文件夹。请刷新。');
        connect(container,v,'folder',1);
      }
    }
  }
  const vertices: Vertex[] = [];
  for (const v of byId.values()) {
    if (++work % 512 === 0) yield;
    v.index = vertices.length;
    vertices.push(v);
    totals[v.kind]++;
  }
  const hubs = yield* sorted(vertices.slice(), (a,b) => b.edges.length - a.edges.length || a.index - b.index);
  return {vertices, byId, edges, hubs, totals, references, occurrences, missing, memberships, hierarchy};
}
export function mapId(id: string, remap: (path: string) => string) {
  const prefix = virtualId('folder','');
  if (id.startsWith(prefix)) return prefix + remap(id.slice(prefix.length));
  return id.startsWith('\0') ? id : remap(id);
}
