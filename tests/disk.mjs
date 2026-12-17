/** Disk mutations below affect only an isolated copy of the synthetic sample.
 * The plugin never receives a filesystem handle. Vault events and resolvedLinks
 * are supplied by the browser double, not by a running Obsidian client. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {join, relative, resolve, sep} from 'node:path';
import {readdir,readFile,writeFile,copyFile,mkdir,mkdtemp,rename,rm,stat} from 'node:fs/promises';
import {harness,openBrowser,state} from './browser-kit.mjs';
import {mapTest} from './graph-kit.mjs';
import {simple,S,T} from './fixtures.mjs';

const base = resolve('lab');
await mkdir(base,{recursive:true});
const tmp = await mkdtemp(join(base,'external-test-'));
const root = join(tmp,'clean-vault');
const large = '随记/大笔记.md';
const digest = async path=>createHash('sha256').update(await readFile(path)).digest('hex');
const browser=await openBrowser();

async function physical(resolved) {
  const files=[],folders=[];
  const stack=[root];
  while(stack.length) {
    const here=stack.pop();
    for(const entry of await readdir(here,{withFileTypes:true})) {
      if(entry.name.startsWith('.')) continue;
      const full=join(here,entry.name);
      const key=relative(root,full).split(sep).join('/');
      if(entry.isDirectory()){folders.push(key);stack.push(full);}
      if(entry.isFile() && entry.name.endsWith('.md')) files.push(key);
    }
  }
  return {files,folders,name:'近岸手册',resolved};
}
const settle=async t=>{await t.page.waitForTimeout(220);await t.ready();};
try {
  await mkdir(root);
  for(const path of simple().files) {
    const at=join(root,path);
    await mkdir(join(at,'..'),{recursive:true});
    await copyFile(join('sample-vault',path),at);
  }
  await mkdir(join(root,'空目录'));
  const before=await Promise.all(simple().files.map(p=>digest(join(root,p))));
  const old=join(root,S), bytes=await readFile(old);
  const data=await physical(simple().resolved);
  const network=await mapTest(browser,data,{w:1200,h:750,touch:true,dpr:2});
  await network.settle();
  await network.settings();
  await network.check('hierarchy',true);
  await network.close();
  await network.settle();
  const originalModel=await network.page.evaluate(()=>JSON.stringify(qa.data));
  const samples=async()=>Promise.all(simple().files.map(p=>digest(join(root,p))));
  for (const id of [S,'\0folder:观察/海岸']) {
    await network.drag(id,{x:53,y:-35},async()=>{
      assert.deepEqual(await samples(),before);
      assert.equal(await network.page.evaluate(()=>JSON.stringify(qa.data)),originalModel);
    });
  }
  assert.equal((await network.snapshot()).opened.length,0);
  console.log('PASS no disk or delivered metadata changes at five drag positions and release, both vertex kinds');
  const t=await harness(browser,data);
  await t.activate('expand-all');
  await t.clickNode(S);
  assert.equal((await t.snapshot()).selected,S);
  await writeFile(join(root,large),Buffer.alloc(16*1024*1024,65));
  const largeHash=await digest(join(root,large));
  assert.equal((await stat(join(root,large))).size,16*1024*1024);
  await t.page.evaluate(d=>{qa.setData(d);qa.emit('v:create');},state(await physical(simple().resolved)));
  await settle(t);
  await network.page.evaluate(d=>{qa.setData(d);qa.emit('v:create');},state(await physical(simple().resolved)));
  await settle(network);
  assert.equal((await network.snapshot()).totals.note,5);
  assert.equal((await t.snapshot()).notes,5);
  await writeFile(old+'.tmp',Buffer.concat([bytes,Buffer.from('\n[[原理/引力]]\n')]));
  await rename(old+'.tmp',old);
  const edits=await physical({[S]:{[T]:3}, [T]:{[S]:1}});
  await t.page.evaluate(d=>{qa.setData(d);qa.emit('m:resolved');},state(edits));
  await settle(t);
  await network.page.evaluate(d=>{qa.setData(d);qa.emit('m:changed');qa.emit('m:resolved');},state(edits));
  await settle(network);
  assert.equal((await network.snapshot()).count,4);
  assert.equal((await t.snapshot()).count,4);
  const moved='观察/海岸/潮汐修订.md';
  const pinned=await network.point(S);
  await rename(old,join(root,moved));
  await network.page.evaluate(({d,moved,S})=>{
    qa.setData(d);qa.emit('v:rename',qa.file(moved),S);
  },{d:state(await physical(edits.resolved)),moved,S});
  await settle(network);
  assert.equal((await network.snapshot()).edges,0);
  assert.deepEqual(await network.point(moved),pinned);
  assert.equal(await network.page.evaluate(p=>qa.map.graph.byId.has(p),S),false);
  await network.page.evaluate(d=>{qa.setData(d);qa.emit('m:resolved');},state(await physical({[moved]:{[T]:3}})));
  await settle(network);
  assert.equal((await network.snapshot()).edges,1);assert.equal((await network.snapshot()).count,3);
  await network.end();
  await t.page.evaluate(({d,moved,S})=>{
    qa.setData(d);qa.emit('v:rename',qa.file(moved),S);
  },{d:state(await physical(edits.resolved)),moved,S});
  await settle(t);
  assert.equal((await t.snapshot()).selected,moved);
  assert.equal((await t.snapshot()).edges,0,'stale cache must not create a ghost link');
  await t.page.evaluate(d=>{qa.setData(d);qa.emit('m:resolved')},state(await physical({[moved]:{[T]:3}})));
  await settle(t);
  const after=await t.snapshot();
  assert.equal(after.edges,1);assert.equal(after.count,3);
  assert.equal(after.notes,5);
  assert.equal(await t.page.evaluate(p=>qa.map.tree.byPath.has(p),S),false);
  assert.deepEqual(await readFile(join(root,moved)),Buffer.concat([bytes,Buffer.from('\n[[原理/引力]]\n')]));
  assert.equal(await digest(join(root,large)),largeHash);
  await t.page.evaluate(()=>qa.disable());
  assert.equal((await t.snapshot()).handlers,0);
  await t.end();
  // Re-create the page from scratch to rule out state carried by an old JS realm.
  const next=await harness(browser,await physical({[moved]:{[T]:3}}));
  assert.equal((await next.snapshot()).notes,5);
  await next.find('潮汐修订');
  await next.activate('result');
  await next.activate('open-note');
  assert.equal((await next.snapshot()).opened[0],moved);
  await next.end();
  await rename(join(root,moved),old);
  await writeFile(old,bytes);
  assert.deepEqual(await Promise.all(simple().files.map(p=>digest(join(root,p)))),before);
  console.log('PASS disk copy, external atomic replacement and rename, 16 MiB note unchanged, new browser context');
} finally {
  await browser.close();
  await rm(tmp,{recursive:true,force:true});
}
