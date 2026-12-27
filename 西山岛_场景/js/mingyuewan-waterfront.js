(function(global){
  'use strict';
  const reedStems=[[-.4,-.2,1.2],[0,0,1.6],[.4,.2,1.0],[-.2,.4,.8]];
  const hash=(x,z)=>((Math.imul(Math.round(x*37),73856093)^Math.imul(Math.round(z*49),19349663))>>>0)/4294967296;

  function waterPlant(batch,kind,bloom){
    if(kind==='reeds'){
      for(const [x,z,h] of reedStems){
        batch.box(x,h/2,z,.16,h,.16,0x4e7041);
        batch.box(x+.2,h*.5,z,.52,.13,.16,0x65804b);
        batch.box(x,h+.1,z,.16,.28,.16,0x8e8657);
      }
      return;
    }
    const lotus=kind==='lotus',leaf=lotus?0x5d803f:0x416449,lighter=lotus?0x719757:0x577d53;
    function foliage(x,y,z,scale){
      batch.box(x,y,z,.68*scale,.045,.4*scale,leaf);
      batch.box(x-.09*scale,y+.004,z,.42*scale,.045,.64*scale,lighter);
      batch.box(x+.24*scale,y+.024,z,.18*scale,.021,.23*scale,leaf);
    }
    if(lotus){
      for(const [x,z,h,s] of [[-.35,.11,.35,1.0],[.36,.30,.58,.86],[.03,-.41,.76,1.1]]){
        batch.box(x,h/2,z,.06,h,.06,0x587748);
        foliage(x,h,z,s);
      }
    }else{
      foliage(-.37,.027,-.10,.94);foliage(.31,.025,.37,.82);foliage(.30,.029,-.28,.64);
    }
    if(!bloom)return;
    const x=.19,y=lotus?1.01:.142,z=-.06,petal=lotus?0xd68c9e:0xe8ded0,cream=lotus?0xefb3bb:0xf5e7d5;
    if(lotus)batch.box(x,y/2,z,.06,y,.06,0x637d48);
    batch.box(x,y,z,.30,.10,.30,petal);
    batch.box(x,y+.063,z,.42,.09,.17,cream);
    batch.box(x,y+.068,z,.16,.095,.41,cream);
    batch.box(x,y+.125,z,.107,.078,.108,0xe6bd6a);
  }

  function build(data,kit){
    const {THREE:T,Batch,parent,material,surfaceAt,placementAt,waterAt}=kit;
    const scene=new T.Group(),facilities=new T.Group(),planting=new T.Group(),matrix=new T.Matrix4(),plantMeshes=[],lampSpots=[];
    const id=data.id||'mingyuewan',[centerX,centerZ]=data.cameras?.village.point||[-260,4790];
    scene.name=id+':waterfront';facilities.name=id+':lanes-and-rails';planting.name=id+':water-plants';
    scene.add(facilities,planting);parent.add(scene);
    const stock=new Batch(),bulbs=new Batch(),railShade=0x6b6656,lampStone=0xa29b88,darkWood=0x5b594e;
    let posts=0,rails=0,skippedPlants=0;
    for(const lamp of data.facilities.lamps){
      const {x,z}=lamp,grade=placementAt(x,z);if(!grade.land)continue;
      const y=grade.h,stone=lamp.style==='stone',head=stone?2.20:2.62;
      stock.box(x,y+.115,z,.43,.23,.43,lampStone);
      stock.box(x,y+.29,z,.27,.2,.27,0x817d6f);
      stock.box(x,y+head/2+.1,z,stone?.17:.115,head,stone?.17:.115,stone?0x8f8878:darkWood);
      stock.box(x,y+head+.17,z,.34,.14,.34,darkWood);
      stock.box(x,y+head+.59,z,.48,.10,.48,0x494f48);
      stock.box(x,y+head+.69,z,.33,.11,.33,0x535a50);
      stock.box(x,y+head+.77,z,.19,.06,.19,0x535a50);
      for(const dx of [-.15,.15])for(const dz of [-.15,.15])stock.box(x+dx,y+head+.365,z+dz,.06,.35,.06,darkWood);
      stock.box(x,y+head+.36,z,.27,.30,.27,0xbfc2a3);
      bulbs.box(x,y+head+.36,z,.275,.305,.275,0xffcb83);
      lampSpots.push({x,y:y+head+.36,z});
    }
    function beam(ax,az,bx,bz,y,height,width,color){
      const len=Math.hypot(bx-ax,bz-az);if(len<.06)return;
      const cs=(bx-ax)/len,sn=(bz-az)/len;
      const emit=(p0,p1,p2,p3,n,shade)=>{
        const place=([x,yy,z])=>[ax+x*cs-z*sn,yy,az+x*sn+z*cs];
        stock.quad(place(p0),place(p1),place(p2),place(p3),[n[0]*cs-n[2]*sn,n[1],n[0]*sn+n[2]*cs],shade);
      };
      Batch.prototype.box.call({quad:emit},len/2,y,0,len,height,width,color);
    }
    for(const span of data.facilities.rails){
      const length=Math.hypot(span.points.at(-1)[0]-span.points[0][0],span.points.at(-1)[1]-span.points[0][1]);
      if(length<.5)continue;
      const [ax,az]=span.points[0],[bx,bz]=span.points.at(-1),dx=(bx-ax)/length,dz=(bz-az)/length;
      for(const side of span.kind==='bridge'?[-1,1]:[0]){
        const offset=(span.offset||0)*side,steps=Math.ceil(length/1.9),samples=[];
        for(let i=0;i<=steps;i++){
          const distance=length*i/steps,x=ax+dx*distance-dz*offset,z=az+dz*distance+dx*offset;
          const local=placementAt(x,z),deck=span.deckHeight,y=deck===undefined?(local.land?local.h:null):Math.max(deck,local.land?local.h+.2:deck);
          samples.push(y===null?null:{x,z,y});
        }
        for(let i=0;i<samples.length;i++){
          const p=samples[i];if(!p)continue;
          const neighbor=samples[i-1]||samples[i+1];
          if(!neighbor||Math.abs(p.y-neighbor.y)>.8)continue;
          stock.box(p.x,p.y+.16,p.z,.31,.32,.31,lampStone);
          stock.box(p.x,p.y+.60,p.z,.19,.96,.19,railShade);
          stock.box(p.x,p.y+1.10,p.z,.25,.12,.25,0x77705e);posts++;
          const q=samples[i+1];
          if(!q||Math.abs(p.y-q.y)>.8)continue;
          for(const height of [.56,.95])beam(p.x,p.z,q.x,q.z,Math.min(p.y,q.y)+height,.12,.125,railShade);
          rails++;
        }
      }
    }
    let lampGlow;
    if(stock.i.length){const mesh=stock.mesh(facilities,material);mesh.name=id+':lanterns-and-handrails';}
    if(bulbs.i.length){
      lampGlow=bulbs.mesh(facilities,new T.MeshBasicMaterial({color:0xffc778,transparent:true,opacity:0,depthWrite:false,toneMapped:false}));
      lampGlow.name=id+':lantern-emitters';lampGlow.castShadow=lampGlow.receiveShadow=lampGlow.visible=false;
    }
    for(const patch of data.waterPlants){
      const cohorts=new Map();
      for(const [x,z] of patch.points){
        const water=waterAt(x,z),dry=placementAt(x,z).land;
        if(dry||!water||patch.sourceId&&water.feature!==patch.sourceId||!patch.sourceId&&water.feature!=='lake'){skippedPlants++;continue;}
        const bloom=patch.kind!=='reeds'&&hash(x,z)<.42;
        if(!cohorts.has(bloom))cohorts.set(bloom,[]);
        cohorts.get(bloom).push({x,z,y:water.level});
      }
      for(const [bloom,points] of cohorts){
        const batch=new Batch();waterPlant(batch,patch.kind,bloom);
        const mesh=new T.InstancedMesh(batch.geometry(),material,points.length);
        mesh.name=id+':water-plant:'+patch.id+':'+patch.kind;
        points.forEach(({x,y,z},index)=>{
          const seed=hash(x,z),scale=.83+seed*.34;
          matrix.makeRotationY(Math.floor(seed*4)*Math.PI/2).scale(new T.Vector3(scale,scale,scale));
          matrix.setPosition(x,y-(patch.kind==='reeds'?.12:0),z);mesh.setMatrixAt(index,matrix);
        });
        mesh.castShadow=patch.kind==='reeds';mesh.receiveShadow=true;mesh.computeBoundingSphere();
        planting.add(mesh);plantMeshes.push({mesh,patch});
      }
    }
    const stats={installedLamps:lampSpots.length,railPosts:posts,railBeams:rails,plantedWaterClumps:plantMeshes.reduce((n,item)=>n+item.mesh.count,0),visibleWaterClumps:0,skippedWaterClumps:skippedPlants};
    function update(camera,control,coverShown){
      facilities.visible=control.distance<1100&&Math.hypot(control.target.x-centerX,control.target.z-centerZ)<1000;
      stats.visibleWaterClumps=0;
      for(const {mesh,patch} of plantMeshes){
        mesh.visible=!coverShown&&control.distance<620&&Math.hypot(camera.position.x-patch.target[0],camera.position.z-patch.target[1],camera.position.y)<550;
        if(mesh.visible)stats.visibleWaterClumps+=mesh.count;
      }
    }
    function updateLights(dark){
      if(!lampGlow)return 0;
      lampGlow.visible=facilities.visible&&dark>.10;lampGlow.material.opacity=Math.min(.93,dark*1.1);
      return lampGlow.visible?lampSpots.length:0;
    }
    function nearLamps(position){
      if(!facilities.visible)return [];
      return lampSpots.map(lamp=>({lamp,distance:Math.hypot(lamp.x-position.x,lamp.z-position.z)}))
        .filter(entry=>entry.distance<65).sort((aa,bb)=>aa.distance-bb.distance).slice(0,3).map(entry=>entry.lamp);
    }
    return {update,updateLights,nearLamps,stats};
  }

  global.XSMingyuewanWaterfront=Object.freeze({build,emitPlant:waterPlant});
})(typeof window==='undefined'?globalThis:window);
