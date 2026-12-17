import {getAllTags, ItemView, Notice, Plugin, TFile, type WorkspaceLeaf} from 'obsidian';
import {FolderMap, type Host} from './ui.ts';
import {ForceMap} from './force-map.ts';
import {defaults, mapId, type Positions} from './network.ts';
import {renamePath} from './model.ts';

export const VIEW = 'branchwise-folder-map-view';

class MapView extends ItemView {
  map?: FolderMap | ForceMap;
  constructor(leaf: WorkspaceLeaf) { super(leaf); }
  getViewType() { return VIEW; }
  getDisplayText() { return 'Branchwise 关系图谱'; }
  getIcon() { return 'network'; }

  async onOpen() {
    const {vault, metadataCache, workspace} = this.app;
    this.contentEl.classList.add('bf-container');
    const win = this.contentEl.ownerDocument.defaultView!;
    const clickOpen = win.matchMedia('(pointer:fine)').matches;
    const prefs = defaults(clickOpen);
    const pins: Positions = new Map();
    const host: Host = {
      source: () => vault.getRoot(),
      name: () => vault.getName(),
      links: () => metadataCache.resolvedLinks,
      missing: () => metadataCache.unresolvedLinks,
      tags: file => {
        const cache = file instanceof TFile ? metadataCache.getFileCache(file) : null;
        return cache ? getAllTags(cache) ?? [] : [];
      },
      open: async path => {
        const file = vault.getAbstractFileByPath(path);
        if (!(file instanceof TFile) || file.extension.toLowerCase() !== 'md') return false;
        await workspace.getLeaf('tab').openFile(file);
        return true;
      },
      close: () => this.leaf.detach(),
      switchMode: () => {
        const tree = this.map instanceof ForceMap;
        this.map?.dispose();
        this.map = tree ? new FolderMap(this.contentEl, host)
          : new ForceMap(this.contentEl, host, prefs, pins, clickOpen);
      },
    };
    host.switchMode();
    this.registerEvent(vault.on('create', () => this.map?.invalidate(true)));
    this.registerEvent(vault.on('delete', file => {
      if (!file?.path) { this.map?.invalidate(true); return; }
      for (const id of pins.keys()) mapId(id, path => {
        if (path === file.path || path.startsWith(file.path + '/')) pins.delete(id);
        return path;
      });
      this.map?.invalidate(true, file.path);
    }));
    this.registerEvent(vault.on('rename', (file, old) => {
      for (const [id, value] of [...pins]) {
        const next = mapId(id,path => renamePath(path,old,file.path));
        if (next !== id) { pins.delete(id); pins.set(next,value); }
      }
      this.map?.invalidate(true, old, file.path);
    }));
    this.registerEvent(metadataCache.on('changed', () => this.map?.invalidate(false)));
    this.registerEvent(metadataCache.on('resolve', () => this.map?.invalidate(false)));
    this.registerEvent(metadataCache.on('resolved', () => this.map?.invalidate(false)));
    this.registerEvent(workspace.on('css-change', () => this.map?.themeChanged()));
  }
  async onClose() {
    this.map?.dispose();
    this.map = undefined;
    this.contentEl.classList.remove('bf-container');
  }
}

export default class FolderMapPlugin extends Plugin {
  private opening?: Promise<MapView | undefined>;
  async onload() {
    this.registerView(VIEW, leaf => new MapView(leaf));
    this.addRibbonIcon('network', '打开 Branchwise 关系图谱', () => { void this.activate(); });
    this.addCommand({id: 'open', name: '打开 Branchwise 关系图谱', callback: () => void this.activate()});
    this.addCommand({
      id: 'locate', name: '在 Branchwise 关系图谱中定位当前笔记',
      checkCallback: checking => {
        const file = this.app.workspace.getActiveFile();
        if (!file || file.extension.toLowerCase() !== 'md') return false;
        if (!checking) void this.activate(file.path);
        return true;
      },
    });
  }
  private async activate(path?: string) {
    try {
      this.opening ??= this.showMap();
      const view = await this.opening;
      if (path !== undefined) view?.map?.locate(path);
    } catch {
      new Notice('无法打开 Branchwise 关系图谱。请关闭旧的图谱标签后重试。');
    } finally {
      this.opening = undefined;
    }
  }
  private async showMap() {
    const {workspace} = this.app;
    let leaf = workspace.getLeavesOfType(VIEW)[0];
    if (!leaf) {
      leaf = workspace.getLeaf('tab');
      await leaf.setViewState({type: VIEW, active: true});
    }
    await workspace.revealLeaf(leaf);
    return leaf.view instanceof MapView ? leaf.view : undefined;
  }
}
