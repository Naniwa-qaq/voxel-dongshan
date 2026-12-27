'use strict';
// Package only the camera and survey data needed by the file:// comparison page.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../西山岛_场景/qa/nearview/spring');
const read=f=>JSON.parse(fs.readFileSync(path.join(root,f),'utf8'));
const before=read('before.json'),after=read('after.json'),replay=read('replay/cameras.json');
const perf=read('benchmark.json'),qa=read('current/runtime.json');
const labels={thresholds:'门口磨痕',herbBeds:'菜畦',drains:'石沟',climbers:'攀藤',hedges:'矮篱',fernBanks:'苔石',fernClumps:'林下蕨丛'};
const data={samples:{},tests:qa.checks.length,passed:qa.checks.filter(c=>c.pass).length,measure:perf.summary};
const names={mingyuewan:'明月湾',jiangdong:'蒋东村','southwest-shore':'西南岸'};
let total=0;
for(const [id,a] of Object.entries(after)){
  const old=before[id],frames={},routeCount=a.ranges.length;
  assert.equal(a.result.length,old.result.length);
  for(const f of a.result){
    const source=f.baseline?replay:old.result;
    assert.deepEqual(f.cam,source.find(q=>q.name===f.name).cam);
    for(const folder of ['after',f.baseline||'before']){
      const jpg=path.join(root,folder,f.name+'.jpg');
      assert(fs.statSync(jpg).size>1024,jpg);
    }
    const {target,distance,bearing,pitch}=f.cam;
    frames[f.name]=[[...target,distance,bearing,pitch].join(','),f.baseline||'before'];
    total++;
  }
  const tiles=a.tiles.map((t,i)=>{
    const sites=a.sites.filter(p=>p.x>=t.x&&p.z>=t.z&&p.x<t.x+64&&p.z<t.z+64);
    const counts={};
    for(const p of sites)counts[labels[p.kind]]=(counts[labels[p.kind]]||0)+1;
    const oldN=old.tiles[i].props;
    const type=t.land===0?'水面':t.wet>18&&t.roof<24?'低岸':t.roof>85?'院巷':
       t.orchard>12?'茶果园':t.trees>42?'林地':'开敞地';
    const flag=!t.land||t.land<26&&!t.props?'留白':oldN>=(id==='southwest-shore'?8:16)?'查重复':
       t.trees>72?'查遮挡':!t.props&&!sites.length?'看地表':'常规';
    return {name:t.name,type,flag,counts,oldN,now:t.props,land:t.land,trees:t.trees,orchard:t.orchard,
      key:String.fromCharCode(65+Math.floor(i/a.cols))+(i%a.cols+1)};
  });
  const info=data.samples[id]={id,title:names[id],cols:a.cols,tiles,frames,ranges:a.ranges,
    oldN:old.log.length,now:a.log.length,logged:a.sites.length,
    covered:tiles.filter(t=>Object.keys(t.counts).length).length,plants:a.stats.plants,
    land:tiles.filter(t=>t.land>0).length};
  console.log(info.title,'边缘与门前记录',info.logged,'分布',info.covered+'/'+info.land,
    '原版与新版补充静物组',info.oldN,info.now);
  assert.equal(routeCount,3);
  assert.equal(info.logged,Object.values(tiles).reduce((n,t)=>n+Object.values(t.counts).reduce((a,b)=>a+b,0),0));
}
assert.equal(total,140);
fs.writeFileSync(path.join(root,'report.js'),'window.XSSpringReview='+JSON.stringify(data)+';\n');
console.log(total+' matched pairs',data.passed+'/'+data.tests);
