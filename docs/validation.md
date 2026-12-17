# Branchwise Graph 1.1.0 · 关系图谱预发行验收

**已验证安装包与离线 Chromium 中的插件交互。Android 和 Windows 客户端均未实测。** 本记录只使用合成文件和预设的 Obsidian 公开接口数据。设备上的安装、原生解析、WebView 触控、原生视图共存及运行速度都需要独立核对。

| 项目 | 验收对象 |
| --- | --- |
| 安装包 | `branchwise-folder-map-1.1.0.zip`，173,662 字节。仅含同名插件目录下的 `main.js`、`manifest.json`、`styles.css` |
| SHA-256 | `13aad3f97d9703b7ff000403053a1ab6b76fdfa8ed07ec2236235128e15711d5` |
| 原位升级 | 1.0.0「文件夹地图」→ 1.1.0 **Branchwise Graph**。插件 ID 为 `branchwise-folder-map`，视图类型为 `branchwise-folder-map-view`，命令 ID 为 `open` 和 `locate` |
| 构建与 API | Node 24.24.0，Python 3.12，Obsidian 1.7.2 和 1.16.0 两套公开类型声明。最低版本 1.7.2，移动端与桌面共用一个包 |
| 交互环境 | Chromium 148.0.7778.0，离线页面，鼠标、键盘、CDP 触控事件，模拟宿主。没有真实 Obsidian 进程参与。 |
| 可查证文件 | 源码中的 `docs/SHA256SUMS.txt`、`docs/benchmarks.json`、`docs/platforms.json` 及 `tests/`。所有图片来自同一安装包的第一轮测试。 |

## 入口与数据

两轮独立压力验收都在干净的临时样本库中解压上述 ZIP，校验 CRC、文件名和字节。每轮直接加载该目录的产物，从插件注册的命令、侧栏入口和当前笔记定位进入。卸载后对整个样本目录逐文件计算 SHA-256，与测试前一致。

- **26 项自动测试**通过。覆盖无索引目录、2,400 层深链、空目录、重名、孤立、跨层、环、自引、重复、多重目标、丢失端点、筛选、聚类、四项力参数、坐标稳定性、着色和容量保护。
- **自由图谱 10 组交互**通过。触屏默认点按选中，再点「打开笔记」。鼠标默认单击直开，Shift 单击或右键可看详情。模拟触控验证了拖节点、拖空白、从节点起始的双指缩放、拖动中加入第二根手指、取消及抬手不误开。触控与鼠标拖动阈值分别为 7 和 4 个 CSS 像素。
- 逐项检查附件、标签、只显示已创建笔记、孤立文件、显示双链、层级线、文件筛选和分组优先级。关闭「只显示已创建笔记」后，按缓存目标原文归并空心虚拟节点。未解析项不可打开或创建。归属线不计作引用。测试还覆盖字号、文字开关、不透明度、淡出、节点大小、线宽、箭头及力场暂停与重启。
- **目录树 11 组交互**通过。包括手动与一键展开、折叠、适应全图、缩放后布局和展开状态保持、文件夹汇总追到两端、当前笔记定位、搜索分页、跳转和错误恢复。小库分别开关自由图谱 8 次、目录树 12 次，检查关闭后的宿主监听器。
- **外部更新**由测试程序原子替换并重命名临时笔记，再交给两个视图相应公开事件和缓存快照。核对旧路径消失、重名不串线、固定点映射、未解析目标转为已创建文件、删除和密集事件。另一个 16 MiB 合成文件保持哈希不变。插件只读目录与元数据，不加载其正文。同步程序和文件系统监视器未参与。
- **升级与回退演练**使用校验过的原版 1.0.0 ZIP。在同一测试目录依次安装 1.0.0、替换为 1.1.0、还原备份 1.0.0、移出插件。每次在新浏览器宿主中校验名称、视图、命令、打开笔记、禁用与重新启用。回退和卸载后分别与原快照一致，包括合成的邻接插件标记文件。没有注册扩展名或替换原生图谱。真实客户端重启、快捷键保留及第三方插件共存尚未验收。

## 拖动中的双链与层级线

使用 19 篇合成笔记、10 个目录节点、9 对有向引用和 28 条父子线。浅色鼠标和深色触控分别拖动《潮汐》和「海岸」文件夹。记录真实 Canvas 的路径、描边、宽度、透明度和虚线数组。每个节点都在拖动前、行程 20%、40%、65%、85%、100% 及松手后检查。只核对终点无法发现中途断线。

- 《潮汐》的 6 条有向双链与 1 条层级线，以及「海岸」的 4 条层级线，在所有采样点保持端点，误差小于 0.001 个 CSS 像素。原始边、源、目标对象及计数保持一致。未拖动节点坐标保持不变。拖动不会改动图层开关，也未触发跳转。
- 另测开启箭头的同层、跨层、入链、出链和反向边。从按下节点到松手收到的缓存变化，在松手后统一处理。关闭双链显示时，拖动不会让蓝线重现。3,400 篇的桌面总览专门检查了从悬停到按下、尚未移动、经过四个移动点及松手时所有已高亮的关联边。额外的同步测试在拖动 40% 时改名和删除，另测长按超过缓存合并窗口再移动。核对改名后的最终坐标、旧路径固定点清理和复用路径无残留。
- 在独立的四篇笔记副本上，每次拖笔记和文件夹都重复五个移动点和一次松手检查，磁盘文件哈希与交给插件的缓存均保持不变。
- 两类线与图例均为**实线**。自由图谱的基准线宽同为 1 CSS 像素，默认线条不透明度同为 0.86。倍率和高亮改变时对两类同时生效。下面给出默认透明度下合成到画布背景的计算值。细线抗锯齿、显示屏和自定义主题会影响肉眼观感。

| 主题和背景 | 蓝色双链 | 橙色层级线 | 对比度 蓝 / 橙 | OKLab 明度 蓝 / 橙 | 色度 蓝 / 橙 |
| --- | --- | --- | --- | --- | --- |
| 浅色 `#f7fafb` | `#186bc5` | `#b64902` | 3.94 / 4.02 | 0.589 / 0.596 | 0.139 / 0.139 |
| 深色 `#172127` | `#71b4ff` | `#f49a64` | 5.94 / 5.90 | 0.691 / 0.699 | 0.115 / 0.111 |

## 规模与停顿 · Scale and frame gaps

下表给出同一个 ZIP 两轮测试各项数值的最小值至最大值，时间单位为毫秒。最后一列取两轮全部测量阶段的单次最大帧间隔。设备像素比为 2，触控视口 1200 × 750 CSS 像素，软件渲染。4× 表示在 Chromium 中将 CPU 降速四倍。测试从目录与缓存已备好时开始，不含应用启动、磁盘索引和同步耗时。

| 模式 / Mode | 笔记 / Notes | CPU | 快照就绪或树打开 / Ready | 力场停止或树展开适配 / Settle or expand | 缩放帧距 p95 / Zoom | 最长帧距 / Worst |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 自由图谱 Graph | 1,200 | 1× | 41.6–47.0 | 352.7–385.3 | 17.4–18.1 | 84.8 |
| 自由图谱 Graph | 5,000 | 4× | 265.9–430.7 | 2,479.1–3,062.0 | 26.3 | 147.9 |
| 自由图谱 Graph | 20,000 | 1× | 125.9–162.7 | 1,129.4–1,220.4 | 16.9–17.0 | 57.5 |
| 目录树 Tree | 20,000 | 1× | 121.2–153.0 | 114.4–164.0 | 17.2–18.9 | 51.2 |
| 目录树 Tree | 10,000 | 4× | 390.7–718.0 | 430.4–446.2 | 22.9–26.6 | 356.5 |
| 根目录平铺 Flat tree | 6,000 | 4× | 635.0–1,010.0 | 451.3–466.8 | 22.7–25.9 | 247.5 |

- 自由图谱的两项打开时间都从命令启动计起。第一项在首次观察到快照构建结束时记录，无法保证像素已经在屏幕上显示。第二项等力场迭代和动画帧结束。目录树的打开和展开分别计时。
- 自由图谱缩放使用 36 个滚轮事件，目录树使用 42 个，每帧一个，随后各计两个动画帧。p95 是每轮帧间隔的第 95 百分位。自由图谱会复用预览帧，停止后另等约 125 毫秒的高清重绘，不计入缩放 p95。触控行为通过单独的 CDP 事件验证。**限速下观察到可察觉的卡顿**。低资源设备可先按路径缩小范围，暂停布局，再放大或查找局部。
- 每篇笔记两条出边共三次引用。两万篇样本包含 40,000 个有向文件对和 60,000 次引用，全部笔记都存在。总览显示抽样提示并绘制 1,600 条线。放大后会提高预算到 3,200 或 6,000。选中节点优先，列表分页保留。实测选中最后一篇时局部屏外旁支被裁掉，四条关联边仍可见。目录树展开后为 20,313 个节点，含根与文件夹。
- 每组大库自由图谱中途开关 3 次后完整重开和禁用。强制回收后对旧图谱、画布和图数据的三个弱引用均已释放。两万篇自由图谱 JavaScript 堆约从 7.1 MiB 升至 15.1 MiB，关闭后为 8.9 MiB，不含图形资源和宿主进程内存。每组大目录树另做 4 次开关。此项只覆盖所测生命周期。
- **上限及退出**　自由图谱用 100,001 篇和 548 × 548 个有向连接单独触发容量保护。超过 100,000 候选节点或 300,000 连接，页面明确提示停止构图，可重新读取、筛选或关闭。已验证按路径筛选后恢复和错误页退出。目录树总节点含根，超限时停止显示。目录树超过 300,000 个有向文件对时保留完整结构并提示暂停双链。保护阈值并非设备性能承诺。错误页截图见源码 `docs/free-node-limit.png` 与 `docs/free-edge-limit.png`。

## 最短客户端复核

1. 只用源码中 `sample-vault` 的独立副本。`观察/海岸/潮汐.md` 包含 `[[原理/引力|引力笔记]]` 和 `[从 Markdown 链接打开](../../原理/引力.md)`。`原理/引力.md` 反向引用一次。`图集/引力.md` 与 `随记/孤岛.md` 无引用。等待客户端索引完成。
2. 从「打开 Branchwise 关系图谱」进入。核对四篇文件、两个不同的《引力》、2 个有向文件对和 3 次引用。打开文件夹层级线，拖动《潮汐》和「海岸」，中途和松手后确认实线连续。双指缩放、拖空白和点按打开后核对文件未变。
3. 切到目录树，展开全部，缩放后核对层级。点根节点查看跨分支汇总，核对「观察 → 原理」只指向一对路径、两次引用。打开真实原生图谱，禁用、重启、再启用并回退，确认原生入口和文件均保留。
4. 记录插件版本、客户端版本、大致规模和脱敏步骤。只分享最小合成样本，保留私人路径、真实笔记和配置的隐私。

## English verification summary

The same installation archive passed two complete offline browser runs. A mock public API supplied the synthetic vault and cache. Tests exercised the packaged code through the ribbon and commands, 26 model tests, ten graph groups, eleven tree groups, physical file replacement in a disposable copy, and a separate 1.0.0 → 1.1.0 → 1.0.0 → removal rehearsal. The previous version and a neighboring placeholder were restored byte for byte. No installer, sync service or native Obsidian parser ran in these tests.

For both mouse and emulated touch, Canvas instrumentation checked five in-motion positions and release for a note with six directed references and a folder connection, then for a folder with four incident connections. Endpoints, counts and object identities remained intact. Both hues use solid lines with the same base width and opacity. Separate tests checked arrow tips, interrupted gestures, sustained mouse presses, mid-drag folder renames and deletions, delayed cache updates, hidden layers and unchanged sample hashes.

The table reports two-run ranges in milliseconds and the single worst frame gap. Graph readiness tracks snapshot construction. Settle time includes the solver. Tree expansion is measured separately. Zoom p95 covers 36 graph or 42 tree wheel events and two frames, excluding the later high-quality redraw. CPU throttling produced visible stalls. Timings exclude indexing, native memory and sync. The 20,000-note graph kept all 40,000 directed pairs in memory and showed a 1,600-line sample at overview scale. Stress tests checked search, reopening, disposal and explicit capacity errors.

**Native Android and Windows clients remain untested.** Use a fresh copy of `sample-vault` for the four-note check above. Confirm that the wiki and Markdown forms produce two forward occurrences and a single reverse occurrence in Obsidian itself. Confirm pinch takeover, compatibility with the built-in graph, restart and rollback before treating this as device evidence.

