import assert from 'node:assert/strict';
import {join} from 'node:path';
import {writeFile} from 'node:fs/promises';
import {openBrowser,output,state} from './browser-kit.mjs';
import {assertConnected,freezeEvidence,mapTest,recordStrokes} from './graph-kit.mjs';
import {gallery,many,simple,S,T,U,Z} from './fixtures.mjs';
const browser=await openBrowser();
const report={browser:browser.version(),host:'Synthetic public API double',groups:[],strokes:[]};
const pass=msg=>{console.log('PASS',msg);report.groups.push(msg);};
const folder=p=>'\0folder:'+p;
const fixture=()=>{
  const data=gallery();
  data.resolved[S]['观察/海岸/风浪.md']=2;
  data.resolved['观察/海岸/沙丘.md']={[S]:1};
  return data;
};
const openTest=async(data,options={})=>{
  const t=await mapTest(browser,data,options);
  await t.settle();
  assert.equal((await t.snapshot()).mode,'graph');
  return t;
};
async function continuous(touch,dark) {
  const t=await openTest(fixture(),{w:1200,h:750,touch,dark,dpr:touch?2:1});
  const {page,tick,settings,check,close,settle,drag,point,snapshot,activate}=t;
  assert.equal((await snapshot()).prefs.clickOpen,!touch);
  assert.equal((await snapshot()).hierarchy,0);
  assert.equal((await snapshot()).fit,true);
  await settings();await check('hierarchy',true);await close();await settle();
  // A manual pause provides a stationary control for verifying exact
  // non-dragged coordinates. Automatic wake is covered separately.
  await activate('simulate');
  assert.equal((await snapshot()).prefs.paused,true);
  const base=await snapshot();
  assert.equal(base.hierarchy,28);assert.equal(base.edges,9);
  await t.image(dark?'free-dark':'free-overview');
  await recordStrokes(page);await tick();
  const data=await freezeEvidence(page);
  const first=await assertConnected(t,S,null,dark);
  assert.equal(first.connected.filter(e=>e.key[2]==='reference').length,6);
  assert.equal(first.connected.filter(e=>e.key[2]==='folder').length,1);
  assert.equal(new Set(first.connected.map(e=>e.color)).size,2);
  assert.ok(Math.abs(first.connected[0].alpha-.86)<1e-5);
  const legend=await page.locator('.bf-legend span').evaluateAll(all=>all.map(el=>{
    const css=getComputedStyle(el,'::before');
    return [el.textContent,css.borderTopStyle,css.borderTopColor,css.opacity];
  }));
  assert.deepEqual(legend.map(row=>row[0]),['双链','层级']);
  assert.ok(legend.every(row=>row[1]==='solid' && Number(row[3])===.86));
  assert.notEqual(legend[0][2],legend[1][2]);
  assert.equal(legend[0][2],dark?'rgb(113, 180, 255)':'rgb(24, 107, 197)');
  assert.equal(legend[1][2],dark?'rgb(244, 154, 100)':'rgb(182, 73, 2)');
  for (const [id,delta] of [[S,{x:90,y:60}],[folder('观察/海岸'),{x:-65,y:34}]]) {
    if (id!==S) {
      // Compare defaults without carrying the previous note's highlight into its parent.
      if (touch) await page.touchscreen.tap(96,115); else await page.mouse.click(96,115);
      await tick();
    }
    const original=await assertConnected(t,id,null,dark);
    let last=original.frame;
    const frames=[];
    const peer=await point(T);
    const coords=await page.evaluate(()=>qa.map.graph.vertices.map(v=>[v.id,v.x,v.y]));
    await drag(id,delta,async(progress,up)=>{
      const seen=await assertConnected(t,id,original,dark);
      assert.ok(seen.frame>last);
      last=seen.frame;
      for (const dim of ['x','y']) assert.ok(Math.abs(seen.at[dim]-original.at[dim]-delta[dim]*progress)<1.5);
      const still=await snapshot();
      assert.equal(still.prefs.hierarchy,true);assert.equal(still.prefs.references,true);
      assert.equal(still.x,base.x);assert.equal(still.y,base.y);
      assert.equal(still.opened.length,0);
      assert.equal(still.edges,9);assert.equal(still.hierarchy,28);
      assert.deepEqual(await point(T),peer);
      frames.push({progress,up,x:seen.at.x,y:seen.at.y,lines:seen.connected.length});
    });
    assert.deepEqual(await page.evaluate(id=>qa.map.graph.vertices.filter(v=>v.id!==id).map(v=>[v.id,v.x,v.y]),id),coords.filter(row=>row[0]!==id));
    assert.ok((await point(id)).fixed);
    assert.equal(await page.evaluate(()=>JSON.stringify(qa.data)),data);
    report.strokes.push({touch,dark,vertex:id,frames,edges:original.connected});
  }
  const positions=await t.fingerprint();
  await activate('plus');await activate('minus');await activate('fit');
  assert.equal(await t.fingerprint(),positions);
  assert.equal((await snapshot()).fit,true);
  assert.equal((await snapshot()).opened.length,0);
  const pins=[await point(S),await point(folder('观察/海岸'))];
  await activate('simulate');await settle();
  assert.deepEqual(await point(S),pins[0]);assert.deepEqual(await point(folder('观察/海岸')),pins[1]);
  await activate('tree-mode');
  await activate('expand-all');
  assert.equal((await snapshot()).fit,true);
  await activate('graph-mode');await settle();
  assert.deepEqual(await point(S),pins[0]);assert.deepEqual(await point(folder('观察/海岸')),pins[1]);
  await settings(3);await activate('unpin-all');await close();await settle();
  assert.equal((await snapshot()).pins.length,0);
  await t.end();
  pass((touch?'touch dark':'mouse light')+' · 5 move frames and release for note and folder, exact solid endpoints, immutable data, pins and camera');
}
async function desktop() {
  const t=await openTest(simple(),{w:1280,h:800});
  const {page,tick,activate,coords,snapshot,close,fingerprint,ready,check,settings,settle}=t;
  const before=await fingerprint();
  const c=await coords(S);
  await page.mouse.move(c.x,c.y);await tick();
  assert.equal((await snapshot()).hover,S);
  await page.mouse.click(c.x,c.y,{button:'right'});await tick();
  assert.equal((await snapshot()).selected,S);
  assert.equal((await snapshot()).opened.length,0);
  await activate('trace');assert.equal((await snapshot()).selected,S);
  await activate('neighbors');assert.equal(await fingerprint(),before);
  await activate('open-note');assert.deepEqual((await snapshot()).opened,[S]);
  await close(); await activate('fit');
  await page.keyboard.down('Shift'); await t.clickNode(T); await page.keyboard.up('Shift');
  assert.equal((await snapshot()).opened.length,1);assert.equal((await snapshot()).selected,T);
  await close();await t.clickNode(U);
  assert.deepEqual((await snapshot()).opened,[S,U]);
  await close();
  await page.keyboard.press('Control+f');
  await page.locator('.bf-field').fill('引力');
  assert.equal(await t.command('result').count(),2);
  await t.command('result').filter({hasText:'原理/引力.md'}).click();
  await tick();assert.equal((await snapshot()).selected,T);
  await page.evaluate(path=>qa.launch(path),U);await ready();
  assert.equal((await snapshot()).selected,U);
  await close();
  await page.mouse.move(200,255);await page.mouse.wheel(0,-140);await tick();
  const zoom=await snapshot();await activate('minus');
  assert.ok((await snapshot()).scale<zoom.scale);
  await page.locator('canvas').focus();await page.keyboard.press('ArrowLeft');await page.keyboard.press('0');await tick();
  assert.equal((await snapshot()).fit,true);assert.equal(await fingerprint(),before);
  await settings(2);await check('clickOpen',false);await close();
  await t.clickNode(Z);assert.equal((await snapshot()).opened.length,2);await close();
  await page.evaluate(()=>qa.ribbon());await ready();
  assert.equal(await page.locator('.bf-map').count(),1);
  for(let i=0;i<8;i++) {
    await page.evaluate(()=>qa.close());assert.equal((await snapshot()).handlers,0);
    await page.evaluate(()=>qa.launch());await ready();
    assert.equal((await snapshot()).handlers,7);
  }
  await page.evaluate(()=>qa.disable());assert.equal((await snapshot()).handlers,0);
  await page.evaluate(()=>qa.launch());await settle();
  assert.equal((await snapshot()).prefs.clickOpen,true);
  assert.deepEqual((await snapshot()).registrations,['branchwise-folder-map-view','branchwise-folder-map-view']);
  await t.end();
  pass('command and ribbon, hover, right-click, Shift-click, direct open, keyboard, two paths with duplicate names, 8 reopen cycles, disable and re-enable');
}
async function filtering() {
  const d=simple();
  d.files.push('附件/海图.png','附件/手册.pdf');
  d.resolved[S]['附件/海图.png']=3;
  d.tags={[S]:['#海岸','#海岸','#观测/气候'],[Z]:['#海岸']};
  d.unresolved={[T]:{未建:2},[U]:{未建:3}};
  const t=await openTest(d);
  const {page,snapshot,settle,activate,check,close,fill,settings,point,drag}=t;
  await settings();
  assert.equal((await snapshot()).visible,4);
  await check('tags',true);
  assert.equal((await snapshot()).tags,3);assert.equal((await snapshot()).totals.tag,2);
  await check('attachments',true);await check('existing',false);
  let s=await snapshot();
  assert.equal(s.visible,9);assert.equal(s.edges,3);assert.equal(s.count,6);
  assert.equal(s.missing,2);assert.equal(s.totals.missing,1);
  await check('orphans',false);s=await snapshot();
  assert.equal(s.visible,8);assert.equal(s.totals.attachment,1);
  await check('references',false);await settle();
  assert.equal((await snapshot()).metrics.drawn,5);
  await close();
  await drag(S,{x:65,y:45});
  assert.equal((await snapshot()).metrics.drawn,5);
  await settings();await check('references',true);
  await check('orphans',true);await close();await settle();
  for(const id of ['\0missing:未建','\0tag:#海岸','附件/海图.png']) {
    await t.clickNode(id);assert.equal((await snapshot()).selected,id);
    assert.equal(await t.command('open-note').count(),0);
    await close();
    await drag(id,{x:30,y:24});
    assert.equal((await point(id)).fixed,true);
    assert.equal((await snapshot()).opened.length,0);
  }
  await settings();
  await fill('query','tag:海岸 -path:观察');
  assert.equal((await snapshot()).totals.note,1);
  await fill('query','不存在的路径');await settle();
  assert.equal((await snapshot()).visible,0);
  assert.match(await page.locator('.bf-toast').textContent(),/没有符合/);
  await fill('query','');
  await check('tags',false);await check('attachments',false);await check('existing',true);
  assert.equal((await snapshot()).visible,4);
  await fill('depth',2);assert.equal((await point(S)).group,'观察/海岸');
  await check('folders',false);assert.equal((await snapshot()).prefs.folders,false);
  await settings(1);
  await activate('add-rule');await fill('rule','tag:海岸');await fill('color','#9900dd');
  assert.equal((await point(S)).color,'#9900dd');assert.equal((await point(Z)).color,'#9900dd');
  assert.equal((await point(T)).color,undefined);
  await activate('add-rule');await fill('rule','path:观察',1);
  const next=await t.option('color',1).inputValue();
  assert.equal((await point(S)).color,'#9900dd');
  await activate('raise-rule',1);assert.equal((await point(S)).color,next);
  await activate('cycle-color');assert.notEqual((await point(S)).color,next);
  await activate('remove-rule');assert.equal((await point(S)).color,'#9900dd');
  await activate('reset-settings');
  assert.equal((await snapshot()).prefs.rules.length,0);
  assert.ok((await point(S)).fixed,'resetting preferences does not erase pins');
  await close();await settle();await t.end();
  pass('all file toggles, tag search, hidden references stay hidden during drag, no phantom open/create, attachment, tag and missing drags, ordered color groups');
}
async function appearance() {
  const t=await openTest(fixture(),{w:1200,h:750,touch:true,dpr:2,dark:true});
  const {page,snapshot,settings,activate,check,fill,close,settle,point,fingerprint}=t;
  await settings(2);
  const initial=await snapshot();
  await check('arrows',true);assert.equal((await snapshot()).metrics.arrows,9);
  await check('labels',false);assert.equal((await snapshot()).labels,0);
  await check('labels',true);
  await fill('opacity',0);assert.equal((await snapshot()).labels,0);
  await fill('opacity',68);assert.equal((await snapshot()).metrics.alpha,.68);
  await fill('font',9);assert.ok((await snapshot()).metrics.font<initial.metrics.font);
  await fill('threshold',160);assert.ok((await snapshot()).labels<initial.labels);
  await fill('threshold',0);await fill('opacity',90);await fill('font',11);
  const r=await page.evaluate(path=>{const m=qa.map;return m.renderer.xy[m.graph.byId.get(path).index*3+2];},S);
  await fill('size',165);
  assert.ok(await page.evaluate(({r,S})=>{const m=qa.map;return m.renderer.xy[m.graph.byId.get(S).index*3+2]>r;},{r,S}));
  await fill('width',2);assert.ok((await snapshot()).metrics.line>initial.metrics.line);
  await t.image('free-display');
  await close();
  const before=await fingerprint();
  for(let i=0;i<8;i++)await activate('minus');
  const small=await snapshot();assert.ok(small.labels<initial.labels);
  assert.equal(small.metrics.arrows,0);
  for(let i=0;i<12;i++)await activate('plus');
  assert.equal((await snapshot()).metrics.font,Math.round(11*(.78+.22*(await snapshot()).scale**.84)));
  assert.equal(await fingerprint(),before);
  await activate('fit');await settings(3);
  for (const [name,value] of [['center',55],['repel',66],['pull',32],['distance',156]]) {
    const old=await point(S);await fill(name,value);await settle();
    assert.equal((await snapshot()).prefs[name],value);
    assert.notDeepEqual(await point(S),old);
  }
  const slider=t.option('center');
  const rect=await slider.boundingBox();
  await page.touchscreen.tap(rect.x+rect.width*.78,rect.y+rect.height/2);await t.tick();
  assert.equal((await snapshot()).prefs.center,55,'a track tap must not change a touch range');
  await t.touch('touchStart',[{x:rect.x+rect.width*.4,y:rect.y+rect.height/2}]);
  await t.touch('touchMove',[{x:rect.x+rect.width*.68,y:rect.y+rect.height/2}]);
  await t.touch('touchEnd');
  assert.ok((await snapshot()).prefs.center>55);
  await activate('restart-layout');await close();await settle();
  assert.ok((await snapshot()).fit);
  await activate('simulate');assert.equal((await snapshot()).prefs.paused,true);
  await activate('simulate');assert.ok((await snapshot()).frames>0);
  await activate('simulate');assert.equal((await snapshot()).frames,0);
  await t.end();
  pass('arrows, adaptive text, visibility, opacity, fade, font, node size, line width, four forces, touch range, restart, pause and zoom invariance');
}
async function touchPriority() {
  const t=await openTest(simple(),{w:1200,h:750,touch:true,dpr:2});
  const {page,snapshot,touch,coords,activate,close,settings,check,point,tick,settle}=t;
  const original=await t.fingerprint();
  const before=await snapshot();
  await touch('touchStart',[{x:85,y:160}]);
  await touch('touchMove',[{x:127,y:187}]);
  await touch('touchMove',[{x:168,y:205}]);
  await touch('touchEnd');
  let after=await snapshot();
  assert.ok(Math.abs(after.x-before.x-83)<1 && Math.abs(after.y-before.y-45)<1);
  assert.equal(after.selected,undefined);
  assert.equal(await t.fingerprint(),original);
  await activate('fit');
  const p=await coords(S);
  await touch('touchStart',[p,{x:p.x+125,y:p.y}]);
  await touch('touchMove',[{x:p.x-45,y:p.y},{x:p.x+170,y:p.y}]);
  await touch('touchEnd');
  after=await snapshot();
  assert.ok(after.scale>before.scale*1.2);
  assert.equal(after.pins.length,0);
  assert.equal(after.selected,undefined);
  assert.equal(after.opened.length,0);
  assert.equal(await t.fingerprint(),original);
  await activate('fit');
  await touch('touchStart',[p]);
  await touch('touchMove',[{x:p.x+35,y:p.y-20}]);
  const fixed=await point(S);
  assert.equal(fixed.fixed,true);
  await touch('touchStart',[{x:p.x+35,y:p.y-20},{x:p.x+155,y:p.y-20}]);
  await touch('touchMove',[{x:p.x+5,y:p.y-30},{x:p.x+185,y:p.y-10}]);
  await touch('touchEnd');
  assert.deepEqual(await point(S),fixed);
  assert.equal((await snapshot()).opened.length,0);
  assert.ok((await snapshot()).scale>before.scale*1.15);
  await settle();await activate('fit');
  await t.clickNode(T);after=await snapshot();
  assert.equal(after.selected,T);assert.equal(after.opened.length,0);
  await activate('open-note');assert.deepEqual((await snapshot()).opened,[T]);
  await close();await settings(2);await check('clickOpen',true);await close();
  await t.drag(U,{x:-45,y:26});assert.deepEqual((await snapshot()).opened,[T]);
  await t.clickNode(U);assert.deepEqual((await snapshot()).opened,[T,U]);
  await close();await activate('fit');
  const a=await coords(T);
  await touch('touchStart',[a]);await touch('touchCancel');
  assert.deepEqual((await snapshot()).opened,[T,U]);
  for(const [width,height] of [[750,1200],[390,760],[320,640],[760,390],[800,530]]) {
    await page.setViewportSize({width,height});await tick();
    await settings();await settle();
    const issues=await page.evaluate(()=>[...document.querySelectorAll('.bf-toolbar button,.bf-section > button,.bf-panel-header button')]
      .filter(b=>{const r=b.getBoundingClientRect();return r.left<-.5 || r.right>innerWidth+.5 || r.width<35 || r.height<36;})
      .map(b=>b.dataset.command));
    assert.deepEqual(issues,[],'narrow control bounds at '+width);
    if(width===390)await t.image('free-narrow');
    await close();
  }
  await t.end();
  pass('CDP touch · one-finger background pan, two-finger pinch starting on a node, node drag then pinch, cancelled press, tap and opt-in direct open, portrait/landscape');
}
async function updates() {
  const t=await openTest(simple(),{w:1100,h:700,touch:true});
  const {page,ready,settle,settings,check,close,point,activate,drag,snapshot}=t;
  await settings();await check('hierarchy',true);await close();await settle();
  await drag(folder('观察/海岸'),{x:-35,y:55});
  await drag(S,{x:55,y:-44});
  const p=await point(S), f=await point(folder('观察/海岸'));
  const next=simple(), moved=S.replace('观察','档案');
  next.files=next.files.map(x=>x===S?moved:x);
  const sync=async()=>{await page.waitForTimeout(230);await ready();};
  await page.evaluate(d=>{
    qa.setData(d);
    qa.emit('v:rename',qa.file('档案'),'观察');
    for(let i=0;i<500;i++)qa.emit('m:resolve');
  },state(next));
  await sync();
  assert.equal((await snapshot()).selected,moved);
  assert.equal((await snapshot()).edges,0);
  assert.deepEqual(await point(moved),{...p,group:'档案'});
  assert.deepEqual(await point(folder('档案/海岸')),f);
  assert.equal(await page.evaluate(p=>qa.map.graph.byId.has(p),S),false);
  next.resolved={[moved]:{[T]:7}};
  await page.evaluate(d=>{qa.setData(d);qa.emit('m:changed');qa.emit('m:resolved');},state(next));
  await sync();assert.equal((await snapshot()).count,7);
  await settings();await check('existing',false);await close();await settle();
  await page.evaluate(path=>{qa.data.unresolved={[path]:{新笔记:1}};qa.emit('m:resolved');},moved);
  await sync();assert.equal((await snapshot()).totals.missing,1);
  next.files.push('新笔记.md');next.resolved[moved]['新笔记.md']=1;
  await page.evaluate(d=>{qa.setData(d);qa.emit('v:create');qa.emit('m:resolved');},state(next));
  await sync();assert.equal((await snapshot()).totals.missing,0);assert.equal((await snapshot()).count,8);
  next.files=next.files.filter(path=>path!==moved);
  await page.evaluate(({d,moved})=>{qa.setData(d);qa.emit('v:delete',{path:moved});}, {d:state(next),moved});
  await sync();
  assert.equal((await snapshot()).pins.includes(moved),false);
  assert.equal((await snapshot()).edges,0);
  assert.equal((await snapshot()).selected,undefined);
  await page.evaluate(()=>{qa.data.tree.children.push(qa.data.tree.children[0]);qa.emit('v:create');});
  await sync();
  assert.match(await page.locator('.bf-error').textContent(),/重复路径/);
  await page.evaluate(d=>qa.setData(d),state(simple()));await activate('retry');await settle();
  assert.equal((await snapshot()).totals.note,4);
  await t.end();
  pass('external folder rename with pins, metadata storm, unresolved target becoming a note, deletion, explicit error and recovery');
}
async function directedDrag() {
  const t=await openTest(fixture(),{w:1160,h:780,touch:true,dpr:2});
  const {page,tick,settings,check,close,settle,snapshot,drag,ready}=t;
  await settings(0);await check('hierarchy',true);
  await settings(2);await check('arrows',true);await close();await settle();
  await recordStrokes(page);await tick();
  const original=await freezeEvidence(page);
  const p=await t.point(S);
  let count=0;
  await drag(S,{x:43,y:60},async(progress,up)=>{
    if (progress===.4 && !up) {
      await page.evaluate(()=>{qa.emit('m:changed');qa.emit('m:resolved');});
      await page.waitForTimeout(250);
    }
    const observed=await page.evaluate(S=>{
      const m=qa.map,g=m.graph,v=g.byId.get(S),xy=m.renderer.xy;
      const evidence=[];
      for(const e of v.edges) {
        const a=m.camera.toScreen(e.source),b=m.camera.toScreen(e.target);
        const color=e.kind==='folder'?'#b64902':'#186bc5';
        const r=xy[e.target.index*3+2];
        const found=strokeProbe.strokes.some(l=>l.color===color && !l.dash.length &&
          l.path.some(line=>{
            const d=Math.hypot(line.end[0]-b.x,line.end[1]-b.y);
            const origin=Math.hypot(line.start[0]-a.x,line.start[1]-a.y);
            if(origin>.001) return false;
            return e.kind==='folder'?d<.001:Math.abs(d-r-.7)<.002 &&
              (e.paired ? line.type==='quadraticCurveTo' : line.type==='lineTo');
          }));
        evidence.push([e.kind,found,e.source.id,e.target.id]);
      }
      return {same:g===preservedGraph,arrows:m.renderer.metrics.arrows,evidence};
    },S);
    assert.ok(observed.same,'must queue cache changes until release');
    assert.ok(observed.arrows>0);
    for(const row of observed.evidence) assert.ok(row[1],JSON.stringify(row));
    assert.equal(observed.evidence.length,7);count++;
  });
  assert.equal(count,6);
  const pin=await t.point(S);
  assert.notEqual(pin.x,p.x);
  await page.waitForTimeout(230);await ready();
  assert.ok(await page.evaluate(()=>qa.map.graph!==preservedGraph),'pending cache refresh must finish');
  assert.deepEqual(await t.point(S),pin);
  assert.equal((await snapshot()).edges,9);
  assert.equal(await page.evaluate(()=>JSON.stringify(qa.data)),original);
  await t.end();
  pass('arrow tips on incoming, outgoing, reciprocal and same-folder links follow touch drag, cache change queued until release');
}
// A file sync can arrive between the first and last pointer samples. A stale
// graph may remain on screen for the gesture, but its old ID must not be pinned.
async function inFlightChanges() {
  const t=await openTest(simple(),{w:1100,h:700,touch:true});
  const {page,ready,settle,settings,check,close,point,drag,snapshot,touch}=t;
  await settings();await check('hierarchy',true);await close();await settle();
  await recordStrokes(page);await t.tick();
  const moved=S.replace('观察','档案');
  const next=simple();
  next.files=next.files.map(x=>x===S?moved:x);
  next.resolved={[moved]:{[T]:2},[T]:{[moved]:1}};
  const sync=async()=>{await page.waitForTimeout(260);await ready();};
  await freezeEvidence(page);
  const first=await assertConnected(t,S,null,false);
  let finalPosition;
  await drag(S,{x:54,y:30},async(progress,up)=>{
    if(progress===.4) {
      await page.evaluate(d=>{qa.setData(d);qa.emit('v:rename',qa.file('档案'),'观察');qa.emit('m:resolved');},state(next));
      await page.waitForTimeout(225);
    }
    await assertConnected(t,S,first,false);
    if(up) finalPosition=await point(S);
  });
  await sync();
  const after=await snapshot();
  assert.equal(after.selected,moved);
  assert.deepEqual(after.pins,[moved],'late pointer moves must not re-pin a renamed path');
  assert.deepEqual(await point(moved),{...finalPosition,group:'档案'});
  assert.equal(after.count,3);
  // Long press before movement must not lose the eventual target at refresh.
  const p=await t.coords(moved);
  await freezeEvidence(page);
  await touch('touchStart',[p]);
  await page.evaluate(()=>qa.emit('m:resolved'));
  await page.waitForTimeout(240);
  assert.ok(await page.evaluate(()=>qa.map.graph===preservedGraph),'defer a rebuild while the finger is still down');
  await touch('touchMove',[{x:p.x+35,y:p.y+18}]);await touch('touchEnd');
  const latest=await point(moved);
  assert.notEqual(latest.x,finalPosition.x);
  await sync();
  assert.deepEqual(await point(moved),latest);
  const removed=simple();removed.files=removed.files.filter(k=>k!==S);removed.resolved={};
  await drag(moved,{x:-60,y:-30},async progress=>{
    if(progress===.4) await page.evaluate(({d,path})=>{
      qa.setData(d);qa.emit('v:delete',{path});qa.emit('m:resolved');
    },{d:state(removed),path:moved});
  });
  await sync();
  assert.deepEqual((await snapshot()).pins,[],'deleted file cannot be pinned by a late pointer move');
  assert.equal((await snapshot()).selected,undefined);
  await page.evaluate(d=>{qa.setData(d);qa.emit('v:create');qa.emit('m:resolved');},state(next));
  await sync();
  assert.equal((await point(moved)).fixed,false);
  assert.equal((await snapshot()).opened.length,0);
  await t.end();
  pass('folder rename and deletion mid-drag, delayed movement after pressing, no stale pin on path reuse');
}
async function mouseHold() {
  const t=await openTest(many(3400),{w:1100,h:700});
  const {page,tick,snapshot}=t;
  const id=await page.evaluate(()=>{
    const m=qa.map,c=m.camera,r=m.renderer;
    if(r.metrics.candidates<=r.metrics.drawn) throw Error('overview must sample');
    const displayed=new Set(r.displayed);
    return m.graph.vertices.find(v=>{
      const p=c.toScreen(v);
      return !r.groupAt(p) && r.hit(m.graph,p)===v && v.edges.some(e=>!displayed.has(e)) &&
        p.x>100 && p.y>100 && p.x<c.w-120 && p.y<c.h-120;
    })?.id;
  });
  assert.ok(id);
  const p=await t.coords(id);
  await page.mouse.move(p.x,p.y);await tick();
  assert.equal((await snapshot()).hover,id);
  await page.evaluate(id=>{
    const m=qa.map,v=m.graph.byId.get(id);
    window.hoverEdges=m.renderer.displayed.filter(e=>e.source===v||e.target===v);
    if(hoverEdges.length!==v.edges.length)throw Error('invalid starting sample');
  },id);
  const intact=async()=>assert.ok(await page.evaluate(()=>hoverEdges.every(e=>qa.map.renderer.displayed.includes(e))),
    'mouse press must not drop previously highlighted edges before dragging');
  await page.mouse.down();await tick();await intact();
  for(const fraction of [.25,.5,.75,1]){
    await page.mouse.move(p.x+56*fraction,p.y+38*fraction);
    await tick();await intact();
  }
  await page.mouse.up();await tick();await intact();
  assert.equal((await t.point(id)).fixed,true);
  assert.equal((await snapshot()).opened.length,0);
  await t.end();
  pass('desktop sampled overview preserves the hovered incident set from mouse down through release');
}
try {
  await mouseHold();
  await inFlightChanges();
  await directedDrag();
  await continuous(false,false);
  await continuous(true,true);
  await desktop();
  await filtering();
  await appearance();
  await touchPriority();
  await updates();
  await writeFile(join(output,'graph.json'),JSON.stringify(report,null,2)+'\n');
} finally { await browser.close(); }
