'use strict';
// Inspect actual scene positions without any browser camera or preset dependencies.
const path=require('node:path');
global.window=global;
const app=path.resolve(__dirname,'../西山岛_场景')+'/';
global.THREE=require(app+'vendor/three.min.js');
for(const n of ['island-terrain','voxel-roads','mingyuewan-facades','mingyuewan'])require(app+'js/'+n);
require(app+'lab/data/samples.js');
for(const n of ['material-cover','houses','vegetation','meadow','streets','lake','verges','neighbours','life','mesh'])require(app+'lab/nearview-'+n);

function loadSample(id){
  const filename=app+'lab/data/'+id+'.js';
  delete require.cache[require.resolve(filename)];require(filename);
  const grid=XSNearviewMesh.decode(XSNearviewSample), log=[];
  let trees=[];
  const sites=[];
  const recordSite=(kind,x,z)=>sites.push({kind,x:+x.toFixed(2),z:+z.toFixed(2)});
  const original=XSNearviewNeighbours.populate;
  XSNearviewNeighbours.populate=o=>{
    if(o.authoredOnly)return original(o);
    trees=o.trees;
    const place=o.place;
    o.place=(fn,x,z,a,r,opt)=>{
      const ok=place(fn,x,z,a,r,opt);
      if(ok)log.push({kind:fn.name,x:+x.toFixed(2),z:+z.toFixed(2)});
      return ok;
    };
    return original(o);
  };
  try{
    const m=XSNearviewMesh.build(grid,{terrain:'sculpt',surface:'material',building:'type',mesh:'merged',recordSite});
    const s=m.stats(),stats={plants:s.vegetation,edges:s.gardens,life:s.life,meadow:s.meadow?.fingerprint};
    m.dispose();
    return {grid,trees,log,stats,sites};
  }finally{XSNearviewNeighbours.populate=original}
}
module.exports={loadSample};
