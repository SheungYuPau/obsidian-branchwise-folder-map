import {add, button, icon, pages} from './dom.ts';
import {consume, matchPaths, pretty, type Tree, type Item} from './model.ts';

const PAGE = 16;
export class Finder {
  host: HTMLElement;
  input: HTMLInputElement;
  private hits: HTMLElement;
  private tree?: Tree;
  private serial = 0;
  private matches: Item[] = [];
  private page = 0;
  private pause: () => Promise<void>;
  private choose: (item: Item) => void;
  constructor(parent: HTMLElement, pause: () => Promise<void>, choose: (item: Item) => void) {
    this.pause = pause;
    this.choose = choose;
    const host = this.host = add(parent, 'section', 'finder');
    host.hidden = true;
    const line = add(host, 'div', 'search-line');
    icon(line, 'search');
    const input = this.input = add(line, 'input', 'search');
    input.type = 'search';
    input.placeholder = '输入笔记名或文件夹路径';
    input.setAttribute('aria-label', '查找笔记或文件夹');
    input.spellcheck = false;
    input.autocomplete = 'off';
    button(line, '关闭查找', 'close-search', () => this.hide(), 'close', true);
    this.hits = add(host, 'div', 'results');
    input.addEventListener('input', () => void this.search());
    host.addEventListener('keydown', e => {
      if (e.isComposing) return;
      if (e.key === 'Escape') { this.hide(); e.stopPropagation(); return; }
      if (e.key === 'Enter' && e.target === input && this.matches.length) {
        e.preventDefault(); this.pick(this.matches[this.page * PAGE]); return;
      }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const options = Array.from(this.hits.querySelectorAll<HTMLButtonElement>('[data-command=result]'));
      const i = options.findIndex(b => b === e.target) + (e.key === 'ArrowDown' ? 1 : -1);
      (options[i] ?? input).focus();
    });
  }
  setTree(tree?: Tree) {
    if (tree === this.tree) return;
    this.tree = tree;
    if (!this.host.hidden) void this.search();
  }
  hide() {
    this.serial++;
    this.host.hidden = true;
    this.hits.replaceChildren();
    this.matches = [];
  }
  open() {
    this.host.hidden = false;
    this.input.focus();
    this.input.select();
    void this.search();
  }
  private pick(item: Item) { this.hide(); this.choose(item); }
  private async search() {
    const serial = ++this.serial;
    this.page = 0;
    this.matches = [];
    this.hits.replaceChildren();
    if (!this.tree) return;
    if (!this.input.value.trim()) {
      add(this.hits, 'div', 'search-caption', '同名笔记会分别列出完整路径。');
      return;
    }
    const results = await consume(matchPaths(this.tree, this.input.value), () => serial === this.serial, this.pause);
    if (!results || serial !== this.serial) return;
    this.matches = results;
    this.render();
  }
  private render() {
    const {hits, page, matches} = this;
    hits.replaceChildren();
    add(hits, 'div', 'search-caption', matches.length ? matches.length + ' 个匹配项' : '未找到，试试更短的名称。');
    for (const item of matches.slice(page * PAGE, page * PAGE + PAGE)) {
      const row = button(hits, pretty(item.path), 'result', () => this.pick(item), item.folder ? 'folder' : 'note', true);
      row.classList.add('bf-result');
      const name = add(row, 'span', 'result-text');
      add(name, 'strong', 'name', item.title);
      add(name, 'span', 'path', pretty(item.path));
    }
    pages(hits, PAGE, matches.length, page, value => { this.page = value; this.render(); });
    hits.scrollTop = 0;
  }
}
