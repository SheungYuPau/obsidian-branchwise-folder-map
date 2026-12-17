# Branchwise Graph 1.1.0 · Pre-release / 预发行

## 中文

**Branchwise 关系图谱是「文件夹地图」1.0.0 的原位升级。** 同一仓库、同一插件 ID `branchwise-folder-map`、同一安装目录。保留原命令 ID 和视图类型。插件列表里现在显示 **Branchwise Graph**。

- 默认进入自由图谱。拖笔记、文件夹、标签、附件或未解析节点可固定图面位置。拖动时关联线随端点更新。平移和缩放不重排节点。
- 蓝色实线表示双链，橙色实线表示文件夹父子关系，默认同宽、同不透明度。**设置 → 筛选 → 文件夹层级线** 控制文件夹层级，按文件夹聚类可单独开关。目录树仍支持一键展开并适应全图。
- 新增标签、附件、已创建笔记、孤立文件和路径筛选，颜色组、箭头、文字淡出与不透明度、字号、节点大小、线宽，以及向心力、排斥力、连接吸引力和连线长度。
- 触屏默认点按查看详情，再点 **打开笔记**。鼠标默认单击直开，按 Shift 点击可只查看详情。拖空白平移，双指优先缩放。大库总览分组标注和抽线都有明确边界。拖动不移动、不改名、不写入库文件或双链。

### 升级、首次使用与回退

1. 使用 Obsidian 1.7.2 或更新版本。Android 与 Windows 使用同一个 `branchwise-folder-map-1.1.0.zip`。下载带版本号的安装包，勿将开发源码 ZIP 当作插件安装。
2. 关闭图谱、禁用旧插件并退出共用配置的应用。升级前备份旧插件完整目录到库外，移出旧目录。把新包解压到 `.obsidian/plugins/`，确认 `branchwise-folder-map/` 下直接有 `main.js`、`manifest.json` 和 `styles.css`。自定义配置目录按实际路径操作。使用同步时，等三份文件都到齐后再启用。
3. 重开应用，在第三方插件里启用 **Branchwise Graph**。运行 **打开 Branchwise 关系图谱**，或从网络图标进入。若想沿原目录浏览，点 **目录树 → 展开全部**。
4. 回退时退出应用，将新插件目录移到库外，放回完整 1.0.0 备份并重启启用「文件夹地图」。卸载时只移出本插件目录。无需还原笔记或双链。

### 已知范围

- 设置和固定位置保留到关闭当前图谱标签为止。未解析节点不会创建笔记，附件只展示引用。查询支持文件路径、名称、标签和排除词。插件不接管原生图谱设置。
- 自由图谱候选节点和连接上限分别为 100,000 和 300,000。超出可筛选、重试或退出。低倍率会简化文字和抽样连线，视口外两端都不可见的非选中旁支在大图中会被裁掉。
- 通过公开 API 类型检查和离线 Chromium 模拟宿主测试，包含触控、拖动中连线、缓存更新、升级和回退。**Android 和 Windows 真实客户端安装、原生解析、触控与性能仍待实测。** 建议先在独立样本库验证。

## English

**Branchwise Graph 1.1.0 upgrades Folder Map 1.0.0 in place.** The repository, plugin ID `branchwise-folder-map`, installation folder, view type and command IDs stay the same. The plugin list now shows **Branchwise Graph**. The interface is Chinese.

- The default graph uses a force layout. Drag any node to pin its position. Connected lines follow the original endpoints, and zooming leaves world coordinates intact. The optional tree retains one-click expansion and fit.
- Blue links and orange folder connections are solid with matching default widths and opacity. Choose **设置 → 筛选 → 文件夹层级线** to enable real folder nodes. Soft folder clustering has its own switch.
- Filter files, tags, attachments, unresolved targets and orphans. Set ordered color groups, arrows, label fading, opacity, font size, node size and line thickness. Adjust center force, repulsion, link strength and desired link length.
- Touch selects a note for inspection, then **打开笔记** opens it. Fine pointers open on click by default. Shift-click inspects. Drag empty space to pan. Two fingers take priority for pinch zoom. No drag rewrites a note or link.

### Install, upgrade and roll back

Use Obsidian 1.7.2 or newer. Download `branchwise-folder-map-1.1.0.zip` for Android or Windows. Disable the previous plugin and quit all instances sharing plugin files. Back up the entire old plugin folder outside the vault. Replace it with the folder from the new ZIP under `.obsidian/plugins/`, using the actual configuration directory if customized. Ensure `main.js`, `manifest.json` and `styles.css` are directly inside `branchwise-folder-map/`. Wait for file sync to finish before enabling **Branchwise Graph**. Run **打开 Branchwise 关系图谱**. For the classic tree choose **目录树 → 展开全部**.

To roll back, disable and quit, move only the new plugin folder out, restore the full 1.0.0 folder and re-enable **文件夹地图**. No note migration is involved. For removal leave the plugin folder out.

### Known limits

Settings and pins are scoped to one map tab. Only existing Markdown notes can be opened. The graph supports path, filename, tag and exclusion filters independently of Obsidian’s built-in graph. Above 100,000 candidate nodes or 300,000 connections, filter the graph or close the view. Overview labels and lines are limited with status feedback. Large local views cull unrelated lines with both endpoints off-screen.

Public API types and offline Chromium tests cover a simulated host, pointer gestures, moving endpoints, cache updates and package replacement. **Native Android and Windows clients, real link parsing and device performance remain unverified.** Try a disposable sample vault first.
