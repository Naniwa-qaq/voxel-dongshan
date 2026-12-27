/* Sparse 2m water masks, adaptive terrain cells and opaque voxel shore walls. */
(function(global){
  'use strict';
  const q=v=>Math.round(v*5)/5;
  const split=state=>!!(state&7)||(state&24)===24;
  function create(data,sourceAt,detail,coastline){
    const step=data.step,chunkSize=data.chunkSize,n=chunkSize/step,features=[null,...data.features],chunks=new Map();
    const entries=new Map(data.chunks.map(item=>[item.x+','+item.z,item]));
    const overlays=new Map();
    for(const channel of detail?.waterChannels||[]){
      const offset=features.length-1;
      features.push(...channel.features);
      for(const tile of channel.tiles){
        const key=tile.x+','+tile.z;
        if(!entries.has(key))entries.set(key,{x:tile.x,z:tile.z});
        if(!overlays.has(key))overlays.set(key,[]);
        overlays.get(key).push({offset,runs:tile.runs});
      }
    }
    for(const [key,item] of detail?.refinements||[])if(!entries.has(key))entries.set(key,item);
    for(const [key,item] of coastline?.tiles||[])if(!entries.has(key))entries.set(key,item);
    for(const [key,item] of entries){
      const ids=new Uint16Array(n*n);
      if(item.ids)ids.set(item.ids);
      else if(item.runs){const bytes=Uint8Array.from(atob(item.runs),c=>c.charCodeAt(0)),runs=new DataView(bytes.buffer);for(let i=0;i<bytes.length;i+=6){const start=runs.getUint16(i,true),count=runs.getUint16(i+2,true),id=runs.getUint16(i+4,true);ids.fill(id,start,start+count);}}
      const refinement=detail?.refinements.get(key)?.mask,coast=coastline?.tiles.get(key)?.land;
      const restored=detail?.restoredBanks?.get(key);
      const designs=overlays.get(key);
      for(const {offset,runs} of designs||[]){
        const bytes=Uint8Array.from(atob(runs),c=>c.charCodeAt(0)),values=new DataView(bytes.buffer);
        for(let i=0;i<bytes.length;i+=6){
          const start=values.getUint16(i,true),end=start+values.getUint16(i+2,true),id=offset+values.getUint16(i+4,true);
          for(let cell=start;cell<end;cell++)if(!ids[cell])ids[cell]=id;
        }
      }
      const levels=new Map(),finest=new Uint8Array(n*n);
      // Low bits describe wet coverage. Bit 2 requests additional dry-cell refinement.
      for(let i=0;i<ids.length;i++){
        if(restored?.[i]===ids[i])ids[i]=0;
        finest[i]=(ids[i]?2:0)|(refinement?.[i]?4:0)|(coast?(coast[i]?16:8):0);
      }
      levels.set(step,finest);
      for(let cell=step*2;cell<=chunkSize;cell*=2){
        const cols=chunkSize/cell,previous=levels.get(cell/2),current=new Uint8Array(cols*cols),stride=cols*2;
        for(let z=0;z<cols;z++)for(let x=0;x<cols;x++){
          const i=z*2*stride+x*2,a=previous[i],b=previous[i+1],c=previous[i+stride],d=previous[i+stride+1],any=a|b|c|d;
          const wet=(a&3)===2&&(b&3)===2&&(c&3)===2&&(d&3)===2?2:any&3?1:0;
          current[z*cols+x]=wet|(any&28);
        }
        levels.set(cell,current);
      }
      chunks.set(key,{x:item.x,z:item.z,ids,levels,coast,hasWater:!!(item.ids||item.runs||designs)});
    }
    function chunkAt(x,z){return chunks.get(Math.floor(x/chunkSize)*chunkSize+','+Math.floor(z/chunkSize)*chunkSize);}
    function stateAt(chunk,x,z,size){if(!chunk)return 0;const cols=chunkSize/size;return chunk.levels.get(size)[Math.floor((z-chunk.z)/size)*cols+Math.floor((x-chunk.x)/size)];}
    function waterAt(x,z){
      const chunk=chunkAt(x,z);if(!chunk)return null;const ix=Math.floor((x-chunk.x)/step),iz=Math.floor((z-chunk.z)/step),id=chunk.ids[iz*n+ix];if(!id)return null;
      const feature=features[id],cx=chunk.x+(ix+.5)*step,cz=chunk.z+(iz+.5)*step,level=detail?.waterLevel?.(feature.id)??(feature.level===null?q(Math.max(.2,Math.max(.6,sourceAt(cx,cz).h)-.4)):feature.level);
      return {id,feature:feature.id,level,x:cx-step/2,z:cz-step/2,size:step};
    }
    function drySurface(x,z,size){
      const cx=x+size/2,cz=z+size/2,source=sourceAt(cx,cz),chunk=chunkAt(cx,cz);
      if(chunk?.coast)source.land=chunk.coast[Math.floor((cz-chunk.z)/step)*n+Math.floor((cx-chunk.x)/step)];
      const s=detail?detail.adjustSource(cx,cz,source):source;let h=q(Math.max(.6,s.h));
      if(s.land&&size===step)for(const [dx,dz] of [[step,0],[-step,0],[0,step],[0,-step]]){const water=waterAt(cx+dx,cz+dz);if(water)h=Math.max(h,q(water.level+.2));}
      return {x,z,size,h,land:s.land,water:false,cover:s.cover,pad:s.pad,bank:s.bank};
    }
    function surfaceAt(x,z,baseStep){
      const chunk=chunkAt(x,z);let size=baseStep;
      while(size>step&&split(stateAt(chunk,x,z,size)))size/=2;
      const water=waterAt(x,z);if(water)return {...water,h:water.level-.8,land:0,water:true};
      return drySurface(Math.floor(x/size)*size,Math.floor(z/size)*size,size);
    }
    function visitDryCells(x,z,baseStep,visitor){
      const chunk=chunks.get(x+','+z);
      function cell(cx,cz,size){const state=stateAt(chunk,cx+.01,cz+.01,size);if((state&3)===2)return;if(split(state)&&size>step){const h=size/2;cell(cx,cz,h);cell(cx+h,cz,h);cell(cx,cz+h,h);cell(cx+h,cz+h,h);return;}if((state&24)===8)return;const s=drySurface(cx,cz,size);if(s.land)visitor(s);}
      for(let cz=z;cz<z+chunkSize;cz+=baseStep)for(let cx=x;cx<x+chunkSize;cx+=baseStep)cell(cx,cz,baseStep);
    }
    function buildWater(quad,wall){
      const stats={chunks:data.chunks.length,cells:0,topFaces:0,dropFaces:0};
      for(const chunk of chunks.values()){
        if(!chunk.hasWater)continue;
        const levels=new Float64Array(n*n),visited=new Uint8Array(n*n);
        for(let iz=0;iz<n;iz++)for(let ix=0;ix<n;ix++){const i=iz*n+ix;if(chunk.ids[i]){levels[i]=waterAt(chunk.x+(ix+.5)*step,chunk.z+(iz+.5)*step).level;stats.cells++;}}
        for(let iz=0;iz<n;iz++)for(let ix=0;ix<n;ix++){
          const i=iz*n+ix;if(visited[i]||!chunk.ids[i])continue;const level=levels[i];let endX=ix+1,endZ=iz+1;
          while(endX<n&&!visited[iz*n+endX]&&chunk.ids[iz*n+endX]&&levels[iz*n+endX]===level)endX++;
          outer:while(endZ<n){for(let x=ix;x<endX;x++){const k=endZ*n+x;if(visited[k]||!chunk.ids[k]||levels[k]!==level)break outer;}endZ++;}
          for(let z=iz;z<endZ;z++)visited.fill(1,z*n+ix,z*n+endX);
          const x0=chunk.x+ix*step,x1=chunk.x+endX*step,z0=chunk.z+iz*step,z1=chunk.z+endZ*step;
          quad([x0,level,z1],[x1,level,z1],[x1,level,z0],[x0,level,z0],[0,1,0],0x3f8589);stats.topFaces++;
        }
        if(wall)for(let iz=0;iz<n;iz++)for(let ix=0;ix<n;ix++){
          const i=iz*n+ix;if(!chunk.ids[i])continue;const level=levels[i],x=chunk.x+ix*step,z=chunk.z+iz*step;
          for(const [dx,dz,normal,edge] of [[-step,0,[-1,0,0],[[x,z],[x,z+step]]],[step,0,[1,0,0],[[x+step,z+step],[x+step,z]]],[0,-step,[0,0,-1],[[x+step,z],[x,z]]],[0,step,[0,0,1],[[x,z+step],[x+step,z+step]]]]){
            const other=waterAt(x+step/2+dx,z+step/2+dz);if(!other||other.level>=level-.01)continue;const [[ax,az],[bx,bz]]=edge;wall([bx,other.level,bz],[bx,level,bz],[ax,level,az],[ax,other.level,az],normal,0x3b7778);stats.dropFaces++;
          }
        }
      }
      return stats;
    }
    function makeAtlas(){
      const items=[...chunks.values()],tileWidth=192,columns=Math.ceil(Math.sqrt((items.length+1)*2/3)),rows=Math.ceil((items.length+1)/columns),width=columns*tileWidth,height=rows*128,atlas=new Uint8Array(width*height);
      const minX=Math.min(...items.map(c=>c.x))/chunkSize,minZ=Math.min(...items.map(c=>c.z))/chunkSize,maxX=Math.max(...items.map(c=>c.x))/chunkSize,maxZ=Math.max(...items.map(c=>c.z))/chunkSize,mapWidth=maxX-minX+1,mapHeight=maxZ-minZ+1,map=new Uint8Array(mapWidth*mapHeight*4);
      items.forEach((chunk,i)=>{
        const slot=i+1,offsetX=slot%columns*tileWidth,offsetZ=Math.floor(slot/columns)*128,k=((chunk.z/chunkSize-minZ)*mapWidth+chunk.x/chunkSize-minX)*4;
        map[k]=slot&255;map[k+1]=slot>>>8;map[k+3]=255;
        for(const [size,values] of chunk.levels){
          const cols=chunkSize/size,startX=cols===128?0:cols===64?128:192-cols*2,startZ=cols>=64?0:64;
          for(let z=0;z<cols;z++)for(let x=0;x<cols;x++){
            const value=values[z*cols+x];atlas[(offsetZ+startZ+z)*width+offsetX+startX+x]=(value&3?128:0)+(value&4?64:0)+((value&24)*2);
          }
        }
      });
      return {atlas,width,height,columns,tileWidth,map,mapWidth,mapHeight,minX,minZ};
    }
    return {waterAt,surfaceAt,visitDryCells,buildWater,makeAtlas,hasChunk:(x,z)=>chunks.has(x+','+z),stats:data.stats,anchors:data.anchors};
  }
  global.XSHydrography=Object.freeze({create,version:'1.0.0'});
})(typeof window==='undefined'?globalThis:window);
