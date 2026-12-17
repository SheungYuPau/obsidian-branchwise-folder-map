import assert from 'node:assert/strict';
import {readFile, mkdir} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {source} from './fixtures.mjs';
import {installHost} from './host.mjs';

const folder = resolve(process.env.MAP_BUNDLE || '.');
const bundle = await readFile(join(folder,'main.js'),'utf8');
const css = await readFile(join(folder,'styles.css'),'utf8');
const manifest = JSON.parse(await readFile(join(folder,'manifest.json'),'utf8'));
assert.equal(manifest.id,'branchwise-folder-map');
export const output = resolve(process.env.MAP_RESULTS || 'lab/results');
await mkdir(output,{recursive:true});
export const state = data => ({tree:source(data),name:data.name,resolved:data.resolved,tags:data.tags,unresolved:data.unresolved});

export async function openBrowser() {
  return chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    headless: true, args:['--disable-dev-shm-usage','--disable-gpu'],
  });
}

export async function harness(browser, data, {w=1280,h=800,touch=false,dpr=1,dark=false,mode="tree"}={}) {
  const context = await browser.newContext({
    viewport:{width:w,height:h},hasTouch:touch,isMobile:touch,deviceScaleFactor:dpr,locale:'zh-CN',
    offline:true,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [], requests = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => requests.push(r.url()));
  await page.setContent('<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><style>html,body,#app,.view-content {margin:0;height:100%;width:100%;overflow:hidden;}*{box-sizing:border-box;}</style></head><body class="' + (dark ? 'theme-dark' : 'theme-light') + '"><main id="app" class="workspace-leaf-content"></main></body></html>');
  await page.addStyleTag({content:css});
  await page.evaluate(installHost, {...state(data),bundle,treeMode:mode==="tree"});
  const tick = () => page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))));
  async function ready(timeout=25000) {
    await page.waitForFunction(()=>document.querySelector('.bf-map')?.getAttribute('aria-busy')==='false',undefined,{timeout});
    await tick();
    assert.deepEqual(errors, []);
  }
  const snapshot = () => page.evaluate(()=>window.qa.snapshot());
  const command = name => page.locator('[data-command="' + name + '"]');
  const activate = async (name,index=0) => {
    const target = command(name).nth(index);
    if(touch) await target.tap(); else await target.click();
    await ready();
  };
  const coords = (path,fold=false) => page.evaluate(({path,fold})=>{
    const m = window.qa.map, b=m.graph?.byId.get(path) ?? m.layout?.byPath.get(path);
    if(!b) throw Error('not visible: ' + path);
    const screen = m.camera.toScreen({x:b.x+(fold?(-b.w/2+21):0),y:b.y});
    const r=m.canvas.getBoundingClientRect();
    return {x:screen.x+r.x,y:screen.y+r.y};
  },{path,fold});
  async function clickNode(path,fold=false) {
    const {x,y}=await coords(path,fold);
    if(touch) await page.touchscreen.tap(x,y); else await page.mouse.click(x,y);
    await ready();
  }
  const fingerprint = () => page.evaluate(()=>{
    const m = window.qa.map;
    if (m.graph) return JSON.stringify(m.graph.vertices.map(v=>[v.id,v.x,v.y,v.fixed]));
    return JSON.stringify([m.layout.boxes.map(b=>[b.item.path,b.x,b.y]),[...m.expanded]]);
  });
  async function find(text) {
    await activate('search');
    await page.locator('.bf-search').fill(text);
    await command('result').first().waitFor();
    await tick();
  }
  async function image(name) {
    await page.mouse.move(1,1);
    await tick();
    await page.screenshot({path:join(output,name + '.png'),scale:'css'});
  }
  function clean() {
    assert.deepEqual(errors,[], 'browser exceptions');
    assert.deepEqual(requests,[], 'map tried to load network assets');
  }
  const end = async () => {
    clean();
    const s = await snapshot();
    assert.deepEqual(s.violations,[]);
    assert.deepEqual(s.notices,[]);
    await context.close();
  };
  const cdp = await context.newCDPSession(page);
  async function gesture(seq) {
    for (let i=0;i<seq.length;i++) {
      const touchPoints = seq[i].map(([x,y],id)=>({x,y,id:id+1,radiusX:6,radiusY:6,force:0.7}));
      const type = !touchPoints.length ? 'touchEnd' : i===0 ? 'touchStart' : 'touchMove';
      await cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
      await tick();
    }
  }
  await ready();
  return {page, ready, tick, snapshot, command, activate, coords, clickNode, fingerprint, find, image, end, clean, cdp, gesture};
}
