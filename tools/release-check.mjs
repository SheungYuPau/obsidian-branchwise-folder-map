/** Local release gate. CI verifies arbitrary commits without assuming a release
 * has already been measured. This extra check ties the checked-in evidence to
 * the exact release package after final browser runs. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
const text=path=>readFile(path,'utf8');
const manifest=JSON.parse(await text('manifest.json'));
const data=JSON.parse(await text('docs/benchmarks.json'));
const hashes=(await text('docs/SHA256SUMS.txt')).trim().split('\n');
const name=manifest.id+'-'+manifest.version+'.zip';
assert.equal(manifest.name,'Branchwise Graph');
assert.equal(manifest.version,data.version);
const files=['release/'+name,'main.js','manifest.json','styles.css'];
assert.equal(hashes.length,files.length);
for(const [i,path] of files.entries()) {
  const bytes=await readFile(path);
  const hash=createHash('sha256').update(bytes).digest('hex');
  assert.equal(hashes[i],hash+'  '+path.replace(/^release\//,''));
  if(i===0) {
    assert.equal(bytes.length,data.pluginBytes);
    assert.equal(hash,data.archiveSHA256);
  }
}
assert.ok(data.rounds.length>=1);
for(const round of data.rounds) {
  assert.deepEqual(round.force.map(r=>r.count),[1200,5000,20000]);
  assert.ok(round.force.every(r=>r.retainedAfterClose===0 && r.protectedFrames===6));
  assert.ok(round.tree.every(r=>r.visible>r.count && r.reopenCycles===4));
}
for(const file of ['CHANGELOG.md','docs/validation.md','docs/release-'+manifest.version+'.md']) {
  assert.ok((await text(file)).includes(manifest.version));
}
console.log('Verified the release evidence, package and all three runtime file hashes.');
// Check recorded Canvas data against the renderer's two palettes. The UI
// suite separately asserts that every intermediate stroke touches both ends.
for (const round of data.rounds) {
  assert.equal(round.graphChecks.length,10);
  assert.equal(round.treeChecks.length,11);
  assert.equal(round.strokes.length,4);
  assert.equal(new Set(round.strokes.map(s=>String(s.dark)+s.vertex)).size,4);
  for (const s of round.strokes) {
    assert.equal(s.touch,s.dark);
    const note=s.vertex==='观察/海岸/潮汐.md';
    if (!note) assert.equal(s.vertex,'\0folder:观察/海岸');
    assert.equal(s.edges.filter(e=>e.key[2]==='reference').length,note?6:0);
    assert.equal(s.edges.filter(e=>e.key[2]==='folder').length,note?1:4);
    assert.deepEqual(s.frames.map(f=>f.progress),[.2,.4,.65,.85,1,1]);
    assert.deepEqual(s.frames.map(f=>f.up),[false,false,false,false,false,true]);
    assert.ok(s.frames.every(f=>f.lines===s.edges.length));
    assert.equal(s.frames.at(-1).x,s.frames.at(-2).x);
    assert.equal(s.frames.at(-1).y,s.frames.at(-2).y);
    for(const e of s.edges){
      assert.equal(e.count,1);
      assert.deepEqual(e.dash,[]);
      assert.equal(e.width,s.edges[0].width);
      assert.ok(Math.abs(e.alpha-.86)<1e-5);
      const ref=e.key[2]==='reference';
      assert.equal(e.color,s.dark?(ref?'#71b4ff':'#f49a64'):(ref?'#186bc5':'#b64902'));
    }
  }
  assert.match(round.limits.force.nodes,/100,000/);
  assert.match(round.limits.force.edges,/300,000/);
  assert.equal(round.limits.tree.cancelledBuild,true);
}
const report=await text('docs/validation.md');
assert.ok(report.includes(data.archiveSHA256));
console.log('Verified both line types and the recorded intermediate drag frames.');
// Keep the mobile report tied to the actual archive tested, including
// independently sampled gesture frames and the post-gesture redraw.
const mobile=JSON.parse(await text('docs/mobile.json'));
assert.equal(mobile.archiveSHA256,data.archiveSHA256);
assert.equal(mobile.browser,data.rounds.at(-1).browser);
for(const zoom of [.035,.052]) {
  const rows=mobile.quality.filter(r=>Math.abs(r.zoom-zoom)<1e-7);
  assert.deepEqual(rows.map(r=>[r.count,r.edges]),[[550,1100],[550,1101],[3500,0],[3501,0],[5000,10000]]);
  assert.ok(rows.every(r=>r.dpr===3 && r.clear && !r.crowded && r.arcs>=r.visible && !r.squares && r.labels>0));
}
assert.equal(mobile.pinch.length,13);
assert.ok(mobile.pinch.some(f=>f.css) && mobile.pinch.some(f=>!f.css));
assert.ok(mobile.pinch.every(f=>f.ratio===3 && f.delta<.1 && f.preview<=1.25 && f.preview>=.75));
assert.equal(mobile.wheel.length,2);
assert.ok(mobile.wheel.every(r=>r.frames===36 && r.finalFrameMs>0 && !r.css));
assert.ok(mobile.sizes.length>=30 && mobile.sizes.every(r=>r.clear && !r.errors.length));
for(const tag of ['tree-detail-29','tree-nav-hidden','visible-tab','drag-to-edge','host-already-inset',
  'low-zoom-settings','low-zoom-pinch-release','low-zoom-pan-release','640/320/true','640/320/false']) {
  assert.ok(mobile.sizes.some(r=>r.tag===tag),tag);
}
for(const dark of [true,false])for(const focus of [true,false]) {
  const rows=mobile.contrast.filter(r=>r.dark===dark && r.focus===focus);
  assert.equal(rows.length,8);
  assert.ok(rows.every(r=>r.ratio>=7 && r.labels>0));
  assert.ok(rows.at(-1).font>=rows[0].font+6);
}
assert.ok(mobile.tree.every(r=>!r.empty && !r.overlap && r.names.length));
assert.ok(mobile.rest.length && mobile.rest.every(r=>!r.raf && !r.draws && r.heat===r.after && r.pending));
assert.ok(!mobile.inactive.raf && !mobile.inactive.draws && mobile.inactive.pending);
for(const version of ['1.1.0',manifest.version]) {
  const observed=JSON.parse(await text('docs/viewport-'+version+'.json'));
  assert.equal(observed.version,version);
  assert.equal(observed.cases.length,2);
  if(version===manifest.version)assert.ok(observed.cases.every(r=>r.records>0 && r.records<10));
}
console.log('Verified mobile rendering, input, visibility and viewport evidence.');
const pixels=JSON.parse(await text('docs/pixels.json'));
assert.equal(pixels.browser,mobile.browser);
assert.deepEqual(pixels.themes.map(r=>r.dark),[false,true]);
for(const theme of pixels.themes) {
  assert.equal(theme.settings,16);
  assert.equal(theme.rows.length,theme.settings);
  assert.ok(theme.rows.every(r=>r.labels>0 && r.ink>0 && r.peak>7));
}
console.log('Verified the separate Canvas glyph pixel sample.');
