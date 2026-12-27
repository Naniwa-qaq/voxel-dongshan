/* Compare the actual emitted asset envelopes, not nominal plot rectangles.
   Conservative planar boxes catch every possible 3D building intersection;
   only pairs whose 2D envelopes meet require local box-union inspection. */
'use strict';
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const app = path.resolve(__dirname, '..'), root = path.resolve(app, '..');
const D = JSON.parse(fs.readFileSync(path.join(app, 'data/unified-map.json'), 'utf8'));
const C = vm.createContext({ console, performance, DSUnifiedMap: D }); C.window = C;
for (const file of ['architecture.js', 'content.js', 'poi-architecture.js', 'town-context.js', 'poi-expansion.js']) vm.runInContext(fs.readFileSync(path.join(app, 'js', file), 'utf8'), C, { filename: file });
const P = C.DSPOIExpansion, fresh = new Set(P.houses.map(h => h.id));
function polygon(h, x0, z0, x1, z1) { const c = Math.cos(h.rotation || 0), s = Math.sin(h.rotation || 0); return [[x0,z0],[x1,z0],[x1,z1],[x0,z1]].map(([x,z])=>[h.x+c*x+s*z,h.z-s*x+c*z]); }
function bounds(p) { return {minX:Math.min(...p.map(a=>a[0])),maxX:Math.max(...p.map(a=>a[0])),minZ:Math.min(...p.map(a=>a[1])),maxZ:Math.max(...p.map(a=>a[1]))}; }
function crosses(a,b,c) {return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);}
function intersect(a,b) {
  let p=a;
  for(let j=0;j<b.length&&p.length;j++){
    const u=b[j],v=b[(j+1)%b.length],out=[];
    for(let i=0;i<p.length;i++){
      const from=p[i],to=p[(i+1)%p.length],c0=crosses(u,v,from),c1=crosses(u,v,to),inside0=c0>=-1e-9,inside1=c1>=-1e-9;
      if(inside0)out.push(from);
      if(inside0!==inside1){const t=c0/(c0-c1);out.push([from[0]+t*(to[0]-from[0]),from[1]+t*(to[1]-from[1])]);}
    }p=out;
  }
  let area=0;for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length];area+=a[0]*b[1]-b[0]*a[1];}return Math.abs(area)/2;
}
const assets = D.houses.map(original=>{
  const h=C.DSContent.varied(original,D),solids=[],builder={box(x,y,z,w,hh,d,color){solids.push({x,y,z,w,h:hh,d,color});}};
  const a=C.DSPOIArchitecture.build(builder,h)||C.DSContent.build(builder,h),bb=a.bounds||{minX:Math.min(...solids.map(b=>b.x-b.w/2)),maxX:Math.max(...solids.map(b=>b.x+b.w/2)),minZ:Math.min(...solids.map(b=>b.z-b.d/2)),maxZ:Math.max(...solids.map(b=>b.z+b.d/2))};
  const poly=polygon(h,bb.minX,bb.minZ,bb.maxX,bb.maxZ);
  return {h,a,solids,bb,poly,world:bounds(poly),fresh:fresh.has(h.id)};
});
const envelopePairs=[],solidProjectionPairs=[],nominalEnvelopeExceptions=[];
for(const a of assets.filter(a=>a.fresh)) {
  const margin=['parkedBus','stoneQuay','quayStairs','stoneArchway'].includes(a.h.type)?.2:1.2;
  const nominal={minX:-a.h.width/2-margin,maxX:a.h.width/2+margin,minZ:-a.h.depth/2-margin,maxZ:a.h.depth/2+margin};
  const excess={}; for(const key of Object.keys(nominal)){const x=key.startsWith('min')?nominal[key]-a.bb[key]:a.bb[key]-nominal[key];if(x>1e-6)excess[key]=+x.toFixed(3);}
  if(Object.keys(excess).length)nominalEnvelopeExceptions.push({id:a.h.id,type:a.h.type,nominalMargin:margin,excessMetres:excess,actualLocalBounds:a.bb});
  for(const b of assets) {
    if(a===b||(b.fresh&&a.h.id>b.h.id))continue;
    if(a.world.maxX<=b.world.minX||b.world.maxX<=a.world.minX||a.world.maxZ<=b.world.minZ||b.world.maxZ<=a.world.minZ)continue;
    const area=intersect(a.poly,b.poly);if(area<.0001)continue;
    envelopePairs.push({a:a.h.id,b:b.h.id,area:+area.toFixed(4),otherIsNew:b.fresh});
    let maxOverlap=0,example=null;
    const aa=a.solids.map(x=>({...x,poly:polygon(a.h,x.x-x.w/2,x.z-x.d/2,x.x+x.w/2,x.z+x.d/2)}));
    const bs=b.solids.map(x=>({...x,poly:polygon(b.h,x.x-x.w/2,x.z-x.d/2,x.x+x.w/2,x.z+x.d/2)}));
    for(const x of aa)for(const y of bs){const n=intersect(x.poly,y.poly);if(n>maxOverlap){maxOverlap=n;example={a:{x:x.x,y:x.y,z:x.z,w:x.w,h:x.h,d:x.d},b:{x:y.x,y:y.y,z:y.z,w:y.w,h:y.h,d:y.d}};}}
    if(maxOverlap>.0001)solidProjectionPairs.push({a:a.h.id,b:b.h.id,maxSingleBoxPlanOverlap:+maxOverlap.toFixed(4),example});
  }
}
const report={date:'2026-10-24',policy:'Actual DSPOIArchitecture and DSContent emitted boxes; final DSPOIExpansion applied to town-context and unified-map. Axis-aligned local bounds transformed by actual rotation. Conservative 2D envelope check excludes no building type. Roads intentionally not included: open gate/stone-archway crossings are valid. A planar solid overlap would need elevation review before declaring a 3D collision.',passed:envelopePairs.length===0,newCount:assets.filter(a=>a.fresh).length,retainedCount:assets.filter(a=>!a.fresh).length,envelopePairs,solidProjectionPairs,nominalEnvelopeExceptions,assets:assets.filter(a=>a.fresh).map(({h,a,bb,world})=>({id:h.id,type:h.type,width:a.width,depth:a.depth,height:a.height,actualWidth:a.actualWidth,actualDepth:a.actualDepth,localBounds:bb,worldBounds:world}))};
const target=process.argv[2]||path.join(root,'work/poi-layout-exact-audit.json');fs.writeFileSync(path.resolve(target),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({passed:report.passed,newCount:report.newCount,retainedCount:report.retainedCount,envelopePairs,solidProjectionPairs,nominalEnvelopeExceptions},null,2));process.exitCode=report.passed?0:1;
