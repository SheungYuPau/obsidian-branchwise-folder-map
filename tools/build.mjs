import {build} from 'esbuild';
import {readFile} from 'node:fs/promises';
const json = async file => JSON.parse(await readFile(file, 'utf8'));
const manifest = await json('manifest.json');
const license = (await readFile('LICENSE', 'utf8')).trim();
const minimum = await json('node_modules/obsidian-min/package.json');
if (manifest.minAppVersion !== minimum.version) throw Error('Minimum API type package mismatch');
const pkg = await json('package.json');
const versions = await json('versions.json');
if (manifest.version !== pkg.version || manifest.id !== pkg.name ||
    manifest.isDesktopOnly !== false || versions[pkg.version] !== manifest.minAppVersion)
  throw Error('Version or platform mismatch');
const result = await build({
  entryPoints: ['src/main.ts'], outfile: 'main.js',
  bundle: true, format: 'cjs', platform: 'browser', target: 'es2020',
  external: ['obsidian'], charset: 'utf8', minify: false, treeShaking: true,
  legalComments:'inline', metafile: true,
  banner: {js: '/*! Branchwise Folder Map v' + pkg.version + '\n' + license +
    '\nIncludes helpers emitted by esbuild, Copyright (c) 2020 Evan Wallace (MIT).\n*/'},
});
if (Object.keys(result.metafile.inputs).some(f => !f.startsWith('src/')) ||
    result.metafile.outputs['main.js'].imports.some(i=>i.path !== 'obsidian'))
  throw Error('Unexpected packaged dependency');
console.log('Built', manifest.id, manifest.version, result.metafile.outputs['main.js'].bytes, 'bytes');
