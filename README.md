# Branchwise Graph

[简体中文](README.zh-CN.md) · [Install or upgrade](#install-or-upgrade) · [Try four notes](#try-four-notes) · [Verification](#verification)

Explore the links in your Obsidian vault while keeping your folders in view. Drag a note or folder to arrange the graph, pinch to zoom and switch on folder connections when you need to see the hierarchy. A drag pins a dot in this map tab. It never moves a file.
**1.2.0 is an unpublished test candidate.** It continues Folder Map 1.0.0 under the same plugin ID. The interface is Chinese. Android and Windows share `branchwise-folder-map-1.2.0.zip`. This build has browser coverage with a simulated host. Native installation and gestures still need device testing.

In the example, `观察/海岸/潮汐.md` links twice to `原理/引力.md`. The other `引力.md` in `图集` has a separate position. Blue shows resolved links and orange shows actual folder membership. Both use solid lines.
![Branchwise Graph with 19 synthetic coastal notes, folders enabled and blue and orange lines](docs/free-overview.png)

Captured from the installation ZIP in Chromium using the synthetic gallery in [the graph tests](tests/graph.mjs). [Dark theme](docs/free-dark.png) · [Display controls](docs/free-display.png) · [Narrow touch layout](docs/free-narrow.png) · [20,000-note overview](docs/free-scale-20000.png) · [Local view](docs/free-focused-20000.png) · [Optional tree](docs/overview.png)


[Sidebar](docs/mobile-collapsed.png) · [Sliders](docs/mobile-display.png) · [3.5%](docs/device-pixels-35.png) · [5.2%](docs/device-pixels-52.png) · [Dark focus](docs/dark-focus.png) · [Tree at 29%](docs/mobile-detail-29.png)

## Install or upgrade
1. Use Obsidian **1.7.2 or newer**. Try the supplied `branchwise-folder-map-1.2.0.zip` in a separate copy of the sample vault first. The source ZIP is for development. [Checksums](docs/SHA256SUMS.txt) and [release notes](docs/release-1.2.0.md) describe the tested build.
2. For an upgrade, close the map, disable **Branchwise Graph** or **文件夹地图** and quit Obsidian on devices sharing the configuration. Copy the old `branchwise-folder-map` folder outside the vault as a backup. Move the old installation out before installing all three files together. No note migration is needed.
3. Extract into the vault’s `.obsidian/plugins/` directory. Use your configured directory if different. Check that `branchwise-folder-map/` directly contains `main.js`, `manifest.json` and `styles.css`. Avoid an extra nested folder. Android file managers may need hidden files enabled.
4. If you sync plugin files, wait until all three are present and match on each device. Otherwise install separately. Reopen Obsidian, review the third-party code you trust, and enable **Branchwise Graph** under Community plugins.
5. Use **打开 Branchwise 关系图谱** in the command palette or the network icon in the ribbon. With a Markdown note active, **在 Branchwise 关系图谱中定位当前笔记** jumps to that note. The built-in Graph view keeps its own entry point.
**Roll back or remove.** Close the map, disable Branchwise Graph and quit Obsidian. Move only `.obsidian/plugins/branchwise-folder-map/` outside the vault. To roll back, restore the complete 1.1.0 or 1.0.0 folder or extract its original ZIP to the same location. Restart and enable the restored version. If startup fails, move this plugin folder out while the app is closed. Leave other plugins and vault configuration intact.
## Try four notes

Open a copy of [sample-vault](sample-vault) as a separate vault and install the plugin there. Wait for the host to resolve links.
1. Open Branchwise Graph. **查找** (Find) → `引力` returns two paths. A wiki link and a Markdown link from `潮汐.md` to the same target should produce one directed edge with count 2. The reverse reference is a separate edge. Expect **two directed edges and three occurrences**.
2. Choose **设置 → 筛选 → 文件夹层级线** to add folder nodes and orange parent lines. Drag `潮汐` and then its folder `海岸`. The endpoints should follow continuously, including after release. Neither operation changes a path. **适应全图** fits the view.
3. On touch, tap a note and use **打开笔记** to open it. With a fine pointer, click opens the note by default. Shift-click or right-click inspects it. Turn **单击打开笔记** on or off under Display. The panel lists full paths and counts.
4. Choose **目录树** for the original hierarchy. **展开全部** expands and fits in one action. **双链** at the root leads from a branch summary to each original file pair. **自由图谱** returns to the graph.
These are also native-client checks. Browser tests use explicit cache fixtures. They verify the consumer of the cache, leaving actual Obsidian parsing open for client validation.
## Reading and tuning the graph
| Control | Behaviour |
| --- | --- |
| Drag, pinch and zoom | One finger on a node pins it. Drag empty space to pan. A second finger takes priority and suppresses clicks. Wheel, plus/minus keys and buttons zoom. Arrow keys pan and `0` fits. Zoom temporarily pauses the solver. Drag the top-left grip to move the zoom controls. Tap the grip to reset its position or the percentage for 100%. The focused grip supports arrow keys and Home. |
| Run and pin | **运行** enables automatic layout. When stable, **自动** waits for a drag release, changed forces or a graph edit. Select **暂停** or **自动** to suspend automatic movement until **运行** is pressed. Tap a pin in the inspector to release it. **力场 → 释放全部** clears pins. Re-layout respects pins. Settings and pins survive a switch to the tree and back in the same tab. Closing the tab discards them. |
| Settings · 图谱设置 | The top-right button toggles the right sidebar. Four sections start collapsed and only the expanded one loads. Scroll vertically across a track without changing it. Drag horizontally to adjust or use the adjacent buttons and keyboard for fine control. |
| Filters · 筛选 | Initially all Markdown notes, including isolated notes, are eligible. Turn on attachments for other Vault files, tags for tag nodes, and folder lines for the actual hierarchy. Soft folder clustering and depth (1–6) are independent of those lines. |
| File query | Terms combine with AND. `path:"Field work" -file:draft tag:#sea` matches paths and tags, excluding filenames containing draft. Plain text matches a path. `#sea` includes `#sea/wind`. Matching ignores case. **查找** locates nodes within the filtered results. |
| Color groups · 配色 | Create a group, enter a file query and pick or cycle its color. The first matching group wins over folder colors. Move a rule up to change priority. |
| Display · 显示 | Adjust arrows, names, node size and line width. The default font is 14 CSS px at 100%, about 11 at 3.5% and 19 at 320%. Increase the threshold to hide secondary names sooner. Visible names use the chosen opacity even in focus, with a default of 96%. |
| Forces · 力场 | Center pulls toward the origin, repel separates nodes, link force controls spring tension, and link distance sets the target length. Dragging keeps pinned nodes fixed. |
### Counts and visibility
- Real file identities are exact Vault paths. The free graph takes directed counts from `MetadataCache.resolvedLinks`, using Markdown sources and visible targets. Enabling attachments includes references to those files. Reverse edges count separately. A self-link appears once in the list and in both incoming and outgoing totals.
- **显示双链** hides or shows the blue layer without changing the data or layout. Orange parent-child lines never count as backlinks. Both categories have the same default width and opacity. Matching highlights apply to both. Enable arrows to separate reciprocal directions.
- **只显示已创建笔记** starts on. Switch it off to see hollow nodes from `unresolvedLinks`. Identical raw target strings share a virtual node. The graph never guesses a destination. Diamond-shaped tags use `getAllTags` once per distinct tag per note. Purple lines mark these additional relationships. Only existing Markdown notes have an open action.
- An orphan has no remaining resolved, enabled unresolved or enabled tag relationships after filtering. A self-link counts as a relationship. Folder membership and the blue visibility switch have no effect on orphan status.
- The optional tree shows Markdown and real directories, including empty folders. Branch summaries use resolved Markdown pairs. Its controls and fixed positions are separate from the free graph. Neither view needs index notes. Tree boxes keep their world dimensions while type adapts to the projected space. Long names may be shortened in the middle. Inspect a node for the full path. At extreme zoom-out, folders and the selected node have priority.
## Limits and troubleshooting
**Why do some lines or titles disappear?** The overview avoids overlapping names and keeps a few important labels. Tap a visible folder caption to zoom to that group. The free graph limits drawing to 1,600, 3,200 or 6,000 candidate lines per frame depending on scale, with an explicit sampling message. Selected connections come first, and the list remains paginated. Above 1,100 connections, unrelated lines with both endpoints off-screen are clipped.
Every previously drawn incident edge is retained during a drag. At low zoom, arrows are reserved for highlighted connections. The tree shows up to 60 reference arrows at once.
**Why is a node missing?** Clear filters, check the attachment, orphan and existing-file switches, then refresh after Obsidian finishes indexing. The graph reads public Vault and MetadataCache data. It supports a subset of file queries and does not copy built-in graph filters, exclusions or settings. It has no note-body search, time-lapse or full native context menu.
**How large a vault?** The graph stops with recovery controls above 100,000 candidate nodes or 300,000 connections, including enabled extra layers. Filter to a branch and retry. The tree has separate bounds described in [the validation report](docs/validation.md). Speed depends on graph density, renderer and available memory. The plugin uses no external network, filesystem adapter, private graph API, index files or persistent settings. Obsidian manages its own workspace and enabled-plugin list.
**Need help?** Check for nested installation folders and mixed versions first. Include the plugin version, Obsidian version, OS, approximate size, mode and filters in a report. Share only a minimal synthetic example and redacted errors. Keep your vault, device identifiers and configuration private.
## Verification
<!-- platform-matrix -->
| Environment | Result | Coverage |
| --- | --- | --- |
| Obsidian public types | Passed | Type checks against 1.7.2 and 1.16.0. |
| Chromium 154 · mouse and keyboard | Passed | Extracted ZIP with a simulated host. Commands, link endpoints during drag, settings, navigation and rollback. |
| Chromium 154 · emulated touch | Passed | Extracted ZIP on an offline simulated host. DPR 3, 3.5% and 5.2% zoom, pinch, drag, scrolling over sliders, a bottom overlay, rotation, visibility changes and CPU throttling. |
| Android Obsidian | Untested | No device test of 1.2.0. Installation, WebView input, actual parsing and performance remain open. |
| Windows Obsidian | Untested | No Windows client test of 1.2.0. Loading, real parsing, native view coexistence and restart remain open. |
<!-- /platform-matrix -->
[Validation and timings](docs/validation.md) · [Design](docs/design.md) · [Official Graph view reference](https://help.obsidian.md/plugins/graph)
## Development

Use Node 24 (tested with 24.19.0), npm, Python 3.10+ available as `python` and a local Chromium executable. The tracked lockfile pins the toolchain. From the source root run

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run build
npm test
npm run package
npm run verify
```
Set `CHROMIUM_PATH` to the browser executable for `npm run test:zip`. Run `npm run test:zip -- --stress` for synthetic scale tests. To rehearse migration, run `npm run test:upgrade -- --previous <path-to-1.0.0-or-1.1.0-zip>` with the original installation ZIP. Tests use disposable copies under `lab/`. `npm run source` creates an allowlisted source ZIP. `npm run verify:release` checks release hashes and recorded evidence. CI runs on push and pull request with read-only permissions.
A maintainer reviews and publishes the exact tested archive separately.
[Changelog](CHANGELOG.md) · [MIT license](LICENSE) · [Third-party notices](THIRD_PARTY.md) · [Contributor and AI navigation](AGENTS.md)
