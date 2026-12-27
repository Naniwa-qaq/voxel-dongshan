/* Source water-network restoration and mainland display continuation.
 * River widths, vertical profile and planted banks are display design.
 * The archive/source centerlines remain unchanged. */
(() => {
'use strict';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t)};
let data=window.DSLandWaterData,D,segments=[],index=new Map(),lakeFn=()=>false,contextMask,surfaceMesh;
const key=(x,z)=>`${Math.floor(x/24)},${Math.floor(z/24)}`;
function project(x,z,a,b){const dx=b[0]-a[0],dz=b[1]-a[1],t=clamp(((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1),0,1),px=a[0]+dx*t,pz=a[1]+dz*t;return {t,x:px,z:pz,distance:Math.hypot(x-px,z-pz)}}
function inside(x,z,poly){let yes=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[i],b=poly[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])yes=!yes}return yes}
function routeRectangle(points,r){
 const x0=r.minX,x1=r.maxX,z0=r.minZ,z1=r.maxZ,w=x1-x0,h=z1-z0,per=2*(w+h);
 const projectInside=p=>{const[x,z]=p;if(!(x>x0&&x<x1&&z>z0&&z<z1))return [...p];return[[x-x0,[x0,z]],[x1-x,[x1,z]],[z-z0,[x,z0]],[z1-z,[x,z1]]].sort((a,b)=>a[0]-b[0])[0][1]};
 const perimeter=([x,z])=>[[Math.abs(z-z0),x-x0],[Math.abs(x-x1),w+z-z0],[Math.abs(z-z1),w+h+x1-x],[Math.abs(x-x0),2*w+h+z1-z]].sort((a,b)=>a[0]-b[0])[0][1];
 const point=s=>{s=(s%per+per)%per;return s<w?[x0+s,z0]:s<w+h?[x1,z0+s-w]:s<2*w+h?[x1-(s-w-h),z1]:[x0,z1-(s-2*w-h)]};
 const clipped=(a,b)=>{let lo=0,hi=1;const dx=b[0]-a[0],dz=b[1]-a[1];for(const[p,q]of[[-dx,a[0]-x0],[dx,x1-a[0]],[-dz,a[1]-z0],[dz,z1-a[1]]]){if(Math.abs(p)<1e-10){if(q<0)return null;continue}const u=q/p;if(p<0)lo=Math.max(lo,u);else hi=Math.min(hi,u);if(lo>hi)return null}return[lo,hi]};
 const pts=points.map(projectInside),out=[pts[0]];let changed=pts.some((p,i)=>Math.hypot(p[0]-points[i][0],p[1]-points[i][1])>.01);
 for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],hit=clipped(a,b);if(hit&&hit[1]-hit[0]>1e-8){const[lo,hi]=hit,m=[a[0]+(b[0]-a[0])*(lo+hi)/2,a[1]+(b[1]-a[1])*(lo+hi)/2];if(m[0]>x0+1e-6&&m[0]<x1-1e-6&&m[1]>z0+1e-6&&m[1]<z1-1e-6){const entry=[a[0]+(b[0]-a[0])*lo,a[1]+(b[1]-a[1])*lo],exit=[a[0]+(b[0]-a[0])*hi,a[1]+(b[1]-a[1])*hi],se=perimeter(entry),sx=perimeter(exit),fw=(sx-se+per)%per,forward=fw<=per/2,distance=forward?fw:per-fw;out.push(entry);for(const[d,c]of[0,w,w+h,2*w+h].map(c=>[((forward?c-se:se-c)+per)%per,c]).sort((a,b)=>a[0]-b[0]))if(d>1e-6&&d<distance-1e-6)out.push(point(c));out.push(exit);changed=true}}out.push(b)}
 return{changed,points:out.filter((p,i)=>!i||Math.hypot(p[0]-out[i-1][0],p[1]-out[i-1][1])>.01).map(p=>p.map(n=>Math.round(n*100)/100))};
}
function configure(d){D=d;data=window.DSLandWaterData;if(!data)return;
 if(!D.water)D.water={canals:[],ponds:[]};
 const ids=new Set(D.water.canals.map(c=>c.id));for(const c of data.canals)if(!ids.has(c.id))D.water.canals.push({...c,points:c.points.map(p=>[...p])});
 // Campus components retain metres while the regional coordinate plane is
 // compressed. Resolve their current parcel envelopes at load time, including
 // the revised common-size playing field; retain the unmoved source polyline.
 const obstacles=[...(D.zones||[]).filter(p=>p.id!=='luxiang'),...(D.pois||[]).filter(p=>['moli-middle-school','moli-primary-school','dongshan-bus-terminal'].includes(p.id))].filter(p=>p.bounds).map(p=>({id:p.id,minX:p.bounds.minX-5,maxX:p.bounds.maxX+5,minZ:p.bounds.minZ-5,maxZ:p.bounds.maxZ+5}));
 // The full 192-building emitted-footprint audit found these two retained
 // generic town houses at a compressed source-channel collar. Keep the houses
 // and route the display water round their actual rotated eave/foundation box.
 const localAvoidanceIds=new Set(['TC-9f2f7b2d','TC-51bc45c6']);D.water.localBuildingAvoidances=[];
 for(const original of D.houses||[]){if(!localAvoidanceIds.has(original.id))continue;const h=window.DSContent?DSContent.varied(original,D):original,points=[],c=Math.cos(h.rotation||0),s=Math.sin(h.rotation||0),put=(x,z)=>points.push([h.x+c*x+s*z,h.z-s*x+c*z]);
  if(window.DSContent){const builder={box(x,y,z,w,hh,d){for(const xx of[x-w/2,x+w/2])for(const zz of[z-d/2,z+d/2])put(xx,zz)}};(window.DSPOIArchitecture&&DSPOIArchitecture.build(builder,h))||DSContent.build(builder,h)}
  else for(const x of[-h.width/2-1.2,h.width/2+1.2])for(const z of[-h.depth/2-1.2,h.depth/2+1.2])put(x,z);
  const pad=2.6,o={id:'building:'+h.id,minX:Math.min(...points.map(p=>p[0]))-pad,maxX:Math.max(...points.map(p=>p[0]))+pad,minZ:Math.min(...points.map(p=>p[1]))-pad,maxZ:Math.max(...points.map(p=>p[1]))+pad};obstacles.push(o);D.water.localBuildingAvoidances.push({...o,buildingId:h.id,displayOnly:true,basis:'actual emitted rotated building envelope + 2.6m canal/shore clearance; source and building positions unchanged'});
 }
 // Adjacent compressed parcels can overlap by their display collars. A single
 // outer envelope prevents routing round one parcel back through its neighbour.
 for(let changed=true;changed;){changed=false;outer:for(let i=0;i<obstacles.length;i++)for(let j=i+1;j<obstacles.length;j++){const a=obstacles[i],b=obstacles[j];if(a.minX<b.maxX&&a.maxX>b.minX&&a.minZ<b.maxZ&&a.maxZ>b.minZ){obstacles[i]={id:a.id+' + '+b.id,minX:Math.min(a.minX,b.minX),maxX:Math.max(a.maxX,b.maxX),minZ:Math.min(a.minZ,b.minZ),maxZ:Math.max(a.maxZ,b.maxZ)};obstacles.splice(j,1);changed=true;break outer}}}
 for(const c of D.water.canals.filter(c=>c.id.startsWith('water-network::'))){c.points=(c.sourceDisplayPoints||c.points).map(p=>[...p]);c.runtimeDisplayAvoidance=[];for(let pass=0;pass<3;pass++)for(const o of obstacles){const routed=routeRectangle(c.points,o);if(routed.changed){c.points=routed.points;if(!c.runtimeDisplayAvoidance.includes(o.id))c.runtimeDisplayAvoidance.push(o.id)}}}
 for(const c of D.water.canals){c.bankBuffer=3.8;c.waterProfileBasis='沿展示地形形成浅床，连接处共享标高；非水文实测';if(c.head)c.head={...c.head,widthAtHead:.3};}
 D.water.restorationPolicy=data.policy;D.landContext=data.context;
}
function endpointConnected(c,p){for(const other of D.water.canals){if(other===c)continue;for(let i=1;i<other.points.length;i++)if(project(p[0],p[1],other.points[i-1],other.points[i]).distance<.5)return true}return false}
function prepare(designHeight,lakeAt){if(!D||!data)return;const coreLake=lakeAt||lakeFn;lakeFn=(x,z)=>x<D.bounds.minX||x>D.bounds.maxX||z<D.bounds.minZ||z>D.bounds.maxZ?contextLakeAt(x,z):coreLake(x,z);segments=[];index.clear();
 for(const c of D.water.canals){const p=c.points,samples=[],dist=[0];let length=0;
  for(let i=1;i<p.length;i++){const a=p[i-1],b=p[i],len=Math.hypot(b[0]-a[0],b[1]-a[1]),n=Math.max(1,Math.ceil(len/3));for(let j=0;j<n;j++){const t=j/n,x=a[0]+(b[0]-a[0])*t,z=a[1]+(b[1]-a[1])*t;samples.push([x,z,Math.max(0,designHeight(x,z)-.65),length+len*t]);}length+=len;}
  const last=p[p.length-1];samples.push([last[0],last[1],Math.max(0,designHeight(...last)-.65),length]);
  const levels=samples.map((v,i)=>{let sum=0,n=0;for(let j=Math.max(0,i-3);j<=Math.min(samples.length-1,i+3);j++){sum+=samples[j][2];n++;}return sum/n});
  const ends=[samples[0],samples[samples.length-1]],outlets=ends.map(p=>lakeFn(p[0],p[1])||[[4,0],[-4,0],[0,4],[0,-4]].some(([dx,dz])=>lakeFn(p[0]+dx,p[1]+dz)));
  for(let i=0;i<levels.length;i++){const s=samples[i];for(let e=0;e<2;e++)if(outlets[e]){const dl=e?length-s[3]:s[3];if(dl<42)levels[i]*=smooth(dl/42);}}
  // The display profile follows the local fall, with no abrupt elevation steps.
  for(let k=0;k<3;k++){for(let i=1;i<levels.length;i++){const dl=samples[i][3]-samples[i-1][3];levels[i]=Math.min(levels[i],levels[i-1]+dl*.08)}for(let i=levels.length-2;i>=0;i--){const dl=samples[i+1][3]-samples[i][3];levels[i]=Math.min(levels[i],levels[i+1]+dl*.08)}}
  // A fixed low gradient must never excavate the compressed hillside. Keep
  // smoothing local and let a mountain stream retain its natural steep fall.
  for(let i=0;i<levels.length;i++){const natural=designHeight(samples[i][0],samples[i][1]);levels[i]=clamp(levels[i],Math.max(0,natural-.8),Math.max(0,natural-.35));}
  c.displayLevels=levels;c.displayProfile=samples.map((p,i)=>[...p.slice(0,2),Number(levels[i].toFixed(3))]);
  const capped=ends.map((p,e)=>!outlets[e]&&!endpointConnected(c,p));
  c.displayTerminalStyle=capped.map(b=>b?'wet-grass-taper':'connected-water');
  for(let i=1;i<samples.length;i++){const a=samples[i-1],b=samples[i],width=c.width||2.4;
   const sw=s=>{let w=width;for(let e=0;e<2;e++)if(capped[e])w*=.08+.92*smooth((e?length-s[3]:s[3])/11);return Math.max(.18,w)};
   const seg={a:a.slice(0,2),b:b.slice(0,2),la:levels[i-1],lb:levels[i],wa:sw(a),wb:sw(b),bank:Math.max(3.2,width*1.3),id:c.id,sourceIds:c.sourceIds,canal:c};segments.push(seg);
   const pad=width/2+seg.bank+1;for(let x=Math.floor((Math.min(a[0],b[0])-pad)/24);x<=Math.floor((Math.max(a[0],b[0])+pad)/24);x++)for(let z=Math.floor((Math.min(a[1],b[1])-pad)/24);z<=Math.floor((Math.max(a[1],b[1])+pad)/24);z++){const k=`${x},${z}`;if(!index.has(k))index.set(k,[]);index.get(k).push(seg)}
  }
 }
 // Source junctions share a common water surface to avoid cracks and waterfalls.
 const junctions=new Map();for(const s of segments)for(const side of ['a','b']){const p=s[side],k=Math.round(p[0]*100)+','+Math.round(p[1]*100);if(!junctions.has(k))junctions.set(k,[]);junctions.get(k).push({s,side})}for(const refs of junctions.values())if(refs.length>2){const natural=designHeight(...refs[0].s[refs[0].side]),level=clamp(Math.min(...refs.map(r=>r.side==='a'?r.s.la:r.s.lb)),Math.max(0,natural-.8),Math.max(0,natural-.35));for(const r of refs)if(r.side==='a')r.s.la=level;else r.s.lb=level;}
 let maxBankToWater=0;for(const s of segments)for(const t of[0,.25,.5,.75,1]){const x=s.a[0]+(s.b[0]-s.a[0])*t,z=s.a[1]+(s.b[1]-s.a[1])*t;if(!lakeFn(x,z))maxBankToWater=Math.max(maxBankToWater,designHeight(x,z)-(s.la+(s.lb-s.la)*t));}
 return {canals:D.water.canals.length,segments:segments.length,profile:'display-shallow-graded',localBankToWaterLimit:.8,maxBankToWater};
}
function nearest(x,z){let best=null;for(const s of index.get(key(x,z))||[]){const p=project(x,z,s.a,s.b),width=s.wa+(s.wb-s.wa)*p.t,edge=p.distance-width/2;if(edge>s.bank+.5)continue;if(!best||edge<best.edge){const level=s.la+(s.lb-s.la)*p.t;best={id:s.id,sourceIds:s.sourceIds,level,bed:level-.45,width,distance:p.distance,edge,bankWidth:s.bank,x:p.x,z:p.z,isWater:edge<=0,kind:'canal'};}}return best}
function waterAt(x,z){if(lakeFn(x,z))return {id:'taihu',kind:'lake',level:0,bed:-.8,isWater:true,distance:0};for(const p of D?.water?.ponds||[])if(inside(x,z,p.polygon))return {id:p.id,kind:'pond',level:p.level||0,bed:(p.level||0)-.5,isWater:true,distance:0};const w=nearest(x,z);return w&&w.isWater?w:null}
function terrainAt(x,z,base){const w=nearest(x,z);if(!w)return base;if(w.isWater)return w.bed;const t=smooth(w.edge/w.bankWidth);return Math.min(base,(w.level+.16)*(1-t)+base*t)}
function moistureAt(x,z){const w=nearest(x,z);if(w)return clamp(1-Math.max(0,w.edge)/15,0,1);for(const [dx,dz]of[[0,6],[0,-6],[6,0],[-6,0],[10,0],[-10,0],[0,10],[0,-10]])if(lakeFn(x+dx,z+dz))return Math.hypot(dx,dz)<8?.95:.65;for(const p of D?.water?.ponds||[])for(const q of p.polygon)if(Math.hypot(q[0]-x,q[1]-z)<12)return .75;return 0}
function geometry(THREE,positions,colors){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));if(colors)g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.computeVertexNormals();g.computeBoundingSphere();return g}
function buildWaterSurface({THREE,group,bounds,lakeAt,material}){
 const pos=[];let lakeQuads=0,riverQuads=0;const quad=(x,z,w,d,y0,y1=y0)=>pos.push(x,y0,z+d,x+w,y1,z+d,x+w,y1,z,x,y0,z+d,x+w,y1,z,x,y0,z);
 // The lake uses only the source mask, never a plane under the entire continent.
 for(let z=Math.floor(bounds.minZ);z<bounds.maxZ;z++){let start=null;for(let x=Math.floor(bounds.minX);x<=bounds.maxX;x++){const wet=x<bounds.maxX&&lakeAt(x+.5,z+.5);if(wet&&start==null)start=x;if(!wet&&start!=null){quad(start,z,x-start,1,0);lakeQuads++;start=null}}}
 const cells=new Map(),step=.5;
 for(const s of segments){const pad=Math.max(s.wa,s.wb)/2+.6;for(let iz=Math.floor((Math.min(s.a[1],s.b[1])-pad)/step);iz<=Math.ceil((Math.max(s.a[1],s.b[1])+pad)/step);iz++)for(let ix=Math.floor((Math.min(s.a[0],s.b[0])-pad)/step);ix<=Math.ceil((Math.max(s.a[0],s.b[0])+pad)/step);ix++){const x=(ix+.5)*step,z=(iz+.5)*step;if(x<bounds.minX||x>bounds.maxX||z<bounds.minZ||z>bounds.maxZ||lakeAt(x,z))continue;const p=project(x,z,s.a,s.b),width=s.wa+(s.wb-s.wa)*p.t;if(p.distance>width/2)continue;const k=ix+','+iz,level=s.la+(s.lb-s.la)*p.t,old=cells.get(k);if(!old||p.distance<old.distance)cells.set(k,{x:ix*step,z:iz*step,level,distance:p.distance})}}
 for(const v of cells.values()){quad(v.x,v.z,step,step,v.level+.015);riverQuads++;}
 for(const p of D.water.ponds||[]){const xs=p.polygon.map(q=>q[0]),zs=p.polygon.map(q=>q[1]);for(let z=Math.floor(Math.min(...zs));z<Math.max(...zs);z+=step)for(let x=Math.floor(Math.min(...xs));x<Math.max(...xs);x+=step)if(inside(x+step/2,z+step/2,p.polygon))quad(x,z,step,step,p.level||0)}
 const m=new THREE.Mesh(geometry(THREE,pos),material||new THREE.MeshPhongMaterial({color:0x709c97,specular:0xa8c1b3,shininess:45}));m.receiveShadow=true;m.userData={kind:'source-water-surfaces',lakeQuads,riverQuads};surfaceMesh=m;group.add(m);return {lakeQuads,riverQuads,triangles:pos.length/9};
}
function decodeContext(){if(contextMask||!data)return;const c=data.context;contextMask=new Uint8Array(c.cols*c.rows);let off=0;for(let i=0;i<c.lakeRuns.length;i+=2){contextMask.fill(c.lakeRuns[i+1],off,off+c.lakeRuns[i]);off+=c.lakeRuns[i]}}
function contextLakeAt(x,z){decodeContext();const c=data.context,ix=Math.round((x-c.minX)/c.step),iz=Math.round((z-c.minZ)/c.step);if(ix<0||iz<0||ix>=c.cols||iz>=c.rows)return x<150;return contextMask[iz*c.cols+ix]===1}
function sourceContextHeight(x,z){const c=data.context,fx=clamp((x-c.minX)/c.step,0,c.cols-1),fz=clamp((z-c.minZ)/c.step,0,c.rows-1),ix=Math.floor(fx),iz=Math.floor(fz),jx=Math.min(ix+1,c.cols-1),jz=Math.min(iz+1,c.rows-1),tx=fx-ix,tz=fz-iz,h=c.heights;return (h[iz*c.cols+ix]*(1-tx)+h[iz*c.cols+jx]*tx)*(1-tz)+(h[jz*c.cols+ix]*(1-tx)+h[jz*c.cols+jx]*tx)*tz}
function buildContext({THREE,group,bounds,groundAt,designHeight,material}){if(!data)return null;decodeContext();const c=data.context,pos=[],co=[],waterPos=[],cells=[];let land=0,water=0,walls=0;
 const baseColor=new THREE.Color(0x708e60),wallColor=new THREE.Color(0x6e8260),shoreColor=new THREE.Color(0x8f9987);
 const clampPoint=(x,z)=>[clamp(x,bounds.minX+.5,bounds.maxX-.5),clamp(z,bounds.minZ+.5,bounds.maxZ-.5)];
 const distance=(x,z)=>{const[bx,bz]=clampPoint(x,z);return Math.hypot(x-bx,z-bz)};
 const wetAt=(x,z)=>{const d=distance(x,z);if(d<=60){const p=clampPoint(x,z);return lakeFn(...p)}return contextLakeAt(x,z)};
 const height=(x,z)=>{const [bx,bz]=clampPoint(x,z),d=Math.hypot(x-bx,z-bz),edge=Math.max(.8,groundAt(bx,bz)),blend=smooth(d/170),q=d<9?.2:d<90?1:d<250?2:4;return Math.round((edge*(1-blend)+sourceContextHeight(x,z)*blend)/q)*q};
 const addCell=(x0,x1,z0,z1)=>{const x=(x0+x1)/2,z=(z0+z1)/2;if(x>bounds.minX&&x<bounds.maxX&&z>bounds.minZ&&z<bounds.maxZ)return;cells.push({x0,x1,z0,z1,x,z,wet:wetAt(x,z),y:height(x,z)})};
 const patch=(x0,x1,z0,z1,step)=>{for(let z=z0;z<z1-.01;z+=step)for(let x=x0;x<x1-.01;x+=step)addCell(x,Math.min(x1,x+step),z,Math.min(z1,z+step))};
 // The first 8m shares the core's 1m shore/height samples. An outer 4m belt
 // then bridges to the 20m background, avoiding a coarse rectangular rim.
 const outer={minX:bounds.minX-64,maxX:bounds.maxX+64,minZ:bounds.minZ-64,maxZ:bounds.maxZ+64};
 const xs=[c.minX,outer.minX,outer.maxX,c.maxX],zs=[c.minZ,outer.minZ,outer.maxZ,c.maxZ];for(let x=c.minX;x<c.maxX;x+=c.step)xs.push(x);for(let z=c.minZ;z<c.maxZ;z+=c.step)zs.push(z);const xx=[...new Set(xs)].sort((a,b)=>a-b),zz=[...new Set(zs)].sort((a,b)=>a-b);
 for(let iz=1;iz<zz.length;iz++)for(let ix=1;ix<xx.length;ix++){const x=(xx[ix-1]+xx[ix])/2,z=(zz[iz-1]+zz[iz])/2;if(x>outer.minX&&x<outer.maxX&&z>outer.minZ&&z<outer.maxZ)continue;addCell(xx[ix-1],xx[ix],zz[iz-1],zz[iz])}
 patch(outer.minX,outer.maxX,outer.minZ,bounds.minZ-8,4);patch(outer.minX,outer.maxX,bounds.maxZ+8,outer.maxZ,4);patch(outer.minX,bounds.minX-8,bounds.minZ-8,bounds.maxZ+8,4);patch(bounds.maxX+8,outer.maxX,bounds.minZ-8,bounds.maxZ+8,4);
 patch(bounds.minX-8,bounds.maxX+8,bounds.minZ-8,bounds.minZ,1);patch(bounds.minX-8,bounds.maxX+8,bounds.maxZ,bounds.maxZ+8,1);patch(bounds.minX-8,bounds.minX,bounds.minZ,bounds.maxZ,1);patch(bounds.maxX,bounds.maxX+8,bounds.minZ,bounds.maxZ,1);
 const quad=(p,a,b,c,d,color,shade=1)=>{p.push(...a,...b,...c,...a,...c,...d);if(color)for(let i=0;i<6;i++)co.push(color.r*shade,color.g*shade,color.b*shade)};
 for(const cell of cells){const{x0,x1,z0,z1,x,z,wet,y}=cell;if(wet){quad(waterPos,[x0,0,z1],[x1,0,z1],[x1,0,z0],[x0,0,z0]);water++;continue}land++;const noise=1+Math.sin(x*.018)*Math.cos(z*.014)*.045;quad(pos,[x0,y,z1],[x1,y,z1],[x1,y,z0],[x0,y,z0],baseColor,noise);
  for(const side of['west','east','north','south']){const nx=side==='west'?x0-.01:side==='east'?x1+.01:x,nz=side==='north'?z0-.01:side==='south'?z1+.01:z,nearCore=nx>bounds.minX&&nx<bounds.maxX&&nz>bounds.minZ&&nz<bounds.maxZ,wetNeighbour=nearCore?lakeFn(nx,nz):wetAt(nx,nz),low=wetNeighbour?-.8:nearCore?groundAt(nx,nz):height(nx,nz);if(low>=y-.05)continue;const color=wetNeighbour?shoreColor:wallColor;if(side==='west')quad(pos,[x0,low,z1],[x0,y,z1],[x0,y,z0],[x0,low,z0],color);else if(side==='east')quad(pos,[x1,low,z0],[x1,y,z0],[x1,y,z1],[x1,low,z1],color);else if(side==='north')quad(pos,[x0,low,z0],[x0,y,z0],[x1,y,z0],[x1,low,z0],color);else quad(pos,[x1,low,z1],[x1,y,z1],[x0,y,z1],[x0,low,z1],color);walls++;}
 }
 const m=new THREE.Mesh(geometry(THREE,pos,co),material||new THREE.MeshLambertMaterial({vertexColors:true}));m.receiveShadow=true;m.userData={kind:'mainland-context',source:'Taihu OSM mask and macro DSM',displayContext:true,voxelContext:true};group.add(m);
 // One continuous water draw owns the core and context. This removes a
 // separately shaded coplanar rectangle at the old map's lake-frame boundary.
 if(surfaceMesh){const old=surfaceMesh.geometry,joined=new Float32Array(old.attributes.position.array.length+waterPos.length);joined.set(old.attributes.position.array);joined.set(waterPos,old.attributes.position.array.length);surfaceMesh.geometry=geometry(THREE,joined);old.dispose();surfaceMesh.userData.contextLakeQuads=water;}
 else{const w=new THREE.Mesh(geometry(THREE,waterPos),new THREE.MeshPhongMaterial({color:0x709c97,specular:0xa8c1b3,shininess:45}));w.receiveShadow=true;w.userData={kind:'context-lake'};group.add(w)}
 return {landQuads:land,waterQuads:water,wallQuads:walls,voxelContext:true,frameBlendMetres:64,sharedWaterMesh:!!surfaceMesh,colorSpace:'THREE.Color(0x708e60) linear RGB',extent:{minX:c.minX,maxX:c.maxX,minZ:c.minZ,maxZ:c.maxZ},source:'OSM lake / filtered DSM; out-of-source land is display continuation'};
}
window.DSLandWater={configure,prepare,waterAt,terrainAt,moistureAt,nearest,buildWaterSurface,buildContext,contextLakeAt,sourceContextHeight,routeRectangle,get segments(){return segments},get policy(){return data?.policy}};
})();
