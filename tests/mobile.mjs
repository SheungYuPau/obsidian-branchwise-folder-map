import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {openBrowser,output,harness,state} from './browser-kit.mjs';
import {mapTest,assertConnected,recordStrokes,freezeEvidence} from './graph-kit.mjs';
import {gallery,simple,many,S,T,U} from './fixtures.mjs';

const browser=await openBrowser();
const report={browser:browser.version(),mode:'Offline Chromium, synthetic public API double, CDP touch',sizes:[],quality:[],rest:[],tree:[]};
const phone={w:390,h:800,touch:true,dpr:3};
const pass=(message)=>console.log('PASS',message);
const waitIdle=async t=>{
  await t.tick();
  await t.page.waitForFunction(()=>!qa.map.raf && !qa.map.running && !qa.map.previewTimer && !qa.map.motion);
  await t.tick();
};
async function instrument(t) {
  await t.page.evaluate(()=>{
    const m=qa.map, renderer=m.renderer;
    const draw=renderer.draw.bind(renderer);
    const probe=window.probe={draws:0,sizes:[],outer:[],errors:[],events:[]};
    renderer.draw=(...args)=>{probe.draws++;return draw(...args);};
    new ResizeObserver(()=>probe.sizes.push([m.stage.clientWidth,m.stage.clientHeight])).observe(m.stage);
    new ResizeObserver(()=>probe.outer.push([m.el.clientWidth,m.el.clientHeight])).observe(m.el);
    window.addEventListener('error',e=>probe.errors.push(e.message));
    const nav=document.createElement('div');
    nav.id='synthetic-nav';
    nav.style.cssText='position:fixed;inset:auto 0 0 0;height:84px;background:#222;z-index:500;pointer-events:auto;';
    document.body.appendChild(nav);
  });
  await t.tick();
}
async function geometry(t,tag) {
  await waitIdle(t);
  const g=await t.page.evaluate(async()=>{
    const m=qa.map;
    const box=selector=>document.querySelector(selector).getBoundingClientRect();
    const bounds=()=>{
      const root=m.el.getBoundingClientRect();
      const stage=m.stage.getBoundingClientRect(),z=box('.bf-zoom'),foot=box('.bf-footer');
      const nav=box('#synthetic-nav'),panel=box('.bf-inspector');
      const bottom=nav.height?nav.top:innerHeight;
      const inside=[...document.querySelectorAll('.bf-zoom button,.bf-toolbar button')].every(b=>{
        const r=b.getBoundingClientRect();
        return r.width>0 && r.left>=0 && r.right<=innerWidth+.5 && r.bottom<=bottom+.5 &&
          document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')===b;
      });
      const ui=[...document.querySelectorAll('.bf-legend,.bf-status,.bf-warning:not([hidden]),.bf-count')];
      const visible=ui.every(el=>{
        const b=el.getBoundingClientRect();
        return b.height>0 && b.bottom<=bottom+0.5 && b.top>=stage.bottom-.5;
      });
      return {
        outer:[root.x,root.y,root.width,root.height,scrollY,innerHeight],
        stage:[stage.x,stage.y,stage.width,stage.height],
        canvas:[m.canvas.width,m.canvas.height],
        dock:[z.x,z.y,z.width,z.height],
        clear:inside && visible && z.left>=stage.left && z.top>=stage.top && z.bottom<=stage.bottom+.5 &&
          z.right<=stage.right+.5 && foot.bottom<=bottom+.5 && panel.bottom<=bottom+.5 &&
          (m.panel!=='settings'||z.right<=panel.left+.5),
        draws:probe.draws,resizes:probe.sizes.length,hostChanges:probe.outer.length,
        errors:probe.errors
      };
    };
    const before=bounds();
    for(let i=0;i<14;i++)await new Promise(resolve=>requestAnimationFrame(resolve));
    return [before,bounds()];
  });
  assert.deepEqual(g[0],g[1],tag+' changed at rest, including outer position, canvas size or redraws');
  assert.ok(g[1].clear,tag+' obscured UI '+JSON.stringify(g[1]));
  assert.deepEqual(g[1].errors,[]);
  report.sizes.push({tag,...g[1]});
}
async function mobile(){
  const t=await mapTest(browser,gallery(),phone);
  const {page,tick,touch,activate,command,snapshot,option,settle}=t;
  await settle();await instrument(t);await geometry(t,'initial');
  const original=await snapshot();
  const grip=await command('move-zoom').boundingBox();
  assert.ok(grip.x<=12 && grip.y-original.h<0);
  await touch('touchStart',[{x:grip.x+20,y:grip.y+12}]);
  for(const f of [.1,.3,.55,.8,.95,1,1])await touch('touchMove',[{x:grip.x+20+350*f,y:grip.y+12+630*f}]);
  await touch('touchEnd');
  const dragged=await command('move-zoom').boundingBox();
  assert.ok(dragged.x>280 && dragged.y>380);
  assert.equal((await snapshot()).scale,original.scale);
  assert.equal((await snapshot()).selected,undefined);
  await geometry(t,'drag-to-edge');
  await activate("settings");
  assert.equal(await page.locator('.bf-section').count(),4);
  assert.equal(await page.locator('.bf-inspector [data-option]').count(),0);
  const titles=await page.locator('.bf-section>button').allTextContents();
  assert.deepEqual(titles,['筛选','配色','显示','力场']);
  assert.equal((await snapshot()).h,original.h);
  const side=await page.locator('.bf-inspector').boundingBox();
  assert.ok(side.width<260 && side.x+side.width>=389 && side.y<70 && side.height<390);
  await geometry(t,'compact');
  await t.image('mobile-collapsed');
  await command('tab-2').focus();await page.keyboard.press('Enter');await tick();
  assert.equal(await page.locator('.bf-section>button[aria-expanded=true]').count(),1);
  assert.equal(await option('query').count(),0);
  await t.image('mobile-display');
  await geometry(t,'display');
  await option('threshold').scrollIntoViewIfNeeded();
  const rect=await option('threshold').boundingBox();
  const origin={x:rect.x+rect.width*.74,y:rect.y+rect.height/2};
  const value=async()=>(await snapshot()).prefs.threshold;
  const old=await value();
  await page.touchscreen.tap(origin.x,origin.y);await tick();assert.equal(await value(),old);
  const scroll=()=>page.locator('.bf-panel-body').evaluate(b=>b.scrollTop);
  const before=await scroll();
  await touch('touchStart',[origin]);
  for(const dy of [8,20,38,61,84,112])await touch('touchMove',[{x:origin.x+dy*.13,y:origin.y-dy}]);
  await touch('touchEnd');
  await page.waitForTimeout(300);
  assert.ok(await scroll()>before+20,'vertical touch must scroll the panel');
  assert.equal(await value(),old,'vertical touch changed the slider');
  await option('threshold').scrollIntoViewIfNeeded();await tick();
  const bar=await option('threshold').boundingBox();
  const center=await page.locator('.bf-slider').evaluateAll(rows=>rows.map(row=>{
    const y=s=>{const b=row.querySelector(s).getBoundingClientRect();return b.y+b.height/2;};
    return y('.bf-thumb')-y('.bf-track');
  }));
  assert.ok(center.every(n=>Math.abs(n)<.1));
  await touch('touchStart',[{x:bar.x+bar.width*.25,y:bar.y+20}]);
  await touch('touchMove',[{x:bar.x+bar.width*.61,y:bar.y+20}]);
  await touch('touchCancel');
  assert.equal(await value(),old,'cancel should restore the original value');
  await touch('touchStart',[{x:bar.x+bar.width*.25,y:bar.y+20}]);
  for(const frac of [.3,.4,.55,.68,.68,.68])await touch('touchMove',[{x:bar.x+bar.width*frac,y:bar.y+22}]);
  await touch('touchEnd');
  const changed=await value();assert.ok(changed>old);
  await activate('decrease-threshold');assert.equal(await value(),changed-5);
  await option('threshold').focus();await page.keyboard.press('ArrowRight');assert.equal(await value(),changed);
  await page.keyboard.press('Home');assert.equal(await value(),0);
  await page.keyboard.press('End');assert.equal(await value(),160);
  await t.fill('threshold',old);
  await page.locator('.bf-panel-body').evaluate(el=>el.scrollTop=el.scrollHeight);await tick();
  const last=await command('refresh').boundingBox();assert.ok(last.y+last.height<=716);
  await activate('refresh');
  await activate('tab-2');assert.equal(await option('threshold').count(),0);
  await activate('tab-1');await activate('add-rule');
  assert.equal(await option('rule').count(),1);assert.equal(await option('center').count(),0);
  await activate('settings');assert.equal((await snapshot()).panel,'none');
  await activate('settings');assert.equal(await page.locator('.bf-inspector [data-option]').count(),0);
  await t.settings(0);await t.check('hierarchy',true);await settle();
  for(const [width,height] of [[320,640],[640,320],[800,390],[734,468],[736,366],[390,800]]) {
    await page.setViewportSize({width,height});await tick();
    for (const open of [true,false]){
      if (open) await t.settings(2);else await activate('settings');
      await geometry(t,[width,height,open].join('/'));
      const k=(await snapshot()).scale;
      await activate('plus');assert.ok((await snapshot()).scale>k);
      await activate('minus');assert.ok(Math.abs((await snapshot()).scale-k)<1e-5);
      if(open) {
        await page.locator('.bf-panel-body').evaluate(b=>b.scrollTop=b.scrollHeight);await tick();
        const button=await command('refresh').boundingBox();assert.ok(button.y+button.height<height-84);
        await activate('refresh');
      }
    }
  }
  await page.evaluate(()=>document.querySelector('#synthetic-nav').hidden=true);
  await geometry(t,'host-nav-hidden');
  await page.evaluate(()=>{
    document.querySelector('#synthetic-nav').hidden=false;
    document.getElementById('app').style.height='calc(100% - 84px)';
  });
  await geometry(t,'host-already-inset');
  await page.evaluate(()=>document.getElementById('app').style.height='100%');
  await geometry(t,'host-overlay-restored');
  await command('move-zoom').focus();await page.keyboard.press('Home');await tick();
  assert.ok((await command('move-zoom').boundingBox()).x<=12);
  await t.end();pass('mobile settings, no tap jump, vertical scroll, horizontal changes, keyboard, handle, nav and rotations');
}


async function setScale(t,k,id) {
  await t.page.evaluate(({k,id})=>{
    const m=qa.map;
    m.autoFit=false;
    m.camera.zoom(k/m.camera.scale);
    if(id) m.camera.move(m.graph?m.graph.byId.get(id):m.layout.byPath.get(id));
    m.requestDraw();
  },{k,id});
  await t.tick();
}

async function tree(){
  const title='潮汐海岸长期观测记录第一卷增补版特别长的中文文件名南岸终稿';
  const path='海岸观测与记录/'+title+'.md';
  const d=gallery();d.files.push(path);d.resolved[path]={[S]:1};
  const t=await harness(browser,d,phone);
  await t.activate('expand-all');await instrument(t);
  const {page}=t;
  const coordinates=await t.fingerprint();
  await page.evaluate(()=>{
    const ctx=qa.map.renderer.ctx;
    const text=ctx.fillText.bind(ctx);
    window.glyphs=[];
    ctx.fillText=function(str,x,y,w){
      const scale=ctx.getTransform().a/qa.map.renderer.ratio;
      glyphs.push({str,width:ctx.measureText(str).width*scale,limit:w*scale,
        font:Number(ctx.font.match(/([\d.]+)px/)[1])*scale});
      return w===undefined ? text(str,x,y) : text(str,x,y,w);
    };
  });
  for (const k of [.25,.29,.39,.59,.61,1.2,.29]){
    await page.evaluate(()=>glyphs.length=0);
    await setScale(t,k,path);
    const r=await page.evaluate(path=>{
      const m=qa.map,b=m.layout.byPath.get(path),k=m.camera.scale;
      const label=m.renderer.labels.find(l=>l.box===b);
      return {k,projected:[b.w*k,b.h*k],box:label && [label.right-label.left,label.bottom-label.top],
        names:glyphs.filter(row=>row.str.startsWith('潮汐海')),empty:glyphs.some(row=>!row.str||row.str==='…'),
        overlap:m.renderer.labels.some((a,i,ls)=>ls.slice(i+1).some(b=>a.left<b.right && b.left<a.right && a.top<b.bottom && b.top<a.bottom))};
    },path);
    assert.equal(r.empty,false);assert.equal(r.overlap,false);
    assert.ok(r.names.length>0,JSON.stringify(r));
    for(const n of r.names) {
      assert.ok(n.width<=n.limit+.1 && n.width<=r.projected[0]);
      assert.ok(n.font<=r.projected[1]+.1 && n.font>=8);
    }
    if(k<.60) assert.ok(r.box.every((n,i)=>Math.abs(n-r.projected[i])<.1));
    assert.equal(await t.fingerprint(),coordinates);
    report.tree.push(r);
    if(k===.29) await t.image('mobile-tree-29');
  }
  assert.ok(new Set(report.tree.flatMap(r=>r.names.map(n=>n.font))).size>=4);
  await page.evaluate(path=>qa.map.select(qa.map.layout.byPath.get(path).item),path);
  await setScale(t,.29,path);await geometry(t,'tree-detail-29');
  await t.image('mobile-detail-29');
  await page.locator('.bf-panel-body').evaluate(el=>el.scrollTop=el.scrollHeight);
  const gap=await page.locator('.bf-panel-body').evaluate(el=>el.getBoundingClientRect().bottom);
  assert.ok(gap<=716);
  await setScale(t,.052,path);
  assert.ok(await page.evaluate(path=>qa.map.renderer.labels.some(l=>l.box.item.path===path),path));
  for (const [width,height] of [[800,390],[640,320],[390,800]]) {
    await page.setViewportSize({width,height});await t.tick();
    await geometry(t,'tree-rotate-'+width);
    const old=await t.snapshot();
    await t.activate('plus');assert.ok((await t.snapshot()).scale>old.scale);
    await t.activate('minus');assert.ok(Math.abs((await t.snapshot()).scale-old.scale)<1e-5);
  }
  await page.evaluate(()=>document.querySelector('#synthetic-nav').hidden=true);
  await geometry(t,'tree-nav-hidden');
  await page.evaluate(()=>document.querySelector('#synthetic-nav').hidden=false);
  await geometry(t,'tree-nav-back');
  await t.end();pass('tree names fit projected boxes, zoom leaves geometry intact, 29% details and rotation');
}

async function adaptive(){
  const d=gallery();
  const t=await mapTest(browser,d,{...phone,w:820,h:640});
  const {page,settle,activate,point,snapshot,drag,tick,ready}=t;
  await settle();await instrument(t);
  await t.settings();await t.check('hierarchy',true);await t.close();await settle();
  const old=await point(T);
  await recordStrokes(page);await tick();const data=await freezeEvidence(page);
  const initial=await assertConnected(t,S,null,false);
  await drag(S,{x:57,y:-33},async()=>{
    await assertConnected(t,S,initial,false);
  });
  await settle();await assertConnected(t,S,initial,false);
  assert.ok((await point(S)).fixed);
  assert.notDeepEqual(await point(T),old,'a drag wakes neighbouring vertices');
  assert.equal(await page.evaluate(()=>JSON.stringify(qa.data)),data);
  await geometry(t,'drag-rest');
  const pin=await point(S);
  await activate('simulate');assert.equal((await snapshot()).prefs.paused,true);
  const anchor=await point(T);
  await t.settings(3);await t.fill('pull',17);await t.close();
  const refresh=async()=>{
    await page.evaluate(d=>{qa.setData(d);qa.emit('m:resolved');},state(d));
    await page.waitForTimeout(240);await ready();
  };
  d.resolved[T]={[U]:2};await refresh();
  assert.equal((await snapshot()).frames,0);assert.deepEqual(await point(T),anchor);
  await activate('simulate');await settle();
  assert.notDeepEqual(await point(T),anchor);
  const fingerprint=await t.fingerprint();
  await refresh();await settle();assert.equal(await t.fingerprint(),fingerprint);
  d.resolved[T]={[S]:2};await refresh();await settle();
  assert.notEqual(await t.fingerprint(),fingerprint);
  assert.deepEqual(await point(S),pin);
  const record=await page.evaluate(async()=>{
    const m=qa.map;
    m.prefs.repel=125;m.run();
    const previous=probe.draws;
    // Simulation of the browser visibility signal. Not an Android power test.
    Object.defineProperty(document,'hidden',{configurable:true,value:true});
    document.dispatchEvent(new Event('visibilitychange'));
    const heat=m.motion.heat;
    const original=m.graph;
    m.themeChanged();
    qa.emit('m:resolved');qa.emit('m:resolved');qa.emit('m:resolved');
    await new Promise(r=>setTimeout(r,220));
    const out={heat,after:m.motion.heat,raf:m.raf,draws:probe.draws-previous,
      pending:m.pending,sameGraph:original===m.graph};
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
    return out;
  });
  assert.deepEqual(record,{heat:1,after:1,raf:0,draws:0,pending:true,sameGraph:true});
  report.rest.push(record);await settle();await geometry(t,'wake-then-sleep');
  assert.equal(await page.evaluate(()=>qa.map.pending),false);
  await page.evaluate(()=>qa.map.el.style.display='none');
  await page.waitForFunction(()=>qa.map.offscreen);
  const inactive=await page.evaluate(async()=>{
    const m=qa.map,original=probe.draws;
    m.run();m.invalidate(true);
    await new Promise(r=>setTimeout(r,230));
    return {raf:m.raf,heat:m.motion.heat,draws:probe.draws-original,pending:m.pending};
  });
  assert.deepEqual(inactive,{raf:0,heat:1,draws:0,pending:true});report.inactive=inactive;
  await page.evaluate(()=>qa.map.el.style.removeProperty('display'));
  await page.waitForFunction(()=>!qa.map.offscreen);
  await settle();await geometry(t,'visible-tab');
  assert.equal(await page.evaluate(()=>qa.map.pending),false);
  await t.end();pass('auto-sleep, measured neighbour wake, manual hold, cache no-op, same-size rewiring and hidden-page suspension');
}

async function flicker(){
  const t=await mapTest(browser,many(2000),phone);
  await t.settle();await instrument(t);
  const {page}=t;
  for(const [width,height,k] of [[800,390,.366],[390,800,.4355]]) {
    await page.evaluate(k=>{
      const m=qa.map,c=m.camera;
      m.autoFit=false;c.scale=k;c.x=c.w/2;c.y=c.h/2;m.requestDraw();
    },k);
    await t.tick();await page.setViewportSize({width,height});await t.tick();
    await geometry(t,'historical-oscillation-'+width);
    // Cross the edge sampling limit in both directions at fixed host size.
    const series=await page.evaluate(async()=>{
      const m=qa.map,c=m.camera,rows=[];
      for (let i=0;i<10;i++) {
        c.x=i%2?c.w/2:-1e6;
        c.y=c.h/2;c.scale=.035;m.requestDraw();
        await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
        rows.push([m.stage.clientHeight,m.renderer.metrics.candidates,m.warning.textContent]);
      }
      return rows;
    });
    assert.equal(new Set(series.map(r=>r[0])).size,1);
    assert.ok(series.some(r=>r[1]===0) && series.some(r=>r[1]>1600));
    await geometry(t,'edge-budget-crossed-'+width);
  }
  await t.end();pass('portrait and landscape feedback-loop regression, fixed host vs draw counters');
}

function contrast(fg,bg,alpha) {
  const parse=c=>c.slice(1).match(/../g).map(s=>parseInt(s,16)/255);
  const mix=parse(fg).map((v,i)=>v*alpha+parse(bg)[i]*(1-alpha));
  const lum=rgb=>rgb.map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
    .reduce((s,f,i)=>s+f*[.2126,.7152,.0722][i],0);
  const a=lum(mix),b=lum(parse(bg));
  return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
}

async function quality(){
  for(const [count,edges,dark] of [[550,1100,false],[550,1101,true],[3500,0,true],[3501,0,false],[5000,10000,true]]) {
    const data=many(count);
    if (!edges) data.resolved={};
    else if (edges===1101) data.resolved[data.files[0]][data.files[1]]=1;
    const t=await mapTest(browser,data,{...phone,dark});
    const {page,tick,snapshot}=t;
    await t.settle(60000);
    await instrument(t);
    assert.equal((await snapshot()).edges,edges);
    await page.evaluate(()=>{
      const m=qa.map,c=m.renderer.ctx;
      const probe=window.ink={text:[],arcs:0,rects:0};
      for(const op of ['fillText','arc','rect','clearRect']){
        const old=c[op].bind(c);
        c[op]=function(...args){
          if(op==='clearRect'){probe.text=[];probe.arcs=probe.rects=0;}
          if(op==='fillText') probe.text.push([c.globalAlpha,c.fillStyle,c.font]);
          if(op==='arc') probe.arcs++;
          if(op==='rect') probe.rects++;
          return old(...args);
        };
      }
    });
    for(const k of [.035,.052]){
      await setScale(t,k);
      const r=await page.evaluate(()=>{
        const m=qa.map,p=m.renderer,c=m.camera;
        const boxes=[...p.labels,...p.groupLabels];
        return {dpr:m.canvas.width/c.w,stage:[c.w,c.h],pixels:[m.canvas.width,m.canvas.height],
          labels:boxes.length,visible:p.metrics.visible,arcs:ink.arcs,squares:ink.rects,font:p.metrics.font,
          line:p.metrics.line,zoom:c.scale,group:p.groupLabels.length,alpha:ink.text.map(x=>x[0]),
          clear:!m.canvas.style.transform && m.panel==='none',
          crowded:boxes.some((a,i)=>boxes.slice(i+1).some(b=>a.x<b.x+b.w && a.x+a.w>b.x && a.y<b.y+b.h && a.y+a.h>b.y))};
      });
      assert.ok(r.clear && !r.crowded && r.dpr>=2.99 && r.visible>0 && r.squares===0 && r.arcs>=r.visible,JSON.stringify(r));
      assert.ok(r.labels>0 && r.labels<=16 && r.alpha.every(a=>a>.95),JSON.stringify(r));
      assert.ok(Math.abs(r.zoom-k)<1e-6);
      report.quality.push({count,edges,dark,...r});
      if(count===5000) {
        await t.image('overview-'+Math.round(k*1000));
        await page.screenshot({path:join(output,'device-pixels-'+Math.round(k*1000)+'.png')});
        const wheel=await page.evaluate(async()=>{
          const m=qa.map,times=[],scales=[];
          const next=()=>new Promise(r=>requestAnimationFrame(r));
          const start=m.camera.scale;
          let previous=performance.now(),last;
          for(let i=0;i<36;i++) {
            last=performance.now();
            m.canvas.dispatchEvent(new WheelEvent('wheel',{clientX:195,clientY:342,
              deltaY:i<18?-19:19,bubbles:true,cancelable:true}));
            await next();
            const now=performance.now();
            times.push(now-previous);
            previous=now;
            scales.push(m.renderer.previewTransform?.scale ?? 1);
          }
          const until=last+4000;
          while(m.previewTimer || m.raf) {
            if(performance.now()>until) throw Error('wheel preview did not settle');
            await next();
          }
          await next();
          times.sort((a,b)=>a-b);
          return {start,scale:m.camera.scale,frames:times.length,p95Ms:Math.round(times[34]),
            maxMs:Math.round(times[35]),finalFrameMs:Math.round(performance.now()-last),
            largest:Math.max(...scales),smallest:Math.min(...scales),css:m.canvas.style.transform};
        });
        assert.equal(wheel.css,'');
        assert.ok(Math.abs(wheel.start-wheel.scale)<1e-7);
        assert.ok(wheel.largest<=1.71 && wheel.smallest>=.63);
        report.wheel??=[];report.wheel.push(wheel);
      }
    }
    if(count===5000){
      const start=await snapshot();
      const {touch}=t;
      const frames=[];
      const points=span=>[{x:195-span,y:345},{x:195+span,y:345}];
      await touch('touchStart',points(72));
      for(const d of [76,82,88,93,99,106,110,103,98,90,83,77,72]){
        await touch('touchMove',points(d));
        frames.push(await page.evaluate(()=>{
          const m=qa.map,p=m.renderer;
          const base=m.stage.getBoundingClientRect(),screen=m.canvas.getBoundingClientRect();
          const projected=m.camera.toScreen(m.graph.vertices[0]);
          const delta=Math.hypot(screen.left-base.left+p.xy[0]*screen.width/m.camera.w-projected.x,
            screen.top-base.top+p.xy[1]*screen.height/m.camera.h-projected.y);
          return {delta,k:m.camera.scale,preview:p.previewTransform?.scale??1,
            css:m.canvas.style.transform,ratio:m.canvas.width/m.camera.w,
            width:m.stage.clientWidth,height:m.stage.clientHeight,
            draws:probe.draws,host:probe.outer.length};
        }));
      }
      const release=await page.evaluate(()=>performance.now());
      await touch('touchEnd');
      report.releaseMs=Math.round(await page.evaluate(start=>performance.now()-start,release));
      assert.equal(await page.evaluate(()=>qa.map.canvas.style.transform),'');
      await waitIdle(t);
      assert.ok(frames.some(f=>f.css) && frames.some(f=>!f.css));
      assert.ok(frames.every(f=>f.delta<.1 && f.ratio>=2.99 && f.preview<=1.25 && f.preview>=.75 && f.width===start.w && f.height===start.h && f.host===frames[0].host));
      assert.equal(await page.evaluate(()=>qa.map.canvas.style.transform),'');
      assert.ok(Math.abs((await snapshot()).scale-start.scale)<.001);
      report.pinch=frames;
      await geometry(t,'low-zoom-pinch-release');
      const before=await snapshot();
      await touch('touchStart',[{x:87,y:550}]);
      for (const f of [.2,.4,.6,.8,1]) await touch('touchMove',[{x:87+48*f,y:550-63*f}]);
      await touch('touchEnd');await waitIdle(t);
      const after=await snapshot();
      assert.ok(Math.abs(after.x-before.x-48)<1 && Math.abs(after.y-before.y+63)<1);
      assert.equal(after.scale,before.scale);
      await geometry(t,'low-zoom-pan-release');
      await t.settings(2);await geometry(t,'low-zoom-settings');
      await t.close();await geometry(t,'low-zoom-closed');
    }
    await t.end();
  }

  for(const dark of [false,true]){
    const t=await mapTest(browser,gallery(),{...phone,dark});
    await t.settle();
    await t.page.evaluate(()=>{
      const c=qa.map.renderer.ctx;
      const old=c.fillText.bind(c);
      c.fillText=function(...args){window.samples?.push([c.fillStyle,c.globalAlpha]);return old(...args);};
    });
    const results=[];
    for(const focus of [false,true]){
      for(const k of [.035,.052,.29,.7,1,1.4,2.6,3.2]){
        await t.page.evaluate(({id,focus})=>{window.samples=[];qa.map.selected=focus?id:undefined;},{id:S,focus});
        await setScale(t,k,S);
        const r=await t.page.evaluate(()=>({rows:samples,scale:qa.map.camera.scale,font:qa.map.renderer.metrics.font,
          labels:qa.map.renderer.labels.length,base:qa.map.prefs.font,opacity:qa.map.prefs.opacity}));
        assert.ok(r.labels>0 && r.rows.length>=r.labels);
        assert.equal(r.opacity,96);assert.equal(r.base,14);
        const ratio=Math.min(...r.rows.map(([ink,a])=>contrast(ink,dark?'#172127':'#f7fafb',a)));
        assert.ok(ratio>=7 && r.rows.every(([,a])=>Math.abs(a-.96)<1e-5));
        if (k===1) assert.equal(r.font,r.base);
        results.push({dark,focus,k,ratio:Math.round(ratio*10)/10,labels:r.labels,font:r.font});
        if (k===1.4 && dark) await t.image(focus?'dark-focus':'dark-normal');
      }
      const series=results.filter(r=>r.focus===focus);
      assert.ok(series.at(-1).font>=series[0].font+6);
      assert.ok(Math.max(...series.map(r=>r.labels))>series[0].labels);
    }
    await t.settings(2);await t.fill('opacity',37);
    await t.page.evaluate(()=>{samples=[];qa.map.themeChanged();});await t.tick();
    assert.ok(await t.page.evaluate(()=>samples.length && samples.every(([,a])=>Math.abs(a-.37)<1e-5)));
    report.contrast=(report.contrast??[]).concat(results);
    await t.end();
  }
  pass('3.5% and 5.2%, both density boundaries, DPR 3, circle commands, packed labels, pinch frames, light/dark with and without focus');
}

try {
  await quality();
  await mobile();
  await tree();
  await adaptive();
  await flicker();
  await writeFile(join(output,'mobile.json'),JSON.stringify(report,null,2)+'\n');
} finally {await browser.close();}
