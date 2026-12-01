/* Read the existing generators without changing them; bake independent assets. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const old = path.join(root, '东山镇_重制版');
const out = path.join(root, '西山岛_场景');
const ctx = { console, Math, Map, Set, Float32Array, Uint32Array, Uint16Array, Uint8Array, Int8Array };
ctx.window = ctx; ctx.globalThis = ctx; vm.createContext(ctx);
const inputs = ['architecture.js', 'vegetation.js', 'meshing.js', 'day-night.js'];
const sources = inputs.map(name => {
  const p = path.join(old, 'js', name), source = fs.readFileSync(p, 'utf8');
  vm.runInContext(source, ctx, {filename:name});
  return {path:path.relative(root,p).replaceAll('\\','/'), sha256:crypto.createHash('sha256').update(source).digest('hex')};
});
const definitions = [
  {id:'house', family:'architecture', type:'house', width:11.2, depth:8.4, floors:2, seed:41},
  {id:'sideCourt', family:'architecture', type:'sideCourt', width:14.4, depth:12, floors:1, seed:14},
  {id:'rowHouse', family:'architecture', type:'rowHouse', width:13.2, depth:7.6, seed:21},
  {id:'workshop', family:'architecture', type:'workshop', width:12, depth:7.2, seed:34},
  {id:'villageHouse', family:'architecture', type:'villageHouse', width:11.2, depth:9.6, seed:27},
  {id:'pavilion', family:'architecture', type:'pavilion', seed:11},
  ...['camphor','evergreen','deciduous','loquat','waxberry','willow','pine','bamboo'].map((type,i)=>({id:type,family:'vegetation',type,scale:1,seed:17+i*11})),
  ...['grass','fern','sedge','shrub','litter'].map((kind,i)=>({id:kind,family:'ground',kind,seed:73+i*9}))
];
const b64 = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
const linear = value => value <= .04045 ? value/12.92 : ((value+.055)/1.055)**2.4;
function bake(spec, quantum=.2, compact=false){
  const boxes = [], builder = {box(x,y,z,w,h,d,color){boxes.push({x,y,z,w,h,d,color});}};
  const meta = spec.family==='architecture' ? ctx.DSArchitecture.build(builder,spec) : spec.family==='ground' ? ctx.DSVegetation.buildGround(builder,spec) : ctx.DSVegetation.build(builder,spec);
  const mesh = ctx.DSMeshing.build(boxes,{quantum});
  const vertexCount=mesh.faces.length*4;
  const p = compact ? new Int16Array(vertexCount*3) : new Float32Array(vertexCount*3);
  const n = new Int8Array(p.length), c = new Uint8Array(p.length);
  const index = compact && vertexCount<=65536 ? new Uint16Array(mesh.faces.length*6) : new Uint32Array(mesh.faces.length*6);
  mesh.faces.forEach((f,i)=>{
    const color=[f.color>>16&255,f.color>>8&255,f.color&255].map(v=>Math.round(linear(v/255)*255));
    [f.a,f.b,f.c,f.d].forEach((v,j)=>{p.set(compact?v.map(k=>Math.round(k*5)):v,i*12+j*3);n.set(f.n,i*12+j*3);c.set(color,i*12+j*3)});
    const k=i*4;index.set([k,k+1,k+2,k,k+2,k+3],i*6);
  });
  return {spec,meta,boxes:boxes.length,faces:mesh.faces.length,position:b64(p),normal:b64(n),color:b64(c),index:b64(index),...(compact?{positionQuantum:.2,indexBytes:index.BYTES_PER_ELEMENT}:{})};
}
if(process.argv.includes('--mingyuewan')){
  const assets={};
  for(const spec of definitions.filter(s=>['camphor','evergreen','deciduous','loquat','pine'].includes(s.id))){
    for(const [level,quantum] of [['medium',.8],['far',1.6]]){
      const id=`mw-${spec.id}-${level}`;
      assets[id]=bake({...spec,id},quantum,true);
    }
  }
  fs.writeFileSync(path.join(out,'data','mingyuewan-assets.js'),'window.XSMingyuewanAssets='+JSON.stringify({version:'mingyuewan-assets-2',sources,assets})+';\n');
  console.log(`Baked ${Object.keys(assets).length} shared tree LOD assets.`);
  process.exit(0);
}
const assets = Object.fromEntries(definitions.map(spec=>{
  const asset=bake(spec);
  console.log(`${spec.id}: ${asset.boxes} boxes -> ${asset.faces} exposed faces`);
  return [spec.id,asset];
}));
const result={version:'xishan-assets-1',grid:.2,sources,assets};
fs.mkdirSync(path.join(out,'data'),{recursive:true});
fs.mkdirSync(path.join(out,'vendor'),{recursive:true});
fs.writeFileSync(path.join(out,'data','assets.js'),'window.XSAssets='+JSON.stringify(result)+';\n');
for(const name of ['three.min.js','THREE-LICENSE.txt']) fs.copyFileSync(path.join(old,'vendor',name),path.join(out,'vendor',name));
// Timetable logic is retained as a local reusable library, with provenance.
fs.copyFileSync(path.join(old,'js','day-night.js'),path.join(out,'vendor','day-night.js'));
fs.writeFileSync(path.join(out,'data','asset-provenance.json'),JSON.stringify({version:result.version,grid:.2,sources,assets:Object.entries(assets).map(([id,a])=>({id,spec:a.spec,boxes:a.boxes,faces:a.faces,source:a.meta.source}))},null,2)+'\n');
