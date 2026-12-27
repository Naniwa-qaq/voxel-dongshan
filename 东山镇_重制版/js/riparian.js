/* Water, wet soils and bank planting share one surface query. Planting is an
   ecological art interpretation; it does not identify surveyed tree species. */
(function(g){'use strict';
const hash=(x,z)=>{let n=Math.imul(x|0,374761393)^Math.imul(z|0,668265263);n=Math.imul(n^n>>>13,1274126177);return((n^n>>>16)>>>0)/4294967296};
function populate(ctx){const {D,trees,treeClear,waterAt,groundAt}=ctx,candidates=[];
 for(const c of D.water.canals||[])for(let i=1;i<c.points.length;i++){const a=c.points[i-1],b=c.points[i],len=Math.hypot(b[0]-a[0],b[1]-a[1]),dx=(b[0]-a[0])/len,dz=(b[1]-a[1])/len;for(let d=4;d<len;d+=8.6)for(const sign of[-1,1]){const seed=Math.floor(hash(Math.round(a[0]+d),Math.round(a[1]))*1e6),off=(c.width||2.4)/2+3.8+hash(seed,12)*3,x=a[0]+dx*d-dz*off*sign,z=a[1]+dz*d+dx*off*sign;candidates.push({x,z,seed,type:seed%10<7?'willow':seed%10<9?'camphor':'metasequoia',scale:1,zone:'riparian',riparian:true})}}
 for(let z=D.bounds.minZ+5;z<D.bounds.maxZ-5;z+=10)for(let x=D.bounds.minX+5;x<D.bounds.maxX-5;x+=10){if(waterAt(x,z)||![[6,0],[-6,0],[0,6],[0,-6]].some(([dx,dz])=>waterAt(x+dx,z+dz)?.kind==='lake'))continue;const seed=Math.floor(hash(x,z)*1e6);candidates.push({x:x+(hash(seed,3)-.5)*3,z:z+(hash(seed,7)-.5)*3,seed,type:seed%3?'willow':'camphor',scale:1,zone:'riparian',riparian:true})}
 let added=0;for(const t of candidates){if(hash(t.seed,97)>.68||waterAt(t.x,t.z)||ctx.bridgeAt?.(t.x,t.z)||!treeClear(t)||groundAt(t.x,t.z)>90||trees.some(n=>(n.x-t.x)**2+(n.z-t.z)**2<110))continue;trees.push(t);added++}return{treesAdded:added,candidates:candidates.length};
}
function build(ctx){const {THREE:T,world,BoxBatch,material,bounds,waterAt,roadAt,bridgeAt}=ctx,plants=[],pads=[];
 for(let z=bounds.minZ+2;z<bounds.maxZ-2;z+=2.8)for(let x=bounds.minX+2;x<bounds.maxX-2;x+=2.8){const seed=Math.floor(hash(Math.round(x*5),Math.round(z*5))*1e6),xx=x+(hash(seed,1)-.5)*1.6,zz=z+(hash(seed,4)-.5)*1.6,w=waterAt(xx,zz);if(!w||bridgeAt(xx,zz)||roadAt(xx,zz))continue;let edge=w.kind==='canal'?w.width/2-w.distance:Infinity;if(w.kind!=='canal')for(const d of[1.2,2.4,3.6])if([[d,0],[-d,0],[0,d],[0,-d]].some(([dx,dz])=>!waterAt(xx+dx,zz+dz))){edge=d;break}if(edge>3.6||w.kind==='canal'&&edge>.55||hash(seed,16)>.8)continue;plants.push({x:xx,z:zz,y:w.level-.16,seed,kind:w.kind});if(seed%3===0&&waterAt(xx+.8,zz-.6))pads.push({x:xx+.8,z:zz-.6,y:w.level+.026,seed});}
 const inst=(list,builder,name)=>{if(!list.length)return;const b=new BoxBatch();builder(b);const mesh=new T.InstancedMesh(b.geometry(),material,list.length),dummy=new T.Object3D();mesh.receiveShadow=true;mesh.castShadow=true;list.forEach((p,i)=>{dummy.position.set(p.x,p.y,p.z);dummy.rotation.y=(p.seed%4)*Math.PI/2;dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix)});mesh.computeBoundingSphere();mesh.userData={kind:name};world.add(mesh)};
 inst(plants,b=>{for(const [x,z,h]of[[-.4,-.2,1.2],[0,0,1.6],[.4,.2,1.0],[-.2,.4,.8]]){b.box(x,h/2,z,.2,h,.2,0x4e7041);b.box(x+.2,h*.5,z,.6,.2,.2,0x65804b);b.box(x,h+.1,z,.2,.3,.2,0x8e8657)}},'emergent-reeds');
 inst(pads,b=>{b.box(0,0,0,.6,.04,.4,0x486e43);b.box(.25,0,.2,.4,.04,.4,0x5b7e4c)},'floating-water-leaves');
 return{reeds:plants.length,floatingLeaves:pads.length,waterPlantSamples:plants,policy:'按同一水面/岸距查询种植浅水挺水植物与浮叶；岸边柳树与湿草是地域美术设计。'};
}
g.DSRiparian={populate,build};
})(window);
