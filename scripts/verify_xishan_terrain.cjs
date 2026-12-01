'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),app=path.join(root,'西山岛_场景'),ctx={atob,console};
ctx.window=ctx;vm.createContext(ctx);
for(const file of ['data/geography.js','data/hydrography.js','data/mingyuewan.js','data/dongcun.js','js/island-terrain.js','js/mingyuewan.js','js/hydrography.js'])
  vm.runInContext(fs.readFileSync(path.join(app,file),'utf8'),ctx,{filename:file});
const geo=ctx.XSGeography,data=ctx.XSHydroData,grid=geo.terrain,sourceRings=JSON.stringify(geo.coastline),checks=[];
const decode=(value,Type)=>{
  const buffer=Buffer.from(value,'base64');
  return new Type(buffer.buffer,buffer.byteOffset,buffer.byteLength/Type.BYTES_PER_ELEMENT);
};
grid.heights=decode(grid.heights,Int16Array);grid.land=decode(grid.land,Uint8Array);grid.cover=decode(grid.cover,Uint8Array);
function check(name,passed,detail){
  checks.push({name,passed:!!passed,...(detail===undefined?{}:{detail})});
  if(!passed)console.error('FAILED',name,detail??'');
}
function source(x,z){
  const fx=(x-grid.minX)/grid.step-.5,fz=(z-grid.minZ)/grid.step-.5,col=Math.floor(fx),row=Math.floor(fz);
  if(col<0||row<0||col>=grid.cols-1||row>=grid.rows-1)return {h:0,land:0};
  const tx=fx-col,tz=fz-row,offset=row*grid.cols+col;
  const h=((grid.heights[offset]*(1-tx)+grid.heights[offset+1]*tx)*(1-tz)+(grid.heights[offset+grid.cols]*(1-tx)+grid.heights[offset+grid.cols+1]*tx)*tz)*grid.heightQuantum;
  return {h,land:grid.land[Math.round(fz)*grid.cols+Math.round(fx)]};
}
function inside(x,z,ring){
  let crossings=0;
  for(let index=0,last=ring.length-1;index<ring.length;last=index++){
    const [ax,az]=ring[index],[bx,bz]=ring[last];
    if((az>z)!==(bz>z)&&x<(bx-ax)*(z-az)/(bz-az)+ax)crossings++;
  }
  return crossings%2===1;
}
const coast=ctx.XSIslandTerrain.makeCoast(geo.coastline,grid);
const [south,north]=[ctx.XSMingyuewanData,ctx.XSDongcunData].map(ctx.XSMingyuewan.create);
const detail={
  refinements:new Map([...south.refinements,...north.refinements]),
  adjustSource:(x,z,s)=>north.adjustSource(x,z,south.adjustSource(x,z,s)),
  waterLevel:south.waterLevel,
};
const surface=ctx.XSHydrography.create(data,source,detail,coast);
check('fine shoreline preserves the source rings and corrects coarse land on both sides',sourceRings===JSON.stringify(geo.coastline)&&coast.stats.addedLandCells>10000&&coast.stats.removedLandCells>10000,coast.stats);
const probes=[];
for(const ring of geo.coastline)for(let index=1;index<ring.length;index+=3){
  const [ax,az]=ring[index-1],[bx,bz]=ring[index],length=Math.hypot(bx-ax,bz-az);
  for(const side of [-1,1]){
    const x=Math.floor(((ax+bx)/2-(bz-az)/Math.max(1,length)*side*3)/2)*2+1;
    const z=Math.floor(((az+bz)/2+(bx-ax)/Math.max(1,length)*side*3)/2)*2+1;
    const tile=coast.tiles.get(Math.floor(x/256)*256+','+Math.floor(z/256)*256);
    probes.push({x,z,tile});
  }
}
let wrongMask=0,wrongQueries=0;
for(const {x,z,tile} of probes){
  const expected=geo.coastline.reduce((sum,ring)=>sum+(inside(x,z,ring)?1:0),0)%2===1;
  const value=tile?.land[Math.floor((z-tile.z)/2)*128+Math.floor((x-tile.x)/2)];
  if(!tile||value!==2&&!!value!==expected)wrongMask++;
  if(value===2||surface.waterAt(x,z))continue;
  for(const step of [2,4,16,64])if(!!surface.surfaceAt(x,z,step).land!==expected)wrongQueries++;
}
check('coast samples match the full polygon across all terrain levels',wrongMask===0&&wrongQueries===0,{samples:probes.length,wrongMask,wrongQueries});
const atlas=surface.makeAtlas();
function flags(x,z,size){
  const tileX=Math.floor(x/256),tileZ=Math.floor(z/256),col=tileX-atlas.minX,row=tileZ-atlas.minZ;
  if(col<0||row<0||col>=atlas.mapWidth||row>=atlas.mapHeight)return 0;
  const offset=(row*atlas.mapWidth+col)*4,slot=atlas.map[offset]+atlas.map[offset+1]*256;
  if(!slot)return 0;
  const cols=256/size,startX=cols===128?0:cols===64?128:192-cols*2,startZ=cols>=64?0:64;
  const px=slot%atlas.columns*atlas.tileWidth+startX+Math.floor((x-tileX*256)/size);
  const pz=Math.floor(slot/atlas.columns)*128+startZ+Math.floor((z-tileZ*256)/size);
  return atlas.atlas[pz*atlas.width+px];
}
let mismatches=0;
for(const {x,z} of probes)for(const base of [2,4,16,64]){
  let size=base;
  if(flags(x,z,2)>127){if(!surface.waterAt(x,z))mismatches++;continue;}
  while(size>2){
    const value=flags(x,z,size),coastal=Math.floor(value/16)%4;
    if(value<64&&coastal<2.5)break;
    size/=2;
  }
  const coastal=Math.floor(flags(x,z,size)/16)%4,actual=surface.surfaceAt(x,z,base);
  if(size!==actual.size||coastal>.5&&(coastal>1.5)!==!!actual.land)mismatches++;
}
check('GPU shoreline flags and CPU surface sampling agree at every distance',mismatches===0,{mismatches,texture:[atlas.width,atlas.height],bytes:atlas.atlas.length});
let dry=0,mismatch=0;
for(const tile of [...coast.tiles.values()].filter((tile,index)=>index%19===0)){
  surface.visitDryCells(tile.x,tile.z,64,cell=>{
    dry++;
    const expected=surface.surfaceAt(cell.x+cell.size/2,cell.z+cell.size/2,64);
    if(!expected.land||expected.size!==cell.size||expected.h!==cell.h)mismatch++;
  });
}
check('rendered coastal cells and public surface queries stay in sync',dry>100&&mismatch===0,{dry,mismatch});
const core=ctx.XSMingyuewanData.bounds,near=ctx.XSIslandTerrain.stepForChunk(-256,4608,{x:-200,z:4760,distance:100},core);
const far=ctx.XSIslandTerrain.stepForChunk(-256,4608,{x:-200,z:4760,distance:15000},core);
const outside=ctx.XSIslandTerrain.stepForChunk(4096,4096,{x:4200,z:4200,distance:100},core);
check('two-metre terrain is limited to close views of the refined area',near===2&&far===64&&outside===4,{near,far,outside});
const palette=ctx.XSIslandTerrain.naturalPalette.map(value=>[value>>16&255,value>>8&255,value&255]);
const labels=new Uint8Array(48*9);for(let row=0;row<9;row++)labels.fill(2,row*48+24,(row+1)*48);
const before=Buffer.from(labels),raster={cols:48,rows:9,values:labels};
const hard=ctx.XSIslandTerrain.palettePixels(raster,palette,false),soft=ctx.XSIslandTerrain.palettePixels(raster,palette,true);
const gap=pixels=>Math.max(...[0,1,2].map(channel=>Math.abs(pixels[(4*48+23)*4+channel]-pixels[(4*48+24)*4+channel])));
const tones=new Set(Array.from({length:10},(_,index)=>soft[(4*48+19+index)*4]).values());
check('display cover blends across source pixels and preserves the original classifications',Buffer.from(labels).equals(before)&&tones.size>3&&gap(soft)<gap(hard)/2,{sourceStep:gap(hard),displayStep:gap(soft),tones:tones.size});
const hashes=JSON.parse(fs.readFileSync(path.join(root,'西山岛_数据/derived/mingyuewan/manifest.json'),'utf8')).sources;
check('source data used for the refined village remains unchanged',hashes.every(record=>crypto.createHash('sha256').update(fs.readFileSync(path.join(root,record.path))).digest('hex')===record.sha256));
check('coastal occlusion atlas fits a 4096 texture and a 16 MiB budget',atlas.width<=4096&&atlas.height<=4096&&atlas.atlas.length<16*1024**2,atlas.atlas.length);
const report={at:new Date().toISOString(),passed:checks.every(record=>record.passed),checks};
fs.writeFileSync(path.join(app,'qa/terrain-logic.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({passed:report.passed,checks:checks.length,failed:checks.filter(record=>!record.passed)}));
if(!report.passed)process.exitCode=1;
