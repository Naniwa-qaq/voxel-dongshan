(function(global){
  'use strict';
  const chunkSize=256,shoreStep=2;
  const tileKey=(x,z)=>x+','+z;
  const naturalPalette=Object.freeze([0x8a956f,0x7b8c66,0x919b71,0x969d72,0x98977d,0x9c9d88,0x89946c,0x939681]);

  function makeCoast(rings,grid){
    const step=shoreStep,cells=chunkSize/step,tiles=new Map(),scanlines=new Map();
    const coarseLand=(x,z)=>{
      const col=Math.floor((x-grid.minX)/grid.step),row=Math.floor((z-grid.minZ)/grid.step);
      return col>=0&&row>=0&&col<grid.cols&&row<grid.rows?grid.land[row*grid.cols+col]:0;
    };
    for(const ring of rings)for(let i=0,last=ring.length-1;i<ring.length;last=i++){
      const [ax,az]=ring[last],[bx,bz]=ring[i];
      if(ax===bx&&az===bz)continue;
      const lowZ=Math.min(az,bz),highZ=Math.max(az,bz),lowX=Math.min(ax,bx),highX=Math.max(ax,bx);
      for(let z=Math.floor((lowZ-grid.step)/chunkSize)*chunkSize;z<=highZ+grid.step;z+=chunkSize){
        for(let x=Math.floor((lowX-grid.step)/chunkSize)*chunkSize;x<=highX+grid.step;x+=chunkSize){
          const key=tileKey(x,z);
          if(!tiles.has(key))tiles.set(key,{x,z,land:new Uint8Array(cells*cells)});
        }
      }
      if(az===bz)continue;
      for(let row=Math.ceil(lowZ/step-.5);row<Math.ceil(highZ/step-.5);row++){
        const across=ax+(bx-ax)*((row+.5)*step-az)/(bz-az);
        if(!scanlines.has(row))scanlines.set(row,[]);
        scanlines.get(row).push(across);
      }
    }
    for(const edges of scanlines.values())edges.sort((left,right)=>left-right);
    let added=0,removed=0;
    for(const tile of tiles.values())for(let iz=0;iz<cells;iz++){
      const z=tile.z+(iz+.5)*step,edges=scanlines.get(tile.z/step+iz)||[];
      let crossing=0;
      for(let ix=0;ix<cells;ix++){
        const x=tile.x+(ix+.5)*step,previous=coarseLand(x,z);
        while(crossing<edges.length&&edges[crossing]<=x)crossing++;
        const land=crossing%2?1:previous===2?2:0;
        tile.land[iz*cells+ix]=land;
        if(land&&!previous)added++;
        if(!land&&previous)removed++;
      }
    }
    return {tiles,stats:{tiles:tiles.size,shoreStepMetres:step,addedLandCells:added,removedLandCells:removed}};
  }

  function stepForChunk(x,z,frame,core){
    const centerX=x+chunkSize/2,centerZ=z+chunkSize/2;
    const reach=Math.hypot(centerX-frame.x,centerZ-frame.z);
    if(frame.distance<680&&reach<225&&core&&x<core[2]&&x+chunkSize>core[0]&&z<core[3]&&z+chunkSize>core[1])return 2;
    return frame.distance<1800&&reach<512?4:frame.distance<5500&&reach<1500?16:64;
  }

  function palettePixels(grid,colors,soften){
    const size=grid.cols*grid.rows,pixels=new Uint8Array(size*4);
    const labels=grid.values||grid.cover;
    for(let index=0;index<size;index++){
      const color=colors[labels[index]]||colors[0],offset=index*4;
      pixels[offset]=color[0];pixels[offset+1]=color[1];pixels[offset+2]=color[2];pixels[offset+3]=255;
    }
    if(!soften)return pixels;
    const weight=[1,4,6,4,1],scratch=new Uint8Array(pixels.length);
    function blur(out,input,vertical){
      for(let z=0;z<grid.rows;z++)for(let x=0;x<grid.cols;x++){
        const dst=(z*grid.cols+x)*4;
        for(let channel=0;channel<3;channel++){
          let sum=0;
          for(let delta=-2;delta<=2;delta++){
            const col=vertical?x:Math.max(0,Math.min(grid.cols-1,x+delta));
            const row=vertical?Math.max(0,Math.min(grid.rows-1,z+delta)):z;
            sum+=input[(row*grid.cols+col)*4+channel]*weight[delta+2];
          }
          out[dst+channel]=Math.round(sum/16);
        }
        out[dst+3]=255;
      }
    }
    blur(scratch,pixels,false);blur(pixels,scratch,true);
    return pixels;
  }

  global.XSIslandTerrain=Object.freeze({makeCoast,stepForChunk,palettePixels,naturalPalette});
})(typeof window==='undefined'?globalThis:window);
