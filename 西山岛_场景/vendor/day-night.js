/* A local, deterministic 24-hour lighting study. Timetables describe a plausible
   inhabited town, not observed occupancy or the legal switching time of a utility. */
(function (global) {
  'use strict';
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
  const hour=h=>((Number(h)||0)%24+24)%24;
  function hash(text){let h=2166136261;for(const c of String(text)){h^=c.charCodeAt(0);h=Math.imul(h,16777619)}return h>>>0}
  function random(seed){let n=Number(seed)>>>0;return()=>{n+=0x6d2b79f5;let t=n;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296}}
  function interval(h,start,end,fade=.12){let best=0;for(const k of[-24,0,24]){const x=hour(h)+k;best=Math.max(best,smooth(start-fade,start+fade,x)*(1-smooth(end-fade,end+fade,x)))}return best}
  function kindOf(h){const t=h.type||'';if(/school|School|primary/i.test(t)||/school/.test(h.poiId||''))return 'school';if(/busStation|busShelter/.test(t))return 'transit';if(/shop|workshop/.test(t))return 'commerce';if(/temple|huihetang|gardenHall|gardenWing/i.test(t)||h.poiId==='huihetang'||h.poiId==='fahai-temple'||/chunzailou/.test(h.id||''))return 'heritage';return 'residential'}
  function schedule(h,kind,seed){
    const r=random(typeof seed==='string'?hash(seed):seed),a=r(),b=r(),c=r(),d=r();
    if(kind==='school')return Math.max(interval(h,5.85+a*.65,7.0+b*.5)*.7,interval(h,17.1+a*.75,18.7+b*2.5)*(a<.48?1:.12),a<.045?interval(h,18.0,30.0)*.65:0);
    if(kind==='transit')return Math.max(interval(h,4.9+a*.55,6.8+b*.3)*.9,interval(h,17.0+a*.5,22.3+b*.6),a<.16?interval(h,22.0,29.0)*.6:0);
    if(kind==='commerce')return Math.max(interval(h,17.1+a*.8,21.7+b*1.8),a<.12?interval(h,5.25,6.6)*.75:0);
    if(kind==='heritage')return Math.max(interval(h,17.4+a*.65,20.3+b*1.3)*(a<.72?1:.25),a<.045?interval(h,18.0,29.9)*.45:0);
    const on=17.35+a*1.8,off=c<.035?29.0+d*.6:c<.10?24.0+b*1.3:20.8+b*2.7;
    // Some rooms stay dark even when the household is home; late sleepers
    // form a small persistent minority instead of every window sharing a clock.
    const room=d<.17?0:d<.29?.10:1,evening=interval(h,on,off)*room,morning=c<.25?interval(h,5.0+a*.9,6.35+b*.65)*(.62+d*.3):0;
    return Math.max(evening,morning);
  }
  function windowSchedule(h,w){const r=random(w.seed),a=r(),phase=(r()-.5)*.35,room=a<.13?0:a<.24?.12:1;return schedule(h+phase,w.kind,w.houseSeed==null?w.seed:w.houseSeed)*room;}
  function skyState(value){const h=hour(value),altitude=Math.sin((h-6)/24*Math.PI*2),day=smooth(-.10,.18,altitude),twilight=1-smooth(.02,.30,Math.abs(altitude)),night=1-day;
    const street= Math.max(1-smooth(5.95,6.05,h),smooth(18.20,18.30,h));
    return {hour:h,day,night,twilight,altitude,streetlightFactor:street,sunOffset:[-Math.cos((h-6)/24*Math.PI*2)*430,Math.max(18,altitude*490),165],label:h<5?'深夜':h<6.5?'拂晓':h<11?'上午':h<14?'正午':h<17.5?'午后':h<19?'黄昏':h<23?'夜晚':'深夜'};
  }
  function pointAt(points,distance){for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);if(distance<=len||i===points.length-1){const t=clamp(distance/(len||1),0,1);return {x:a[0]+dx*t,z:a[1]+dz*t,dx:dx/(len||1),dz:dz/(len||1)}}distance-=len}return null}
  function lengthOf(points){let n=0;for(let i=1;i<points.length;i++)n+=Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]);return n}
  function blocks(h,x,z,margin=.65){if(h.skipTerrainPad||/rock|pavilion|quay|bridge|gate|archway|parkedBus/i.test(h.type||''))return false;const c=Math.cos(h.rotation||0),s=Math.sin(h.rotation||0),dx=x-h.x,dz=z-h.z,u=c*dx-s*dz,v=s*dx+c*dz,b=h.asset&&h.asset.bounds;return b?u>b.minX-margin&&u<b.maxX+margin&&v>b.minZ-margin&&v<b.maxZ+margin:Math.abs(u)<(h.width||10)/2+margin&&Math.abs(v)<(h.depth||8)/2+margin}
  function lampLayout(roads,houses,groundAt,isWater){const list=[],occupied=new Map();function close(x,z,min){const bx=Math.floor(x/24),bz=Math.floor(z/24);for(let a=bx-1;a<=bx+1;a++)for(let b=bz-1;b<=bz+1;b++)for(const p of occupied.get(a+','+b)||[])if(Math.hypot(p.x-x,p.z-z)<Math.min(min,p.separation))return true;return false}
    const sorted=[...roads].filter(r=>r.points&&r.points.length>1&&!r.bridge&&!/path|track|footway/.test(r.kind||'')).concat(roads.filter(r=>r.points&&r.points.length>1&&/garden-path/.test(r.kind||'')&&(/school|huihe|bus/.test(r.poiId||r.id||''))));
    sorted.sort((a,b)=>(b.width||2)-(a.width||2));
    for(const r of sorted){const width=r.width||2,main=width>=5,height=main?7.4:width>=2.4?4.6:3.4,spacing=main?30:width>=2.4?23:19,len=lengthOf(r.points);if(len<7)continue;let distances=[];if(len<spacing)distances=[len*.5];else for(let d=spacing*.35;d<len-spacing*.15;d+=spacing)distances.push(d);
      for(let j=0;j<distances.length;j++){const p=pointAt(r.points,distances[j]),preferred=(j+hash(r.id||'')%2)%2?1:-1;for(const sign of[preferred,-preferred]){const offset=width/2+.65,x=p.x-p.dz*offset*sign,z=p.z+p.dx*offset*sign,y=groundAt(x,z);if(!Number.isFinite(y)||y<.2||(isWater&&isWater(x,z))||close(x,z,main?24:15)||houses.some(h=>blocks(h,x,z)))continue;
        const nx=p.dz*sign,nz=-p.dx*sign,headX=x+nx*.65,headZ=z+nz*.65;
        const lamp={id:'lamp-'+list.length,roadId:r.id,x,y,z,height,headX,headZ,nx,nz,main,separation:main?24:15,radius:main?7:5.2};list.push(lamp);const key=Math.floor(x/24)+','+Math.floor(z/24);if(!occupied.has(key))occupied.set(key,[]);occupied.get(key).push(lamp);break}
      }
    }return list;
  }
  const paneColors=new Set([0x6c817b,0x333c39,0x66807d,0x2c3a36,0x303e38,0x688784]);
  function windowLayout(houses){const list=[];
    for(const h of houses){
      if(/rock|parkedBus|quay|stoneArchway|Gate|pavilion/i.test(h.type||''))continue;
      const co=Math.cos(h.rotation||0),si=Math.sin(h.rotation||0),kind=kindOf(h),seen=new Set(),openings=h.asset&&h.asset.windowOpenings;
      const push=(panel,key,method,opening)=>{if(seen.has(key))return;seen.add(key);list.push({houseId:h.id,kind,seed:hash(h.id+'|'+key),houseSeed:hash(h.id+'|occupancy'),x:h.x+co*panel.x+si*panel.z,y:(h.baseY||0)+panel.y,z:h.z-si*panel.x+co*panel.z,w:panel.w,height:panel.h,d:panel.d,rotation:h.rotation||0,sourcePanel:{...panel},emitterMethod:method,...(opening?{opening:{...opening}}:{})})};
      if(Array.isArray(openings)&&openings.length){
        for(const o of openings){if(!Number.isFinite(o.x+o.y+o.z+o.w+o.h)||o.w<.35||o.h<.35||o.h>3.5||!['x','z'].includes(o.axis))continue;const sign=o.sign<0?-1:1,axis=o.axis,key=['opening',o.x,o.y,o.z,o.w,o.h,axis,sign].join('|');
          // Opening centres sit at the middle of the recessed pane. This thin
          // inner glow lies just outside that opaque panel, behind outer frames.
          const panel={x:o.x+(axis==='x'?sign*.122:0),y:o.y,z:o.z+(axis==='z'?sign*.122:0),w:axis==='x'?.032:Math.max(.2,o.w-.02),h:Math.max(.2,o.h-.02),d:axis==='z'?.032:Math.max(.2,o.w-.02)};
          push(panel,key,'window-opening',o);
        }
        continue;
      }
      // Legacy forms without opening metadata retain only their emitted thin
      // pane solids; no guessed rectangle is painted over an opaque wall.
      for(const p of h.solids||[]){if(!paneColors.has(p.color)||p.h<.65||p.h>3.5||Math.min(p.w,p.d)>.45||Math.max(p.w,p.d)<.65)continue;const key=[p.x,p.y,p.z,p.w,p.h,p.d].join(',');push({x:p.x,y:p.y,z:p.z,w:p.w+.012,h:p.h+.012,d:p.d+.024},key,'emitted-pane');}
    }return list;
  }
  function create(options){const T=options.THREE||global.THREE,{world,scene,renderer,sun,hemi}=options,houses=options.houses||[],roads=options.roads||[],groundAt=options.groundAt||(()=>0),isWater=options.isWater||(()=>false),group=new T.Group();group.name='Town day and night';group.userData.kind='day-night';world.add(group);
    const lamps=lampLayout(roads,houses,groundAt,isWater),windows=windowLayout(houses),m4=new T.Matrix4(),quat=new T.Quaternion(),pos=new T.Vector3(),scale=new T.Vector3(),up=new T.Vector3(0,1,0),box=new T.BoxGeometry(1,1,1),fixtures=[];
    for(const l of lamps){fixtures.push([l.x,l.y+.2,l.z,.5,.4,.5,0],[l.x,l.y+l.height/2,l.z,.2,l.height,.2,0],[l.x+l.nx*.35,l.y+l.height-.2,l.z+l.nz*.35,.95,.2,.2,Math.atan2(-l.nz,l.nx)],[l.headX,l.y+l.height-.35,l.headZ,.7,.2,.45,0]);}
    const fixtureMat=new T.MeshLambertMaterial({color:0x4c625b}),fixtureMesh=new T.InstancedMesh(box,fixtureMat,fixtures.length||1);fixtureMesh.count=fixtures.length;fixtureMesh.name='Streetlight poles and hoods';fixtureMesh.castShadow=true;fixtureMesh.receiveShadow=true;
    fixtures.forEach((p,i)=>{pos.set(p[0],p[1],p[2]);scale.set(p[3],p[4],p[5]);quat.setFromAxisAngle(up,p[6]);m4.compose(pos,quat,scale);fixtureMesh.setMatrixAt(i,m4)});group.add(fixtureMesh);
    const bulbMat=new T.MeshBasicMaterial({color:0xffd69a,toneMapped:false}),bulbs=new T.InstancedMesh(box,bulbMat,lamps.length||1);bulbs.count=lamps.length;bulbs.name='Warm downward lanterns';lamps.forEach((l,i)=>{pos.set(l.headX,l.y+l.height-.59,l.headZ);scale.set(.52,.32,.34);quat.identity();m4.compose(pos,quat,scale);bulbs.setMatrixAt(i,m4)});group.add(bulbs);
    // One camera-facing instanced pass gives the visible lamp a soft warm
    // optical halo. Depth testing keeps it behind roofs; no per-lamp sprites.
    const haloGeo=new T.PlaneGeometry(1,1),haloSizes=new Float32Array(Math.max(1,lamps.length));lamps.forEach((l,i)=>haloSizes[i]=l.main?2.2:1.6);haloGeo.setAttribute('haloSize',new T.InstancedBufferAttribute(haloSizes,1));
    const haloMat=new T.ShaderMaterial({transparent:true,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending,uniforms:{power:{value:0}},vertexShader:'attribute float haloSize;varying vec2 vUv;void main(){vUv=uv;vec4 centre=viewMatrix*modelMatrix*instanceMatrix*vec4(0.0,0.0,0.0,1.0);centre.xy+=position.xy*haloSize;gl_Position=projectionMatrix*centre;}',fragmentShader:'uniform float power;varying vec2 vUv;void main(){float r=length(vUv-.5)*2.0;if(r>1.0)discard;float core=exp(-r*r*85.0);float glow=pow(max(0.0,1.0-r),2.2);float alpha=(glow*.26+core*.88)*power;vec3 warm=mix(vec3(1.0,.48,.12),vec3(1.0,.91,.67),core);gl_FragColor=vec4(warm,alpha);}'});
    const halos=new T.InstancedMesh(haloGeo,haloMat,lamps.length||1);halos.count=lamps.length;halos.name='Instanced warm lamp halos';halos.renderOrder=4;lamps.forEach((l,i)=>{m4.makeTranslation(l.headX,l.y+l.height-.60,l.headZ);halos.setMatrixAt(i,m4)});group.add(halos);
    const levels=new Float32Array(Math.max(1,windows.length)),windowGeo=box.clone();windowGeo.setAttribute('lightLevel',new T.InstancedBufferAttribute(levels,1));
    const windowMat=new T.ShaderMaterial({transparent:true,depthWrite:false,toneMapped:false,uniforms:{darkness:{value:0}},vertexShader:'attribute float lightLevel;varying float vLevel;varying vec3 vLocal;void main(){vLevel=lightLevel;vLocal=position;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0);}',fragmentShader:'uniform float darkness;varying float vLevel;varying vec3 vLocal;void main(){float gain=vLevel*darkness;if(gain<.005)discard;float vertical=smoothstep(-.5,.5,vLocal.y);vec3 warm=mix(vec3(.94,.37,.075),vec3(1.0,.79,.40),vertical);float shade=.82+.18*step(0.0,vLocal.x);gl_FragColor=vec4(warm*shade,clamp(gain*.94,0.0,.96));}'});
    const windowMesh=new T.InstancedMesh(windowGeo,windowMat,windows.length||1);windowMesh.count=windows.length;windowMesh.name='Recessed occupied window panes';windows.forEach((w,i)=>{pos.set(w.x,w.y,w.z);scale.set(w.w,w.height,w.d);quat.setFromAxisAngle(up,w.rotation);m4.compose(pos,quat,scale);windowMesh.setMatrixAt(i,m4)});group.add(windowMesh);
    // A light pool follows the existing ground tops one metre at a time. This
    // avoids a floating flat decal cutting through terraced roads or the river.
    const tiles=[],step=1.2;for(const l of lamps){const startX=Math.floor((l.headX-l.radius)/step)*step,startZ=Math.floor((l.headZ-l.radius)/step)*step;for(let x=startX;x<l.headX+l.radius;x+=step)for(let z=startZ;z<l.headZ+l.radius;z+=step){const cx=x+step/2,cz=z+step/2,dy=groundAt(cx,cz);if(Math.hypot(cx-l.headX,cz-l.headZ)>l.radius+.8||!Number.isFinite(dy)||dy<0||isWater(cx,cz)||houses.some(h=>blocks(h,cx,cz,.08)))continue;tiles.push({x:cx,z:cz,y:dy+.026,ox:l.headX,oz:l.headZ,radius:l.radius})}}
    const poolGeo=new T.PlaneGeometry(step*1.006,step*1.006);poolGeo.rotateX(-Math.PI/2);const origins=new Float32Array(Math.max(1,tiles.length)*3);tiles.forEach((p,i)=>origins.set([p.ox,p.oz,p.radius],i*3));poolGeo.setAttribute('lightOrigin',new T.InstancedBufferAttribute(origins,3));
    const poolMat=new T.ShaderMaterial({transparent:true,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending,uniforms:{power:{value:0}},vertexShader:'attribute vec3 lightOrigin;varying vec3 vOrigin;varying vec2 vGround;void main(){vec4 p=instanceMatrix*vec4(position,1.0);vOrigin=lightOrigin;vGround=p.xz;gl_Position=projectionMatrix*modelViewMatrix*p;}',fragmentShader:'uniform float power;varying vec3 vOrigin;varying vec2 vGround;void main(){float d=length(vGround-vOrigin.xy)/vOrigin.z;float gain=pow(max(0.0,1.0-d*d),2.0);if(gain<.005)discard;gl_FragColor=vec4(vec3(1.0,.59,.22),gain*power*.32);}'});
    const poolMesh=new T.InstancedMesh(poolGeo,poolMat,tiles.length||1);poolMesh.count=tiles.length;poolMesh.name='Ground-following streetlight pools';poolMesh.renderOrder=2;tiles.forEach((p,i)=>{m4.makeTranslation(p.x,p.y,p.z);poolMesh.setMatrixAt(i,m4)});group.add(poolMesh);
    const moon=new T.DirectionalLight(0x9ab7dd,0);moon.position.set(-420,650,-120);scene.add(moon);
    const localLights=Array.from({length:4},()=>{const l=new T.SpotLight(0xffd29a,0,17,Math.PI*.37,.7,1.65);l.castShadow=false;scene.add(l,l.target);return l});
    const starsRng=random(70421),starPositions=[];for(let i=0;i<160;i++){const a=starsRng()*Math.PI*2,y=.16+starsRng()*.82,r=Math.sqrt(1-y*y);starPositions.push(Math.cos(a)*r*3700,y*3700,Math.sin(a)*r*3700)}const starsGeo=new T.BufferGeometry();starsGeo.setAttribute('position',new T.Float32BufferAttribute(starPositions,3));const starsMat=new T.PointsMaterial({color:0xb6cce6,size:1.3,sizeAttenuation:false,transparent:true,opacity:0,depthWrite:false,fog:false,toneMapped:false}),stars=new T.Points(starsGeo,starsMat);stars.name='Quiet night sky';scene.add(stars);
    const stats={version:'2026-10-25-day-night-2',hour:13,running:false,lamps:lamps.length,windowPanes:windows.length,litWindows:0,streetlightFactor:0,realLocalLights:4,poolTiles:tiles.length,fixtureDrawCalls:5,haloInstances:lamps.length,windowByKind:windows.reduce((a,w)=>(a[w.kind]=(a[w.kind]||0)+1,a),{}),windowByMethod:windows.reduce((a,w)=>(a[w.emitterMethod]=(a[w.emitterMethod]||0)+1,a),{}),schedulePolicy:'路灯18:15前后统一渐亮、06:00渐灭；住宅共用建筑作息，再由房间固定种子错峰，商业、公交、学校采用不同作息；时刻为设计示意。',windowPolicy:'优先使用模型真实窗洞元数据，发光薄片置于凹窗板外表面、木格与窗框之后；旧类型只识别实际发出的薄窗板，不猜测实墙位置。'};
    let current=13,running=false,elapsed=0,lastCamera='',lastLocalFactor=-1;
    const nightColor=new T.Color(0x14233d),dayColor=new T.Color(0xb1c9d0),twilightColor=new T.Color(0x706d86),sky=new T.Color();
    function setHour(value){current=hour(value);const s=skyState(current);stats.hour=current;stats.streetlightFactor=s.streetlightFactor;stats.night=s.night;stats.label=s.label;
      sky.copy(nightColor).lerp(dayColor,s.day);sky.lerp(twilightColor,s.twilight*.48);if(scene.background&&scene.background.isColor)scene.background.copy(sky);else scene.background=sky.clone();if(scene.fog)scene.fog.color.copy(sky);
      hemi.color.setHex(0xbdd4ec).lerp(new T.Color(0xe0e6d2),s.day);hemi.groundColor.setHex(0x26364b).lerp(new T.Color(0x77876c),s.day);hemi.intensity=.44+s.day*1.06;
      sun.color.setHex(0xffddb0).lerp(new T.Color(0xfff2dc),s.day*(1-s.twilight));sun.intensity=2.45*smooth(-.025,.18,s.altitude);moon.intensity=.38*s.night;renderer.toneMappingExposure=1.0+s.night*.16;
      bulbMat.color.setHex(s.streetlightFactor>.02?0xffd29a:0xa6b1a5);bulbs.visible=true;haloMat.uniforms.power.value=s.streetlightFactor;halos.visible=s.streetlightFactor>.005;poolMat.uniforms.power.value=s.streetlightFactor;poolMesh.visible=s.streetlightFactor>.005;windowMat.uniforms.darkness.value=smooth(.15,.85,s.night);starsMat.opacity=smooth(.7,1,s.night)*.65;stars.visible=starsMat.opacity>.01;
      let lit=0;const byKind={},litHouses=new Set();for(let i=0;i<windows.length;i++){const w=windows[i],v=windowSchedule(current,w);levels[i]=v;if(v*windowMat.uniforms.darkness.value>.14){lit++;litHouses.add(w.houseId);byKind[w.kind]=(byKind[w.kind]||0)+1}}windowGeo.attributes.lightLevel.needsUpdate=true;stats.litWindows=lit;stats.litBuildings=litHouses.size;stats.litWindowByKind=byKind;stats.sunOffset=s.sunOffset;
      if(options.onChange)options.onChange(s);return s;
    }
    function updateLocals(camera){if(!camera)return;const cp=camera.position||camera,px=cp.x==null?cp[0]:cp.x,pz=cp.z==null?cp[2]:cp.z,key=Math.floor(px/3)+','+Math.floor(pz/3);if(key===lastCamera&&Math.abs(lastLocalFactor-stats.streetlightFactor)<1e-5)return;lastCamera=key;lastLocalFactor=stats.streetlightFactor;
      const nearest=lamps.map(l=>({l,d:(l.x-px)**2+(l.z-pz)**2})).sort((a,b)=>a.d-b.d).slice(0,4);for(let i=0;i<localLights.length;i++){const light=localLights[i],a=nearest[i],factor=stats.streetlightFactor;if(a&&a.d<120**2){const l=a.l;light.position.set(l.headX,l.y+l.height-.5,l.headZ);light.target.position.set(l.headX,l.y,l.headZ);light.intensity=22*factor}else light.intensity=0}stats.activeLocalLights=localLights.filter(l=>l.intensity>.01).length;
    }
    function update(dt,camera){let changed=false;if(running){elapsed+=Math.max(0,Number(dt)||0);if(elapsed>=.15){setHour(current+elapsed*(options.hoursPerSecond||.06));elapsed=0;changed=true}}const old=stats.activeLocalLights;updateLocals(camera||options.camera);return changed||old!==stats.activeLocalLights}
    setHour(options.hour==null?13:options.hour);updateLocals(options.camera);
    return {setHour(h){lastCamera='';return setHour(h)},getHour:()=>current,setRunning(value){running=!!value;stats.running=running;return running},update,stats,lamps,windows,group,dispose(){world.remove(group);scene.remove(moon,stars);for(const l of localLights)scene.remove(l,l.target);for(const g of[box,haloGeo,windowGeo,poolGeo,starsGeo])g.dispose();for(const m of[fixtureMat,bulbMat,haloMat,windowMat,poolMat,starsMat])m.dispose()}};
  }
  global.DSDayNight={version:'2026-10-24-day-night-1',create,schedule,windowSchedule,skyState,kindOf,windowLayout,lampLayout,hash,interval};
})(typeof window==='undefined'?globalThis:window);
