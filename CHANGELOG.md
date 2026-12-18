# Changelog

## 1.2.0 · Unpublished test candidate

- Put four collapsible settings sections at the right. Allow vertical scrolling across a slider without a value jump. Add precise controls beside each range.
- Give both maps a draggable vertical zoom control and reserve space for a bottom navigation overlay. Break the feedback loop between edge counts, notice height and the drawing area.
- Keep high-density pixels at low zoom, draw round notes, reduce label crowding, and separate font size, label selection and opacity. Fit Chinese tree names within the existing layout.
- Use measured settling and automatic wake-up. Preserve manual pause, stop hidden views from spinning and coalesce their cache events.
- Exercise the packaged code with offline touch and desktop simulations and a separate upgrade rehearsal for each previous version.

[Candidate notes and device checks / 候选说明与真机验收](docs/release-1.2.0.md)

## 1.1.0 · Pre-release

Folder Map is now **Branchwise Graph**. Plugin ID `branchwise-folder-map`, view type, commands and installation path remain compatible with 1.0.0.
- Open in a draggable force-directed graph. Keep the expandable folder tree as a separate mode in the same tab.
- Match reference and hierarchy line weight across both themes. Follow the same endpoints while dragging and after release, including sampled overviews.
- Add optional real folders, soft clustering, tag and attachment layers, unresolved targets, orphan filtering and ordered color groups.
- Tune arrows, small adaptive labels, transparency, sizes, line thickness, center force, repulsion, link force and distance.
- Preserve pinned locations during sync renames. Keep settings and pins in the current tab only. Bound rendering work and show recoverable errors at capacity.
- Test both modes from the installation ZIP, including browser touch input, display output during drags, external disk changes and 1.0.0 rollback.
[Changes, installation and rollback / 发行说明与回退](docs/release-1.1.0.md)
## 1.0.0

First release of the independent folder map for Obsidian.
- Browse folders, empty directories, root notes and nested Markdown notes without creating indexes.
- Expand and fit the whole map in one action. Pan and zoom with mouse, touch, keyboard or on-screen controls.
- Follow branch summaries to exact, directed file pairs. Distinguish repeated references, reverse links and self-links.
- Search by path, reveal a note's linked neighbours, and open an existing note in another tab.
- Refresh on vault and cache events. Report capacity limits explicitly.
- Include a synthetic sample vault, a pinned build, browser and scale tests, and read-only CI.
See the [verification matrix](docs/platforms.json) for platform coverage.
