"""Rehearse an upgrade and rollback against two locally supplied release packages."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
from zipfile import ZipFile
import package as plugin

KNOWN = {
    "afa1136dfae903b18bb4c26ecd87f5cb4edbef5393b9821cf440ee9db1926b82": "1.0.0",
    "13aad3f97d9703b7ff000403053a1ab6b76fdfa8ed07ec2236235128e15711d5": "1.1.0",
}

def install(archive, dest):
    dest.mkdir()
    with ZipFile(archive) as z:
        if z.namelist() != [f'{plugin.PLUGIN}/{name}' for name in plugin.FILES]:
            raise ValueError('Unexpected release archive')
        for name in plugin.FILES:
            (dest / name).write_bytes(z.read(f'{plugin.PLUGIN}/{name}'))

def run(dest, version):
    meta = json.loads((dest / 'manifest.json').read_text(encoding='utf8'))
    if meta['id'] != plugin.PLUGIN or meta['version'] != version:
        raise ValueError('Incorrect plugin identity')
    if meta['name'] != ('文件夹地图' if version == '1.0.0' else 'Branchwise Graph'):
        raise ValueError('Incorrect display name')
    subprocess.run(['node', 'tests/upgrade.mjs', version], cwd=plugin.ROOT,
                   env=dict(os.environ, MAP_BUNDLE=str(dest)), check=True)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--previous', required=True, type=Path, help='Path to the 1.0.0 or 1.1.0 installation ZIP')
    old = parser.parse_args().previous
    previous = KNOWN.get(plugin.digest(old.read_bytes()))
    if not previous:
        raise ValueError('Unrecognized previous release')
    plugin.verify(plugin.TARGET.read_bytes(), plugin.contents())
    lab = plugin.ROOT / 'lab'
    lab.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='upgrade-', dir=lab) as tmp:
        root = Path(tmp)
        vault = root / 'sample'
        shutil.copytree(plugin.ROOT / 'sample-vault', vault)
        plugins = vault / '.obsidian' / 'plugins'
        unrelated = plugins / 'synthetic-neighbor'
        unrelated.mkdir(parents=True)
        (unrelated / 'marker').write_text('different plugin', encoding='utf8')
        (vault / '.obsidian' / 'app.json').write_text('{}', encoding='utf8')
        initial = plugin.snapshot(vault)
        dest = plugins / plugin.PLUGIN
        backup = root / 'backup'
        install(old, dest)
        installed = plugin.snapshot(vault)
        run(dest, previous)
        dest.rename(backup)
        install(plugin.TARGET, dest)
        run(dest, plugin.VERSION)
        dest.rename(root / 'new')
        backup.rename(dest)
        run(dest, previous)
        if installed != plugin.snapshot(vault):
            raise ValueError('Rollback mismatch')
        dest.rename(root / 'old')
        if initial != plugin.snapshot(vault):
            raise ValueError('Uninstall mismatch')
        print(f'PASS {previous} → {plugin.VERSION} → {previous} → removed, byte-identical sample and neighbor files')

if __name__ == '__main__':
    main()
