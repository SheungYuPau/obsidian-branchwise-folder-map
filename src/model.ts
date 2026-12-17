/** Pure graph model. Paths are raw Vault paths. The synthetic root is the empty string. */
export interface Source {
  path: string;
  name: string;
  extension?: string;
  children?: readonly Source[];
}
export type Resolved = Record<string, Record<string, number>>;
export interface Item {
  path: string;
  title: string;
  folder: boolean;
  parent: Item | null;
  children: Item[];
  level: number;
  /** DFS interval [index, end) also covers all descendants. */
  index: number;
  end: number;
  notes: number;
  branch: number;
}
export interface Tree {
  root: Item;
  nodes: Item[];
  byPath: Map<string, Item>;
}
export interface Edge {
  source: Item;
  target: Item;
  count: number;
}
export interface Links {
  edges: Edge[];
  incident: Map<Item, Edge[]>;
  count: number;
  warning?: string;
}
export const NODE_LIMIT = 100_000;
export const EDGE_LIMIT = 300_000;
export const ROOT = '';
export const pretty = (p: string) => p || '库根目录';
const collator = new Intl.Collator('zh-Hans', {numeric: true});
const folder = (f: Source) => Array.isArray(f.children);
function order(a: Source, b: Source): number {
  return Number(folder(b)) - Number(folder(a)) ||
    collator.compare(a.name, b.name) || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
}
export function contains(root: Item, item: Item) {
  return root.index <= item.index && item.index < root.end;
}

export function* sorted<T>(children: T[], compare: (a: T, b: T) => number): Generator<void, T[]> {
  // Bound each synchronous sort even for a single very wide directory.
  const step = 512;
  if (children.length <= step) return children.sort(compare);
  let runs: T[][] = [];
  for (let i = 0; i < children.length; i += step) {
    runs.push(children.slice(i, i + step).sort(compare));
    yield;
  }
  while (runs.length > 1) {
    const next: T[][] = [];
    for (let i = 0; i < runs.length; i += 2) {
      if (i + 1 === runs.length) { next.push(runs[i]); break; }
      const a = runs[i], b = runs[i + 1], c: T[] = [];
      for (let x = 0, y = 0; x < a.length || y < b.length;) {
        c.push(y === b.length || (x < a.length && compare(a[x], b[y]) <= 0) ? a[x++] : b[y++]);
        if (!(c.length % step)) yield;
      }
      next.push(c);
    }
    runs = next;
  }
  return runs[0];
}

export function* buildTree(source: Source, name: string, limit = NODE_LIMIT): Generator<void, Tree> {
  if (!source.children) throw Error('无法读取库目录，请刷新。');
  const nodes: Item[] = [];
  const byPath = new Map<string, Item>();
  const stack: {source: Source; parent: Item | null}[] = [{source, parent: null}];
  let work = 0;
  while (stack.length) {
    const {source: f, parent} = stack.pop()!;
    const isFolder = folder(f);
    const path = parent ? f.path : ROOT;
    if (byPath.has(path)) throw Error('目录正在变化，发现重复路径。请刷新。');
    const item: Item = {
      path, title: parent ? (isFolder ? f.name : f.name.slice(0, -3) || f.name) : name || '我的笔记库',
      folder: isFolder, parent, children: [], level: parent ? parent.level + 1 : 0,
      index: nodes.length, end: nodes.length + 1, notes: isFolder ? 0 : 1,
      branch: !parent ? -1 : parent.parent ? parent.branch : parent.children.length,
    };
    if (parent) parent.children.push(item);
    nodes.push(item);
    byPath.set(path, item);
    if (++work % 256 === 0) yield;
    if (!isFolder) continue;
    const children: Source[] = [];
    for (const child of f.children!) {
      if (++work % 512 === 0) yield;
      if (!folder(child) && child.extension?.toLowerCase() !== 'md') continue;
      children.push(child);
      if (nodes.length + stack.length + children.length > limit)
        throw Error('节点数超过 ' + limit.toLocaleString() + '（含库根目录）。为保护内存已停止绘图，未显示截断的地图。');
    }
    const ordered = yield* sorted(children, order);
    for (let i = ordered.length - 1; i >= 0; i--) {
      stack.push({source: ordered[i], parent: item});
      if (++work % 512 === 0) yield;
    }
  }
  for (let i = nodes.length - 1; i > 0; i--) {
    const item = nodes[i], parent = item.parent!;
    parent.notes += item.notes;
    parent.end = Math.max(parent.end, item.end);
    if (i % 512 === 0) yield;
  }
  return {root: nodes[0], nodes, byPath};
}

export function emptyLinks(warning?: string): Links {
  return {edges: [], incident: new Map(), count: 0, warning};
}

export function* buildLinks(tree: Tree, resolved: Resolved, limit = EDGE_LIMIT): Generator<void, Links> {
  const links = emptyLinks();
  const index = (node: Item, edge: Edge) => {
    let list = links.incident.get(node);
    if (!list) links.incident.set(node, list = []);
    list.push(edge);
  };
  let work = 0;
  for (const source of tree.nodes) {
    if (++work % 512 === 0) yield;
    if (source.folder) continue;
    const row = resolved[source.path];
    if (!row) continue;
    const outgoing: Edge[] = [];
    for (const path in row) {
      if (++work % 256 === 0) yield;
      if (!Object.prototype.hasOwnProperty.call(row, path)) continue;
      const target = tree.byPath.get(path);
      const count = row[path];
      if (!target || target.folder || !Number.isSafeInteger(count) || count <= 0) continue;
      if (links.edges.length + outgoing.length >= limit) {
        return emptyLinks('有向边超过 ' + limit.toLocaleString() + ' 条，已保留完整目录并暂停双链显示。');
      }
      outgoing.push({source, target, count});
    }
    // Obsidian may reinsert cache keys in a different order after syncing.
    // Keep display order and the initial 60 arrows stable across snapshots.
    const ordered = outgoing.length < 2 ? outgoing : yield* sorted(outgoing, (a,b) => a.target.index - b.target.index);
    for (const edge of ordered) {
      if (++work % 512 === 0) yield;
      links.edges.push(edge);
      links.count += edge.count;
      index(source, edge);
      if (source !== edge.target) index(edge.target, edge);
    }
  }
  return links;
}

export const kinds = ['cross', 'out', 'in', 'inside', 'self'] as const;
export type Kind = typeof kinds[number];
export const labels = {cross: '跨分支', out: '出链', in: '入链', inside: '同分支', self: '自引'};
export interface Group {
  kind: Kind;
  from: Item;
  to: Item;
  edges: Edge[];
  count: number;
}
export interface Summary {
  scope: Item;
  groups: Group[];
  total: number;
  count: number;
  stats: Record<Kind, {edges: number; count: number}>;
}
function childUnder(scope: Item, node: Item) {
  let lo = 0, hi = scope.children.length;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >>> 1;
    if (scope.children[mid].index <= node.index) lo = mid;
    else hi = mid;
  }
  return scope.children[lo];
}

/**
 * Inside a folder, group by its direct children. Outside, use the endpoint's
 * real containing folder (or a root note). Never add edges to the source graph.
 */
export function* summarize(scope: Item, links: Links): Generator<void, Summary> {
  const groups: Group[] = [];
  const byPair = new Map<string, Group>();
  const stat = () => ({edges: 0, count: 0});
  const stats = {cross: stat(), out: stat(), in: stat(), inside: stat(), self: stat()};
  const list = scope.folder ? links.edges : links.incident.get(scope) ?? [];
  const bucket = (item: Item, inside: boolean) => {
    if (!scope.folder) return item;
    if (inside) return childUnder(scope, item);
    return item.parent?.parent ? item.parent : item;
  };
  let total = 0, count = 0, work = 0;
  const byKind: Record<Kind, Group[]> = {cross: [], out: [], in: [], inside: [], self: []};
  for (const edge of list) {
    if (++work % 256 === 0) yield;
    const s = contains(scope, edge.source), t = contains(scope, edge.target);
    if (!s && !t) continue;
    const from = bucket(edge.source, s), to = bucket(edge.target, t);
    const kind: Kind = edge.source === edge.target ? 'self' : !s ? 'in' : !t ? 'out' :
      from === to ? 'inside' : 'cross';
    const key = kind + ':' + from.index + ':' + to.index;
    let group = byPair.get(key);
    if (!group) {
      group = {kind, from, to, edges: [], count: 0};
      byPair.set(key, group);
      byKind[kind].push(group);
    }
    group.edges.push(edge);
    group.count += edge.count;
    stats[kind].edges++;
    stats[kind].count += edge.count;
    total++;
    count += edge.count;
  }
  for (const kind of kinds) for (const group of byKind[kind]) {
    groups.push(group);
    if (++work % 1024 === 0) yield;
  }
  return {scope, groups, total, count, stats};
}

export function renamePath(path: string, old: string, next: string): string {
  return old && (path === old || path.startsWith(old + '/')) ? next + path.slice(old.length) : path;
}

export function ancestors(item: Item, into: Set<string>) {
  for (let p = item.parent; p; p = p.parent) into.add(p.path);
}

export function* matchPaths(tree: Tree, input: string): Generator<void, Item[]> {
  const term = input.trim().toLowerCase().replace(/\\/g, '/');
  if (!term) return [];
  const exact: Item[] = [], titles: Item[] = [], paths: Item[] = [];
  for (const item of tree.nodes) {
    const title = item.title.toLowerCase(), path = item.path.toLowerCase();
    if (title === term || path === term) exact.push(item);
    else if (title.includes(term)) titles.push(item);
    else if (path.includes(term)) paths.push(item);
    if (!(item.index % 512)) yield;
  }
  return exact.concat(titles, paths);
}

/** Cooperative runner. A superseded operation cannot publish a partial result. */
export async function consume<T>(generator: Generator<void, T>, active: () => boolean,
                                  pause: () => Promise<void>, budget = 7): Promise<T | undefined> {
  let start = performance.now();
  while (active()) {
    const step = generator.next();
    if (step.done) return step.value;
    if (performance.now() - start >= budget) {
      await pause();
      start = performance.now();
    }
  }
  generator.return(undefined as T);
  return undefined;
}
