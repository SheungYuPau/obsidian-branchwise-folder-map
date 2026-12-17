import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {openBrowser,harness,output,state} from './browser-kit.mjs';
import {simple,gallery,complex,many,S,T,U,Z} from './fixtures.mjs';

const browser=await openBrowser();
const results={browser:browser.version(),environment:'Chromium · public API double · synthetic resolvedLinks',checks:[]};
const pass=name=>{results.checks.push(name); console.log('PASS',name)};
const next = async t => {await t.page.waitForTimeout(225); await t.ready();};

async function desktop() {
  const t=await harness(browser,simple());
  const {page,snapshot,activate,command,clickNode,ready,find,fingerprint}=t;
  let s=await snapshot();
  assert.equal(s.visible,6); assert.equal(s.total,11); assert.equal(s.notes,4); assert.equal(s.edges,2);
  assert.equal(s.count,3); assert.ok(s.fit); assert.deepEqual(s.arrows,[]);
  await t.image('small-start');
  await clickNode('观察',true); assert.equal((await snapshot()).visible,7);
  await clickNode('观察/海岸',true); assert.equal((await snapshot()).visible,8);
  await clickNode('观察',true); assert.equal((await snapshot()).visible,6);
  await clickNode('观察',true); assert.equal((await snapshot()).visible,8);
  await activate('collapse-all'); assert.equal((await snapshot()).visible,6);
  pass('collapsed skeleton and local toggles preserve descendant choices');
  await find(S); await activate('result');
  assert.equal((await snapshot()).arrows.length,0);
  await activate('neighbors');
  const local=await snapshot();
  assert.equal(local.selected,S);
  assert.equal(local.arrows.length,2);
  assert.ok(local.visible < local.total);
  assert.ok(await page.evaluate(({S,T,U})=>qa.map.layout.byPath.has(S) && qa.map.layout.byPath.has(T) && !qa.map.layout.byPath.has(U),{S,T,U}));
  await activate('collapse-all');
  pass('reveal all linked notes with one action, unrelated folders stay folded');

  await activate('links');
  s=await snapshot();
  assert.equal(s.arrows.length,2);
  assert.ok(s.arrows.every(a=>a.at(-1)));
  assert.match(await page.locator('.bf-summary').innerText(),/2 条有向边 · 3 次引用/);
  await t.image('small-summary');
  await page.locator('[data-command=group]').filter({hasText:'观察 → 原理'}).click();
  await ready();
  assert.equal(await command('show-end').count(), 2);
  assert.match(await command('show-end').first().innerText(), /观察\/海岸\/潮汐.md/);
  assert.match(await command('show-end').last().innerText(), /原理\/引力.md/);
  assert.match(await page.locator('.bf-panel-body').innerText(),/端点已折叠/);
  assert.equal((await snapshot()).arrows.length,0);
  await activate('trace');
  s=await snapshot(); assert.deepEqual(s.arrows,[[S,T,2,'cross',false]]);
  await t.image('small-pair');
  await activate('open-end',1);assert.deepEqual((await snapshot()).opened,[T]);
  await activate('show-end',0);s=await snapshot();
  assert.equal(s.selected,S);assert.equal(s.arrows.length,2);
  assert.ok(s.arrows.some(a=>a[3]==='in')&&s.arrows.some(a=>a[3]==='out'));
  await activate('filter-in');assert.deepEqual((await snapshot()).arrows,[[T,S,1,'in',false]]);
  await activate('filter-out');assert.deepEqual((await snapshot()).arrows,[[S,T,2,'out',false]]);
  await activate('open-note');assert.deepEqual((await snapshot()).opened,[T,S]);
  await activate('close-panel');
  pass('directional aggregate → two full paths → reveal pair → inbound/outbound → existing file jump');

  await activate('expand-all'); s=await snapshot();
  assert.equal(s.visible,s.total); assert.ok(s.fit);
  const before=await fingerprint();
  await t.image('small-expanded');
  const r=await page.locator('canvas').boundingBox();
  const x=Math.floor(r.x+r.width*0.73),y=Math.floor(r.y+r.height*.39);
  await page.mouse.move(x,y);
  await page.mouse.wheel(0,-165);
  await page.waitForFunction(k=>window.qa.map.camera.scale>k,s.scale);
  await ready(); const zoomed=await snapshot();
  assert.ok(Math.abs((x-r.x-zoomed.x)/zoomed.scale - (x-r.x-s.x)/s.scale)<0.1);
  assert.ok(Math.abs((y-r.y-zoomed.y)/zoomed.scale - (y-r.y-s.y)/s.scale)<0.1);
  await page.mouse.down(); await page.mouse.move(x+65,y+45,{steps:5}); await page.mouse.up();
  await ready();const dragged=await snapshot();
  assert.ok(Math.abs(dragged.x-zoomed.x-65)<1.1);
  assert.equal(dragged.selected,undefined);
  await activate('minus'); await activate('plus'); await activate('actual');
  assert.equal((await snapshot()).scale,1);
  await activate('fit'); assert.ok((await snapshot()).fit);
  assert.equal(await fingerprint(),before);
  pass('one-click expand and fit, anchored wheel, mouse pan, zoom buttons, identical world coordinates');

  await find('引力'); assert.equal(await command('result').count(),2);
  await page.getByRole('button',{name:U,exact:true}).click(); await ready();
  assert.equal((await snapshot()).selected,U);
  assert.equal((await snapshot()).arrows.length,0);
  await activate('open-note'); assert.equal((await snapshot()).opened.at(-1),U);
  await page.locator('canvas').focus();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+f');
  await page.locator('.bf-search').fill(S);await command('result').first().waitFor();
  await page.keyboard.press('Enter');await ready();
  assert.equal((await snapshot()).selected,S);
  pass('duplicate names are independent, keyboard search goes to the exact file');

  const moved = '迁入/海岸/潮汐.md', changed = simple();
  changed.files=changed.files.map(p=>p===S?moved:p);
  changed.resolved={[moved]:{[T]:5},[T]:{[moved]:1}};
  await page.evaluate(next=>{
    qa.setData(next);
    qa.emit('v:rename',qa.file('迁入'),'观察');
    for(let i=0;i<50;i++)qa.emit('m:resolve');
    qa.emit('m:resolved');
  },state(changed));
  await next(t);
  s=await snapshot();
  assert.equal(s.selected,moved); assert.equal(s.count,6);
  assert.equal(await page.evaluate(old=>qa.map.tree.byPath.has(old),S),false);
  assert.ok(s.arrows.some(a=>a[0]===moved && a[1]===T && a[2]===5));
  const original=await fingerprint();
  await page.evaluate(({moved,T})=>{
    qa.data.resolved={[moved]:{[T]:7}};
    qa.emit('m:resolved');
  },{moved,T});
  await next(t);
  assert.equal((await snapshot()).count,7);assert.equal(await fingerprint(),original);
  const vanished={...changed,files:changed.files.filter(p=>p!==moved),resolved:{}};
  await page.evaluate(s=>qa.setData(s),state(vanished));
  await activate('open-note');
  s=await snapshot();
  assert.equal(s.opened.at(-1),U);assert.equal(s.selected,undefined);assert.equal(s.count,0);
  assert.equal(s.notes,3);
  await page.evaluate(d=>{qa.setData(d);qa.emit('v:create');qa.emit('v:delete');qa.emit('m:resolved');},state(simple()));
  await next(t);
  assert.equal((await snapshot()).notes,4);
  pass('external folder move, sync burst, metadata-only change, disappearing file, delete + create');

  await page.evaluate(async path=>{await Promise.all([qa.launch(path),qa.launch(path)]);},Z);
  await ready(); assert.equal((await snapshot()).selected,Z);
  assert.equal(await page.locator('.bf-map').count(),1);
  for (let i=0;i<12;i++) {
    await page.evaluate(()=>qa.close());
    assert.equal((await snapshot()).handlers,0);
    await page.evaluate(()=>qa.launch());
    await ready();
    assert.equal((await snapshot()).handlers,6);
  }
  await page.evaluate(()=>qa.disable());
  assert.equal(await page.locator('.bf-map').count(),0);
  assert.equal((await snapshot()).handlers,0);
  await page.evaluate(()=>qa.launch());await ready();
  assert.equal((await snapshot()).visible,6);
  assert.deepEqual((await snapshot()).registrations,['branchwise-folder-map-view','branchwise-folder-map-view']);
  pass('map command reuse, current note, 12 close/reopen cycles and mock disable/re-enable cleanup');
  await t.end();
}

async function tablet() {
  const t=await harness(browser,gallery(),{w:1200,h:750,touch:true,dpr:2,dark:true});
  const {page,snapshot,activate,gesture,fingerprint}=t;
  await activate('expand-all');
  let s=await snapshot();
  assert.ok(s.fit);assert.equal(s.visible,s.total);
  const before=await fingerprint();
  await t.image('tablet-dark');
  await gesture([[[460,330]],[[485,352]],[[548,386]],[]]);
  const dragged=await snapshot();
  assert.ok(Math.abs(dragged.x-s.x-88)<3&&Math.abs(dragged.y-s.y-56)<3);
  assert.equal(dragged.selected,undefined);
  await gesture([[[500,390],[700,390]],[[465,390],[735,390]],[[420,390],[780,390]],[]]);
  const enlarged=await snapshot();
  assert.ok(Math.abs(enlarged.scale/dragged.scale-1.8)<.03);
  const top = (await page.locator('canvas').boundingBox()).y;
  assert.ok(Math.abs((600-enlarged.x)/enlarged.scale-(600-dragged.x)/dragged.scale)<1);
  assert.ok(Math.abs((390-top-enlarged.y)/enlarged.scale-(390-top-dragged.y)/dragged.scale)<1);
  assert.equal(enlarged.selected,undefined);
  await gesture([[[420,390],[780,390]],[[465,390],[735,390]],[[500,390],[700,390]],[]]);
  assert.ok(Math.abs((await snapshot()).scale-dragged.scale)<.02);
  await activate('fit');
  assert.equal(await fingerprint(),before);
  await t.clickNode(S);
  s=await snapshot(); assert.equal(s.selected,S);
  assert.equal(s.arrows.length,4);
  await t.image('tablet-links');
  await activate('open-note'); assert.equal((await snapshot()).opened[0],S);
  await activate('close-panel');
  await activate('fit');
  await page.setViewportSize({width:750,height:1200});
  await t.ready();
  assert.equal(await fingerprint(),before);
  await t.image('tablet-portrait');
  await t.find('引力');
  await page.getByRole('button',{name:T,exact:true}).tap();
  await t.ready();
  assert.equal((await snapshot()).selected,T);
  await t.image('tablet-portrait-detail');
  pass('touch pan and two-finger pinch in both directions, center preserved, no stray tap, portrait and dark theme');
  await t.end();
}

async function narrow() {
  const t=await harness(browser,simple(),{w:390,h:780,touch:true,dpr:2});
  await t.activate('expand-all');
  assert.ok((await t.snapshot()).fit);
  await t.image('phone-expanded');
  assert.ok((await t.snapshot()).labels>=5);
  await t.find('潮汐'); await t.activate('result');
  assert.equal((await t.snapshot()).selected,S);
  await t.image('phone-search-detail');
  await t.activate('close-panel');
  for(const [width,height] of [[320,640],[360,700],[390,800],[590,980],[760,390],[810,500]]) {
    await t.page.setViewportSize({width,height});
    await t.ready();
    const issues = await t.page.evaluate(()=>[...document.querySelectorAll('.bf-toolbar button, .bf-zoom button')].filter(b=>{
      const r=b.getBoundingClientRect();
      return r.left < -1 || r.right>window.innerWidth+1 || r.top < 0 || r.bottom>window.innerHeight;
    }).map(b=>b.dataset.command));
    assert.deepEqual(issues,[],'off-screen buttons at width '+width);
    await t.activate('fit');
    assert.ok((await t.snapshot()).fit);
  }
  pass('narrow phone, portrait, landscape and split-pane toolbar access');
  await t.end();
}

async function galleryAndErrors(){
  const t=await harness(browser,gallery(),{w:1440,h:880});
  await t.image('skeleton');
  await t.activate('expand-all');await t.image('overview');
  await t.clickNode(S);await t.image('references');
  await t.activate('close-panel');
  await t.page.evaluate(d=>{qa.setData(d);qa.emit('v:create')},state(complex()));
  await next(t);
  await t.activate('expand-all');await t.clickNode(S);
  await t.activate('filter-self');
  assert.deepEqual((await t.snapshot()).arrows,[[S,S,1,'self',false]]);
  const d=simple();d.files.push(S);
  await t.page.evaluate(d=>{qa.setData(d);qa.emit('v:create')},state(d));await next(t);
  assert.match(await t.page.locator('.bf-error').innerText(),/重复路径/);
  await t.page.evaluate(d=>qa.setData(d),state(simple()));
  await t.activate('retry');assert.equal((await t.snapshot()).notes,4);
  await t.page.evaluate(()=>{qa.setData({tree:{name:'',path:'/',children:[]},name:'空库',resolved:{}});qa.emit('v:delete')});
  await next(t);assert.equal((await t.snapshot()).visible,1);
  await t.activate('expand-all');assert.equal((await t.snapshot()).notes,0);
  pass('self loop, empty library, visible error and recovery from an inconsistent snapshot');
  await t.end();
}

async function paged() {
  const t=await harness(browser,many(180,true),{w:1120,h:720});
  await t.activate('links');
  assert.equal((await t.snapshot()).arrows.length,60);
  assert.match(await t.page.locator('.bf-panel-body').innerText(),/另有 300 条/);
  assert.equal(await t.command('group').count(),12);
  const first=await t.command('group').first().innerText();
  await t.activate('next'); assert.notEqual(await t.command('group').first().innerText(),first);
  await t.activate('prev'); assert.equal(await t.command('group').first().innerText(),first);
  await t.find('记录');
  assert.equal(await t.command('result').count(),16);
  await t.page.locator('.bf-results [data-command=next]').click();await t.ready();
  assert.match(await t.command('result').first().innerText(),/000016/);
  pass('arrow cap announced, all group and search results remain paginated');
  await t.end();
}
try {
  await desktop();
  await tablet();
  await narrow();
  await galleryAndErrors();
  await paged();
  await writeFile(join(output,'browser.json'),JSON.stringify(results,null,2)+'\n');
} finally {
  await browser.close();
}
