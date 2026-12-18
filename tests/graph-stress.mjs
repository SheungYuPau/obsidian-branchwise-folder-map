import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {openBrowser,output,state} from './browser-kit.mjs';
import {mapTest} from './graph-kit.mjs';
import {many,simple} from './fixtures.mjs';
const browser=await openBrowser();
const result={browser:browser.version(),host:'Synthetic public API double · 1200×750 CSS px touch viewport · DPR 2 · software rendering',runs:[]};
const heap=async t=>{
  await t.cdp.send('HeapProfiler.collectGarbage');
  return Math.round((await t.cdp.send('Runtime.getHeapUsage')).usedSize/1048576*10)/10;
};
async function time(t,op) {
  return t.page.evaluate(async op=>{
    const start=performance.now();
    let first,prev=start,finalInput;
    const frames=[];
    const frame=()=>new Promise(r=>requestAnimationFrame(()=>{
      const now=performance.now();frames.push(now-prev);prev=now;r();
    }));
    if(op==='open')await qa.launch();
    if(op==='zoom') {
      const m=qa.map;
      const before=m.graph.vertices.map(v=>[v.x,v.y]);
      for(let i=0;i<36;i++) {
        finalInput=performance.now();
        m.canvas.dispatchEvent(new WheelEvent('wheel',{clientX:563,clientY:354,deltaY:i<18?-19:19,bubbles:true,cancelable:true}));
        await frame();
      }
      if(!m.graph.vertices.every((v,i)=>v.x===before[i][0] && v.y===before[i][1])) throw Error('layout drifted while zooming');
    }
    do {
      await frame();
      if(performance.now()-start>90000)throw Error('timed out during '+op);
      if(first===undefined && !qa.map.running)first=performance.now()-start;
    } while(qa.map.running || qa.map.motion || qa.map.raf);
    await frame();
    const round=n=>Math.round(n*10)/10;
    frames.sort((a,b)=>a-b);
    const result={...(op==='open'?{readyMs:round(first)}:{}),elapsedMs:round(performance.now()-start),frames:frames.length,
      p95FrameMs:round(frames[Math.ceil(frames.length*.95)-1]),maxGapMs:round(frames.at(-1))};
    if(op==='zoom') {
      // Preserve the original 36-input measurement, then separately time
      // the return to a fresh, untransformed frame, including the idle delay.
      while(qa.map.previewTimer || qa.map.raf) {
        if(performance.now()-start>90000)throw Error('preview did not settle');
        await frame();
      }
      await frame();
      if (qa.map.canvas.style.transform) throw Error('stale projection after wheel');
      result.finalFrameMs=round(performance.now()-finalInput);
    }
    return result;
  },op);
}
async function run(count,rate) {
  const t=await mapTest(browser,simple(),{w:1200,h:750,touch:true,dpr:2});
  const {page,cdp,snapshot,ready,activate,drag}=t;
  await page.evaluate(()=>qa.close());
  await page.evaluate(d=>qa.setData(d),state(many(count)));
  await cdp.send('Emulation.setCPUThrottlingRate',{rate});
  const r={count,rate,baseHeapMiB:await heap(t)};
  r.open=await time(t,'open');
  const first=await snapshot();
  await page.evaluate(()=>{
    window.cleanupProbes=[new WeakRef(qa.map),new WeakRef(qa.map.canvas),new WeakRef(qa.map.graph)];
  });
  assert.equal(first.visible,count);assert.equal(first.edges,count*2);assert.equal(first.count,count*3);
  assert.equal(first.fit,true);assert.equal(first.metrics.visible,count);
  r.openHeapMiB=await heap(t);
  r.drawn=first.metrics.drawn;
  r.candidates=first.metrics.candidates;
  if(count>3500) {
    assert.ok(r.drawn<r.candidates);
    assert.match(await page.locator('.bf-warning').textContent(),/概览抽线/);
  }
  await t.image('free-scale-'+count);
  r.zoom=await time(t,'zoom');
  await page.waitForFunction(()=>!qa.map.previewTimer && !qa.map.raf);
  const zoomed=await snapshot();
  assert.ok(Math.abs(zoomed.scale-first.scale)<.000001);
  if(count===20000) {
    const caption=await page.evaluate(()=>{
      const m=qa.map,entry=m.renderer.groupLabels[0],r=m.canvas.getBoundingClientRect();
      if (!entry) throw Error('no overview groups');
      return {x:r.x+entry.x+entry.w/2,y:r.y+entry.y+entry.h/2,key:entry.key};
    });
    await page.touchscreen.tap(caption.x,caption.y);await t.tick();
    assert.ok((await snapshot()).scale>first.scale);
    assert.ok(await page.evaluate(key=>{
      const m=qa.map;
      return m.graph.vertices.filter(v=>v.group===key).every(v=>{
        const s=m.camera.toScreen(v);return s.x>=0 && s.y>=0 && s.x<=m.camera.w && s.y<=m.camera.h;
      });
    },caption.key));
    await activate('fit');
  }
  const id=await page.evaluate(()=>{
    const m=qa.map,p=m.renderer;
    const v=p.displayed.map(e=>e.source).find(v=>{
      const at=m.camera.toScreen(v);
      return !p.groupAt(at) && p.hit(m.graph,at,true)===v && at.x>150 && at.y>120 && at.x<m.camera.w-200 && at.y<m.camera.h-150;
    });
    window.protectedTest=p.displayed.filter(e=>e.source===v || e.target===v);
    return v.id;
  });
  let checked=0;
  await drag(id,{x:45,y:35},async()=>{
    const observed=await page.evaluate(()=>({
      count:protectedTest.length,unchanged:protectedTest.every(e=>qa.map.renderer.displayed.includes(e))
    }));
    assert.ok(observed.count>0 && observed.unchanged,'originally sampled edges must remain drawn during drag');
    checked++;
  });
  r.protectedFrames=checked;
  await page.evaluate(()=>{ delete window.protectedTest; });
  assert.equal(checked,6);
  await activate('fit');assert.ok((await snapshot()).fit);
  await activate('search');
  const key='记录'+String(count-1).padStart(6,'0');
  await page.locator('.bf-field').fill(key);
  await activate('result');
  assert.ok((await snapshot()).selected.endsWith(key+'.md'));
  if(count===20000) {
    assert.ok((await snapshot()).metrics.clipped>0,'expected hidden off-screen transit lines');
    assert.ok(await page.evaluate(()=>{
      const m=qa.map, c=m.camera, p=m.renderer, selected=m.graph.byId.get(m.selected);
      const inside=v=>{
        const {x,y}=c.toScreen(v),r=p.xy[v.index*3+2];
        return x>=-r && x<=c.w+r && y>=-r && y<=c.h+r;
      };
      return selected.edges.every(e=>p.displayed.includes(e)) &&
        p.displayed.every(e=>inside(e.source)||inside(e.target));
    }));
  }
  await t.image('free-focused-'+count);
  await page.evaluate(()=>qa.close());
  r.reopen=[];
  for (let i=0;i<3;i++) {
    const cycle=await page.evaluate(async()=>{
      const start=performance.now();
      await qa.launch();
      await new Promise(r=>requestAnimationFrame(r));
      await qa.close();
      return Math.round(performance.now()-start);
    });
    assert.equal((await snapshot()).handlers,0);
    assert.equal(await page.locator('canvas').count(),0);
    r.reopen.push(cycle);
  }
  await page.evaluate(()=>qa.launch());await ready(60000);
  assert.equal((await snapshot()).visible,count);
  await page.evaluate(()=>qa.disable());
  await t.tick();assert.equal((await snapshot()).handlers,0);
  r.closedHeapMiB=await heap(t);
  r.retainedAfterClose=await page.evaluate(()=>cleanupProbes.filter(ref=>ref.deref()).length);
  assert.equal(r.retainedAfterClose,0,'old map, canvas or graph retained after search and close');
  result.runs.push(r);
  console.log('PASS stress',JSON.stringify(r));
  await t.end();
}
async function capacity() {
  const t=await mapTest(browser,simple(),{w:920,h:730,touch:true,dpr:2});
  const {page,snapshot,ready,activate,settings,fill}=t;
  await page.evaluate(()=>qa.close());
  const fillData=async dense=>page.evaluate(dense=>{
    const count=dense?548:100001;
    const tree={name:'',path:'/',children:[]},resolved={};
    for(let i=0;i<count;i++) {
      const path='样本'+i+'.md';
      tree.children.push({path,name:path,extension:'md'});
    }
    if(dense) for(const f of tree.children) {
      const row=resolved[f.path]={};
      for(const to of tree.children)row[to.path]=1;
    }
    qa.setData({tree,name:'容量测试',resolved});
  },dense);
  await fillData(false);
  await page.evaluate(()=>qa.launch());await ready(60000);
  const nodes=await page.locator('.bf-error').innerText();
  assert.match(nodes,/节点超过/);assert.equal((await snapshot()).visible,undefined);
  await t.image('free-node-limit');
  await settings();await fill('query','file:样本1.md');
  assert.equal((await snapshot()).visible,1);
  await page.evaluate(()=>qa.close());
  await fillData(true);
  await page.evaluate(()=>qa.launch());await ready(60000);
  const edges=await page.locator('.bf-error').innerText();
  assert.match(edges,/连接超过/);assert.equal((await snapshot()).visible,undefined);
  await t.image('free-edge-limit');
  await t.command('exit').tap();await t.tick();
  assert.equal((await snapshot()).open,false);assert.equal((await snapshot()).handlers,0);
  result.limits={nodes,edges};
  console.log('PASS force graph capacity errors, recovery by filtering and clean exit');
  await t.end();
}
try {
  await run(1200,1);
  await run(5000,4);
  await run(20000,1);
  await capacity();
  await writeFile(join(output,'graph-stress.json'),JSON.stringify(result,null,2)+'\n');
} finally {await browser.close();}
