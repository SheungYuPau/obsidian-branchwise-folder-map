"""Prepare a release source archive from an explicit, reviewable file list."""
import json
from pathlib import Path
import re
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
manifest = json.loads((ROOT / 'manifest.json').read_text(encoding='utf-8'))
version = manifest['version']
plugin = manifest['id']
if not re.fullmatch(r'\d+\.\d+\.\d+', version) or plugin != 'branchwise-folder-map':
    raise ValueError('Check manifest identity')
files = [
    '.gitattributes', '.gitignore', '.github/workflows/ci.yml', '.github/ISSUE_TEMPLATE/bug.yml',
    'README.md', 'README.zh-CN.md', 'CHANGELOG.md', 'AGENTS.md', 'LICENSE', 'THIRD_PARTY.md',
    'manifest.json', 'versions.json', 'styles.css', 'package.json', 'package-lock.json',
    'tsconfig.json', 'tsconfig.minimum.json',
    'tools/release-check.mjs', 'tools/upgrade.py', 'tools/build.mjs', 'tools/check-docs.mjs', 'tools/package.py', 'tools/source.py',
    'docs/design.md', 'docs/SHA256SUMS.txt', 'docs/validation.md', 'docs/platforms.json',
    'docs/release-1.1.0.md', f'docs/release-{version}.md', 'docs/mobile.json', 'docs/pixels.json', 'docs/viewport-1.1.0.json', f'docs/viewport-{version}.json',
    'docs/mobile-display.png', 'docs/mobile-collapsed.png', 'docs/mobile-tree-29.png', 'docs/mobile-detail-29.png',
    'docs/device-pixels-35.png', 'docs/device-pixels-52.png', 'docs/overview-35.png', 'docs/overview-52.png', 'docs/dark-focus.png', 'docs/dark-normal.png',
    'docs/free-overview.png', 'docs/free-dark.png', 'docs/free-display.png',
    'docs/free-focused-20000.png', 'docs/free-node-limit.png', 'docs/free-edge-limit.png',
    'docs/free-narrow.png', 'docs/free-scale-20000.png', 'docs/benchmarks.json', 'docs/overview.png', 'docs/references.png', 'docs/tablet-dark.png', 'docs/large.png',
    'sample-vault/原理/引力.md', 'sample-vault/图集/引力.md', 'sample-vault/随记/孤岛.md',
    'sample-vault/观察/海岸/潮汐.md', 'sample-vault/空目录/.gitkeep',
]
files.extend('src/' + name + '.ts' for name in (
    'zoom', 'edge-theme', 'force-map', 'graph-paint', 'graph-side', 'network', 'physics', 'settings',
    'dom', 'finder', 'gestures', 'inspector', 'layout', 'main', 'model', 'paint', 'relations', 'routes', 'ui'))
files.extend('tests/' + name + '.mjs' for name in (
    'mobile', 'viewport', 'pixels', 'graph-kit', 'graph', 'graph-stress', 'network.test', 'upgrade',
    'browser-kit', 'browser', 'disk', 'fixtures', 'host', 'model.test', 'stress'))
target = ROOT / 'release' / f'{plugin}-source-{version}.zip'
target.parent.mkdir(exist_ok=True)
prefix = f'obsidian-{plugin}-{version}/'
with ZipFile(target, 'w') as output:
    for name in sorted(files):
        path = ROOT / name
        if not path.is_file() or path.is_symlink() or path.resolve() != path:
            raise ValueError(f'Invalid source path {name}')
        data = path.read_bytes()
        if not name.endswith('.png') and b'\r' in data:
            raise ValueError(f'Expected LF line endings in {name}')
        item = ZipInfo(prefix + name, (2024, 1, 1, 0, 0, 0))
        item.create_system = 3
        item.external_attr = 0o100644 << 16
        output.writestr(item, data, compress_type=ZIP_DEFLATED, compresslevel=9)
with ZipFile(target) as check:
    if check.testzip() is not None or check.namelist() != [prefix + name for name in sorted(files)]:
        raise ValueError('Source ZIP check failed')
print(f'Prepared {target.name} with {len(files)} files')
