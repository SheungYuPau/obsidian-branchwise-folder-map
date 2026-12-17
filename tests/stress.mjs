import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {harness,openBrowser,output} from './browser-kit.mjs';
import {simple} from './fixtures.mjs';

const browser=await openBrowser();
const metrics={browser:browser.version(),environment:'Synthetic public API double, touch viewport 1200×750 CSS px, DPR 2',runs:[]};

async function fill(page,count,shape) {
  return page.evaluate(({count,shape})=>{
    const root={path:'/',name:'',children:[]};
    const paths=[], dirs=new Map(), resolved={};
    for(let i=0;i<count;i++) {
      let parent=root, prefix='';
      if(shape==='tree') {
        for (const name of ['区'+(i%24),'主题'+(Math.floor(i/24)%12)]) {
          if(!dirs.has(prefix+name)) {
            const child={name,path:prefix+name,children:[]};
            dirs.set(prefix+name,child);parent.children.push(child);
          }
          parent=dirs.get(prefix+name);
          prefix+=name+'/';
        }
      }
      const name='记录'+String(i).padStart(6,'0')+'.md';
      const path=prefix+name;
      parent.children.push({name,path,extension:'md'});
      paths.push(path);
    }
    if(shape==='edges') {
      for(const path of paths) {
        const row={};
        for(const target of paths) row[target]=1;
        resolved[path]=row;
      }
    } else if (shape!=='limit') {
      for(let i=0;i<count;i++) resolved[paths[i]]={[paths[(i+13)%count]]:1,[paths[(i+43)%count]]:2};
    }
    qa.setData({tree:root,name:'海岸资料集',resolved});
    return {last:paths.at(-1), total:count+dirs.size+1};
  },{count,shape});
}

async function measure(t,op) {
  return t.page.evaluate(async op=>{
    const start=performance.now();
    let prev=start;
    const times=[];
    const frame=()=> new Promise(resolve=>requestAnimationFrame(()=>{
      const now=performance.now();times.push(now-prev);prev=now;resolve();
    }));
    if(op==='open') await qa.launch();
    else if(op==='zoom') {
      const canvas=qa.map.canvas;
      for(let i=0;i<42;i++){
        canvas.dispatchEvent(new WheelEvent('wheel',{clientX:643,clientY:372,deltaY:i<21?-20:20,bubbles:true,cancelable:true}));
        await frame();
      }
    } else document.querySelector('[data-command="'+op+'"]').click();
    while(document.querySelector('.bf-map')?.getAttribute('aria-busy')!=='false') {
      await frame();
      if(performance.now()-start>60000)throw Error('no complete snapshot within 60 seconds');
    }
    await frame();await frame();
    times.sort((a,b)=>a-b);
    const round=n=>Math.round(n*10)/10;
    return {elapsedMs:round(performance.now()-start),frames:times.length,
      p95FrameMs:round(times[Math.max(0,Math.ceil(times.length*.95)-1)]),maxGapMs:round(times.at(-1))};
  },op);
}
async function heap(t) {
  await t.cdp.send('HeapProfiler.collectGarbage');
  return Math.round((await t.cdp.send('Runtime.getHeapUsage')).usedSize/1048576*10)/10;
}

async function run(count,shape,rate) {
  const t=await harness(browser,simple(),{w:1200,h:750,touch:true,dpr:2});
  const {page,cdp,snapshot}=t;
  await page.evaluate(()=>qa.close());
  const info=await fill(page,count,shape);
  await cdp.send('Emulation.setCPUThrottlingRate',{rate});
  const results={count,shape,rate,baseHeapMiB:await heap(t)};
  results.open=await measure(t,'open');
  results.expand=await measure(t,'expand-all');
  const s=await snapshot();
  assert.equal(s.total,info.total); assert.equal(s.visible,info.total);
  assert.equal(s.notes,count);assert.ok(s.fit);assert.ok(s.cache);
  assert.equal(s.count,3*count); assert.equal(s.edges,2*count);
  await t.image('stress-'+count+'-'+shape);
  results.visible=s.visible;
  results.openHeapMiB=await heap(t);
  results.zoom=await measure(t,'zoom');
  assert.ok(Math.abs((await snapshot()).scale-s.scale)<1e-5);
  await t.gesture([[[400,350]],[[460,385]],[[510,406]],[]]);
  assert.ok(Math.abs((await snapshot()).x-s.x-110)<2);
  await t.find('记录'+String(count-1).padStart(6,'0'));
  await t.activate('result');
  assert.equal((await snapshot()).selected,info.last);
  await t.image('stress-'+count+'-focused');
  await t.activate('close-panel');
  await t.activate('collapse-all');
  if(shape==='tree') assert.equal((await snapshot()).visible,25);
  for(let i=0;i<4;i++) {
    await page.evaluate(()=>qa.close());
    assert.equal((await snapshot()).handlers,0);
    await measure(t,'open');
    assert.equal((await snapshot()).handlers,6);
  }
  await page.evaluate(()=>qa.close());
  results.closedHeapMiB=await heap(t);
  assert.equal((await snapshot()).handlers,0);
  results.reopenCycles=4;
  metrics.runs.push(results);
  console.log(JSON.stringify(results));
  await t.end();
}
async function limits() {
  const t=await harness(browser,simple(),{w:820,h:720,touch:true});
  const {page,snapshot,command}=t;
  await page.evaluate(()=>qa.close());
  await fill(page,100000,'limit');
  await measure(t,'open');
  const nodeMessage = await page.locator('.bf-error').innerText();
  assert.match(nodeMessage,/超过/); assert.equal((await snapshot()).visible,undefined);
  await t.image('node-limit');
  await command('exit').click();assert.equal((await snapshot()).open,false);
  await fill(page,550,'edges');
  await measure(t,'open');
  const edgeMessage=await page.locator('.bf-warning').innerText();
  assert.match(edgeMessage,/暂停双链/);
  assert.equal((await snapshot()).visible,551);assert.equal((await snapshot()).edges,0);
  await t.image('edge-limit');
  await page.evaluate(()=>qa.close());
  await fill(page,17000,'tree');
  await page.evaluate(async()=>{await qa.launch();await qa.close();});
  await page.waitForTimeout(200);
  assert.equal((await snapshot()).handlers,0);
  assert.equal(await page.locator('.bf-map').count(),0);
  metrics.limits={nodeMessage,edgeMessage,cancelledBuild:true};
  console.log('PASS capacity messages, exit, cancellation');
  await t.end();
}
try {
  await run(20000,'tree',1);
  await run(10000,'tree',4);
  await run(6000,'flat',4);
  await limits();
  await writeFile(join(output,'stress.json'),JSON.stringify(metrics,null,2)+'\n');
} finally {await browser.close()}
