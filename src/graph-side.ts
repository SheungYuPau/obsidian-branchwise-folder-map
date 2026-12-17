import {add,button,clearContent,listen,icon,pages} from './dom.ts';
import {kindName,type Arc,type Network,type Vertex} from './network.ts';

interface Actions {
  close(): void;
  focus(v: Vertex): void;
  pin(v: Vertex): void;
  neighbors(v: Vertex): void;
  open(v: Vertex): void;
  trace(e: Arc): void;
}
const size = 35;
const describe = (e: Arc, v: Vertex) => e.kind === 'folder' ? (v === e.target ? '上级' : '下级') :
  e.kind === 'tag' ? '标签归属' : e.kind === 'missing' ? '未解析' : e.source === e.target ? '自引' :
  v === e.source ? '出链' : '入链';

export class GraphSide {
  private side: HTMLElement;
  private actions: Actions;
  private query = '';
  private searchPage = 0;
  private edgePage = 0;
  private inspected?: string;
  constructor(side: HTMLElement, actions: Actions) {
    this.side = side;
    this.actions = actions;
  }
  private head(title: string, search: boolean) {
    const side = this.side;
    clearContent(side);
    const head = add(side,'div','panel-header');
    icon(head,search ? 'search' : 'network');
    add(head,'strong','name',title);
    button(head,'关闭面板','close-side',this.actions.close,'close',true);
    return add(side,'div','panel-body');
  }
  inspect(v: Vertex, showReferences: boolean) {
    const {actions} = this;
    const body = this.head(v.title,false);
    const refs = v.edges.filter(e => e.kind === 'reference');
    const count = refs.reduce((sum,e) => sum+e.count,0);
    const files = refs.filter(e => e.target === v).length;
    add(body,'div','path',kindName[v.kind]+' · '+(v.path || '库根目录'));
    if (v.kind === 'note' || v.kind === 'attachment')
      add(body,'p','meta',files+' 入链 · '+refs.filter(e => e.source === v).length+' 出链 · '+count+' 次已解析引用');
    if (v.kind === 'missing') add(body,'p','hint','按未解析目标原文聚合。没有打开或创建操作。');
    if (v.kind === 'tag') add(body,'p','hint','同一笔记内的同名标签只记一次。');
    if (v.kind === 'folder') add(body,'p','hint','只展示真实父子关系。可在目录树中查看分支引用汇总。');
    if (v.kind === 'attachment') add(body,'p','hint','仅标出附件与已有引用，请在文件列表中打开附件。');
    const nav = add(body,'div','row');
    if (v.kind === 'note')
      button(nav,'打开笔记','open-note',() => actions.open(v),'open').classList.add('bf-primary');
    button(nav,v.fixed ? '释放' : '固定','pin',() => actions.pin(v),'pin');
    button(nav,'居中','center',() => actions.focus(v),'locate');
    if (v.edges.length) button(nav,'看邻居','neighbors',() => actions.neighbors(v),'fit');
    if (this.inspected !== v.id) this.edgePage = 0;
    this.inspected = v.id;
    add(body,'div','setting-heading','关系列表 · '+v.edges.length);
    if (!v.edges.length) add(body,'p','hint','当前筛选范围内没有连接。');
    if (!showReferences && refs.length) add(body,'p','hint','画布已隐藏双链，引用计数仍保留。');
    const results = add(body,'div','graph-list');
    const render = (page: number) => {
      clearContent(results);
      this.edgePage = page = Math.max(0,Math.min(page,Math.ceil(v.edges.length/size)-1));
      for (const e of v.edges.slice(page*size,(page+1)*size)) {
        const target = e.source === v ? e.target : e.source;
        const row = add(results,'div','graph-row');
        const link = button(row,'定位 '+target.title,'peer',() => actions.focus(target),undefined,true);
        add(link,'span','meta',describe(e,v)+(e.kind === 'folder' || e.kind === 'tag' ? '' : ' × '+e.count));
        add(link,'span','path',target.path || '库根目录');
        if (showReferences || e.kind !== 'reference')
          button(row,'查看两端','trace',() => actions.trace(e),'link',true);
      }
      pages(results,size,v.edges.length,page,render);
      results.scrollTop = 0;
      body.scrollTop = 0;
    };
    render(this.edgePage);
  }
  search(graph: Network, refresh = false) {
    const old = this.side.querySelector<HTMLInputElement>('input.bf-field');
    const active = old === this.side.ownerDocument.activeElement;
    const body = this.head('查找节点',true);
    const input = add(body,'input','field');
    input.placeholder = '输入名称或路径';
    input.setAttribute('aria-label','查找名称或路径');
    input.value = this.query;
    input.autocomplete = 'off';
    input.type = 'search';
    const summary = add(body,'p','hint');
    const results = add(body,'div','graph-list');
    let matches: Vertex[] = [];
    const render = (page: number) => {
      clearContent(results);
      this.searchPage = page = Math.max(0,Math.min(page,Math.ceil(matches.length/size)-1));
      summary.textContent = matches.length ? matches.length.toLocaleString()+' 个节点 · 在当前筛选范围内查找' : '找不到节点，请检查筛选条件。';
      for (const v of matches.slice(page*size,(page+1)*size)) {
        const row = add(results,'div','graph-row');
        const link = button(row,'定位 '+v.title,'result',() => this.actions.focus(v),undefined,true);
        add(link,'strong','name',v.title);
        add(link,'span','path',kindName[v.kind]+' · '+(v.path || '库根目录'));
      }
      pages(results,size,matches.length,page,render);
      body.scrollTop = 0;
    };
    const find = (page: number) => {
      this.query = input.value;
      const term = this.query.toLowerCase().trim().replace(/\\/g,'/');
      if (!term) matches = graph.hubs;
      else {
        const names: Vertex[] = [], paths: Vertex[] = [];
        for (const v of graph.vertices) {
          if (v.title.toLowerCase().includes(term)) names.push(v);
          else if (v.path.toLowerCase().includes(term)) paths.push(v);
        }
        matches = names.concat(paths);
      }
      render(page);
    };
    listen(input,'input',() => find(0));
    listen(input,'keydown',e => {
      if (e.isComposing) return;
      if (e.key === 'Enter' && matches[0]) this.actions.focus(matches[0]);
    });
    find(this.searchPage);
    if (!refresh || active) input.focus({preventScroll:true});
  }
}
