import {ItemView, Notice, Plugin, TFile, type WorkspaceLeaf} from 'obsidian';
import {FolderMap} from './ui.ts';

export const VIEW = 'branchwise-folder-map-view';

class MapView extends ItemView {
  map?: FolderMap;
  constructor(leaf: WorkspaceLeaf) { super(leaf); }
  getViewType() { return VIEW; }
  getDisplayText() { return '文件夹地图'; }
  getIcon() { return 'map'; }

  async onOpen() {
    const {vault, metadataCache, workspace} = this.app;
    this.contentEl.classList.add('bf-container');
    const map = this.map = new FolderMap(this.contentEl, {
      source: () => vault.getRoot(),
      name: () => vault.getName(),
      links: () => metadataCache.resolvedLinks,
      open: async path => {
        const file = vault.getAbstractFileByPath(path);
        if (!(file instanceof TFile) || file.extension.toLowerCase() !== 'md') return false;
        await workspace.getLeaf('tab').openFile(file);
        return true;
      },
      close: () => this.leaf.detach(),
    });
    this.registerEvent(vault.on('create', () => map.invalidate(true)));
    this.registerEvent(vault.on('delete', () => map.invalidate(true)));
    this.registerEvent(vault.on('rename', (file, old) => map.invalidate(true, old, file.path)));
    this.registerEvent(metadataCache.on('resolve', () => map.invalidate(false)));
    this.registerEvent(metadataCache.on('resolved', () => map.invalidate(false)));
    this.registerEvent(workspace.on('css-change', () => map.themeChanged()));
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
    this.addRibbonIcon('map', '打开文件夹地图', () => { void this.activate(); });
    this.addCommand({id: 'open', name: '打开文件夹地图', callback: () => void this.activate()});
    this.addCommand({
      id: 'locate', name: '在地图中定位当前笔记',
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
      new Notice('无法打开文件夹地图。请关闭旧的地图标签后重试。');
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
