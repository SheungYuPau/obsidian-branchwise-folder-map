# Branchwise Graph 1.2.0 测试候选

**本地验收版，未发布。** 基于 [1.1.0 公开源码](https://github.com/SheungYuPau/obsidian-branchwise-folder-map/tree/0842442a807ef9841cb9e699a5dc17ccbc7e4937)，保留插件 ID、视图类型、命令和最低 Obsidian 版本 1.7.2。Android 与 Windows 使用同一安装包。两个原生客户端的结果仍待核实。

## 安装与回退

推荐先用单独的样本库副本，保留原库的 1.1.0。在副本中将安装包解压到 .obsidian/plugins/ 下。branchwise-folder-map 文件夹内应直接有 main.js、manifest.json 和 styles.css。使用自定义配置目录时按实际目录操作。检查[安装包摘要](SHA256SUMS.txt)，重启 Obsidian，启用 Branchwise Graph 并打开「Branchwise 关系图谱」。

同一库内两个版本共用一个 ID。若要在同一测试库替换版本，先禁用插件并退出应用，把旧插件目录完整备份到库外，再把候选的三个文件一起安装。回退时退出应用，移出候选目录，放回整个备份并重新启用。不要把开发源码包解压进插件目录。

## vivo 最短验收

1. **看图和捏合**。先关闭设置，在较大的测试库缩到约 3.5% 和 5.2%。分别观察静止、捏合中和松手后的圆点、线条与关键标签。拉近后注意字是否变大，明暗主题下点节点前后都应能读清已显示的名称。极远处会取舍标签和线条。
2. **设置和缩放条**。点右上开关，四组默认收起。展开「显示」，纵向划过轨道应只滚动，点轨道不跳值，横向拖动及两侧按钮才能调整。滚到末项试「刷新图谱」。再点右上按钮关闭。拖左上把手到边缘，放手时倍率应不变。试 ＋、倍率、－ 和把手复位。
3. **自动布局和文件保护**。在小库开启「筛选 → 文件夹层级线」。等按钮变为「自动」，拖一篇有引用的笔记和一个目录。移动与松手后，两色实线都要连接原目标，邻点可以重新调整，文件路径和内容保持原样。点「自动」或「暂停」后调力场应保持暂停，点「运行」可恢复。切至后台一段时间后再回来，观察跳动、发热与耗电。
4. **目录树和底部安全区**。在目录树约 29% 查看中文长名，开详情再放缩。框的位置与布局应稳定，框内尽量保留可辨文字。两种视图都试竖屏静置、横竖切换及底部浮条出现或消失。图例、状态、详情末项和缩放控件应可见可用。若仍闪动，只需记录当时的视图、方向、大概倍率和是图面或整页在动。

底部预留量是保守估计，实际浮条高度可能不同。模拟宿主的[验证记录](validation.md)包含绘制、控件和性能边界。没有推断 Obsidian 核心图谱源码或算法，也没有使用私人库、笔记名或截图。

## English

This is an unpublished candidate for an isolated test vault. It keeps the 1.1.0 plugin identity and both graph modes. The free graph has a collapsible right sidebar, sliders that distinguish scrolling from intentional adjustment, high-density rendering and automatic layout that sleeps and wakes. Both views have a movable vertical zoom control and bottom clearance. Tree labels fit their original world-space cards.

Use the install archive in a test vault and keep the previous plugin folder outside it for rollback. See the [English guide](../README.md) and [test evidence](validation.md). Check gesture quality at low zoom, slider intent, grip movement, rotation, status and detail access near host navigation, both line types throughout drag and the layout after resume. Native Android and Windows verification is pending.
