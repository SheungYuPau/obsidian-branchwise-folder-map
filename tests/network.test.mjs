import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildNetwork, compile, defaults, folderKey, mapId, virtualId} from '../src/network.ts';
import {Relaxation, layoutChanged, extent, seed, step} from '../src/physics.ts';
import {edgeAlpha,edgeTheme} from '../src/edge-theme.ts';
import {nodeRadius} from '../src/graph-paint.ts';
import {S,T,U,Z,complex,many,simple,source} from './fixtures.mjs';
const drain = it => { for (;;) { const value=it.next(); if(value.done) return value.value; } };
const input = d => ({
  source:()=>source(d), name:()=>d.name, links:()=>d.resolved,
  missing:()=>d.unresolved??{}, tags:f=>d.tags?.[f.path]??[],
});
function graph(d=simple(),prefs={},positions=new Map()) {
  const options={...defaults(),...prefs};
  const g=drain(buildNetwork(input(d),options,positions));
  drain(seed(g.vertices,options.folders));
  return g;
}
function augmented() {
  const d=complex();
  d.tags={[S]:['#Sea','#sea','#sea/wind'],[Z]:['#sea']};
  d.unresolved={[T]:{'待创建':2,'引力':1},[S]:{'待创建':4}};
  return d;
}
const endpoints = g=>g.edges.map(e=>[e.source.id,e.target.id,e.kind,e.count]);
test('real directed counts, exact paths, cycles, missing cache entries and self links',()=>{
  const g=graph(complex());
  assert.equal(g.byId.get(S).kind,'note');
  assert.notEqual(g.byId.get(U),g.byId.get(T));
  assert.equal(g.totals.note,7);
  assert.equal(g.references,8);
  assert.equal(g.occurrences,11);
  assert.equal(g.byId.get(S).edges.filter(e=>e.target===e.source).length,1);
  assert.equal(g.edges.filter(e=>e.paired).length,2);
  assert.equal(g.byId.has('资料.pdf'),false);
  assert.equal(g.byId.has('未解析.md'),false);
  assert.equal(g.byId.get(T).incoming,3);
  assert.ok(nodeRadius(g.byId.get(T),1,100)>nodeRadius(g.byId.get(Z),1,100));
});
test('tag extraction is lazy. Groups and filters can read tags without drawing tag nodes',()=>{
  const d=augmented(), api=input(d);
  api.tags=()=>{throw Error('unnecessary cache read');};
  api.missing=()=>{throw Error('unnecessary missing read');};
  assert.equal(drain(buildNetwork(api,defaults(),new Map())).totals.note,7);
  const g=graph(d,{query:'tag:#Sea -path:随记'});
  assert.deepEqual(g.vertices.map(v=>v.id),[S]);
  const color=graph(d,{rules:[{query:'tag:sea',color:'#cc1100'},{query:'file:潮汐',color:'#1111cc'}]});
  assert.equal(color.byId.get(S).color,'#cc1100');
  assert.equal(color.byId.get(U).color,undefined);
  assert.equal(color.totals.tag,0);
});
test('tag membership, attachment references and unresolved occurrences are independent',()=>{
  const d=augmented(), g=graph(d,{tags:true,attachments:true,existing:false});
  assert.deepEqual(g.totals,{note:7,attachment:2,tag:2,missing:2,folder:0});
  assert.equal(g.memberships,3);
  assert.equal(g.byId.get(virtualId('tag','#Sea')).edges.length,2);
  assert.equal(g.byId.get('资料.pdf').edges.length,1);
  assert.equal(g.references,9);
  assert.equal(g.occurrences,14);
  assert.equal(g.missing,3);
  assert.equal(g.byId.get(virtualId('missing','待创建')).edges.reduce((s,e)=>s+e.count,0),6);
  assert.equal(g.byId.get(virtualId('missing','引力')).kind,'missing');
  assert.equal(g.byId.get(T).kind,'note');
  assert.equal(graph(d,{existing:true}).missing,0);
});
test('orphan filtering runs after file filters and before structural edges',()=>{
  const d=simple();d.tags={[Z]:['#single']};d.unresolved={[U]:{草稿:3}};
  assert.deepEqual(graph(d,{orphans:false}).vertices.map(v=>v.id).sort(),[S,T].sort());
  assert.equal(graph(d,{orphans:false,tags:true}).totals.note,3);
  assert.equal(graph(d,{orphans:false,existing:false}).totals.note,3);
  assert.equal(graph(d,{query:'file:潮汐',orphans:false,hierarchy:true}).vertices.length,0);
  assert.equal(graph(d,{orphans:false,hierarchy:true}).totals.note,2);
  d.resolved[Z]={[Z]:2};
  assert.ok(graph(d,{orphans:false}).byId.has(Z));
});
test('actual folder parents, empty directories and root are separate draggable vertices',()=>{
  const g=graph(simple(),{hierarchy:true});
  const f=p=>virtualId('folder',p);
  assert.equal(g.totals.folder,7);
  assert.ok(g.byId.has(f('空目录')));
  assert.equal(g.hierarchy,g.vertices.length-1);
  assert.deepEqual(g.edges.filter(e=>e.kind==='folder' && e.target.id===S).map(e=>e.source.id),[f('观察/海岸')]);
  assert.equal(g.references,2);
  assert.equal(g.occurrences,3);
  assert.equal(graph(simple(),{hierarchy:true,query:'path:观察'}).totals.folder,3);
  assert.equal(mapId(f('观察/海岸'),s=>s.replace('观察','日记')),f('日记/海岸'));
  assert.equal(mapId(virtualId('missing','观察'),()=>''),virtualId('missing','观察'));
  assert.equal(folderKey(S,1),'观察');
  assert.equal(folderKey(S,6),'观察/海岸');
  assert.equal(folderKey('引力.md',2),'');
});
test('file search supports phrases, sub-tags, exclusion and literal special characters',()=>{
  const match=compile('path:"Sea maps" -file:dead tag:waves');
  assert.ok(match.test('Sea Maps/wind.md','wind.md',['#waves/storm']));
  assert.ok(!match.test('Sea Maps/dead.md','dead.md',['#waves']));
  assert.ok(!match.test('Sea Maps/abc.md','abc.md',['#waves2']));
  assert.ok(compile('[] -x').test('[]/file','file',[]));
  assert.ok(compile('path:资料\\票据').test('资料/票据.pdf','票据.pdf',[]));
});
test('limits and duplicate paths fail visibly, never return a partial graph',()=>{
  assert.throws(()=>drain(buildNetwork(input(simple()),defaults(),new Map(),2)),/节点超过/);
  assert.throws(()=>drain(buildNetwork(input(simple()),defaults(),new Map(),100,1)),/连接超过/);
  const d=simple(); d.files.push(S);
  assert.throws(()=>graph(d),/重复路径/);
  const bad=simple();
  bad.resolved[S] = Object.assign(Object.create({[U]:3}),{[Z]:-1,[T]:Infinity});
  assert.equal(graph(bad).references,1);
});
test('center, repulsion, link attraction and target distance change independent physical terms',()=>{
  const run=(forces={},distance=200)=>{
    const d=simple();d.files=[S,T]; d.resolved={[S]:{[T]:1}};
    const g=graph(d);
    Object.assign(g.byId.get(S),{x:0,y:0});
    Object.assign(g.byId.get(T),{x:distance,y:0});
    drain(step(g,{...defaults(),folders:false,center:0,repel:0,pull:0,distance:100,...forces},1));
    return g.byId.get(T).x;
  };
  assert.equal(run(),200);
  assert.ok(run({center:60})<200);
  assert.ok(run({repel:80})>200);
  assert.ok(run({pull:70})<run({pull:10}));
  assert.ok(run({distance:280,pull:80})>200);
  assert.equal(run({distance:200,pull:80}),200);
});
test('pinned vertices remain fixed, cycles converge deterministically and no links mutate',()=>{
  const prefs={...defaults(),hierarchy:true,existing:false,tags:true,attachments:true};
  const positions=new Map([[S,{x:25,y:-15,fixed:true}],[virtualId('folder','原理'),{x:280,y:120,fixed:true}]]);
  const run=()=>{
    const g=graph(augmented(),prefs,positions);
    const edges=endpoints(g);
    const motion=new Relaxation(g);
    let n=0;
    do {
      assert.ok(n++<1000,'layout did not reach rest');
      drain(step(g,prefs,motion.heat));
    } while(!motion.settled(g.vertices,1));
    assert.deepEqual(endpoints(g),edges);
    for(const [id,p] of positions) {
      assert.equal(g.byId.get(id).x,p.x);assert.equal(g.byId.get(id).y,p.y);
    }
    assert.ok(g.vertices.every(v=>Number.isFinite(v.x) && Number.isFinite(v.y)));
    return g.vertices.map(v=>[v.id,v.x,v.y]);
  };
  assert.deepEqual(run(),run());
});
test('a partial large step can be cancelled without exposing half-applied coordinates',()=>{
  const g=graph(many(3200));
  const before=g.vertices.map(v=>[v.x,v.y]);
  const work=step(g,defaults(),1);
  for(let i=0;i<15;i++)assert.equal(work.next().done,false);
  work.return();
  assert.deepEqual(g.vertices.map(v=>[v.x,v.y]),before);
  for(const v of g.vertices) {v.x=v.y=0;}
  drain(step(g,defaults(),1));
  const b=extent(g.vertices);
  assert.ok(b.right>30 && b.left<-30);
});
test('turning grouping off removes the only folder force; no structural link is synthesized',()=>{
  const data=simple(); data.files=[S,'观察/海岸/潮汐二.md'];data.resolved={};
  const g=graph(data);
  const v=g.vertices[0],x=v.x;
  const params={...defaults(),center:0,pull:0,repel:0,folders:false};
  drain(step(g,params,1));assert.equal(v.x,x);
  drain(step(g,{...params,folders:true},1));assert.notEqual(v.x,x);
  assert.equal(g.edges.length,0);
});
function weight(hex,bg,opacity) {
  const rgb=s=>[1,3,5].map(i=>parseInt(s.slice(i,i+2),16)/255);
  const lin=v=>v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4);
  const avg=rgb(hex).map((x,i)=>lin(x*opacity+rgb(bg)[i]*(1-opacity)));
  const [r,g,b]=avg;
  const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b);
  const m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b);
  const s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
  const L=.2104542553*l+.793617785*m-.0040720468*s;
  const u=1.9779984951*l-2.428592205*m+.4505937099*s;
  const v=.0259040371*l+.7827717662*m-.808675766*s;
  const Y=([r,g,b])=>.2126*r+.7152*g+.0722*b+.05;
  const t=Y(avg)/Y(rgb(bg).map(lin));
  return {L,C:Math.hypot(u,v),h:Math.atan2(v,u)*180/Math.PI,contrast:t>1?t:1/t};
}
test('both edge hues have comparable luminance, contrast and chroma in both themes',()=>{
  for(const dark of [false,true]) for(const opacity of [edgeAlpha,1]) {
    const p=edgeTheme(dark);
    const a=weight(p.reference,p.page,opacity),b=weight(p.folder,p.page,opacity);
    const diff=Math.abs(a.h-b.h);
    assert.ok(Math.min(diff,360-diff)>140);
    assert.ok(Math.abs(a.L-b.L)<.015);
    assert.ok(Math.abs(a.C-b.C)<.005);
    assert.ok(a.contrast>=3 && b.contrast>=3);
    assert.ok(Math.abs(a.contrast/b.contrast-1)<.025);
  }
});

test('cooling never stops ongoing movement, and one fast vertex breaks the quiet streak',()=>{
  const g=graph(many(1200));
  const motion=new Relaxation(g);
  const v=g.vertices[0];
  v.vx=1;
  for(let i=0;i<300;i++)assert.equal(motion.settled(g.vertices,1),false);
  v.vx=0;
  for(let i=0;i<4;i++) assert.equal(motion.settled(g.vertices,1),false);
  v.vx=1;
  assert.equal(motion.settled(g.vertices,1),false);
  v.fixed=true;
  for(let i=0;i<5;i++) assert.equal(motion.settled(g.vertices,1),i===4);
});
test('topology distinguishes cache identity, count and rewiring with the same edge count',()=>{
  const d=simple(), g=graph(d);
  assert.equal(layoutChanged(g,graph(d)),false);
  d.resolved[S][T]++;
  assert.equal(layoutChanged(g,graph(d)),true);
  d.resolved[S]={[U]:2};
  assert.equal(layoutChanged(g,graph(d)),true);
});
