import type {Edge, Group, Kind, Item, Summary} from './model.ts';
import type {Box, Layout} from './layout.ts';

export interface Arrow {
  from: Box;
  to: Box;
  kind: Kind;
  count: number;
  aggregate: boolean;
}
export interface Overlay {
  arrows: Arrow[];
  peers: Set<Item>;
  hidden: number;
  internal: number;
  extra: number;
}
export const ARROW_LIMIT = 60;
export const blankOverlay = (): Overlay => ({arrows: [], peers: new Set(), hidden: 0, internal: 0, extra: 0});

/** No guessed endpoints. A folded note may be revealed using the detail list.
 * Aggregates and exact arrows are distinct display modes. */
export function* project(layout: Layout, scope: Item, groups: Group[], detail?: Group,
                         pair?: Edge): Generator<void, Overlay> {
  const view = blankOverlay();
  const add = (source: Item, target: Item, kind: Kind, count: number, aggregate: boolean) => {
    if (aggregate && source === target) { view.internal++; return; }
    const from = layout.byPath.get(source.path), to = layout.byPath.get(target.path);
    if (!from || !to) { view.hidden++; return; }
    if (view.arrows.length >= ARROW_LIMIT) { view.extra++; return; }
    view.arrows.push({from, to, kind, count, aggregate});
    view.peers.add(source);
    view.peers.add(target);
  };
  let work = 0;
  if (pair) add(pair.source, pair.target, detail?.kind ?? 'cross', pair.count, false);
  else if (detail) {
    for (const edge of detail.edges) {
      add(edge.source, edge.target, detail.kind, edge.count, false);
      if (++work % 512 === 0) yield;
    }
  } else {
    for (const g of groups) {
      add(g.from, g.to, g.kind, g.count, scope.folder);
      if (++work % 512 === 0) yield;
    }
  }
  return view;
}

export function* filtered(summary: Summary, kind?: Kind): Generator<void, Group[]> {
  if (!kind) return summary.groups;
  const result: Group[] = [];
  let i = 0;
  for (const group of summary.groups) {
    if (group.kind === kind) result.push(group);
    if (++i % 512 === 0) yield;
  }
  return result;
}
