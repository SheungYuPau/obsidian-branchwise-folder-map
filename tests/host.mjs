/**
 * A minimal, deliberately strict public-API double for browser tests.
 * There is no Obsidian parser here. resolvedLinks is explicit fixture data.
 */
export function installHost({tree, name, resolved, unresolved, tags, bundle, treeMode}) {
  const output = {opened:[], notices:[], violations:[], registrations:[]};
  const events = new Map();
  function on(name, callback) {
    if (!events.has(name)) events.set(name, new Set());
    events.get(name).add(callback);
    return () => events.get(name).delete(callback);
  }
  function emit(name,...args) {
    for (const cb of events.get(name) ?? []) cb(...args);
  }
  class TFile {}
  class Notice {constructor(text) { output.notices.push(text); }}
  class ItemView {
    constructor(leaf) {
      this.leaf = leaf;
      this.app = app;
      this.contentEl = document.createElement('div');
      this.contentEl.className = 'view-content';
      this.events = [];
    }
    registerEvent(unbind) { this.events.push(unbind); }
  }
  const views = new Map();
  const commands = new Map();
  class Plugin {
    app = app;
    registerView(type, create) {
      if (views.has(type)) throw Error('replaced a registered view');
      output.registrations.push(type);
      views.set(type, create);
    }
    addRibbonIcon(icon, title, callback) { this.ribbon = {icon,title,callback}; }
    addCommand(command) { commands.set(command.id, command); }
  }
  const registry = {ItemView, Plugin, TFile, Notice, getAllTags:cache=>cache.values};
  const module = {exports:{}};
  const load = new Function('module', 'exports', 'require', bundle);
  load(module, module.exports, id => {
    if (id !== 'obsidian') throw Error('unexpected external dependency ' + id);
    return registry;
  });
  const PluginClass = module.exports.default;
  let byPath, data, activeFile, plugin, leaf;
  const app = {
    vault: new Proxy({
      on: (name,cb) => on('v:'+name,cb),
      getRoot: () => data.tree,
      getName: () => data.name,
      getAbstractFileByPath: path => byPath.get(path) || null,
    }, {get(t,k) {
      if (!(k in t)) {output.violations.push(String(k));throw Error('Unexpected Vault API ' + String(k));}
      return t[k];
    }}),
    metadataCache: {on:(name,cb)=>on('m:'+name, cb), get resolvedLinks() {return data.resolved;},
      get unresolvedLinks(){return data.unresolved ?? {};},
      getFileCache: file => data.tags?.[file.path] ? {values:data.tags[file.path]} : null,},
    workspace: {
      on:(name,cb) => on('w:'+name,cb),
      getActiveFile: () => activeFile,
      getLeavesOfType: type => leaf?.view?.getViewType() === type ? [leaf] : [],
      getLeaf: type => {
        if (type !== 'tab') throw Error('must not replace an existing tab');
        return {
          async setViewState(state) {
            if (leaf) throw Error('duplicate map');
            leaf = this;
            this.view = views.get(state.type)(this);
            document.querySelector('#app').append(this.view.contentEl);
            await this.view.onOpen();
          },
          async openFile(file) {
            if (!(file instanceof TFile) || byPath.get(file.path) !== file) throw Error('missing target');
            output.opened.push(file.path);
            activeFile = file;
          },
          async detach() {
            if (!this.view) return;
            await this.view.onClose();
            this.view.events.forEach(off => off());
            this.view.contentEl.remove();
            leaf = null;
          },
        };
      },
      async revealLeaf(target) { if (target !== leaf) throw Error('bad leaf'); },
    },
  };
  function setData(next) {
    data = next;
    byPath = new Map();
    const stack = [next.tree];
    while (stack.length) {
      const item = stack.pop();
      byPath.set(item.path,item);
      if (item.children) for (const c of item.children) stack.push(c);
      else Object.setPrototypeOf(item, TFile.prototype);
    }
  }
  setData({tree,name,resolved,unresolved,tags});
  const enable = async () => { plugin = new PluginClass(); await plugin.onload(); };
  const disable = async () => {
    await leaf?.detach();
    commands.clear(); views.clear(); plugin = undefined;
  };
  async function launch(path) {
    if (!plugin) await enable();
    if (treeMode && !leaf) {
      commands.get('open').callback();
      const tab = document.querySelector('[data-command=tree-mode]');
      if (!tab) throw Error('new default graph view not mounted');
      tab.click();
      if (!path) return;
    }
    if (path) {
      activeFile = byPath.get(path);
      const cmd = commands.get('locate');
      if (!cmd.checkCallback(true)) throw Error('locate command absent');
      cmd.checkCallback(false);
    } else commands.get('open').callback();
  }
  function snapshot() {
    const m = leaf?.view.map;
    if (m?.el.classList.contains('bf-free')) {
      const graph=m.graph, c=m.camera;
      return {
        ...output,handlers:[...events.values()].reduce((n,s)=>n+s.size,0),
        open:!!leaf,mode:'graph',visible:graph?.vertices.length,totals:graph?.totals,
        scale:c.scale,x:c.x,y:c.y,w:c.w,h:c.h,frames:m.motion ? 1 : (m.frames ?? 0),
        selected:m.selected,hover:m.hover,panel:m.panel,prefs:m.prefs,
        labels:m.renderer.labels.length, metrics:m.renderer.metrics,
        count:graph?.occurrences,edges:graph?.references,missing:graph?.missing,
        tags:graph?.memberships, hierarchy:graph?.hierarchy,
        fit:graph?.vertices.every(v=>{const p=c.toScreen(v);return p.x>=0 && p.y>=0 && p.x<=c.w && p.y<=c.h;}),
        pins:[...m.pins.keys()],
      };
    }
    const l = m?.layout;
    const camera = m?.camera;
    const a = l && camera.toScreen({x:l.bounds.left,y:l.bounds.top});
    const b = l && camera.toScreen({x:l.bounds.right,y:l.bounds.bottom});
    const arrows = m?.overlay.arrows.map(({from,to,count,kind,aggregate})=>[from.item.path,to.item.path,count,kind,aggregate]);
    return {
      ...output,handlers:[...events.values()].reduce((n,s)=>n+s.size,0),
      open:!!leaf, visible:l?.boxes.length, total:m?.tree?.nodes.length, notes:m?.tree?.root.notes,
      scale:camera?.scale,x:camera?.x,y:camera?.y,w:camera?.w,h:camera?.h,
      expanded:m?.expanded.size, selected:m?.selected, labels:m?.renderer.labels.length,
      cache:!!m?.cache, count:m?.links.count, edges:m?.links.edges.length, arrows,
      fit:!!l && a.x >= -0.01 && a.y >= -0.01 && b.x <= camera.w + 0.01 && b.y <= camera.h + 0.01,
    };
  }
  window.qa = {ribbonName:()=>plugin.ribbon.title,ribbon:()=>plugin.ribbon.callback(),output, setData, launch, enable, disable, emit, snapshot, commands,
    get map(){return leaf?.view.map;},
    get data(){return data;},
    get view(){return leaf?.view;},
    get file(){return path=>byPath.get(path);},
    close:()=>leaf?.detach(),
  };
  return launch();
}
