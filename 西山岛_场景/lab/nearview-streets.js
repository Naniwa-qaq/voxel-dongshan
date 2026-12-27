/* Grid-cut pavers, with transverse granite slabs and longitudinal edging on
   Mingyuewan's stone lanes. Joints and fixtures are illustrative. */
window.XSNearviewStreets = (() => {
  'use strict';
  const T = THREE, cellSize = .4;
  const clamp = (v,lo,hi) => Math.max(lo, Math.min(hi,v));
  const palettes={
    stone:[0xbfbfb1,0xcac8b9,0xb7b9b1,0xc4c3b9,0xd1ccbb],
    edge:[0x898e82,0x939588,0x81907a,0x9a9e90],
    access:[0xa69b89,0xb0a695,0x9b9485,0xb5ab9a],
    track:[0x998e63,0xa89b70,0xb1a37c,0xa79868],
    asphalt:[0x646e73,0x677175,0x626b6d],
    concrete:[0xa8a89b,0xb1ada1,0xa5a598],
  };

  function routeFor(road) {
    const type = road.access ? 'access' : road.bridge ? 'bridge' : road.walkway ? 'lane' : 'road';
    const width = road.width || 4;
    const kind = road.access ? 'access' : road.stone ? 'stone' :
      road.walkway || road.kind==='track' ? 'track' : width>=5.6 ? 'asphalt' : 'concrete';
    const route = {type,width,kind,segments:[],length:0};
    for (let i=1; i<road.points.length; i++) {
      const [x,z] = road.points[i-1], [bx,bz] = road.points[i];
      const len = Math.hypot(bx-x,bz-z);
      if (len<.1) continue;
      const ux=(bx-x)/len, uz=(bz-z)/len, pad=width/2+cellSize;
      const seg={x,z,ux,uz,len,route,station:route.length,
        left:Math.min(x,bx)-pad,right:Math.max(x,bx)+pad,
        front:Math.min(z,bz)-pad,back:Math.max(z,bz)+pad};
      route.length+=len;
      route.segments.push(seg);
    }
    return route;
  }

  function distance2(seg,x,z) {
    const dx=x-seg.x, dz=z-seg.z, s=clamp(dx*seg.ux+dz*seg.uz,0,seg.len);
    return (dx-s*seg.ux)**2+(dz-s*seg.uz)**2;
  }

  // Rotate boxes about a common local origin so the lamp arm faces into the lane.
  function oriented(batch,grey,x,y,z,ux,uz) {
    return (a,b,c,w,h,d,color) => {
      const first = batch.positions.length;
      batch.box(a,b,c,w,h,d,grey ?? color);
      for (let i=first; i<batch.positions.length; i+=3) {
        const p=batch.positions,n=batch.normals, px=p[i],pz=p[i+2],nx=n[i],nz=n[i+2];
        p[i]=x+px*ux-pz*uz; p[i+1]+=y; p[i+2]=z+px*uz+pz*ux;
        n[i]=nx*ux-nz*uz; n[i+2]=nx*uz+nz*ux;
      }
    };
  }

  function lamp(box,tall) {
    const dark=0x414844, bronze=0x90734d, glass=0xffe2a6;
    box(0,.08,0,.38,.27,.38,0x797970);
    box(0,.23,0,.32,.09,.32,0xa7a191);
    if (tall) {
      box(0,.61,0,.21,.74,.21,0x606d6e);
      box(0,3.73,0,.14,5.64,.14,0xb8c4c3);
      box(.64,6.48,0,1.38,.12,.112,0xb8c4c3);
      box(1.49,6.42,0,.8,.11,.32,0x697779);
      box(1.49,6.34,0,.7,.06,.26,glass);
    } else {
      box(0,.48,0,.202,.415,.202,dark);
      box(0,.7,0,.232,.055,.232,bronze);
      box(0,2.04,0,.16,2.69,.16,dark);
      box(0,3.1,0,.15,.083,.15,bronze);
      box(.258,3.32,0,.86,.16,.16,dark);
      box(.162,3.232,0,.22,.083,.105,bronze);
      box(.49,3.215,0,.075,.145,.075,bronze);
      box(.49,3.147,0,.272,.064,.272,dark);
      box(.49,3.088,0,.52,.09,.52,dark);
      box(.49,3.04,0,.364,.045,.364,bronze);
      box(.49,2.827,0,.32,.392,.32,glass);
      for (const a of [-.16,.16]) for (const b of [-.16,.16])
        box(.49+a,2.827,b,.05,.396,.05,dark);
      box(.49,2.94,0,.36,.04,.36,bronze);
      box(.49,2.61,0,.40,.08,.40,dark);
      box(.49,2.557,0,.218,.051,.218,bronze);
    }
  }

  function create({grid,opt,Batch,grey,hash,blocked,material,sampleAt,life}) {
    const {tileMetres, houses} = grid.pack;
    const white = opt.surface==='white', mono = white ? grey : null;
    // Narrow spans can start over a water cell. Use both actual landings, not the
    // water height below the endpoints, to set one continuous deck and parapet.
    const profiles=grid.pack.roads.map(road=>{
      if (!road.bridge || Number.isFinite(road.deckHeight) || road.points.length!==2) return road;
      const landings=[];
      for (let k=0;k<2;k++) {
        const [x,z]=road.points[k],[a,b]=road.points[1-k], len=Math.hypot(x-a,z-b);
        if (len<.01) return road;
        const heights=[];
        for(let d=0;d<=2.4;d+=.2) {
          const sample=sampleAt(x+(x-a)/len*d,z+(z-b)/len*d);
          if (sample.land) heights.push(sample.h);
        }
        if (!heights.length) return road;
        landings.push(heights.sort((a,b)=>a-b)[Math.floor(heights.length/2)]);
      }
      return {...road,deckHeight:Math.max(...landings)+.2};
    });
    const roads = XSVoxelRoads.create(profiles,{chunkSize:tileMetres,maxStep:cellSize,
      sourceHeight:(x,z) => grid.ground(x,z,false)});
    const routes=profiles.map(routeFor).filter(r=>r.segments.length);
    const segments=routes.flatMap(r=>r.segments);
    const pavingMaterial = new T.MeshLambertMaterial({vertexColors:true});
    const counts={streetLamps:0,roadLamps:0,stoneBridges:0,stoneCells:0,accessCells:0,asphaltCells:0,
      concreteCells:0,trackCells:0,pavingQuads:0,raisedSlabs:0};
    const lamps=[],pavingTiles=[];
    // Keep doorstep pots and cloth on the correct side of the paving or parapet.
    const slabTops=new Map();
    const stoneAt=(x,z)=>slabTops.get(Math.floor(x/cellSize)*65536+Math.floor(z/cellSize));
    const unitSlab=new Batch();
    unitSlab.box(0,.5,0,1,1,1,0xffffff,false);
    const slabGeometry=unitSlab.geometry();
    const transform=new T.Matrix4(), tint=new T.Color();
    const grout=new Map();
    for(const palette of Object.values(palettes)) for(const tone of palette)
      grout.set(tone,tint.setHex(tone).multiplyScalar(.76).getHex());
    // At overview scale the coloured bed closes the surface. Omit subpixel
    // joints and risers without ever dropping a cell at a chunk boundary.
    function updateDetails(x,z,distance) {
      for(const tile of pavingTiles) {
        tile.mesh.visible=distance<125 && Math.hypot(tile.x-x,tile.z-z)<115;
        if(tile.litter) tile.litter.visible=!!life.value && tile.mesh.visible && distance<65;
      }
    }
    const fits = (x,z) => x>grid.x0+.4 && x<grid.x1-.4 && z>grid.z0+.4 && z<grid.z1-.4;
    const owns = (tile,x,z) => x>=tile.x && x<tile.x+tileMetres && z>=tile.z && z<tile.z+tileMetres;

    // The finished terrain decides horizontal clearance for both A/B views.
    // Only the rendered base height follows the active surface. Lamp positions
    // feed the vegetation exclusions, so using preview heights here moves trees.
    const designAt=(x,z)=>({land:grid.landAt(grid.at(x,z)),h:grid.ground(x,z,true)});
    // Pick positions once across the entire sample. Never place a fixture on a
    // driveway, a bridge or a doorway, and keep the foundation on one dry tread.
    for (const r of routes) {
      if (r.type==='access' || r.type==='bridge' || r.kind==='track' || r.length<13) continue;
      const tall=r.kind!=='stone', bays=Math.max(1,Math.round(r.length/(tall ? 36:29)));
      for (let k=0; k<bays; k++) {
        const centre=(k+.42)*r.length/bays;
        search: for (const drift of [0,1.6,-1.6,3.2,-3.2,5,-5]) {
          const s=centre+drift, seg=r.segments.find(e=>s>=e.station && s<=e.station+e.len);
          if (!seg || s<2 || s>r.length-2) continue;
          const {ux,uz}=seg, x=seg.x+ux*(s-seg.station), z=seg.z+uz*(s-seg.station);
          if (!designAt(x,z).land || (!tall && !houses.some(h=>Math.hypot(h.x-x,h.z-z)<16))) continue;
          for (const sign of [-1,1]) {
            const dx=-sign*uz,dz=sign*ux, offset=r.width/2+.84;
            const bx=x-dx*offset,bz=z-dz*offset, base=designAt(bx,bz);
            if (!fits(bx,bz) || !base.land || Math.abs(base.h-designAt(x,z).h)>.41 || blocked(bx,bz)) continue;
            if (lamps.some(p=>Math.hypot(bx-p.baseX,bz-p.baseZ)<17)) continue;
            if (segments.some(e=>distance2(e,bx,bz)<(e.route.width/2+.76)**2)) continue;
            if (houses.some(h=>h.door?.landing && Math.hypot(h.door.landing[0]-bx,h.door.landing[1]-bz)<1.65)) continue;
            if ([[-1,-1],[-1,1],[1,-1],[1,1]].some(([a,b])=>{
              const foot=designAt(bx+a*.2,bz+b*.2);
              return !foot.land || foot.h!==base.h || blocked(bx+a*.64,bz+b*.64);
            })) continue;
            const arm=tall?1.49:.49,baseY=sampleAt(bx,bz).h;
            lamps.push({x:bx+arm*dx,y:baseY+(tall?6.34:2.827),z:bz+arm*dz,
              baseX:bx,baseY,baseZ:bz,dx,dz,tall});
            counts[tall?'roadLamps':'streetLamps']++;
            break search;
          }
        }
      }
    }

    function bridge(batch,seg,deck) {
      const {x,z,ux,uz,len}=seg;
      const box=oriented(batch,mono,x,deck,z,ux,uz);
      const spans=Math.ceil(len/1.65);
      box(len/2,-.53,0,len,.18,seg.route.width+.14,0x84867c);
      for (const sign of [-1,1]) {
        const offset=(seg.route.width/2-.105)*sign;
        box(len/2,.045,offset,len+.2,.115,.19,0xa4a296);
        for (let k=0; k<=spans; k++) {
          const s=len*k/spans;
          box(s,.417,offset,.154,.74,.154,0x9b998f);
          box(s,.812,offset,.182,.078,.182,0xb5b1a3);
        }
        box(len/2,.67,offset,len,.088,.104,0xb5b2a7);
        box(len/2,.36,offset,len,.081,.091,0x969485);
      }
      for (const s of [len*.23,len*.77]) {
        const depth=deck-sampleAt(x+ux*s,z+uz*s).h;
        if (depth<.85) continue;
        const n=Math.ceil((depth-.51)/.34);
        for (let i=0;i<n;i++) {
          const w=.76+.12*(i/n)+.024*(i%2);
          box(s,-.70-i*.34,0,w,.341,seg.route.width*.87,
            [0x818076,0x8e8d81,0x74776f,0x86867b][i%4]);
        }
        box(s,-.7,0,1.14,.28,seg.route.width,0xa39e8e);
        box(s,-depth+.032,0,1.08,.38,seg.route.width*.96,0x646862);
      }
      counts.stoneBridges++;
    }

    function buildTile(tile) {
      if (!roads.hasChunk(tile.x,tile.z)) return 0;
      const pavement=new Batch(), fixtures=new Batch(), leaves=new Batch(), slabs=[];
      const local=segments.filter(e=>e.left<tile.x+tileMetres && e.right>tile.x &&
        e.front<tile.z+tileMetres && e.back>tile.z);
      const result=roads.buildChunk(tile.x,tile.z,cellSize,{
        sampleAt,blockedAt:blocked,inspect:true,
        quad(a,b,c,d,n) {
          if (n[1]===1) return;
          pavement.quad(a,b,c,d,n,mono ?? (n[1]<0 ? 0x66685e : 0x85877d));
        },
      });
      const bridgeDecks=new Map(), n=Math.round(tileMetres/cellSize);
      const cells=new Array(n*n);
      for (const cell of result.cells) {
        cells[cell.iz*n+cell.ix]=cell;
        if (cell.type==='access') { counts.accessCells++; continue; }
        const cx=tile.x+(cell.ix+.5)*cellSize, cz=tile.z+(cell.iz+.5)*cellSize;
        let nearest=null,best=Infinity;
        for (const seg of local) {
          if (seg.route.type!==cell.type || cx<seg.left || cx>seg.right || cz<seg.front || cz>seg.back) continue;
          const d=distance2(seg,cx,cz);
          if (d<best) { best=d; nearest=seg; }
        }
        cell.seg=nearest;
        if (nearest) {
          counts[nearest.route.kind+'Cells']++;
          if (cell.type==='bridge') bridgeDecks.set(nearest,Math.max(bridgeDecks.get(nearest)??-Infinity,cell.top));
        }
      }

      // Keep the 40 cm occupancy grid through bends, including cut slabs at
      // boundaries. A continuous dark bed closes all joints above the terrain.
      for (const cell of result.cells) {
        const {seg,ix,iz}=cell;
        const x=tile.x+(ix+.5)*cellSize,z=tile.z+(iz+.5)*cellSize;
        const kind=seg?.route.kind ?? 'access';
        const lateral=seg ? Math.abs((z-seg.z)*seg.ux-(x-seg.x)*seg.uz) : 0;
        cell.finish=kind==='stone' && lateral>seg.route.width*.5-.18 && cell.type!=='bridge' ? 'edge' : kind;
        cell.across=seg && Math.abs(seg.ux)>Math.abs(seg.uz);
        if (kind==='asphalt') {
          const t=lateral/seg.route.width;
          if (t<.10 || Math.abs(t-.45)<.10) {
            // Paint short marks on a finer sub-grid. No diagonal texture stretching.
            const unit=cellSize/4;
            for(let u=0;u<4;u++) for(let v=0;v<4;v++) {
              const a=x+u*unit-.2,b=z+v*unit-.2,y=cell.top+.014;
              const offset=Math.abs((b+.05-seg.z)*seg.ux-(a+.05-seg.x)*seg.uz);
              if(offset>.07 && Math.abs(offset-seg.route.width*.45)>.061) continue;
              pavement.quad([a,y,b+unit],[a+unit,y,b+unit],[a+unit,y,b],[a,y,b],
                [0,1,0],mono ?? (offset<.1 ? 0xe9b754 : 0xe2dfcc));
            }
          }
        }
      }
      for (let iz=0; iz<n; iz++) for (let ix=0; ix<n; ix++) {
        const cell=cells[iz*n+ix];
        if (!cell) continue;
        const {finish,across,top:y}=cell;
        const same = i => cells[i]?.top===y && cells[i].finish===finish && cells[i].across===across;
        const lengthwise=finish==='edge' ? !across : across;
        const x=tile.x+ix*cellSize, z=tile.z+iz*cellSize;
        const gx=Math.round(x/cellSize), gz=Math.round(z/cellSize);
        const limit=finish==='access' ? 2-((gx+gz)&1) : finish==='edge' ? 2 : 5;
        const slab=['stone','edge','access'].includes(finish);
        const capX=slab ? (lengthwise ? 1 : limit) : 6,capZ=slab ? (lengthwise ? limit : 1) : 6;
        let w=1, d=1;
        while (w<capX && ix+w<n && same(iz*n+ix+w)) w++;
        rows: while (d<capZ && iz+d<n) {
          for (let j=0;j<w;j++) if (!same((iz+d)*n+ix+j)) break rows;
          d++;
        }
        for (let row=0;row<d;row++) cells.fill(null,(iz+row)*n+ix,(iz+row)*n+ix+w);
        counts.pavingQuads++;
        const bx=x+w*cellSize,bz=z+d*cellSize;
        const palette=palettes[finish];
        const block=hash(Math.floor(x/3),Math.floor(z/3),7322);
        const repaired=finish==='stone' && block>.80 && hash(gx,gz,8112)>.52;
        const cool=finish==='edge' && block<.32;
        const tone=repaired ? (block>.91?0xb9b7a8:0x8b9694) :
          cool?0x818775:palette[Math.floor(hash(gx,gz,8107)*palette.length)];
        pavement.quad([x,y,bz],[bx,y,bz],[bx,y,z],[x,y,z],[0,1,0],mono ?? (slab ? grout.get(tone) : tone));
        if (slab) {
          const h=finish==='edge' ? .062 : finish==='stone' ? .04 : .03;
          const gap=repaired?.037:finish==='access' ? .019 : .025;
          if(!white && opt.building==='type')
            for(let i=0;i<w;i++) for(let j=0;j<d;j++) slabTops.set((gx+i)*65536+gz+j,y+h);
          slabs.push([(x+bx)/2,y,(z+bz)/2,bx-x-gap,h,bz-z-gap,mono ?? tone]);
          // Wind collects fallen leaves at slab edges. Stay inside each raised stone.
          if (!white && (finish==='edge' || finish==='stone') &&
              hash(gx,gz,371)<(finish==='edge' ? .52 : .075)) {
            const count=1+Math.floor(hash(gx,gz,917)*5);
            for(let j=0;j<count;j++) {
              const px=x+.095+(bx-x-.19)*hash(gx+j,gz,771);
              const pz=z+.095+(bz-z-.19)*hash(gx,gz-j,981);
              const length=.056+.076*hash(gx,gz+j,712), a=hash(gx+j,gz,43)*Math.PI;
              const c=[0x8a8749,0x809249,0x749450,0xc7bb82,0x897955][Math.floor(hash(gx+j,gz,78)*5)];
              const u=Math.cos(a)*length*.5,v=Math.sin(a)*length*.5, py=y+h+.003+.0008*j;
              leaves.quad([px-u,py,pz-v],[px-v*.5,py,pz+u*.5],[px+u,py,pz+v],[px+v*.5,py,pz-u*.5],[0,1,0],c);
            }
          }
          if(!white && cool && hash(gx,gz,589)>.39){
            // Sedge in the outer seam, anchored just below the top of the stone.
            const u=lengthwise?(x+bx)/2:x+.011,v=lengthwise?z+.011:(z+bz)/2;
            for(let j=-1;j<=1;j++)leaves.box(u+(lengthwise?.061*j:0),y+h+.016,
              v+(lengthwise?0:.061*j),.043,j?.077:.117,.047,j?0x74904d:0x97ac59);
          }
          counts.raisedSlabs++;
        }
      }
      for (const [seg,deck] of bridgeDecks) {
        if (seg.route.kind!=='stone' || seg.route.segments.length!==1 || seg.len>20) continue;
        if (owns(tile,seg.x+seg.ux*seg.len*.5,seg.z+seg.uz*seg.len*.5)) bridge(fixtures,seg,deck);
      }
      for (const p of lamps) if (owns(tile,p.baseX,p.baseZ))
        lamp(oriented(fixtures,mono,p.baseX,p.baseY,p.baseZ,p.dx,p.dz),p.tall);
      const mesh=pavement.add(tile.group,pavingMaterial);
      if (mesh) {
        mesh.name='street-surface';
        mesh.receiveShadow=true;
      }
      if(slabs.length) {
        let tops;
        if(opt.mesh==='merged') {
          tops=new T.InstancedMesh(slabGeometry,pavingMaterial,slabs.length);
          slabs.forEach(([x,y,z,w,h,d,color],i)=>{
            tops.setMatrixAt(i,transform.makeScale(w,h,d).setPosition(x-tile.x,y,z-tile.z));
            tops.setColorAt(i,tint.setHex(color));
          });
          tops.position.set(tile.x,0,tile.z);
          tops.computeBoundingSphere();
          tile.group.add(tops);
        } else {
          const batch=new Batch();
          for(const [x,y,z,w,h,d,color] of slabs) batch.box(x,y+h/2,z,w,h,d,color,false);
          tops=batch.add(tile.group,pavingMaterial);
        }
        tops.name='street-slabs';
        tops.receiveShadow=true;
        const litter=leaves.add(tile.group,pavingMaterial);
        if(litter) {litter.name='fallen-leaves';litter.receiveShadow=true;}
        pavingTiles.push({mesh:tops,litter,x:tile.x+tileMetres/2,z:tile.z+tileMetres/2});
      }
      const details=fixtures.add(tile.group,material);
      if (details) {
        details.name='street-edges-and-fittings';
        details.castShadow=details.receiveShadow=true;
      }
      return result.cellCount;
    }

    function dispose() { pavingMaterial.dispose(); }
    return {buildTile,counts,lamps,pavingMaterial,updateDetails,dispose,stoneAt};
  }
  return {create};
})();
