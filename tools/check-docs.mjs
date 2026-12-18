import assert from 'node:assert/strict';
import {readFile, writeFile, access} from 'node:fs/promises';
const read = file => readFile(file, 'utf8');
const manifest = JSON.parse(await read('manifest.json'));
const matrix = JSON.parse(await read('docs/platforms.json'));
const lock = JSON.parse(await read('package-lock.json'));
const actions = await read('.github/workflows/ci.yml');
assert.equal(lock.version,manifest.version);
assert.equal(lock.packages[''].version,manifest.version);
assert.equal(manifest.name,'Branchwise Graph');
assert.equal(manifest.id,'branchwise-folder-map');
const versions=JSON.parse(await read('versions.json'));
assert.equal(versions['1.0.0'],'1.7.2');
assert.equal(versions[manifest.version],manifest.minAppVersion);
assert.equal(lock.name,manifest.id);
assert.equal(lock.packages['node_modules/obsidian-min'].version,manifest.minAppVersion);
assert.equal(new Set(matrix.map(row=>row.environment)).size,matrix.length);
for (const id of ['android-obsidian','windows-obsidian','chromium-touch','chromium-desktop']) {
  assert.ok(matrix.some(r=>r.environment===id),id);
}
assert.match(actions,/permissions:\s+contents: read/);
assert.doesNotMatch(actions,/pull_request_target|: write\b|secrets\./);
for (const line of actions.split('\n').filter(line=>line.includes('uses:'))) assert.match(line,/@[0-9a-f]{40}\b/);
for (const lang of ['en','zh']) {
  const file=lang==='zh'?'README.zh-CN.md':'README.md';
  const states=lang==='zh'?{passed:'通过','not-run':'未测',blocked:'受阻'}:{passed:'Passed','not-run':'Untested',blocked:'Blocked'};
  const lines=[lang==='zh'?'| 环境 | 结果 | 覆盖范围 |':'| Environment | Result | Coverage |','| --- | --- | --- |'];
  for (const row of matrix) {
    assert.ok(Object.hasOwn(states,row.status));
    const [name,scope]=row[lang];
    assert.ok(name && scope && !/[|\n]/.test(name+scope));
    lines.push('| '+name+' | '+states[row.status]+' | '+scope+' |');
  }
  const original = await read(file);
  const start='<!-- platform-matrix -->', end='<!-- /platform-matrix -->';
  assert.ok(original.includes(start) && original.includes(end));
  const update = original.slice(0,original.indexOf(start)+start.length)+'\n'+lines.join('\n')+'\n'+original.slice(original.indexOf(end));
  if(process.argv.includes('--write')) await writeFile(file,update);
  else assert.equal(original,update,'Refresh the platform table with node tools/check-docs.mjs --write');
  for(const str of ['Branchwise Graph','Branchwise 关系图谱','1.0.0','docs/release-'+manifest.version+'.md',manifest.id+'-'+manifest.version+'.zip',manifest.minAppVersion,'AGENTS.md','LICENSE','README'+(lang==='zh'?'':'.zh-CN')+'.md']) assert.ok(update.includes(str),file+' missing '+str);
  for(const [,link] of update.matchAll(/\]\(([^)]+)\)/g)) {
    if (/^https?:|^#/.test(link)) continue;
    await access(decodeURIComponent(link.split('#')[0]));
  }
}
console.log('Verified manifest, read-only workflow, both READMEs and platform evidence.');
