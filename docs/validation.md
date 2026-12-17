# 1.0.0 verification · 验收记录

[English README](../README.md) · [中文说明](../README.zh-CN.md) · [Checksums](SHA256SUMS.txt) · [Measured data](benchmarks.json)

## What was run

The 92,594-byte installation ZIP was extracted three times into fresh copies of the four-note vault. Each round verified the same SHA-256, ZIP CRCs, file names and byte equality with the build. Each ran the packaged JavaScript and stylesheet in offline Chromium 148.0.7778.0 with a small public-API double. Removing the three files restored the original sample tree and settings byte-for-byte. The browser received explicit cache objects. It did not compute Obsidian's wiki or Markdown link resolution.

- 14 automated model, capacity, routing and layout tests include a 2,400-level folder chain, deterministic mixed trees, duplicate names, repeated references, cycles, self-links and moved files.
- 11 browser scenarios cover local and full expansion, touch pan and pinch, wheel anchoring, coordinate identity, search, neighbour expansion, edge filters, file navigation, lifecycle cleanup, pagination, visible errors and retries.
- A separate disk test used an atomic replacement and rename in a disposable copy. The harness sent matching synthetic Vault and MetadataCache events. A 16 MiB note kept its hash. The old path disappeared before a new cache entry was supplied. A fresh browser context could open the renamed file through the host double.
- A view was closed and reopened 12 times with small data. Each scale case also repeated four close/open cycles. Each close left zero registered mock event handlers. No plugin network request or unexpected Vault call was observed.
- Screenshots use generated inputs only. The README overview shows the larger 19-note gallery. The four-note example lives in [sample-vault](../sample-vault).

## Scale measurements · 规模数据

Each figure below is in milliseconds. The first three timings are medians across three runs. For zoom, each run measured the 95th percentile of animation-frame intervals during 42 wheel events and two settling frames. The last column is the single largest frame gap during opening, expanding or zooming in any run. The scale harness used a 1200 × 750 CSS-pixel touch viewport at DPR 2. Tests included finding the last note, touch panning and closing the view.

| Fixture / 样本 | CPU | Visible nodes / 节点 | Open / 打开 | Expand + fit / 展开适应 | Zoom p95 / 缩放 | Worst gap / 最长间隔 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 20,000 notes in folders | 1× | 20,313 | 145.6 | 153.7 | 19.9 | 233.3 |
| 10,000 notes in folders | 4× slower | 10,313 | 453.0 | 547.0 | 29.7 | 327.1 |
| 6,000 notes in the root | 4× slower | 6,001 | 624.3 | 663.6 | 21.6 | 252.7 |

Counts include the vault root. Each note had two distinct outbound targets with three total references. The flat fixture has no folders to collapse. Timings begin with the synthetic directory and cache already loaded. They exclude Obsidian startup, filesystem indexing, sync and native parsing. CPU throttling cannot reproduce Android memory pressure or WebView behaviour. Some frames visibly stalled. On the 20,000-note fixture, Chromium's measured JavaScript heap after forced collection was about 7.1 MiB before opening, 17.2 MiB expanded and 8.9 MiB after closing. This excludes native graphics memory and other application memory.

The skeleton renderer caches a low-zoom layer at 2,400 visible nodes, limits it to approximately 2.8 million pixels and restricts the main canvas to 4 million pixels. Work is split cooperatively with a 7 ms target between yields. Scheduling and painting can take longer. A test with 100,001 nodes refused to draw a partial tree and offered retry or close. A 550 × 550 matrix exceeded the 300,000-pair limit, reported a warning and retained all 551 nodes. Closing during a large build cancelled the view. The 60-arrow display limit does not discard rows within the accepted graph.

## 中文结论

同一 ZIP 做了三轮干净解压和回退核对，校验值一致，移除三个运行文件后，测试库的原文件和配置摘要全部还原。14 项逻辑测试与 11 组浏览器交互检查均通过。短样本验证两种链接写法确实存在，浏览器里的路径和次数来自显式模拟缓存。独立磁盘测试实际替换、重命名合成文件，使用模拟事件刷新，16 MiB 合成笔记摘要不变。小库连续关闭重开 12 次，每个规模样本另做 4 次，关闭后模拟事件监听数为零。

上表的打开、展开和缩放数据取三轮中位数，最后一列取全部轮次的最长帧间隔。每个分层样本均含 312 个目录和库根，每篇笔记有两个出链目标、三次引用。四倍限速下出现过约 327 毫秒的单帧停顿，扁平目录打开也曾超过一秒。数据从合成目录与缓存就绪后开始计时，未包含 Obsidian 索引、同步或客户端启动。限速不能复现 Android 的内存与 WebView 环境。超过容量有明确提示，可重试或退出。

## Native acceptance checklist · 待实机核对

The same package targets Android and Windows. Neither native client was available. An isolated Linux desktop launch of Obsidian 1.15.1 stopped because a required local socket was unavailable. These checks remain open. A passing CI run covers the browser path only.

Android 与 Windows 共用安装包，两个真实客户端都未实测。Linux 版 Obsidian 1.15.1 启动需要本地套接字，测试环境受限，未进入实际界面。以下步骤留作后续客户端验收，日常 CI 不能替代。

1. Install the exact ZIP in a disposable copy of the sample vault. Verify native Graph view and Markdown tabs still work. / 在样本库副本安装同一 ZIP，核对原生图谱和 Markdown 标签。
2. Wait for indexing. Confirm two references from 潮汐 to 原理/引力 and one reverse reference. Check that 图集/引力 stays isolated. / 等索引完成，确认两种写法落到同一篇笔记，正向两次、反向一次，同名图集笔记保持独立。
3. Expand and fit, pinch or wheel, pan, trace and open both files. Test rotation and the on-screen keyboard on Android. / 展开适应全图，缩放、平移、打开两端，安卓另核对横竖屏和软键盘。
4. Change a synthetic note and move it using an external editor or sync client. Compare with Obsidian's current link resolution, including any now-unresolved paths. / 外部修改并移动合成笔记，按宿主最新解析结果检查，旧路径不应留下重复项。
5. Disable, fully restart, re-enable, then remove only the map directory while the app is closed. Check both original notes and native views again. / 禁用后完整重启，再启用。退出后只移走本插件目录，复核原笔记与原生视图。

## Reproduce

Follow the [build steps](../README.md#build-and-maintain) and run `npm run test:zip -- --stress` three times. Set a separate `MAP_RESULTS` directory for each run to keep all captures and JSON data. The default is `lab/results`. The [platform table](platforms.json) distinguishes browser evidence from native clients.
