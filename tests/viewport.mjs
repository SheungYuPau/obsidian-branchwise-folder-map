// Optional comparison using either a rebuilt 1.1.0 or the candidate.
// Set MAP_BUNDLE to the extracted branchwise-folder-map directory.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {openBrowser,output} from './browser-kit.mjs';
import {mapTest} from './graph-kit.mjs';
import {many} from './fixtures.mjs';
const {version}=JSON.parse(await readFile(join(process.env.MAP_BUNDLE||'.','manifest.json'),'utf8'));
const browser=await openBrowser();
const report={version,browser:browser.version(),nodes:2000,edges:4000,dpr:3,windowMs:1200,cases:[]};
try {
  for (const [w,h,width,height,scale] of [[390,800,800,390,.366],[800,390,390,800,.4355]]) {
    const t=await mapTest(browser,many(2000),{w,h,dpr:3,touch:true});
    const {page}=t;
    await page.waitForFunction(()=>!qa.map.running && !qa.map.motion && !qa.map.frames);
    await t.tick();
    await page.evaluate(k=>{
      const m=qa.map,c=m.camera;
      m.autoFit=false;c.scale=k;c.x=c.w/2;c.y=c.h/2;
      window.events=[];
      new ResizeObserver(()=>{
        const r=m.el.getBoundingClientRect();
        events.push([m.stage.clientHeight,m.renderer.metrics.candidates,m.warning.hidden,r.y,r.height,scrollY]);
      }).observe(m.stage);
      m.requestDraw();
    },scale);
    await t.tick();
    await page.setViewportSize({width,height});
    await page.waitForTimeout(report.windowMs);
    const events=await page.evaluate(()=>window.events);
    const sample={width,height,scale,records:events.length,tail:events.slice(-6)};
    report.cases.push(sample);
    console.log('OBSERVED',version,JSON.stringify(sample));
    if (version!=='1.1.0') {
      assert.ok(events.length>=1 && events.length<10,'layout did not settle');
      assert.equal(events.at(-1)[4],height);
    }
    await t.end();
  }
  await writeFile(join(output,'viewport-'+version+'.json'),JSON.stringify(report,null,2)+'\n');
} finally {await browser.close()}
