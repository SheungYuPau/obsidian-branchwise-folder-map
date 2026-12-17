import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {ancestors, buildTree, buildLinks, consume, contains, summarize, renamePath, matchPaths, kinds} from '../src/model.ts';
import {project, filtered, ARROW_LIMIT} from '../src/relations.ts';
import {Camera, arrange, candidates, card, height, width} from '../src/layout.ts';
import {simple, source, complex, many, gallery, S, T, U, Z} from './fixtures.mjs';

function run(gen) {
  for (;;) {
    const step = gen.next();
    if (step.done) return step.value;
  }
}
function build(data) {
  const tree = run(buildTree(source(data), data.name));
  const links = run(buildLinks(tree, data.resolved));
  const open = new Set(tree.nodes.filter(i => i.folder).map(i => i.path));
  const layout = run(arrange(tree, open));
  return {tree, links, open, layout, at: path => tree.byPath.get(path)};
}

test('sample files contain both link forms and explicit reverse reference', async () => {
  const read = p => readFile('sample-vault/' + p, 'utf8');
  const s = await read(S);
  assert.ok(s.includes('[[原理/引力|引力笔记]]'));
  assert.ok(s.includes('](../../原理/引力.md)'));
  assert.ok((await read(T)).includes('[[观察/海岸/潮汐]]'));
  assert.doesNotMatch((await read(U)) + (await read(Z)), /\[\[|\]\(/);
});

test('no index files, duplicate basenames, empty folders, isolated notes and independent paths', () => {
  const {tree, links, layout, at} = build(simple());
  assert.equal(tree.nodes.length, 11);
  assert.equal(layout.boxes.length, 11);
  assert.equal(at(S).level, 3);
  assert.equal(at(S).parent.path, '观察/海岸');
  assert.equal(at(T).title, at(U).title);
  assert.notEqual(at(T), at(U));
  assert.equal(at('空目录').notes, 0);
  assert.equal(tree.root.notes, 4);
  assert.equal(links.incident.get(at(U)), undefined);
  assert.equal(run(summarize(at(Z), links)).total, 0);
  assert.equal(run(matchPaths(tree, '引力')).length, 2);
  assert.equal(run(matchPaths(tree, '原理\\引力.md'))[0], at(T));
});

test('root → aggregate → original ordered pair. Repeats count once as an edge', () => {
  const {tree, links, layout, at} = build(simple());
  const s = run(summarize(tree.root, links));
  assert.deepEqual(s.stats.cross, {edges:2,count:3});
  assert.equal(links.edges.length, 2);
  const g = s.groups.find(g => g.from.path === '观察' && g.to.path === '原理');
  assert.equal(g.count, 2);
  assert.deepEqual(g.edges.map(e => [e.source.path,e.target.path,e.count]),[[S,T,2]]);
  const c = run(arrange(tree, new Set()));
  assert.equal(c.boxes.length, 6);
  assert.equal(run(project(c, tree.root, s.groups)).arrows.filter(a => a.aggregate).length, 2);
  assert.equal(run(project(c, tree.root, s.groups, g)).hidden, 1);
  const line = run(project(layout, tree.root, s.groups, g, g.edges[0])).arrows[0];
  assert.equal(line.aggregate, false);
  assert.equal(line.from.item, at(S)); assert.equal(line.to.item, at(T));
  assert.equal(run(summarize(at('观察'), links)).stats.out.count, 2);
  assert.equal(run(summarize(at(S), links)).stats.in.count, 1);
});

test('only resolved Markdown paths. Cycles, self, sub-branches and root files', () => {
  const {tree, links, at} = build(complex());
  assert.equal(at('资料.pdf'), undefined);
  assert.equal(at('说明.canvas'), undefined);
  const s = run(summarize(at(S), links));
  assert.deepEqual(s.stats.self, {edges:1, count:1});
  assert.deepEqual(s.stats.in, {edges:1, count:1});
  assert.deepEqual(s.stats.out, {edges:4, count:7});
  const f = run(summarize(at('观察'), links));
  assert.deepEqual(f.stats.cross, {edges:1,count:1});
  assert.deepEqual(f.stats.inside, {edges:1,count:1});
  assert.deepEqual(f.stats.out, {edges:3,count:6});
  assert.equal(run(filtered(f,'in')).length,1);
  const root = run(summarize(tree.root, links));
  assert.equal(root.groups.find(g=>g.from.path==='观察' && g.to.path==='原理').edges.length,2);
  assert.ok(root.groups.some(g=>g.from.path==='序.md'));
  for (const item of tree.nodes) {
    const stats = run(summarize(item, links));
    const expected = links.edges.filter(e => contains(item,e.source) || contains(item,e.target));
    assert.equal(stats.total, expected.length);
    assert.equal(stats.count, expected.reduce((n,e)=>n+e.count,0));
    assert.equal(kinds.reduce((n,k)=>n+stats.stats[k].edges,0),stats.total);
  }
});

test('cache is the sole authority, including malformed counts and stale endpoints', () => {
  const data = simple();
  data.resolved = {[S]:Object.assign(Object.create({[T]:12}), {[U]:5,[S]:-1,[Z]:0,'空目录':1,'旧.md':4})};
  const {links} = build(data);
  assert.deepEqual(links.edges.map(e=>[e.source.path,e.target.path,e.count]),[[S,U,5]]);
  data.resolved = {};
  assert.equal(build(data).links.edges.length,0);
});

test('external move followed by resolution has no stale endpoint or duplicate', () => {
  const d = simple(), moved = renamePath(S, '观察','新/观察');
  assert.equal(renamePath('观察室/甲.md','观察','新版'),'观察室/甲.md');
  d.files = d.files.map(p=>p===S?moved:p);
  const before = build(d);
  assert.equal(before.links.edges.length,0);
  assert.equal(before.at(S),undefined);
  d.resolved = {[moved]:{[T]:2},[T]:{[moved]:1}};
  const after = build(d);
  assert.equal(after.links.edges.length,2);
  assert.equal(after.tree.nodes.filter(n=>n.title==='潮汐').length,1);
  const open = new Set();
  ancestors(after.at(moved),open);
  assert.ok(run(arrange(after.tree, open)).byPath.has(moved));
});

test('deterministic tree independent of input and camera. No card overlaps or node loss', () => {
  for(const data of [gallery(),many(2000),many(900,true)]) {
    const {tree,layout,open} = build(data);
    const {layout:other} = build({...data, files:[...data.files].reverse()});
    const positions = m => m.boxes.map(b=>[b.item.path,b.x,b.y]);
    const original = positions(layout);
    assert.deepEqual(original, positions(other));
    assert.equal(layout.boxes.length,tree.nodes.length);
    const opened = [...open];
    for (const box of layout.boxes) {
      const a = card(box), v = layout.bounds;
      assert.ok(v.left <= a.left && v.top <= a.top && v.right >= a.right && v.bottom >= a.bottom);
      for(const c of candidates(layout,a)) {
        if(c === box) continue;
        assert.ok(Math.abs(box.x - c.x) >= (box.w+c.w)/2 || Math.abs(box.y - c.y) >= (box.h+c.h)/2);
      }
    }
    const cam = new Camera();
    for(const [w,h] of [[1280,780],[390,730],[780,1100]]) {
      cam.resize(w,h); cam.fit(layout.bounds);
      assert.ok(width(layout.bounds)*cam.scale <= w && height(layout.bounds)*cam.scale <= h);
      const a = {x:w*.3,y:h*.61}, b = {x:w*.21,y:h*.33}, before = cam.toWorld(a);
      cam.zoom(1.7,a,b);
      const after = cam.toWorld(b);
      assert.ok(Math.hypot(before.x-after.x,before.y-after.y)<1e-7);
    }
    assert.deepEqual(original,positions(layout));
    assert.deepEqual(opened,[...open]);
  }
});

test('iterative traversal and layout handle a 2400-level chain', () => {
  const last = 'd/'.repeat(2400)+'a.md';
  const {tree,layout,at} = build({files:[last],folders:[],resolved:{}});
  assert.equal(at(last).level,2401);
  assert.equal(tree.root.notes,1);
  assert.equal(layout.boxes.length,2402);
  const cam = new Camera();cam.resize(370,680);cam.fit(layout.bounds);
  assert.ok(width(layout.bounds)*cam.scale < 370);
  cam.focus(layout,last);
  assert.equal(cam.toScreen(layout.byPath.get(last)).x,185);
});

test('limits are explicit, never publish a truncated set of nodes or edges', () => {
  const data = simple();
  assert.throws(()=>run(buildTree(source(data),'test',10)),/超过/);
  const {tree} = build(data);
  const links = run(buildLinks(tree,data.resolved,1));
  assert.match(links.warning,/暂停双链/);assert.equal(links.edges.length,0);
  const wide = build(many(200,true));
  const sum = run(summarize(wide.tree.root,wide.links));
  const view = run(project(wide.layout,wide.tree.root,sum.groups));
  assert.equal(view.arrows.length,ARROW_LIMIT);
  assert.equal(view.extra,400-ARROW_LIMIT);
  assert.equal(sum.total,400);
});

test('cooperative work yields and is cancellable without publishing', async () => {
  const root=source(many(2500));
  let waits=0;
  const aborted=await consume(buildTree(root,'test'),()=>waits<2, async()=>{waits++},0);
  assert.equal(waits,2);
  assert.equal(aborted,undefined);
});

test('arc routing clears an intervening branch, counters avoid cards and each other', async () => {
  const {route, caption, sample} = await import('../src/routes.ts');
  const camera = new Camera();camera.resize(840,640);camera.x=0;camera.y=0;
  const a={x:405,y:150,w:150,h:46},b={...a,y:450};
  const obstacles=[{left:330,right:480,top:271,bottom:329}];
  const q=route(camera,{from:a,to:b},obstacles);
  for (let i=1;i<20;i++) {
    const pt=sample(q,i/20);
    assert.ok(pt.x<330 || pt.x>480 || pt.y<271 || pt.y>329);
  }
  const label1=caption(q,35,camera,obstacles),label2=caption(q,35,camera,obstacles);
  assert.ok(label1 && label2);
  assert.ok(Math.abs(label1.x-label2.x)>35 || Math.abs(label1.y-label2.y)>18);
});

test('folding one directory does not swap other top-level branches between sides', () => {
  const {tree,layout}=build(gallery());
  const closed=run(arrange(tree,new Set()));
  for(const item of tree.root.children) {
    assert.equal(closed.byPath.get(item.path).side,layout.byPath.get(item.path).side);
  }
});

test('metadata key reinsertion cannot reshuffle groups and the first displayed arrows', () => {
  const data = many(700,true);
  data.resolved = {[data.files[0]]: Object.fromEntries(data.files.map((p,i)=>[p,i+1]))};
  const collect = d => {
    const {tree,links,layout}=build(d);
    const summary = run(summarize(tree.root,links));
    return run(project(layout,tree.root,summary.groups)).arrows.map(a=>[a.from.item.path,a.to.item.path,a.count]);
  };
  const forward=collect(data);
  data.resolved[data.files[0]]=Object.fromEntries(Object.entries(data.resolved[data.files[0]]).reverse());
  assert.deepEqual(collect(data),forward);
});

test('deterministic mixed-depth samples preserve all group counts and subtree bounds', () => {
  let seed=371;
  const pick=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};
  for(let trial=0;trial<36;trial++) {
    const folders=[''],files=[],resolved={};
    for(let i=0;i<46;i++) {
      const base=folders[pick(folders.length)];
      folders.push((base?base+'/':'')+'层'+i);
    }
    for(let i=0;i<120;i++) {
      const folder=folders[pick(folders.length)];
      files.push((folder?folder+'/':'')+'笔记'+i+'.md');
    }
    for(const f of files) resolved[f]={[files[pick(120)]]:1+pick(4),[files[pick(120)]]:1+pick(3)};
    const {tree,links,layout}=build({name:'合成',folders,files,resolved});
    for(const b of layout.boxes) {
      if(!b.item.parent)continue;
      const r=layout.byPath.get(b.item.parent.path).subtree;
      assert.ok(r.left<=b.subtree.left&&r.right>=b.subtree.right&&r.top<=b.subtree.top&&r.bottom>=b.subtree.bottom);
      const expected=links.edges.filter(e=>[e.source,e.target].some(n=>n===b.item||n.path.startsWith(b.item.path+'/')));
      const m=run(summarize(b.item,links));
      assert.equal(m.total,expected.length);
      assert.equal(m.count,expected.reduce((total,e)=>total+e.count,0));
    }
  }
});
