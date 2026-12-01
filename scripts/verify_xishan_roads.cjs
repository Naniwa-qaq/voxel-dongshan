'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),ctx={};vm.createContext(ctx);vm.runInContext(fs.readFileSync(path.join(root,'西山岛_场景/js/voxel-roads.js'),'utf8'),ctx);
const checks=[];
function check(name,condition,detail){checks.push({name,passed:!!condition,...(detail===undefined?{}:{detail})});if(!condition)console.error('FAILED:',name,detail||'');}
const roads=[{id:'bend',kind:'residential',width:2.4,points:[[-8,4],[8,4],[19,15],[27,15]]},{id:'junction',kind:'service',width:2.4,points:[[8,-8],[8,4],[8,23]]}],original=JSON.stringify(roads);
const heightAt=(x,z)=>Math.round((2+Math.floor(x/4)*.6+Math.floor(z/4)*.2)*5)/5;
function build(index,x,z,step,options={}){const faces=[];const stats=index.buildChunk(x,z,step,{inspect:true,landAt:()=>true,heightAt,quad:(a,b,c,d,normal,color)=>faces.push({v:[a,b,c,d],normal,color}),...options});return {stats,faces};}
const index=ctx.XSVoxelRoads.create(roads,{chunkSize:32,maxStep:4}),result=build(index,0,0,.4);
check('bent corridors and junctions rasterise into solid road cells',result.stats.cellCount>100&&result.stats.sideFaces>0&&result.stats.sourceIds.length===2,result.stats.cellCount);
check('source coordinates and attributes remain unchanged',JSON.stringify(roads)===original);
function geometryIsVoxel(faces){return faces.every(f=>{
 const axis=f.normal.findIndex(n=>Math.abs(n)===1);return axis>=0&&f.normal.filter(n=>n!==0).length===1&&f.v.every(v=>Math.abs(v[axis]-f.v[0][axis])<1e-8&&v.every(n=>Math.abs(n*5-Math.round(n*5))<1e-6));
});}
check('every pavement face is axis aligned on the 0.2m construction grid',geometryIsVoxel(result.faces));
check('all treads follow displayed terrain cell heights with 0.2m thickness',result.stats.cells.every(c=>Math.abs(c.top-heightAt((c.ix+.5)*.4,(c.iz+.5)*.4)-.2)<1e-7&&Math.abs(c.top-c.bottom-.2)<1e-7));
check('pavement risers do not overlap the soil below the pavement',result.faces.filter(f=>!f.normal[1]).every(f=>Math.max(...f.v.map(v=>v[1]))-Math.min(...f.v.map(v=>v[1]))<=.200001));
const cells=new Map(result.stats.cells.map(c=>[c.ix+','+c.iz,c])),seen=new Set(),queue=[result.stats.cells[0]];
while(queue.length){const c=queue.pop(),key=c.ix+','+c.iz;if(seen.has(key))continue;seen.add(key);for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){const n=cells.get((c.ix+dx)+','+(c.iz+dz));if(n&&!seen.has(n.ix+','+n.iz))queue.push(n);}}
check('turns and intersections form one connected cell footprint',seen.size===cells.size);
const uniqueTop=new Set();let duplicate=false;for(const f of result.faces.filter(f=>f.normal[1]===1)){for(const c of result.stats.cells){const x=(c.ix+.5)*.4,z=(c.iz+.5)*.4;if(x>f.v[0][0]&&x<f.v[1][0]&&z>f.v[2][2]&&z<f.v[0][2]){const key=c.ix+','+c.iz;if(uniqueTop.has(key))duplicate=true;uniqueTop.add(key);}}}
check('overlapping road sources create one tread per cell at junctions',!duplicate&&uniqueTop.size===cells.size);
const reversed=build(ctx.XSVoxelRoads.create([...roads].reverse(),{chunkSize:32,maxStep:4}),0,0,.4);
const footprint=v=>v.stats.cells.map(c=>[c.ix,c.iz,c.top,c.color].join(',')).sort().join(';');
check('junction geometry is independent of source ordering',footprint(result)===footprint(reversed));
const straight=ctx.XSVoxelRoads.create([{id:'seam',width:3,points:[[-40,5],[70,5]]}],{chunkSize:32,maxStep:4});
const left=build(straight,0,0,.8,{heightAt:()=>2}),right=build(straight,32,0,.8,{heightAt:()=>2});
check('chunk halos suppress interior sidewalls at shared boundaries',[...left.faces,...right.faces].every(f=>!f.normal[0]||!f.v.every(v=>Math.abs(v[0]-32)<1e-7)));
check('adjacent chunks meet without holes or overlapping treads',left.stats.cells.filter(c=>c.ix===39).length===right.stats.cells.filter(c=>c.ix===0).length&&left.stats.cells.some(c=>c.ix===39));
const bridge=ctx.XSVoxelRoads.create([{id:'bridge',width:4,bridge:true,points:[[1,16],[30,16]]}],{chunkSize:32,sourceHeight:()=>1});
const overWater=build(bridge,0,0,.8,{landAt:()=>false,heightAt:()=>0});
check('bridges cross water with a horizontal deck and visible underside',overWater.stats.bridgeCells>0&&overWater.stats.bottomFaces>0&&overWater.stats.cells.every(c=>c.top===5.6&&c.bottom===5)&&geometryIsVoxel(overWater.faces));
const dryOnly=build(index,0,0,2,{landAt:()=>false});
check('ordinary roads do not create floating corridors over the lake',dryOnly.stats.cellCount===0&&dryOnly.faces.length===0);
const lods=[.4,.8,2,4].map(step=>build(index,0,0,step));
check('all four road detail levels use the same horizontal voxel construction',lods.every(v=>v.stats.cellCount>0&&geometryIsVoxel(v.faces)));
check('coarser views reduce resident road cells',lods.every((v,i)=>!i||v.stats.cellCount<lods[i-1].stats.cellCount),lods.map(v=>({step:v.stats.step,cells:v.stats.cellCount})));
const report={at:new Date().toISOString(),passed:checks.every(c=>c.passed),checks};const out=path.join(root,'西山岛_场景/qa/voxel-roads.json');fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:report.passed,checks:checks.length,failed:checks.filter(c=>!c.passed)}));if(!report.passed)process.exitCode=1;
