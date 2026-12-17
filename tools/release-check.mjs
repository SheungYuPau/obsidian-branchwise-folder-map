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
for(const file of ['CHANGELOG.md','docs/validation.md','docs/release-1.1.0.md']) {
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
