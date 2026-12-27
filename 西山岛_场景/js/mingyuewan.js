/* Display terrain and roof massing for the source-positioned Mingyuewan study. */
(function(global){
  'use strict';
  const step=2,chunkSize=256,chunkCells=128;
  const snap=value=>Math.round(value*5)/5;
  const chunkKey=(x,z)=>Math.floor(x/chunkSize)*chunkSize+','+Math.floor(z/chunkSize)*chunkSize;
  const decode=data=>Uint8Array.from(atob(data),value=>value.charCodeAt(0));

  function grid(record){
    const values=decode(record.values);
    function at(x,z){
      const col=Math.floor((x-record.minX)/record.step),row=Math.floor((z-record.minZ)/record.step);
      if(col<0||col>=record.cols||row<0||row>=record.rows)return undefined;
      return values[row*record.cols+col];
    }
    return {...record,values,at};
  }

  function insideRing(x,z,ring){
    let inside=false;
    for(let i=0,j=ring.length-1;i<ring.length;j=i++){
      const [ax,az]=ring[i],[bx,bz]=ring[j];
      if((az>z)!==(bz>z)&&x<(bx-ax)*(z-az)/(bz-az)+ax)inside=!inside;
    }
    return inside;
  }

  function insideFootprint(x,z,rings){
    return insideRing(x,z,rings[0])&&!rings.slice(1).some(ring=>insideRing(x,z,ring));
  }

  function create(data){
    const cover=grid(data.cover),refinements=new Map(),pads=new Map(),grades=new Map(),restoredBanks=new Map(),buildings=[null,...data.buildings],buildingBuckets=new Map();
    function refinement(x,z){
      const key=chunkKey(x,z);
      if(!refinements.has(key))refinements.set(key,{x:Math.floor(x/256)*256,z:Math.floor(z/256)*256,mask:new Uint8Array(chunkCells**2)});
      return refinements.get(key);
    }
    function readTiles(tiles,target){
      for(const tile of tiles){
        const bytes=decode(tile.runs),runs=new DataView(bytes.buffer),cells=new Uint16Array(chunkCells**2),mask=refinement(tile.x,tile.z).mask;
        for(let i=0;i<runs.byteLength;i+=6){
          const start=runs.getUint16(i,true),end=start+runs.getUint16(i+2,true);
          cells.fill(runs.getUint16(i+4,true),start,end);
          mask.fill(1,start,end);
        }
        target.set(chunkKey(tile.x,tile.z),cells);
      }
    }
    readTiles(data.pads,pads);readTiles(data.grading||[],grades);
    readTiles(data.restoredBanks||[],restoredBanks);
    for(const house of data.buildings){
      const coords=house.rings[0],limits=coords.reduce((out,[x,z])=>[Math.min(x,out[0]),Math.min(z,out[1]),Math.max(x,out[2]),Math.max(z,out[3])],[Infinity,Infinity,-Infinity,-Infinity]);
      for(let z=Math.floor(limits[1]/16);z<=Math.floor(limits[3]/16);z++)for(let x=Math.floor(limits[0]/16);x<=Math.floor(limits[2]/16);x++){
        const key=x+','+z;
        if(!buildingBuckets.has(key))buildingBuckets.set(key,[]);
        buildingBuckets.get(key).push(house);
      }
    }
    function buildingAt(x,z){
      const local=buildingBuckets.get(Math.floor(x/16)+','+Math.floor(z/16));
      return local?.find(house=>insideFootprint(x,z,house.rings));
    }
    function valueAt(tiles,x,z){
      const cells=tiles.get(chunkKey(x,z));
      if(!cells)return undefined;
      const col=Math.floor((x-Math.floor(x/256)*256)/step),row=Math.floor((z-Math.floor(z/256)*256)/step);
      return cells[row*chunkCells+col]||undefined;
    }
    const padAt=(x,z)=>buildings[valueAt(pads,x,z)]||undefined;
    function adjustSource(x,z,source){
      const pad=source.land?padAt(x,z):undefined,grade=source.land?valueAt(grades,x,z):undefined;
      if(!pad&&!grade)return source;
      return {...source,h:pad?pad.base:grade?((grade>>2)-1)/5:source.h,pad:pad?.index,bank:grade?grade&3:0};
    }
    return {data,cover,padAt,refinements,restoredBanks,adjustSource,buildingAt,waterLevel:id=>data.waterLevels?.[id]};
  }

  function emitHouse(house,quad,level='mid',glow){
    const size=.8,ring=house.localRings[0],limits=ring.reduce((out,[x,z])=>[Math.min(x,out[0]),Math.min(z,out[1]),Math.max(x,out[2]),Math.max(z,out[3])],[Infinity,Infinity,-Infinity,-Infinity]);
    const x0=Math.floor(limits[0]/size)*size,z0=Math.floor(limits[1]/size)*size;
    const cols=Math.ceil((limits[2]-x0)/size),rows=Math.ceil((limits[3]-z0)/size);
    const facades=global.XSMingyuewanFacades,{eave:eaves}=facades.section(house);
    const compact=house.role==='utility',gable=house.facade==='gable'&&house.width<13;
    const rise=compact?.6:Math.max(.8,Math.min(house.role==='worship'?2.9:2.4,house.depth*.23));
    const roof=facades.roofs[house.index%facades.roofs.length],ridge=house.role==='worship'?0x677069:0x59655f,
          tinted=(roof&0xfefefe)-0x040403,weathered=(roof&0xfdfdfd)+0x050503;
    const levels=new Float32Array(rows*cols);
    let cells=0;
    for(let iz=0;iz<rows;iz++)for(let ix=0;ix<cols;ix++){
      const x=x0+(ix+.5)*size,z=z0+(iz+.5)*size;
      if(!insideFootprint(x,z,house.localRings))continue;
      const axis=gable?x*2/house.width:z*2/house.depth;
      const profile=compact&&house.index%3===0?0:compact?Math.max(.12,.52-axis*.36):Math.max(.1,1-Math.abs(axis));
      // Only the opt-in lab kit shortens the ridge over the two ends.
      const endRun=house.width/2-Math.abs(x);
      const endProfile=house.nearviewKit?.cap==='short' ? Math.max(.14,endRun/(.32*house.depth)) : profile;
      levels[iz*cols+ix]=snap(eaves+Math.min(profile,endProfile)*rise)+.0001;
      cells++;
    }
    if(!cells)return {cells:0,doors:0,windows:0};
    const cs=Math.cos(house.angle),sn=Math.sin(house.angle);
    const position=([x,y,z])=>[house.x+x*cs-z*sn,house.base+y,house.z+x*sn+z*cs];
    function face(a,b,c,d,n,color){
      quad(position(a),position(b),position(c),position(d),[n[0]*cs-n[2]*sn,n[1],n[0]*sn+n[2]*cs],color);
    }
    function side(a,b,bottom,top,n,color){
      if(top<=bottom+.001)return;
      face([b[0],bottom,b[1]],[b[0],top,b[1]],[a[0],top,a[1]],[a[0],bottom,a[1]],n,color);
    }
    function height(x,z){return x<0||z<0||x>=cols||z>=rows?0:levels[z*cols+x];}
    const windowsGlow=glow?(index,a,b,c,d,n,color)=>glow(index,position(a),position(b),position(c),position(d),[n[0]*cs-n[2]*sn,n[1],n[0]*sn+n[2]*cs],color):null;
    let doors=0,windows=0;
    for(let iz=0;iz<rows;iz++)for(let ix=0;ix<cols;){
      const h=height(ix,iz);
      if(!h){ix++;continue;}
      let end=ix+1;
      while(end<cols&&height(end,iz)===h&&(level!=='near'||end-ix<2+(iz%3)))end++;
      const a=snap(x0+ix*size),b=snap(x0+end*size),c=snap(z0+iz*size),d=snap(c+size);
      const grain=facades.granule(house.index,ix*5+iz*7),peak=gable?Math.abs(a+b)<size:Math.abs(c+d)<size;
      face([a,h,d],[b,h,d],[b,h,c],[a,h,c],[0,1,0],peak?ridge:level==='near'&&grain>.68?weathered:grain<.22?tinted:roof);
      ix=end;
    }
    for(const [axis,sign] of [[0,-1],[0,1],[1,-1],[1,1]]){
      const fixedCells=axis===0?cols:rows,alongCells=axis===0?rows:cols,normal=axis===0?[sign,0,0]:[0,0,sign];
      for(let fixed=0;fixed<fixedCells;fixed++){
        const edge=snap((axis===0?x0:z0)+(fixed+(sign===1?1:0))*size);
        const alongStart=axis===0?z0:x0;
        const cell=(f,u)=>axis===0?height(f,u):height(u,f);
        const point=(u)=>axis===0?[edge,snap(alongStart+u*size)]:[snap(alongStart+u*size),edge];
        function edgePoints(start,end){
          const a=point(start),b=point(end);
          return axis===0&&sign===1||axis===1&&sign===-1?[b,a]:[a,b];
        }
        for(let u=0;u<alongCells;){
          if(!cell(fixed,u)||cell(fixed+sign,u)){u++;continue;}
          let end=u+1;
          while(end<alongCells&&cell(fixed,end)&&!cell(fixed+sign,end))end++;
          const count=facades.facade(house,axis,sign,...edgePoints(u,end),normal,face,windowsGlow,level);
          doors+=count.door;windows+=count.windows;u=end;
        }
        for(let u=0;u<alongCells;){
          const top=cell(fixed,u),base=Math.max(cell(fixed+sign,u),eaves);
          if(top<=base+.001){u++;continue;}
          let end=u+1;
          while(end<alongCells&&cell(fixed,end)===top&&Math.max(cell(fixed+sign,end),eaves)===base)end++;
          const edgePair=edgePoints(u,end);
          const capped=level!=='far'&&house.gableWall&&axis===(gable?1:0)&&(sign<0?fixed<1:fixedCells-fixed<2);
          side(...edgePair,base,capped?top+.23:top,normal,capped?0xbbb8ac:roof);
          if(capped){
            const [a,b]=edgePair,out=p=>[p[0]+normal[0]*.10,p[1]+normal[2]*.10],y=top+.23,pa=out(a),pb=out(b);
            face([b[0],y,b[1]],[a[0],y,a[1]],[pa[0],y,pa[1]],[pb[0],y,pb[1]],[0,1,0],ridge);
            side(pa,pb,y-.12,y,normal,ridge);
          }
          u=end;
        }
      }
    }
    return {cells,doors,windows};
  }

  global.XSMingyuewan=Object.freeze({create,emitHouse});
})(typeof window==='undefined'?globalThis:window);
