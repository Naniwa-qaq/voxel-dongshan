/* Rasterise source corridors into opaque, axis-aligned pavement cells.
   The source lines stay read-only; every visible tread is horizontal. */
(function(global){
  'use strict';
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const q=v=>Math.round(v*5)/5;
  function pointSegmentDistance2(x,z,s){
    const t=clamp(((x-s.ax)*s.dx+(z-s.az)*s.dz)/s.length2,0,1);
    return (x-s.ax-t*s.dx)**2+(z-s.az-t*s.dz)**2;
  }
  function intersectsBox(s,x0,z0,x1,z1){
    let lo=0,hi=1;
    for(const [a,d,min,max] of [[s.ax,s.dx,x0,x1],[s.az,s.dz,z0,z1]]){
      if(Math.abs(d)<1e-10){if(a<min||a>max)return false;continue;}
      const p=(min-a)/d,r=(max-a)/d;lo=Math.max(lo,Math.min(p,r));hi=Math.min(hi,Math.max(p,r));if(lo>hi)return false;
    }
    return true;
  }
  function touchesCell(s,x0,z0,size){
    const x1=x0+size,z1=z0+size;
    if(intersectsBox(s,x0,z0,x1,z1))return true;
    const endpoint=(x,z)=>(x-clamp(x,x0,x1))**2+(z-clamp(z,z0,z1))**2;
    const d=Math.min(endpoint(s.ax,s.az),endpoint(s.bx,s.bz),pointSegmentDistance2(x0,z0,s),pointSegmentDistance2(x1,z0,s),pointSegmentDistance2(x1,z1,s),pointSegmentDistance2(x0,z1,s));
    return d<=s.radius*s.radius+1e-8;
  }
  function colorFor(x,z,segment){
    const {type,stone,dx,dz}=segment;
    if(type==='access')return (Math.round(x*5)+Math.round(z*5))%5===0?0xaaa48a:0x9f9a80;
    if(stone){
      const alongX=Math.abs(dx)>=Math.abs(dz);
      const row=Math.floor((alongX?x:z)/.8),across=Math.floor((alongX?z:x)/2.4);
      const brick=segment.surface==='gray-brick',granite=segment.surface==='granite';
      const bands=brick||granite?Math.floor((alongX?z:x)/(brick?.4:.8)):across;
      const course=brick||granite?Math.floor(((alongX?x:z)+Math.abs(bands%2)*.4)/(brick?.8:1.2)):row;
      const shades=segment.pier?[0xb3aaa0,0xaba499,0xb8b1a3]
        :granite?[0xa5a196,0xa9a59a,0xada99e,0x9d9a90,0xaaa69b]
        :brick?[0x97988e,0xa8a699,0xa19f93]:[0xbab5a7,0xb1aea0,0xb6b1a3];
      return shades[((Math.imul(course,73856093)^Math.imul(bands,19349663))>>>0)%shades.length];
    }
    const h=(Math.imul(Math.floor(x/4),73856093)^Math.imul(Math.floor(z/4),19349663))>>>0;
    const p=type==='guide'?[0xb99b76,0xbda07c]:type==='bridge'?[0xb7b8a9,0xafb2a3]:[0xa6aa99,0xa1a694];
    return p[h%2];
  }
  function create(roads,options={}){
    const chunkSize=options.chunkSize||256,maxStep=options.maxStep||4,bounds=options.bounds,sourceHeight=options.sourceHeight||(()=>0),buckets=new Map();
    const stats={sourceRoads:0,sourceSegments:0,indexedChunks:0};
    for(const road of roads){
      if(!Array.isArray(road.points)||road.points.length<2||(!road.walkway&&/footway|path|steps|track/.test(road.kind||'')))continue;
      const width=clamp(Number(road.width)||5,.8,20),type=road.access?'access':road.guide?'guide':road.bridge?'bridge':road.walkway?'lane':'road';
      const deck=type==='bridge'?(Number.isFinite(road.deckHeight)?q(road.deckHeight):q(Math.max(5.6,...road.points.map(p=>sourceHeight(p[0],p[1])+.6)))):0;
      stats.sourceRoads++;
      for(let i=1;i<road.points.length;i++){
        const a=road.points[i-1],b=road.points[i];if(![...a,...b].every(Number.isFinite))continue;
        const dx=b[0]-a[0],dz=b[1]-a[1],length2=dx*dx+dz*dz;if(length2<.01)continue;
        const radius=width/2,pad=radius+maxStep*1.5,s={ax:a[0],az:a[1],bx:b[0],bz:b[1],dx,dz,length2,radius,type,deck,id:String(road.id),stone:road.stone,surface:road.surface,pier:road.pier,priority:type==='bridge'?4:type==='road'?3:type==='lane'?2:type==='guide'?1:0};
        let minX=Math.min(s.ax,s.bx)-pad,maxX=Math.max(s.ax,s.bx)+pad,minZ=Math.min(s.az,s.bz)-pad,maxZ=Math.max(s.az,s.bz)+pad;
        if(bounds){minX=Math.max(minX,bounds.minX);maxX=Math.min(maxX,bounds.maxX);minZ=Math.max(minZ,bounds.minZ);maxZ=Math.min(maxZ,bounds.maxZ);}
        if(maxX<minX||maxZ<minZ)continue;
        for(let z=Math.floor(minZ/chunkSize)*chunkSize;z<=maxZ;z+=chunkSize)for(let x=Math.floor(minX/chunkSize)*chunkSize;x<=maxX;x+=chunkSize){const key=x+','+z;if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(s);}
        stats.sourceSegments++;
      }
    }
    stats.indexedChunks=buckets.size;
    function buildChunk(chunkX,chunkZ,step,query){
      if(!(step>0)||Math.abs(chunkSize/step-Math.round(chunkSize/step))>1e-6)throw new Error('Road grid must divide its terrain chunk.');
      const n=Math.round(chunkSize/step),stride=n+2,cells=new Map(),segments=buckets.get(chunkX+','+chunkZ)||[],active=new Set(),heightAt=query.heightAt,landAt=query.landAt;
      const key=(ix,iz)=>(iz+1)*stride+ix+1;
      for(const s of segments){
        if(s.type==='access'&&step>.81)continue;
        const iz0=Math.max(-1,Math.floor((Math.min(s.az,s.bz)-s.radius-chunkZ)/step)),iz1=Math.min(n,Math.floor((Math.max(s.az,s.bz)+s.radius-chunkZ)/step));
        for(let iz=iz0;iz<=iz1;iz++){
          const z0=chunkZ+iz*step,loZ=z0-s.radius,hiZ=z0+step+s.radius;let lo=0,hi=1;
          if(Math.abs(s.dz)<1e-10){if(s.az<loZ||s.az>hiZ)continue;}
          else{const a=(loZ-s.az)/s.dz,b=(hiZ-s.az)/s.dz;lo=Math.max(0,Math.min(a,b));hi=Math.min(1,Math.max(a,b));if(lo>hi)continue;}
          const xa=s.ax+s.dx*lo,xb=s.ax+s.dx*hi,ix0=Math.max(-1,Math.floor((Math.min(xa,xb)-s.radius-chunkX)/step)),ix1=Math.min(n,Math.floor((Math.max(xa,xb)+s.radius-chunkX)/step));
          for(let ix=ix0;ix<=ix1;ix++){
            const x0=chunkX+ix*step,cx=x0+step/2,cz=z0+step/2;if(!touchesCell(s,x0,z0,step)||query.blockedAt?.(cx,cz))continue;
            const sample=query.sampleAt?.(cx,cz),onLand=sample?!!sample.land:landAt(cx,cz);if(!onLand&&s.type!=='bridge')continue;
            const surface=sample?sample.h:heightAt(cx,cz);if(!Number.isFinite(surface))continue;
            const top=q(s.type==='bridge'?Math.max(s.deck,onLand?surface+.2:s.deck):surface+.2),id=key(ix,iz),previous=cells.get(id);
            if(!previous||s.priority>previous.priority||s.priority===previous.priority&&top>previous.top){
              cells.set(id,{ix,iz,top,bottom:s.pier?-.8:q(top-(s.type==='bridge'?.6:.2)),priority:s.priority,type:s.type,color:colorFor(cx,cz,s),pier:s.pier});
            }
            if(ix>=0&&ix<n&&iz>=0&&iz<n)active.add(s.id);
          }
        }
      }
      const result={step,cellCount:0,topFaces:0,sideFaces:0,bottomFaces:0,bridgeCells:0,pierCells:0,sourceIds:[...active],bounds:{minX:chunkX,maxX:chunkX+chunkSize,minZ:chunkZ,maxZ:chunkZ+chunkSize},geometry:'axis-aligned pavement cells; 0.2m vertical construction grid'};
      const face=(a,b,c,d,normal,color)=>query.quad(a,b,c,d,normal,color);
      // Merge coplanar runs without changing their stair-step footprint.
      for(let iz=0;iz<n;iz++)for(let ix=0;ix<n;){
        const cell=cells.get(key(ix,iz));if(!cell){ix++;continue;}let end=ix+1;
        while(end<n){const next=cells.get(key(end,iz));if(!next||next.top!==cell.top||next.bottom!==cell.bottom||next.color!==cell.color||next.type!==cell.type)break;end++;}
        const x0=q(chunkX+ix*step),x1=q(chunkX+end*step),z0=q(chunkZ+iz*step),z1=q(z0+step);
        face([x0,cell.top,z1],[x1,cell.top,z1],[x1,cell.top,z0],[x0,cell.top,z0],[0,1,0],cell.color);result.topFaces++;
        if(cell.type==='bridge'){face([x0,cell.bottom,z0],[x1,cell.bottom,z0],[x1,cell.bottom,z1],[x0,cell.bottom,z1],[0,-1,0],cell.color);result.bottomFaces++;}
        ix=end;
      }
      for(const cell of cells.values()){
        const {ix,iz,top,bottom,color}=cell;if(ix<0||iz<0||ix>=n||iz>=n)continue;
        result.cellCount++;if(cell.type==='bridge')result.bridgeCells++;if(cell.pier)result.pierCells++;
        const x0=q(chunkX+ix*step),x1=q(x0+step),z0=q(chunkZ+iz*step),z1=q(z0+step);
        for(const [dx,dz,normal,edge] of [[-1,0,[-1,0,0],[[x0,z0],[x0,z1]]],[1,0,[1,0,0],[[x1,z1],[x1,z0]]],[0,-1,[0,0,-1],[[x1,z0],[x0,z0]]],[0,1,[0,0,1],[[x0,z1],[x1,z1]]]]){
          const neighbor=cells.get(key(ix+dx,iz+dz)),base=Math.max(bottom,neighbor?.top??bottom);if(base>=top-1e-6)continue;
          const [[ax,az],[bx,bz]]=edge;face([bx,base,bz],[bx,top,bz],[ax,top,az],[ax,base,az],normal,color);result.sideFaces++;
        }
      }
      if(query.inspect)result.cells=[...cells.values()].filter(c=>c.ix>=0&&c.iz>=0&&c.ix<n&&c.iz<n);
      return result;
    }
    return {buildChunk,hasChunk:(x,z)=>buckets.has(x+','+z),stats};
  }
  global.XSVoxelRoads=Object.freeze({create,version:'1.0.0'});
})(typeof window==='undefined'?globalThis:window);
