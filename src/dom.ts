const icons = {
  plus: 'M5 12H19 M12 5V19',
  minus: 'M5 12H19',
  expand: 'M3 9V4H8 M16 4H21V9 M21 15V20H16 M8 20H3V15 M3 4L9 10 M21 4L15 10 M21 20L15 14 M3 20L9 14',
  collapse: 'M9 4V10H3 M21 10H15V4 M15 20V14H21 M3 14H9V20 M3 4L9 10 M21 4L15 10 M21 20L15 14 M3 20L9 14',
  fit: 'M3 9V4H8 M16 4H21V9 M21 15V20H16 M8 20H3V15 M8 9H16V15H8Z',
  link: 'M10 7L13 4A5 5 0 0 1 20 11L17 14 M14 17L11 20A5 5 0 0 1 4 13L7 10 M8 16L16 8',
  search: 'M17 10A7 7 0 1 1 3 10A7 7 0 1 1 17 10 M15 15L21 21',
  close: 'M6 6L18 18 M18 6L6 18',
  refresh: 'M20 10A8 8 0 1 0 19 16 M20 4V10H14',
  open: 'M14 4H20V10 M20 4L10 14 M10 5H4V20H19V14',
  locate: 'M19 12A7 7 0 1 1 5 12A7 7 0 1 1 19 12 M12 2V7 M12 17V22 M2 12H7 M17 12H22 M12 12H12.1',
  back: 'M20 12H4 M11 5L4 12L11 19',
  arrow: 'M4 12H20 M13 5L20 12L13 19',
  left: 'M15 5L8 12L15 19',
  right: 'M9 5L16 12L9 19',
  folder: 'M3 18V5H10L12 8H21V19H3Z',
  note: 'M5 3H14L19 8V21H5Z M14 3V8H19 M9 12H15 M9 16H13',
  map: 'M3 6L9 3L15 6L21 3V18L15 21L9 18L3 21Z M9 3V18 M15 6V21',
};
export type Icon = keyof typeof icons;

export function add<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, cls = '', text?: string) {
  const node = parent.ownerDocument.createElement(tag);
  if (cls) node.className = 'bf-' + cls;
  if (text !== undefined) node.textContent = text;
  parent.append(node);
  return node;
}

export function icon(parent: HTMLElement, name: Icon) {
  const doc = parent.ownerDocument, ns = 'http://www.w3.org/2000/svg';
  const svg = doc.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  const path = doc.createElementNS(ns, 'path');
  path.setAttribute('d', icons[name]);
  svg.append(path);
  parent.append(svg);
}

export function button(parent: HTMLElement, label: string, command: string, action: () => void,
                       glyph?: Icon, compact = false) {
  const b = add(parent, 'button', 'button');
  b.type = 'button';
  b.title = label;
  b.setAttribute('aria-label', label);
  b.dataset.command = command;
  if (glyph) icon(b, glyph);
  if (!compact) add(b, 'span', 'button-label', label);
  b.addEventListener('click', action);
  return b;
}

export function pages(parent: HTMLElement, size: number, count: number, current: number, change: (i: number) => void) {
  if (count <= size) return;
  const bar = add(parent, 'div', 'pages');
  const last = Math.ceil(count / size) - 1;
  button(bar, '上一页', 'prev', () => change(current - 1), 'left', true).disabled = current === 0;
  add(bar, 'span', 'meta', (current + 1) + ' / ' + (last + 1));
  button(bar, '下一页', 'next', () => change(current + 1), 'right', true).disabled = current >= last;
}

export function kindText(n: number, count: number) {
  return n.toLocaleString() + ' 条有向边 · ' + count.toLocaleString() + ' 次引用';
}
