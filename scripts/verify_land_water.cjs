/* Source-network and parcel ownership audit without a WebGL browser. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),app=path.join(root,'东山镇_重制版');
const C={console};C.window=C;vm.createContext(C);
for(const f of ['architecture','content','poi-architecture','unified-map','town-context','poi-expansion','road-completion','settlement-design','land-water-data','land-water']){const file=path.join(app,'js',f+'.js');if(fs.existsSync(file))vm.runInContext(fs.readFileSync(file,'utf8'),C,{filename:f})}
const D=C.DSUnifiedMap,L=C.DSLandWater;
if(C.DSRoadCompletion)C.DSRoadCompletion.configure(D);
if(C.DSSettlementDesign)C.DSSettlementDesign.configure(D);
const sources=path.join(root,'东山镇_数据/working/dongshan_sources_utm51n.gpkg'),sourceHash=crypto.createHash('sha256').update(fs.readFileSync(sources)).digest('hex');
L.configure(D);const count=D.water.canals.length;L.configure(D);
const checks=[];const test=(name,passed,detail)=>checks.push({name,passed:!!passed,...(detail?{detail}:{})});
test('restored 23 omitted source waterways',count===26&&C.DSLandWaterData.canals.length===23);
test('configuration idempotent',count===D.water.canals.length);
test('both source sides retained instead of dropping shorter split',C.DSLandWaterData.canals.every(c=>c.sourceDisplayPoints?.length>=2&&!c.displayAvoidance.some(s=>s.includes('omitted'))));
const parcels=[...D.zones.filter(z=>z.id!=='luxiang'),...D.pois.filter(p=>['moli-middle-school','moli-primary-school','dongshan-bus-terminal'].includes(p.id))];
function clipped(a,b,r){let lo=0,hi=1;const dx=b[0]-a[0],dz=b[1]-a[1];for(const[p,q]of[[-dx,a[0]-r.minX],[dx,r.maxX-a[0]],[-dz,a[1]-r.minZ],[dz,r.maxZ-a[1]]]){if(Math.abs(p)<1e-9){if(q<0)return false;continue}const t=q/p;if(p<0)lo=Math.max(lo,t);else hi=Math.min(hi,t);if(lo>hi)return false}return hi-lo>1e-6}
const crossings=[];for(const c of D.water.canals.filter(c=>c.id.startsWith('water-network::')))for(const p of parcels)for(let i=1;i<c.points.length;i++)if(clipped(c.points[i-1],c.points[i],p.bounds))crossings.push({canal:c.id,parcel:p.id,segment:i});
test('display water avoids current school and garden parcels',crossings.length===0,crossings);
const lake=(x,z)=>x<-160,design=(x,z)=>Math.max(.8,8+x*.003+z*.001);
const profile=L.prepare(design,lake),segments=L.segments;
test('water profiles and widths finite',segments.every(s=>[...s.a,...s.b,s.la,s.lb,s.wa,s.wb,s.bank].every(Number.isFinite)&&s.wa>0&&s.wb>0));
const sample=segments[Math.floor(segments.length/2)],x=(sample.a[0]+sample.b[0])/2,z=(sample.a[1]+sample.b[1])/2,w=L.waterAt(x,z);
test('canal bed shallow and near the local water level',w&&Math.abs(w.level-w.bed-.45)<1e-6);
test('positive inland water elevation instead of forced lake zero',segments.some(s=>s.la>2));
test('riparian moisture falls away from water',L.moistureAt(x,z)>.8&&L.moistureAt(900,-1100)<.2);
const T=require(path.join(app,'vendor/three.min.js')),waterGroup=new T.Group(),contextGroup=new T.Group();
const waterGeometry=L.buildWaterSurface({THREE:T,group:waterGroup,bounds:D.bounds,lakeAt:lake});
const context=L.buildContext({THREE:T,group:contextGroup,bounds:D.bounds,groundAt:design,designHeight:design});
const finiteMeshes=[...waterGroup.children,...contextGroup.children].every(m=>Array.from(m.geometry.attributes.position.array).every(Number.isFinite));
test('water and mainland geometries finite',finiteMeshes);
test('context contains both actual lake and land outside the frame',context.landQuads>100&&context.waterQuads>100,context);
test('water geometry is masked instead of a world-covering plane',waterGeometry.lakeQuads>0&&waterGeometry.riverQuads>0&&waterGroup.children.length===1,waterGeometry);
test('context shares core linear ground colour and one water draw',context.sharedWaterMesh&&context.colorSpace.includes('linear RGB'));
const contextNormals=contextGroup.children[0].geometry.attributes.normal.array;let slopedFaces=0;for(let i=0;i<contextNormals.length;i+=3){const n=[Math.abs(contextNormals[i]),Math.abs(contextNormals[i+1]),Math.abs(contextNormals[i+2])];if(n.filter(v=>v>1e-5).length!==1)slopedFaces++;}
test('background uses only horizontal tops and vertical walls',context.voxelContext&&context.wallQuads>0&&slopedFaces===0,{slopedFaces,wallQuads:context.wallQuads});
// Execute the exact current scene height functions, with its real display grid
// and final shared campus terraces. A synthetic flat plane would miss the
// severe cuts caused by a fixed river gradient on the compressed mountain.
C.D=D;C.shore=D.water.shore;C.canals=D.water.canals;C.clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const sceneSource=fs.readFileSync(path.join(app,'js/scene.js'),'utf8');
vm.runInContext(sceneSource.slice(sceneSource.indexOf('function rawHeight('),sceneSource.indexOf('function localOf(')),C);
const mask=D.water.mask,values=new Uint8Array(mask.cols*mask.rows);let offset=0;for(let i=0;i<mask.runs.length;i+=2){values.fill(mask.runs[i+1],offset,offset+mask.runs[i]);offset+=mask.runs[i]}
const realLake=(x,z)=>{const ix=Math.floor((x-mask.minX)/mask.step),iz=Math.floor((z-mask.minZ)/mask.step);return ix>=0&&iz>=0&&ix<mask.cols&&iz<mask.rows&&values[iz*mask.cols+ix]===1};
const actualProfile=L.prepare(C.designHeight,realLake),cuts=[];
for(const s of L.segments)for(const t of[0,.25,.5,.75,1]){const x=s.a[0]+(s.b[0]-s.a[0])*t,z=s.a[1]+(s.b[1]-s.a[1])*t;if(realLake(x,z))continue;const natural=C.designHeight(x,z),level=s.la+(s.lb-s.la)*t;cuts.push({id:s.id,x,z,natural,level,cut:natural-level})}
cuts.sort((a,b)=>b.cut-a.cut);const riverCuts={maxBankToWater:cuts[0]?.cut||0,worstSamples:cuts.slice(0,10)};
test('real scene river water stays within .95m of local terrain',riverCuts.maxBankToWater<=.95,riverCuts);
const report={date:'2026-10-25',passed:checks.every(c=>c.passed),checks,profile,actualProfile,riverCuts,source:{file:'东山镇_数据/working/dongshan_sources_utm51n.gpkg',sha256:sourceHash},policy:L.policy,displayAvoidances:D.water.canals.filter(c=>c.runtimeDisplayAvoidance?.length).map(c=>({id:c.id,parcels:c.runtimeDisplayAvoidance}))};
fs.writeFileSync(path.join(app,'qa/land-water-logic-qa.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify({passed:report.passed,checks:checks.length,canals:count,failed:checks.filter(c=>!c.passed)},null,2));if(!report.passed)process.exitCode=1;
