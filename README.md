# Branchwise Folder Map for Obsidian

[简体中文](README.zh-CN.md) · [Install](#install) · [Try the four-note example](#try-the-four-note-example) · [Verification](#verification)

If you organize your notes in folders, Branchwise turns that hierarchy into a pannable mind map. Choose **展开全部** once to expand every branch and fit the whole vault. Zoom in on a note to follow its actual references across folders. No folder notes or indexes are required.

For example, `观察/海岸/潮汐.md` can point to `原理/引力.md` twice while the identically named `图集/引力.md` remains unrelated. Branchwise keeps the two paths separate.

**1.0.0** uses a Chinese interface and covers folders and Markdown notes. The same ZIP targets Android and desktop. Browser interaction tests passed with simulated Obsidian data. Native installation and mobile hardware performance remain unverified.

![A folder map of 19 synthetic coastal notes, split into six coloured branches](docs/overview.png)

*Screenshot of the packaged plugin in Chromium, using the synthetic `gallery()` fixture. [Touch viewport, dark theme](docs/tablet-dark.png) · [Reference panel](docs/references.png) · [20,000-note overview](docs/large.png)*

## Install

1. Use Obsidian **1.7.2 or later**. Download `branchwise-folder-map-1.0.0.zip` from the release assets. The source archive is for developers. For an initial check, use a separate test vault.
2. Close Obsidian. Extract the ZIP into the vault's `.obsidian/plugins/` folder. Use the configured alternative if your vault has a different configuration directory. On Android, enable hidden files in a file manager that can access the vault. On Windows, check the destination folder before extracting.
3. Confirm that `.obsidian/plugins/branchwise-folder-map/` contains `main.js`, `manifest.json` and `styles.css` directly. Avoid an extra outer folder.
4. Restart Obsidian. Under **Settings → Community plugins**, review the plugin and enable **文件夹地图** if you trust it. Use the command palette command **打开文件夹地图** or the map ribbon icon. Use **在地图中定位当前笔记** from a Markdown tab to jump straight to that note.

The map opens in its own tab. It registers no file extensions and leaves the built-in Graph view available. When syncing vault settings, wait for all three files from one release to arrive before enabling. If the configuration directory is excluded from sync, install the same ZIP on each device.

## Try the four-note example

Copy [sample-vault](sample-vault) to a fresh folder and open that **folder itself** as a vault. Install the plugin there. The four synthetic notes contain a wiki link, a Markdown link and a reverse link. The empty directory is optional if a transfer service drops it.

1. Open the map. Choose **展开全部**. The directory `观察 → 海岸` leads to `潮汐` without an index. **查找** with `引力` should return two paths.
2. Choose **双链** with no selection, or select the vault root. After indexing, the sample expects **2 directed pairs and 3 references**. Open **观察 → 原理** to see a single file pair referenced twice. The reverse entry has one reference.
3. Select **查看连线** to reveal both endpoints. Select an endpoint path to inspect its links, then **打开笔记** to open the existing file in another tab. `图集/引力.md` has no links.

The example is a native-client acceptance recipe. The automated browser suite injects the expected cache explicitly and separately checks the two link forms in the sample files.

## Navigate and interpret the map

| Control | What it does |
| --- | --- |
| 展开全部 / 折叠全部 | Expand and fit every node / return to top-level folders and root notes. |
| 适应全图 | Fit the currently expanded tree without changing expansion states. |
| + or − inside a folder | Open or close its immediate children. Previously opened descendants retain their state. At overview scale, tap the label to focus first. |
| Folder name → 看全分支 | Expand and fit that branch while keeping other folders available. |
| Note name → 展开关联 | Reveal paths to its incoming and outgoing neighbours and fit them together. |
| 查找 / 定位 | Search names and paths or centre the selected item. A full path distinguishes duplicates. |
| Drag, pinch or wheel | Pan with one finger or the mouse. Pinch or use the wheel to zoom around the gesture. The zoom buttons work without gestures. Tap the percentage for 100%. |
| Keyboard on the map | Arrow keys pan, `+` and `-` zoom, `0` fits, `Ctrl+F` opens search. Use arrow keys and Enter to pick a result. Escape closes a panel. |

Solid lines show actual parent–child relationships. Dotted arrows summarize references between branches. Dashed arrows represent resolved note pairs, directed from source to target. For a selected note, orange marks outgoing links and blue marks incoming links. A self-reference counts once in its own category.

The map reads [Vault.getRoot() and MetadataCache.resolvedLinks](https://github.com/obsidianmd/obsidian-api/blob/master/obsidian.d.ts). A directed pair is unique by both full paths. Repeated links add to its count. Reverse directions remain separate. A folder groups internal endpoints by its immediate children. External endpoints use their containing folder or the root note itself. Drill into a row to see the exact paths. Unresolved references and non-Markdown endpoints are excluded. The plugin does not parse note bodies or infer why the cache counted a reference.

![Selecting a synthetic note highlights the two directions and lists source and destination paths](docs/references.png)

## Limits and common questions

**Why do names disappear when I zoom out?** The map reduces label density to keep branches visible. The world coordinates and expansion state stay fixed. Zoom in, select a label or use search. The overview may show several tiny nodes in one pixel.

**Where did a link go?** Wait for Obsidian to resolve links, then refresh. Check the exact paths in the row. Use **查看连线** to reveal folded endpoints. The map draws up to 60 arrows at once and reports overflow. The full list is available in pages of 12 within the graph limits. Search uses pages of 16.

**What happens in a large vault?** Above 100,000 nodes including the root, a visible message offers retry or close. Above 300,000 directed pairs, the whole tree remains available and a warning explains that links are paused. These are protective limits. Memory, rendering speed and index time still vary by device. See the [test report](docs/validation.md).

**Why is the plugin missing?** Check the folder nesting, enabled community plugin setting and minimum version. Restart Obsidian after replacing the manifest. To report an issue, include app and plugin versions, OS, approximate counts, a minimal synthetic example and the redacted error. Keep your vault and private paths out of public reports.

## Uninstall or roll back

Close the map tab and disable **文件夹地图**. Close Obsidian and remove only `.obsidian/plugins/branchwise-folder-map/`, or restore a complete previously saved version of that same folder. Restart and open a note or the built-in Graph view. If a launch failure prevents normal startup, move this plugin folder outside the vault while Obsidian is closed. Keep other plugins and configuration in place.

The plugin stores no settings, creates no index notes, renames no files and performs no network requests. Obsidian manages its own workspace and enabled-plugin configuration. Reopening the map starts with a collapsed tree.

## Verification

<!-- platform-matrix -->
| Environment | Result | Coverage |
| --- | --- | --- |
| Obsidian API types | Passed | Type-checked against 1.7.2 and 1.16.0. |
| Chromium 148, mouse and keyboard | Passed | Extracted ZIP and a simulated host. Folder navigation, links, refresh and view cleanup. |
| Chromium 148, emulated touch | Passed | Single-finger pan, pinch, tap, portrait and landscape. Includes CPU throttling tests. |
| Android Obsidian | Untested | No physical phone or tablet was tested. WebView gestures, installation and device performance remain open. |
| Windows Obsidian | Untested | No Windows client was available. Native loading, restarting and uninstalling remain open. |
| Linux Obsidian 1.15.1 | Blocked | The test environment denied a local socket at startup. The application did not reach its UI. |
<!-- /platform-matrix -->

The browser suite exercises the exact installation files in an offline synthetic host. Obsidian's native wiki and Markdown resolution, actual sync clients, native graph coexistence and disable/restart/uninstall behaviour require separate client checks. [Results and the native checklist](docs/validation.md).

## Build and maintain

Use Node.js 24, npm and Python 3.10+ available as `python`. The release was built with Node 24.24.0, npm 11.21.3 and Python 3.12. If your interpreter is called `python3`, use `python3 tools/package.py` and `python3 tools/package.py --verify` followed by `node tools/check-docs.mjs`.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run build
npm test
npm run package
npm run verify
```

The build checks two public API versions and emits `main.js`. Packaging writes `release/branchwise-folder-map-1.0.0.zip` using a fixed file order, timestamps, modes and uncompressed ZIP entries. [Release checksums](docs/SHA256SUMS.txt) identify the tested build.

Set `CHROMIUM_PATH` to your local Chrome or Chromium executable. Run `npm run test:zip` to verify and exercise a fresh extraction. Add `-- --stress` to include the scale tests. Browser checks use Playwright Core and isolated synthetic data. No account or production vault is needed. The optional stress run is separate from push and pull-request CI.

Run `npm run source` to create a separate source ZIP. Review the file list in [tools/source.py](tools/source.py) when adding modules. The source archive omits generated JavaScript, installed packages and local test output.

The [workflow](.github/workflows/ci.yml) has read-only repository access and no release step. A maintainer can publish the tested ZIP plus its exact three runtime files under a tag matching [manifest.json](manifest.json). [versions.json](versions.json) records minimum app compatibility. [Platform evidence](docs/platforms.json) supplies both README tables. Run `node tools/check-docs.mjs --write` after updating the evidence.

[Changelog](CHANGELOG.md) · [MIT license](LICENSE) · [Third-party notices](THIRD_PARTY.md) · [Contributor and AI guide](AGENTS.md)
