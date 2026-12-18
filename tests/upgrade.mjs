import assert from 'node:assert/strict';
import {harness,openBrowser} from './browser-kit.mjs';
import {simple,S} from './fixtures.mjs';
const browser=await openBrowser();
try {
  const version=process.argv[2];
  const t=await harness(browser,simple(),{mode:'entry',touch:true,dpr:2,w:1200,h:750});
  const {page,snapshot,activate,ready}=t;
  for(let i=0;i<2;i++){
    if(i) {await page.evaluate(()=>qa.launch());await ready();}
    const identity=await page.evaluate(()=>({
      view:qa.view.getViewType(),name:qa.view.getDisplayText(),ribbon:qa.ribbonName(),
      open:qa.commands.get('open').name,locate:qa.commands.get('locate').name,ids:[...qa.commands.keys()],
    }));
    assert.equal(identity.view,'branchwise-folder-map-view');
    assert.deepEqual(identity.ids,['open','locate']);
    if(version==='1.0.0') {
      assert.equal(identity.name,'文件夹地图');
      assert.equal((await snapshot()).visible,6);
      await activate('expand-all');
      await t.clickNode(S);
    } else {
      assert.equal(identity.name,'Branchwise 关系图谱');
      assert.equal(identity.open,'打开 Branchwise 关系图谱');
      assert.equal(identity.ribbon,identity.open);
      assert.equal(identity.locate,'在 Branchwise 关系图谱中定位当前笔记');
      assert.equal((await snapshot()).mode,'graph');
      await page.waitForFunction(()=>!qa.map.motion && !qa.map.frames);
      assert.equal((await snapshot()).edges,2);
      assert.equal((await snapshot()).count,3);
      await t.clickNode(S);
    }
    assert.equal((await snapshot()).selected,S);
    await activate('open-note');
    assert.equal((await snapshot()).opened.at(-1),S);
    await page.evaluate(()=>qa.disable());
    assert.equal((await snapshot()).handlers,0);
  }
  await t.end();
  console.log('PASS loaded, opened note, disabled and re-enabled with a browser API double',version);
} finally {await browser.close();}
