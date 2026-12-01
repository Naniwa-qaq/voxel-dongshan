'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),app=path.join(root,'西山岛_场景'),ctx={window:{},atob};vm.createContext(ctx);
for(const file of ['data/geography.js','data/hydrography.js','js/hydrography.js'])vm.runInContext(fs.readFileSync(path.join(app,file),'utf8'),ctx,{filename:path.basename(file)});
const data=ctx.window.XSHydroData,g=ctx.window.XSGeography.terrain;
const decode=(s,Type)=>{const b=Buffer.from(s,'base64');return new Type(b.buffer,b.byteOffset,b.byteLength/Type.BYTES_PER_ELEMENT)};
const heights=decode(g.heights,Int16Array),land=decode(g.land,Uint8Array);
function source(x,z){const fx=(x-g.minX)/32-.5,fz=(z-g.minZ)/32-.5,ix=Math.floor(fx),iz=Math.floor(fz);if(ix<0||iz<0||ix>=g.cols-1||iz>=g.rows-1)return {h:0,land:0};const u=fx-ix,v=fz-iz,i=iz*g.cols+ix;return {h:((heights[i]*(1-u)+heights[i+1]*u)*(1-v)+(heights[i+g.cols]*(1-u)+heights[i+g.cols+1]*u)*v)*.2,land:land[Math.round(fz)*g.cols+Math.round(fx)]};}
const index=ctx.window.XSHydrography.create(data,source),checks=[];
function check(name,condition,detail){checks.push({name,passed:!!condition,...(detail===undefined?{}:{detail})});if(!condition)console.error('FAILED:',name,detail||'');}
const m=JSON.parse(fs.readFileSync(path.join(root,'西山岛_数据/derived/hydrography-manifest.json'),'utf8'));
check('OSM XML snapshots remain byte identical',m.sources.every(s=>crypto.createHash('sha256').update(fs.readFileSync(path.join(root,s.path))).digest('hex')===s.sha256));
check('island ponds and open waterways are present, including complete multipolygons',data.stats.areaFeatures>=242&&data.stats.linearFeatures>=45&&data.stats.assembledRelations===3,data.stats);
check('all reservoirs and source width/elevation policies retain their identity',data.features.filter(f=>f.kind==='reservoir').length===4&&data.features.every(f=>f.sourceTags&&f.levelBasis&&(!f.widthMetres||f.widthBasis)));
check('covered culverts are retained in the audit and have no exposed water surface',m.excluded.some(f=>f.reason.includes('covered'))&&m.excluded.filter(f=>f.reason.includes('covered')).every(f=>!data.features.some(s=>s.id===f.id)));
const wetPoints=[];for(const c of data.chunks){for(let z=c.z+1;z<c.z+256;z+=14)for(let x=c.x+1;x<c.x+256;x+=14){const w=index.waterAt(x,z);if(w)wetPoints.push([x,z,w]);}}
check('sparse mask decodes into stable feature references and finite stages',wetPoints.length>1000&&wetPoints.every(([x,z,w])=>w.id>0&&w.id<=data.features.length&&Number.isFinite(w.level)&&index.surfaceAt(x,z,64).land===0),wetPoints.length);
check('small waters survive every terrain detail level',data.anchors.every(a=>[4,16,64].every(step=>{const [x,z]=a.point,s=index.surfaceAt(x,z,step);return !!index.waterAt(x,z)&&s.water&&s.land===0;})));
let dryCells=0,banks=0,badBank=0;const chunk=data.chunks.find(c=>data.anchors[0].point[0]>=c.x&&data.anchors[0].point[0]<c.x+256&&data.anchors[0].point[1]>=c.z&&data.anchors[0].point[1]<c.z+256);
index.visitDryCells(chunk.x,chunk.z,64,s=>{dryCells++;if(s.size===2)for(const [dx,dz] of [[2,0],[-2,0],[0,2],[0,-2]]){const w=index.waterAt(s.x+1+dx,s.z+1+dz);if(w){banks++;if(s.h<w.level+.19)badBank++;}}});
check('adaptive land leaves and banks stay outside water with solid containment',dryCells>0&&banks>0&&badBank===0,{dryCells,banks,badBank});
let topFaces=0,dropFaces=0,sloped=0,offGrid=0;
function audit(a,b,c,d,n){const axis=n.findIndex(v=>Math.abs(v)===1);if(axis<0||[a,b,c,d].some(v=>Math.abs(v[axis]-a[axis])>1e-8))sloped++;if([a,b,c,d].some(v=>Math.abs(v[0]/2-Math.round(v[0]/2))>1e-6||Math.abs(v[2]/2-Math.round(v[2]/2))>1e-6))offGrid++;}
const water=index.buildWater((...args)=>{topFaces++;audit(...args)},(...args)=>{dropFaces++;audit(...args)});
check('water treads and stream drops use horizontal and vertical voxel faces',topFaces>100&&dropFaces>0&&sloped===0&&offGrid===0,{...water,sloped,offGrid});
check('greedy water faces preserve wet area while reducing geometry',water.cells===data.stats.wetCells&&water.topFaces<water.cells/5);
const atlas=index.makeAtlas();
function gpuAny(x,z,cell){const cx=Math.floor(x/256),cz=Math.floor(z/256),ix=cx-atlas.minX,iz=cz-atlas.minZ;if(ix<0||iz<0||ix>=atlas.mapWidth||iz>=atlas.mapHeight)return false;const k=(iz*atlas.mapWidth+ix)*4,slot=atlas.map[k]+atlas.map[k+1]*256;if(!slot)return false;const cols=256/cell,startX=cols===128?0:cols===64?128:192-cols*2,startZ=cols>=64?0:64,px=slot%atlas.columns*atlas.tileWidth+startX+Math.floor((x-cx*256)/cell),pz=Math.floor(slot/atlas.columns)*128+startZ+Math.floor((z-cz*256)/cell);return atlas.atlas[pz*atlas.width+px]>127;}
let mismatch=0;for(const c of data.chunks)for(let z=c.z+1;z<c.z+256;z+=14)for(let x=c.x+1;x<c.x+256;x+=14){if(gpuAny(x,z,2)!==!!index.waterAt(x,z))mismatch++;for(const base of [4,16,64]){if(index.waterAt(x,z))continue;let size=base;while(size>2&&gpuAny(x,z,size))size/=2;const expected=index.surfaceAt(x,z,base);if(expected.size!==size)mismatch++;}}
check('GPU lake occlusion atlas agrees with CPU terrain subdivision',mismatch===0,{mismatch,atlas:[atlas.width,atlas.height]});
const report={at:new Date().toISOString(),passed:checks.every(c=>c.passed),checks};fs.writeFileSync(path.join(app,'qa/hydrography-logic.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:report.passed,checks:checks.length,failed:checks.filter(c=>!c.passed)}));if(!report.passed)process.exitCode=1;
