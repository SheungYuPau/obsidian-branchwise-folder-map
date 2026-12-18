// Diagnostic only. Reading pixels can change Canvas performance. Run this
// probe separately from frame timing on the extracted installation ZIP.
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {openBrowser,output} from './browser-kit.mjs';
import {mapTest} from './graph-kit.mjs';
import {gallery,S} from './fixtures.mjs';
import assert from 'node:assert/strict';
const browser=await openBrowser();
const report={browser:browser.version(),dpr:3,source:'Offline synthetic host, per-label fillText before/after comparison, default opacity',themes:[]};
try{
for (const dark of [false,true]) {
  const t=await mapTest(browser,gallery(),{w:390,h:800,dpr:3,touch:true,dark});
  await t.settle();
  const rows=await t.page.evaluate(({dark,id})=>{
    const m=qa.map,r=m.renderer,c=r.ctx,bg=dark?[23,33,39]:[247,250,251],res=[];
    // Compare the actual composited sRGB pixels before and after adding
    // the glyph fill, leaving the native anti-aliasing and halo intact.
    const original=c.fillText;
    let samples;
    const lin=v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
    const lum=(pix,i)=>[.2126,.7152,.0722].reduce((sum,p,j)=> {
      const a=pix[i+3]/255;
      return sum+p*lin((pix[i+j]*a+bg[j]*(1-a))/255);
    },.05);
    c.fillText=function(str,x,y,w){
      const tr=c.getTransform(),width=Math.min(w??Infinity,c.measureText(str).width),font=parseFloat(c.font.split('px')[0].split(' ').at(-1));
      const box=[Math.floor(tr.a*(x-3)),Math.floor(tr.d*(y-font)),Math.ceil(tr.a*(width+6)),Math.ceil(2*tr.d*font)];
      const before=c.getImageData(...box).data;
      if(w===undefined)original.call(c,str,x,y);else original.call(c,str,x,y,w);
      const after=c.getImageData(...box).data;
      const ratios=[];
      for(let i=0;i<after.length;i+=4) {
        const a=lum(before,i),b=lum(after,i);
        const con=Math.max(a,b)/Math.min(a,b);
        if(con>1.05)ratios.push(con);
      }
      ratios.sort((a,b)=>a-b);
      samples.push({pixelCount:ratios.length,withContrast:ratios.filter(v=>v>=4.5).length,
        p75:ratios[Math.floor(ratios.length*.75)],peak:ratios.at(-1)});
    };
    const v=m.graph.byId.get(id);
    for (const focus of [false,true]) for (const k of [.035,.052,.29,.7,1,1.4,2.6,3.2]) {
      m.camera.scale=k;m.camera.move(v);samples=[];
      r.draw(m.graph,m.prefs,dark,focus?v:undefined);
      res.push({k,focus,labels:samples.length,ink:Math.min(...samples.map(s=>s.withContrast)),
        p75:Math.min(...samples.map(s=>s.p75)),peak:Math.min(...samples.map(s=>s.peak))});
    }
    c.fillText=original;
    return res;
  },{id:S,dark});
  assert.ok(rows.every(r=>r.labels>0 && r.ink>0 && r.peak>7));
  const summary={dark,settings:rows.length,labels:rows.reduce((s,r)=>s+r.labels,0),
    minCount:Math.min(...rows.map(r=>r.ink)),minP75:Math.min(...rows.map(r=>r.p75)),
    minPeak:Math.min(...rows.map(r=>r.peak))};
  report.themes.push({...summary,rows});
  console.log('PASS sampled glyph contrast',summary);
  await t.end();
}
await writeFile(join(output,'pixels.json'),JSON.stringify(report,null,2)+'\n');
}finally{await browser.close()}
