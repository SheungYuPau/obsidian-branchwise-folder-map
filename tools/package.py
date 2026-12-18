"""Package or verify the three runtime files. Never targets a user's vault."""
import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import zipfile
ROOT = Path(__file__).resolve().parents[1]
MANIFEST = json.loads((ROOT / 'manifest.json').read_text(encoding='utf-8'))
PLUGIN = MANIFEST['id']
VERSION = MANIFEST['version']
FILES = ('manifest.json', 'main.js', 'styles.css')
if PLUGIN != 'branchwise-folder-map' or not re.fullmatch(r'\d+\.\d+\.\d+', VERSION):
    raise ValueError('Unexpected plugin identity')
TARGET = ROOT / 'release' / f'{PLUGIN}-{VERSION}.zip'


def digest(blob):
    return hashlib.sha256(blob).hexdigest()

def contents():
    result = {}
    for name in FILES:
        path = ROOT / name
        if not path.is_file() or path.is_symlink():
            raise ValueError(f'Missing regular file {name}. Run npm run build first.')
        data = path.read_bytes()
        if not data or b'\r' in data or data.startswith(b'\xef\xbb\xbf'):
            raise ValueError(f'Expected non-empty LF UTF-8 without BOM in {name}')
        data.decode('utf-8')
        result[f'{PLUGIN}/{name}'] = data
    return result

def archive(files):
    """Store with fixed timestamps and mode bits for cross-platform byte identity."""
    output = io.BytesIO()
    with zipfile.ZipFile(output, 'w', compression=zipfile.ZIP_STORED) as target:
        for name, data in files.items():
            entry = zipfile.ZipInfo(name, (2024, 1, 1, 0, 0, 0))
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            target.writestr(entry, data)
    return output.getvalue()

def verify(blob, files):
    if len(blob) >= 5 * 1024 * 1024:
        raise ValueError('The installation package must be below 5 MiB')
    if blob != archive(files):
        raise ValueError('Archive differs from the deterministic build')
    with zipfile.ZipFile(io.BytesIO(blob)) as install:
        if install.namelist() != list(files) or install.testzip() is not None:
            raise ValueError('Unexpected ZIP layout or checksum error')
        for path, data in files.items():
            if install.read(path) != data:
                raise ValueError(f'Changed contents at {path}')
    print(f'Verified {TARGET.name}, {len(blob)} bytes, SHA-256 {digest(blob)}', flush=True)

def snapshot(base):
    return {str(p.relative_to(base)): digest(p.read_bytes()) for p in base.rglob('*') if p.is_file()}

def exercise(blob, stress):
    # Work exclusively in an isolated directory allocated by this process.
    lab = ROOT / 'lab'
    lab.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='zip-test-', dir=lab) as tmp:
        vault = Path(tmp) / 'synthetic'
        shutil.copytree(ROOT / 'sample-vault', vault)
        plugins = vault / '.obsidian' / 'plugins'
        plugins.mkdir(parents=True)
        (vault / '.obsidian' / 'app.json').write_text('{}', encoding='utf-8')
        before = snapshot(vault)
        with zipfile.ZipFile(io.BytesIO(blob)) as install:
            for name in FILES:
                out = plugins / PLUGIN / name
                out.parent.mkdir(exist_ok=True)
                with out.open('xb') as f:
                    f.write(install.read(f'{PLUGIN}/{name}'))
        env = dict(os.environ, MAP_BUNDLE=str(plugins / PLUGIN))
        subprocess.run(['node', 'tests/browser.mjs'], check=True, cwd=ROOT, env=env)
        subprocess.run(['node', 'tests/graph.mjs'], check=True, cwd=ROOT, env=env)
        subprocess.run(['node', 'tests/mobile.mjs'], check=True, cwd=ROOT, env=env)
        subprocess.run(['node', 'tests/viewport.mjs'], check=True, cwd=ROOT, env=env)
        subprocess.run(['node', 'tests/disk.mjs'], check=True, cwd=ROOT, env=env)
        if stress:
            subprocess.run(['node', 'tests/graph-stress.mjs'], check=True, cwd=ROOT, env=env)
            subprocess.run(['node', 'tests/stress.mjs'], check=True, cwd=ROOT, env=env)
        for name in FILES:
            out = plugins / PLUGIN / name
            if out.read_bytes() != (ROOT / name).read_bytes():
                raise ValueError('A runtime file changed during the test')
            out.unlink()
        (plugins / PLUGIN).rmdir()
        if snapshot(vault) != before:
            raise ValueError('A non-plugin sample file changed during the test')
        print('Extracted ZIP exercised in Chromium. Clean sample tree restored byte-for-byte.')

def main():
    args = argparse.ArgumentParser()
    mode = args.add_mutually_exclusive_group()
    mode.add_argument('--verify', action='store_true')
    mode.add_argument('--exercise', action='store_true')
    args.add_argument('--stress', action='store_true', help='Include browser scale tests with --exercise')
    flags = args.parse_args()
    if flags.stress and not flags.exercise:
        args.error('--stress requires --exercise')
    files = contents()
    if not (flags.verify or flags.exercise):
        TARGET.parent.mkdir(exist_ok=True)
        TARGET.write_bytes(archive(files))
    blob = TARGET.read_bytes()
    verify(blob, files)
    if flags.exercise:
        exercise(blob, flags.stress)

if __name__ == '__main__':
    main()
