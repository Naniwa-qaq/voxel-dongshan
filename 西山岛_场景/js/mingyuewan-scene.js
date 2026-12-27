/* Scene objects shared by the detailed villages, grouped by location for culling. */
(function(global){
  'use strict';
  const tileSize=128;
  const tileKey=(x,z)=>Math.floor(x/tileSize)+','+Math.floor(z/tileSize);
  const snap=value=>Math.round(value*5)/5;

  function build(data,kit){
    const {THREE:T,Batch,parent,material,assetGeometry,surfaceAt,terrainStepAt,emitLandmark,buildDetails,localOnly}=kit;
    const id=data.id||'mingyuewan';
    const group=new T.Group(),massing=new T.Group(),plants=new T.Group();
    group.name=id+':site';massing.name=id+':houses';plants.name=id+':vegetation';
    group.add(massing,plants);parent.add(group);
    const modelTiles=new Map(),paneMaterials=[0xffc37c,0xffae64,0xffd799,0xffb777].map(color=>new T.MeshBasicMaterial({color,transparent:true,depthWrite:false,toneMapped:false}));
    for(const house of data.buildings){
      const key=tileKey(house.x,house.z);
      if(!modelTiles.has(key))modelTiles.set(key,{x:Math.floor(house.x/tileSize)*tileSize+tileSize/2,z:Math.floor(house.z/tileSize)*tileSize+tileSize/2,houses:[],level:null,panes:[]});
      modelTiles.get(key).houses.push(house);
    }
    function makeModels(key,tile,level){
      if(tile.mesh){massing.remove(tile.mesh);tile.mesh.geometry.dispose();tile.mesh=null;}
      for(const {mesh} of tile.panes){massing.remove(mesh);mesh.geometry.dispose();}
      tile.level=level;tile.panes=[];tile.volumeCount=tile.doorCount=tile.windowCount=0;
      if(level==='hidden')return;
      const batch=new Batch(),panes=level==='near'?paneMaterials.map(()=>new Batch()):null;
      for(const house of tile.houses){
        const quad=batch.quad.bind(batch),glow=panes?(mask,...args)=>panes[mask].quad(...args):undefined;
        const detail=(house.landmark&&emitLandmark?.(house,quad,level,Batch,glow))||XSMingyuewan.emitHouse(house,quad,level,glow);
        if(detail.cells)tile.volumeCount++;
        tile.doorCount+=detail.doors;tile.windowCount+=detail.windows;
      }
      tile.mesh=batch.mesh(massing,material);tile.mesh.name=id+':volumes:'+key+':'+level;tile.mesh.castShadow=level!=='far';
      panes?.forEach((data,index)=>{
        if(!data.i.length)return;
        const mesh=data.mesh(massing,paneMaterials[index]);mesh.castShadow=mesh.receiveShadow=mesh.visible=false;
        mesh.name=id+':warm-windows:'+key+':'+index;tile.panes.push({mesh,index,count:data.i.length/6});
      });
    }
    const waterfront=XSMingyuewanWaterfront.build(data,{...kit,parent:group});
    const details=buildDetails?.(data,{...kit,parent:group});

    const plantTiles=new Map(),matrix=new T.Matrix4(),scale=new T.Vector3();
    function register(items,ground){
      for(const item of items){
        const key=tileKey(item.x,item.z);
        if(!plantTiles.has(key))plantTiles.set(key,{x:Math.floor(item.x/tileSize)*tileSize,z:Math.floor(item.z/tileSize)*tileSize,types:new Map(),frame:''});
        const tile=plantTiles.get(key),type=(ground?'ground:':'tree:')+item.kind;
        if(!tile.types.has(type))tile.types.set(type,{kind:item.kind,ground,items:[],mesh:null});
        tile.types.get(type).items.push(item);
      }
    }
    register(data.trees,false);register(data.ground,true);

    let courtMesh,courtKey='';
    function updateCourts(){
      const key=data.courts.map(c=>terrainStepAt(c.x,c.z)).join(',');
      if(courtKey===key)return;
      courtKey=key;
      if(courtMesh){group.remove(courtMesh);courtMesh.geometry.dispose();}
      const batch=new Batch(),colors=[0xa3a193,0xaaa79b,0xb0aca1,0xa5a293];
      for(const court of data.courts){
        const cs=Math.cos(court.angle),sn=Math.sin(court.angle);
        const place=(x,y,z)=>[court.x+x*cs-z*sn,y,court.z+x*sn+z*cs];
        for(let z=-court.depth/2;z<court.depth/2-.01;z+=.8)for(let x=-court.width/2;x<court.width/2-.01;x+=.8){
          const x1=Math.min(x+.8,court.width/2),z1=Math.min(z+.8,court.depth/2),[sx,,sz]=place((x+x1)/2,0,(z+z1)/2),terrain=surfaceAt(sx,sz);
          if(!terrain.land)continue;
          const top=snap(terrain.h+.2)+.025,shade=colors[Math.abs(Math.round(x*5)*3+Math.round(z*5)*5)%colors.length];
          batch.quad(place(x,top,z1),place(x1,top,z1),place(x1,top,z),place(x,top,z),[0,1,0],shade);
        }
      }
      if(batch.i.length){courtMesh=batch.mesh(group,material);courtMesh.name=id+':stone-courts';courtMesh.castShadow=false;}
    }

    const stats={...data.stats,sourceVolumes:0,visibleDetailedHouses:0,visibleTrees:0,visibleGround:0,stoneCourts:data.courts.length};
    function update(camera,control,coverShown){
      let lightingChanged=false;
      stats.visibleDetailedHouses=stats.visibleDoors=stats.visibleWindows=stats.sourceVolumes=stats.houseTiles=0;
      for(const [key,tile] of modelTiles){
        const horizontal=Math.hypot(tile.x-camera.position.x,tile.z-camera.position.z);
        const hidden=localOnly&&(horizontal>=1950||control.distance>=3600);
        const distance=hidden?Infinity:Math.hypot(horizontal,camera.position.y-surfaceAt(tile.x,tile.z).h);
        const level=hidden?'hidden':distance<340&&control.distance<740?'near':distance<(localOnly?720:1550)?'mid':'far';
        if(level!==tile.level){makeModels(key,tile,level);lightingChanged=true;}
        if(level==='hidden')continue;
        stats.sourceVolumes+=tile.volumeCount;stats.houseTiles++;
        if(level==='near')stats.visibleDetailedHouses+=tile.volumeCount;
        stats.visibleDoors+=tile.doorCount;stats.visibleWindows+=tile.windowCount;
      }
      plants.visible=!coverShown&&control.distance<(localOnly?3000:4200);
      stats.visibleTrees=stats.visibleGround=0;
      waterfront.update(camera,control,coverShown);
      Object.assign(stats,waterfront.stats);
      if(details?.update(camera,control,coverShown))lightingChanged=true;
      if(details)Object.assign(stats,details.stats);
      updateCourts();
      if(!plants.visible)return lightingChanged;
      for(const [key,tile] of plantTiles){
        const x=tile.x+tileSize/2,z=tile.z+tileSize/2;
        const reach=Math.hypot(x-camera.position.x,z-camera.position.z,camera.position.y-surfaceAt(x,z).h);
        const level=reach<115&&control.distance<180?'near':reach<330?'medium':reach<2300?'far':'hidden';
        const stride=reach<760?1:reach<1150?2:4,showGround=reach<260;
        const frame=[level,stride,showGround,terrainStepAt(x,z)].join(',');
        if(tile.frame!==frame){
          tile.frame=frame;
          for(const type of tile.types.values()){
            const show=level!=='hidden'&&(!type.ground||showGround);
            if(!show){if(type.mesh)type.mesh.visible=false;continue;}
            const asset=type.ground||level==='near'?type.kind:'mw-'+type.kind+'-'+level;
            const geometry=assetGeometry(asset);
            if(!type.mesh){
              type.mesh=new T.InstancedMesh(geometry,material,type.items.length);
              type.mesh.name=id+':plants:'+key+':'+type.kind;plants.add(type.mesh);
            }else type.mesh.geometry=geometry;
            type.mesh.castShadow=level!=='far'&&!type.ground;type.mesh.receiveShadow=true;type.mesh.visible=true;
            let count=0;
            for(let i=0;i<type.items.length;i+=type.ground?1:stride){
              const item=type.items[i],cell=surfaceAt(item.x,item.z);
              if(!cell.land||cell.pad)continue;
              scale.setScalar(item.scale||1);matrix.makeRotationY(item.rotation).scale(scale);
              matrix.setPosition(item.x,cell.h,item.z);type.mesh.setMatrixAt(count++,matrix);
            }
            type.mesh.count=count;type.mesh.instanceMatrix.needsUpdate=true;type.mesh.computeBoundingSphere();
          }
        }
        for(const type of tile.types.values())if(type.mesh?.visible){
          if(type.ground)stats.visibleGround+=type.mesh.count;
          else stats.visibleTrees+=type.mesh.count;
        }
      }
      return lightingChanged;
    }
    function updateLights(env,active){
      const dark=active?env.night:0,hour=env.hour;
      const inUse=(start,stop)=>hour>=start||hour<stop;
      const use=[inUse(17.9,1.3),inUse(18.95,.3),inUse(20.4,4.7),inUse(20.9,0)];
      paneMaterials.forEach((mat,index)=>mat.opacity=use[index]?dark*(.68-index*.10):0);
      let lit=0;
      for(const tile of modelTiles.values())for(const pane of tile.panes){
        pane.mesh.visible=paneMaterials[pane.index].opacity>.06;
        if(pane.mesh.visible)lit+=pane.count;
      }
      stats.litLamps=waterfront.updateLights(dark);
      return lit;
    }
    return {stats,update,updateLights,nearLamps:waterfront.nearLamps};
  }

  global.XSMingyuewanScene=Object.freeze({build});
})(typeof window==='undefined'?globalThis:window);
