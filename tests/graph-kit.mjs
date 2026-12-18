import assert from 'node:assert/strict';
import {harness} from './browser-kit.mjs';
export async function mapTest(browser,data,options={}) {
  const t=await harness(browser,data,{...options,mode:'graph'});
  const {page,ready,tick,cdp,activate}=t;
  const option=(name,i=0)=>page.locator('[data-option="'+name+'"]').nth(i);
  const settle=async(timeout=30000)=>{
    await ready(timeout);
    await page.waitForFunction(()=>qa.map && !qa.map.motion && !qa.map.running,undefined,{timeout});
    await tick();
  };
  const check=async(name,on)=>{
    const target=option(name);
    if(await target.isChecked()!==on) {
      if(options.touch) await target.tap();else await target.click();
    }
    assert.equal(await target.isChecked(),on);
    await ready();
  };
  const fill=async(name,value,index=0)=>{
    await option(name,index).fill(String(value));
    await ready();
  };
  const settings=async(tab=0)=>{
    if ((await t.snapshot()).panel!=='settings') await activate('settings');
    if(await t.command('tab-'+tab).getAttribute('aria-expanded')!=='true') await activate('tab-'+tab);
  };
  const close=async()=>{if((await t.snapshot()).panel!=='none') await activate('close-side');};
  const point=async(id)=>page.evaluate(id=>{
    const m=qa.map,v=m.graph.byId.get(id);
    if(!v) throw Error('unknown vertex '+id);
    return {x:v.x,y:v.y,fixed:v.fixed,color:v.color,group:v.group};
  },id);
  const touch=async(type,points=[])=>{
    await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(({x,y,id},i)=>({x,y,id:id??i+1,radiusX:7,radiusY:7,force:.65}))});
    await tick();
  };
  const drag=async(id,delta,verify=async()=>{})=>{
    const p=await t.coords(id);
    if(options.touch) await touch('touchStart',[p]);
    else {await page.mouse.move(p.x,p.y);await tick();await page.mouse.down();}
    for (const progress of [.2,.4,.65,.85,1]) {
      const q={x:p.x+delta.x*progress,y:p.y+delta.y*progress};
      if(options.touch) await touch('touchMove',[q]);
      else {await page.mouse.move(q.x,q.y);await tick();}
      await verify(progress,false);
    }
    if (options.touch) await touch('touchEnd');else await page.mouse.up();
    await tick();
    await verify(1,true);
  };
  return {...t,settle,option,fill,check,settings,close,point,touch,drag};
}
// Record the actual Canvas commands, including stroke style, before forwarding
// them. No production test hook and no surrogate geometry are used here.
export async function recordStrokes(page) {
  await page.evaluate(()=>{
    const m=qa.map,c=m.renderer.ctx;
    const proto=CanvasRenderingContext2D.prototype;
    const probe=window.strokeProbe={frame:0,strokes:[]};
    let path=[],at;
    c.clearRect=function(...args) {
      probe.strokes=[];probe.frame++;
      return proto.clearRect.apply(this,args);
    };
    c.beginPath=function() {path=[];at=null;return proto.beginPath.call(this);};
    c.moveTo=function(x,y){at=[x,y];return proto.moveTo.call(this,x,y);};
    for(const type of ['lineTo','bezierCurveTo','quadraticCurveTo']) {
      c[type]=function(...p){
        const next=p.slice(-2);
        if(at) path.push({start:at,end:next,type});
        at=next;
        return proto[type].apply(this,p);
      };
    }
    c.stroke=function(...args){
      if(path.length) probe.strokes.push({color:this.strokeStyle,width:this.lineWidth,alpha:this.globalAlpha,dash:this.getLineDash(),path});
      return proto.stroke.apply(this,args);
    };
    m.themeChanged();
  });
}
export async function assertConnected(t,id,initial,dark) {
  const s=await t.page.evaluate(({id,dark})=>{
    const m=qa.map,g=m.graph,c=m.camera,v=g.byId.get(id);
    const ink=dark?{reference:'#71b4ff',folder:'#f49a64'}:{reference:'#186bc5',folder:'#b64902'};
    const near=(point,pair)=>Math.hypot(point.x-pair[0],point.y-pair[1])<.001;
    const connected=[];
    for(const e of v.edges) {
      if (!ink[e.kind]) continue;
      const a=c.toScreen(e.source), b=c.toScreen(e.target);
      const matches=strokeProbe.strokes.filter(l=>l.color===ink[e.kind] && l.path.some(segment=>
        segment.type==='lineTo' && near(a,segment.start) && near(b,segment.end)));
      const l=matches[0];
      connected.push({key:[e.source.id,e.target.id,e.kind,e.count],count:matches.length,
        dash:l?.dash,width:l?.width,alpha:l?.alpha,color:l?.color});
    }
    return {frame:strokeProbe.frame,connected,at:c.toScreen(v),present:g===window.preservedGraph &&
      g.edges.every((e,i)=>e===window.preservedEdges[i] && e.source===window.preservedEnds[i][0] &&
        e.target===window.preservedEnds[i][1] && e.count===window.preservedEnds[i][2])};
  },{id,dark});
  assert.ok(s.present,'network and original endpoints retain identity and counts');
  assert.ok(s.connected.length>0);
  for(const a of s.connected) {
    assert.equal(a.count,1,'missing or duplicate drawn segment '+JSON.stringify(a.key));
    assert.deepEqual(a.dash,[]);
    assert.equal(a.width,s.connected[0].width);
    assert.equal(a.alpha,s.connected[0].alpha);
  }
  if(initial) assert.deepEqual(s.connected.map(e=>e.key),initial.connected.map(e=>e.key));
  return s;
}
export const freezeEvidence=page=>page.evaluate(()=>{
  window.preservedGraph=qa.map.graph;
  window.preservedEdges=qa.map.graph.edges.slice();
  window.preservedEnds=preservedEdges.map(e=>[e.source,e.target,e.count]);
  return JSON.stringify(qa.data);
});
