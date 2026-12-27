/* Xishan: independent environment laboratory and source-geographic island. */
(() => {
  'use strict';
  const T=window.THREE,$=id=>document.getElementById(id),clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const lerp=(a,b,t)=>a+(b-a)*t,q=v=>Math.round(v*5)/5;
  const env=XSEnvironment.create({animationPaused:window.matchMedia('(prefers-reduced-motion: reduce)').matches});
  const state={ready:false,version:'xishan-9-island',mode:'lab',view:'shore',errors:[],stats:{},stages:{environment:'implemented',terrain:'source-derived',hydrography:'source-derived',landcover:'local-refinements',sites:'source-positioned-sites',details:'village-and-scenic-scenes'}};
  window.Xishan=state;
  const rng=seed=>()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t^=t+Math.imul(t^t>>>7,61|t);return((t^t>>>14)>>>0)/4294967296};
  const hash=(x,z)=>{let v=Math.imul(Math.floor(x),374761393)^Math.imul(Math.floor(z),668265263);v=Math.imul(v^v>>>13,1274126177);return((v^v>>>16)>>>0)/4294967296};
  const smoothNoise=(x,z)=>{const ix=Math.floor(x),iz=Math.floor(z),sx=x-ix,sz=z-iz,u=sx*sx*(3-2*sx),v=sz*sz*(3-2*sz);return lerp(lerp(hash(ix,iz),hash(ix+1,iz),u),lerp(hash(ix,iz+1),hash(ix+1,iz+1),u),v)};
  let renderer,scene,camera,world,sun,moon,hemi,water,waterMaterial,sky,reflectionTarget,reflectionCamera;
  let labGroup,islandGroup,terrainChunks=new Map(),islandRoads,islandLabels,coverShown=false;
  const roadChunks=new Map(),terrainFrame={x:0,z:0,distance:Infinity,detailBounds:null},detailSites=[];
  const majorSites=new Map(),majorPlaceViews=new Map();
  let majorCoverSite=null;
  let roadIndex,hydroIndex,inlandWater,inlandWaterMaterial,village,dongcun,tangli,coastline,activeSite,panelToggled=false,islandLoading,modeRequest=0;
  let currentSnapshot=env.snapshot(),frame=0,last=0,lastDraw=0,lastReflection=-100,lastUI=-100,lastShadowKey='',dirty=true,drag=null,tween=null;
  let windows=[],lamps=[],viewSpecs={},lastChunkKey='',renderedFrames=0,reflectionFrames=0;
  const materials=[],geometries=new Map(),heldKeys=new Set(),m4=new T.Matrix4(),up=new T.Vector3(0,1,0);
  const control={target:new T.Vector3(20,8,25),yaw:2.50,pitch:.24,distance:300};
  const uniforms={uClock:{value:0},uSoftness:{value:.36},uSun:{value:new T.Vector3()},uDay:{value:1},uNight:{value:0},uTwilight:{value:0},uFogColor:{value:new T.Color()},uFogDensity:{value:.00025},uWind:{value:new T.Vector2()}};
  const groundLayers=['Source','Mingyuewan','Dongcun','Tangli','Major'];
  const groundUniforms={uGroundReady:{value:0},uCoverShown:{value:0}};
  for(const layer of groundLayers){
    groundUniforms['uGround'+layer]={value:null};
    groundUniforms['uCover'+layer]={value:null};
    groundUniforms['uGround'+layer+'Bounds']={value:new T.Vector4()};
  }
  function siteAt(x,z,margin=0){
    const inside=({data:{bounds:[x0,z0,x1,z1]}},edge)=>x>=x0-edge&&x<x1+edge&&z>=z0-edge&&z<z1+edge;
    return detailSites.find(site=>inside(site,0))||(margin?detailSites.find(site=>inside(site,margin)):undefined);
  }
  const timeString=h=>{const n=Math.floor((h%24)*60+1e-5);return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')};
  const timeLabel=h=>h<5?'深夜':h<6.5?'拂晓':h<11?'上午':h<14?'正午':h<17.5?'午后':h<19.2?'黄昏':'夜晚';
  function decode(text,Type){const binary=atob(text),bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);return new Type(bytes.buffer)}
  const assetRecord=key=>XSAssets.assets[key]||window.XSMingyuewanAssets?.assets[key];
  function assetGeometry(key){
    if(geometries.has(key))return geometries.get(key);
    const asset=assetRecord(key);
    if(!asset)throw new Error('缺少构件：'+key);
    const positions=asset.positionQuantum?Float32Array.from(decode(asset.position,Int16Array),value=>value*asset.positionQuantum):decode(asset.position,Float32Array);
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.BufferAttribute(positions,3));geometry.setAttribute('normal',new T.BufferAttribute(decode(asset.normal,Int8Array),3));
    geometry.setAttribute('color',new T.BufferAttribute(decode(asset.color,Uint8Array),3,true));geometry.setIndex(new T.BufferAttribute(decode(asset.index,asset.indexBytes===2?Uint16Array:Uint32Array),1));
    geometry.computeBoundingSphere();geometries.set(key,geometry);return geometry;
  }
  const shaderFunctions=`
    float xsHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float xsNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(xsHash(i),xsHash(i+vec2(1.,0.)),f.x),mix(xsHash(i+vec2(0.,1.)),xsHash(i+vec2(1.,1.)),f.x),f.y);}
    float xsFog(vec3 p,vec3 eye){float dist=length(p-eye);float start=max(eye.y,0.)*.008;float end=max(p.y,0.)*.008;float delta=end-start;float low=abs(delta)>.001?(exp(-start)-exp(-end))/delta:exp(-start);return clamp(1.-exp(-dist*uFogDensity*(.07+.93*clamp(low,0.,1.5))),0.,.99);}
  `;
  function material(options={},ground=false){
    const m=new T.MeshLambertMaterial({vertexColors:true,...options,fog:false});
    m.onBeforeCompile=s=>{Object.assign(s.uniforms,uniforms);
      s.vertexShader='varying vec3 vXSWorld;\n'+s.vertexShader;
      s.vertexShader=s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
        vec4 xsWorld=vec4(transformed,1.0);
        #ifdef USE_INSTANCING
        xsWorld=instanceMatrix*xsWorld;
        #endif
        vXSWorld=(modelMatrix*xsWorld).xyz;
      `);
      s.fragmentShader='varying vec3 vXSWorld;uniform float uFogDensity;uniform vec3 uFogColor;\n'+shaderFunctions+s.fragmentShader;
      if(ground){
        Object.assign(s.uniforms,groundUniforms,{uWorldMode:waterMaterial.uniforms.uWorldMode});
        const declarations=groundLayers.map(layer=>
          `uniform sampler2D uGround${layer},uCover${layer}; uniform vec4 uGround${layer}Bounds;`).join('\n');
        const localSamples=groundLayers.slice(1).map(layer=>`if(!matched){
          vec4 bounds=uGround${layer}Bounds;
          vec2 local=point-bounds.xy;
          if(all(greaterThanEqual(local,vec2(0.)))&&all(lessThan(local,bounds.zw))){
            vec2 localUV=local/bounds.zw;
            vec2 border=min(local,bounds.zw-local);
            base=mix(base,texture2D(uGround${layer},localUV).rgb,smoothstep(0.,80.,min(border.x,border.y)));
            if(uCoverShown>.5)cover=texture2D(uCover${layer},localUV).rgb;
            matched=true;
          }
        }`).join('\n');
        s.fragmentShader=declarations+'\nuniform float uGroundReady,uCoverShown,uWorldMode;\n'+s.fragmentShader;
        s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
          if(uGroundReady>.5&&uWorldMode>.5&&min(vColor.r,min(vColor.g,vColor.b))>.99){
            vec2 point=vXSWorld.xz,uv=(point-uGroundSourceBounds.xy)/uGroundSourceBounds.zw;
            vec3 base=texture2D(uGroundSource,uv).rgb;
            vec3 cover=uCoverShown>.5?texture2D(uCoverSource,uv).rgb:base;
            bool matched=false;
            ${localSamples}
            float variation=1.+(xsNoise(point*.055)-.5)*.045+(xsNoise(point*.003)-.5)*.055;
            diffuseColor.rgb=uCoverShown>.5?cover:base*variation;
          }
        `);
      }
      s.fragmentShader=s.fragmentShader.replace('#include <fog_fragment>','');
      s.fragmentShader=s.fragmentShader.replace('#include <tonemapping_fragment>','gl_FragColor.rgb=mix(gl_FragColor.rgb,uFogColor,xsFog(vXSWorld,cameraPosition));\n#include <tonemapping_fragment>');
    };
    m.customProgramCacheKey=()=> ground?'xishan-continuous-ground-v3':'xishan-height-fog-voxel-roads-v2';materials.push(m);return m;
  }
  class Batch{
    constructor(){this.p=[];this.n=[];this.c=[];this.i=[];this.cache=new Map()}
    quad(a,b,c,d,n,color){const k=this.p.length/3;let co=this.cache.get(color);if(!co){const v=new T.Color(color);co=[v.r,v.g,v.b];this.cache.set(color,co)}for(const v of[a,b,c,d]){this.p.push(...v);this.n.push(...n);this.c.push(...co)}this.i.push(k,k+1,k+2,k,k+2,k+3)}
    box(x,y,z,w,h,d,color){const a=x-w/2,b=x+w/2,c=y-h/2,e=y+h/2,f=z-d/2,g=z+d/2;this.quad([a,e,g],[b,e,g],[b,e,f],[a,e,f],[0,1,0],color);this.quad([b,c,f],[b,e,f],[b,e,g],[b,c,g],[1,0,0],color);this.quad([a,c,g],[a,e,g],[a,e,f],[a,c,f],[-1,0,0],color);this.quad([b,c,g],[b,e,g],[a,e,g],[a,c,g],[0,0,1],color);this.quad([a,c,f],[a,e,f],[b,e,f],[b,c,f],[0,0,-1],color)}
    geometry(){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(this.p,3));g.setAttribute('normal',new T.Float32BufferAttribute(this.n,3));g.setAttribute('color',new T.Float32BufferAttribute(this.c,3));g.setIndex(this.i);g.computeBoundingSphere();return g}
    mesh(group,mat){const mesh=new T.Mesh(this.geometry(),mat);mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);return mesh}
  }
  const landMaterial=()=>terrainMaterial||(terrainMaterial=material({},true));let terrainMaterial;
  const craftMaterial=()=>craftMat||(craftMat=material());let craftMat;
  const instances=new Map();
  function instance(key,x,y,z,rotation=0,parent=labGroup){const family=XSAssets.assets[key].spec.family;if(parent===labGroup&&['vegetation','ground'].includes(family))y=labSurfaceHeight(x,z)+(family==='ground'?.02:0);const mapKey=(parent===labGroup?'lab:':'island:')+key;if(!instances.has(mapKey))instances.set(mapKey,{key,parent,items:[]});instances.get(mapKey).items.push({x,y,z,rotation});}
  function flushInstances(parent){for(const [id,batch] of instances){if(batch.parent!==parent)continue;const mesh=new T.InstancedMesh(assetGeometry(batch.key),craftMaterial(),batch.items.length);mesh.name='asset:'+id;mesh.castShadow=true;mesh.receiveShadow=true;batch.items.forEach((o,i)=>{m4.makeRotationY(o.rotation);m4.setPosition(o.x,o.y,o.z);mesh.setMatrixAt(i,m4)});mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();parent.add(mesh);}}
  function addWindows(assetKey,position,rotation,group,identity){const meta=assetRecord(assetKey).meta;for(const [index,o] of (meta.windowOpenings||[]).entries()){
    const cs=Math.cos(rotation),sn=Math.sin(rotation),offset=.125;
    const x=o.x+(o.axis==='x'?o.sign*offset:0),z=o.z+(o.axis==='z'?o.sign*offset:0);
    windows.push({x:position[0]+cs*x+sn*z,y:position[1]+o.y,z:position[2]-sn*x+cs*z,w:o.axis==='x'?.025:Math.max(.2,o.w-.03),h:Math.max(.2,o.h-.03),d:o.axis==='z'?.025:Math.max(.2,o.w-.03),rotation,group,seed:210+index*29+identity*101,houseSeed:identity*51+7,kind:assetKey==='workshop'?'commerce':'residential'});
  }}
  const shoreZ=x=>8+Math.sin(x*.022)*5+Math.sin(x*.007)*8;
  const channelX=z=>-55+Math.sin(z*.025)*7;
  const channelWidth=z=>3.8*(1-XSEnvironment.smooth(68,94,z));
  const labLand=(x,z)=>z>shoreZ(x)&&!(z<94&&Math.abs(x-channelX(z))<channelWidth(z));
  function labHeight(x,z){if(!labLand(x,z))return -.8;const d=z-shoreZ(x);let h=2+Math.max(0,d)*.025;
    h+=(Math.exp(-((x+65)**2/24000+(z-255)**2/19000))*42+Math.exp(-((x-170)**2/17000+(z-340)**2/18000))*28)*XSEnvironment.smooth(105,180,z);
    if(z<98){const bank=Math.abs(x-channelX(z)),width=channelWidth(z);if(bank<width+5)h=lerp(.8,h,XSEnvironment.smooth(width,width+5,bank));}
    if(x>-144&&x<172){const dd=Math.abs(z-48);h=lerp(h,3.2,1-XSEnvironment.smooth(2.5,7.5,dd));}
    for(const hse of labHouses){const r=Math.hypot((x-hse.x)/(hse.w*.6+2),(z-hse.z)/(hse.d*.6+2));if(r<1.5)h=lerp(h,hse.y,1-XSEnvironment.smooth(.9,1.5,r));}
    return q(h);
  }
  const labHouses=[{key:'house',x:42,z:66,w:12,d:9,y:3.6,r:Math.PI},{key:'sideCourt',x:11,z:87,w:15,d:12,y:4.2,r:Math.PI},{key:'rowHouse',x:85,z:66,w:14,d:8,y:3.6,r:Math.PI},{key:'workshop',x:8,z:36,w:13,d:8,y:3,r:0},{key:'villageHouse',x:113,z:91,w:12,d:10,y:4.2,r:Math.PI},{key:'pavilion',x:151,z:27,w:8,d:8,y:2.8,r:0}];
  function labSurfaceHeight(x,z){return labHeight(Math.floor(x/2)*2+1,Math.floor(z/2)*2+1);}
  function buildHeightfield(group,bounds,step,heightAt,landAt,colorAt){const b=new Batch();let count=0;
    for(let z=bounds.minZ;z<bounds.maxZ;z+=step)for(let x=bounds.minX;x<bounds.maxX;x+=step){const xx=x+step/2,zz=z+step/2;if(!landAt(xx,zz))continue;const h=heightAt(xx,zz),x1=x+step,z1=z+step,color=colorAt(xx,zz,h);count++;
      b.quad([x,h,z1],[x1,h,z1],[x1,h,z],[x,h,z],[0,1,0],color);
      for(const [dx,dz,n,verts] of [[-step,0,[-1,0,0],[[x,z],[x,z1]]],[step,0,[1,0,0],[[x1,z1],[x1,z]]],[0,-step,[0,0,-1],[[x1,z],[x,z]]],[0,step,[0,0,1],[[x,z1],[x1,z1]]]]){
        let nh=landAt(xx+dx,zz+dz)?heightAt(xx+dx,zz+dz):-.8;
        if(group===islandGroup&&nh>0&&(x===bounds.minX&&dx<0||x+step>=bounds.maxX&&dx>0||z===bounds.minZ&&dz<0||z+step>=bounds.maxZ&&dz>0))nh=Math.max(-.8,Math.min(h,nh)-Math.max(2,step*1.05));
        if(nh>=h-.001)continue;const [[ax,az],[bx,bz]]=verts;b.quad([bx,nh,bz],[bx,h,bz],[ax,h,az],[ax,nh,az],n,color);
      }
    }
    const mesh=b.mesh(group,landMaterial());mesh.userData.cells=count;return mesh;
  }
  function labColor(x,z,h){const noise=smoothNoise(x*.019,z*.019),c=new T.Color().setHex(h>34?0x8b9a68:h>15?0x9ca66e:0xb0b67e);c.multiplyScalar(.95+noise*.10);return c.getHex()}
  function buildLab(){labGroup=new T.Group();labGroup.name='Environment calibration samples';world.add(labGroup);
    buildHeightfield(labGroup,{minX:-240,maxX:280,minZ:-20,maxZ:430},2,labHeight,labLand,labColor);
    const far=new T.Group();labGroup.add(far);
    buildHeightfield(far,{minX:-3400,maxX:3400,minZ:2100,maxZ:4900},40,(x,z)=>q(12+155*Math.exp(-((x+400)**2/1200000+(z-3200)**2/650000))+120*Math.exp(-((x-1050)**2/930000+(z-3800)**2/800000))+(smoothNoise(x*.002,z*.002)-.5)*55),()=>true,(x,z)=>new T.Color(0x8a9a7c).multiplyScalar(.95+smoothNoise(x*.002,z*.002)*.08).getHex());
    for(const [i,h] of labHouses.entries()){instance(h.key,h.x,h.y,h.z,h.r);addWindows(h.key,[h.x,h.y,h.z],h.r,labGroup,i+1);}
    const detail=new Batch();
    // The road and bridge share an explicit height, with graded approaches.
    const bridgeX=channelX(48),bridgeTop=3.6;
    for(let x=-144;x<172;x+=2){if(Math.abs(x+1-bridgeX)<7.5)continue;const d=Math.abs(x+1-bridgeX),yy=lerp(3.4,bridgeTop,1-XSEnvironment.smooth(8,21,d));for(let z=46;z<50;z+=1)detail.box(x+1,yy-.1,z+.5,2,.2,1,hash(x,z)>.4?0xa9aa98:0x9b9e8d);}
    for(let x=bridgeX-8;x<bridgeX+8;x+=.8){detail.box(x+.4,bridgeTop-.2,48,.8,.4,4.4,0xb0b1a1);for(const sign of[-1,1]){detail.box(x+.4,bridgeTop+.7,48+sign*2,.8,.2,.2,0xa4a99b);if(Math.round(x*1.25)%2===0)detail.box(x+.4,bridgeTop+.4,48+sign*2,.2,.8,.2,0x909b8e);}}
    for(const sign of[-1,1])detail.box(bridgeX+sign*7,1.7,48,1.2,3.8,4.4,0x8c9588);
    // Quay, low stone facing and a short landing stair.
    for(let x=29;x<140;x+=1.6){const z=shoreZ(x)+3.2,h=labHeight(x,z);detail.box(x+.8,h+.1,z,1.6,.2,2.4,hash(x,3)>.5?0xb5b7a2:0xa9ad98);detail.box(x+.8,h*.5,z-1.25,1.6,h,.4,0x979e8a);}
    const stairZ=shoreZ(98);for(let i=0;i<11;i++)detail.box(98,2.3-i*.2,stairZ+2-i*.65,4.8,.4,.8,0xa6ac96);
    // Jetty piles and boards are physical samples for water reflections.
    for(let z=-24;z<5;z+=1.2){detail.box(128,1.1,z+.6,3.4,.25,1.2,hash(z,7)>.5?0x8c8067:0x998d70);if(Math.round(z/1.2)%4===0)for(const sign of[-1,1])detail.box(128+sign*1.3,.1,z,.4,2.6,.4,0x625f4f);}
    for(let i=0;i<7;i++){const x=35+i*15,z=shoreZ(x)+4.8,y=labHeight(x,z);detail.box(x,y+2.1,z,.2,4.2,.2,0x586454);detail.box(x,y+4.15,z,.8,.3,.6,0x506050);lamps.push({x,y:y+3.98,z,w:.55,h:.2,d:.4,rotation:0,group:labGroup});}
    detail.mesh(labGroup,craftMaterial());
    const r=rng(113);
    for(let i=0;i<155;i++){const x=-190+r()*420,z=22+r()*342;if(!labLand(x,z)||Math.abs(z-48)<6||labHouses.some(h=>Math.hypot(x-h.x,z-h.z)<Math.max(h.w,h.d)*.72+3))continue;
      const nearWater=z-shoreZ(x)<23||Math.abs(x-channelX(z))<12;const key=nearWater?'willow':z>160?(r()<.3?'pine':'evergreen'):['camphor','deciduous','loquat','waxberry'][Math.floor(r()*4)];instance(key,x,labHeight(x,z),z,r()*Math.PI*2);}
    for(let i=0;i<280;i++){const x=-155+r()*360,z=128+r()*238;const key=['evergreen','camphor','pine','deciduous'][Math.floor(r()*4)];instance(key,x,labHeight(x,z),z,r()*Math.PI*2);}
    for(let row=0;row<4;row++)for(let col=0;col<5;col++){const x=82+col*10,z=119+row*11;instance(row%2?'waxberry':'loquat',x,labHeight(x,z),z,.2);}
    for(let i=0;i<1100;i++){const x=-165+r()*350,z=4+r()*220;if(!labLand(x,z)||Math.abs(z-48)<4||labHouses.some(h=>Math.abs(x-h.x)<h.w*.65+1&&Math.abs(z-h.z)<h.d*.65+1))continue;const wet=z-shoreZ(x)<8||Math.abs(x-channelX(z))<8,key=wet?'sedge':z>140?(r()<.5?'fern':'litter'):r()<.1?'shrub':'grass';instance(key,x,labHeight(x,z)+.02,z,r()*Math.PI*2);}
    flushInstances(labGroup);state.lab={houses:labHouses.length,trees:[...instances.values()].filter(b=>b.parent===labGroup&&XSAssets.assets[b.key].spec.family==='vegetation').reduce((n,b)=>n+b.items.length,0),bridge:{x:bridgeX,z:48,top:bridgeTop},identity:'typological environment samples; positions are designed, not surveyed Xishan places'};
  }
  function buildWindowLights(){
    const g=new T.BoxGeometry(1,1,1),levels=new Float32Array(Math.max(1,windows.length));g.setAttribute('xsLight',new T.InstancedBufferAttribute(levels,1));
    const m=new T.ShaderMaterial({transparent:true,depthWrite:false,toneMapped:false,uniforms:{night:uniforms.uNight},vertexShader:'attribute float xsLight;varying float vLight;void main(){vLight=xsLight;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}',fragmentShader:'uniform float night;varying float vLight;void main(){float a=vLight*night;if(a<.015)discard;gl_FragColor=vec4(vec3(1.,.66,.27),a*.86);}'});
    const mesh=new T.InstancedMesh(g,m,windows.length||1);mesh.count=windows.length;mesh.name='Recessed warm windows';windows.forEach((w,i)=>{m4.makeRotationY(w.rotation);m4.scale(new T.Vector3(w.w,w.h,w.d));m4.setPosition(w.x,w.y,w.z);mesh.setMatrixAt(i,m4)});world.add(mesh);state.windowLighting={mesh,levels};
    const bulbs=new T.InstancedMesh(new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial({color:0xffd49a,toneMapped:false}),lamps.length||1);bulbs.count=lamps.length;lamps.forEach((l,i)=>{m4.makeScale(l.w,l.h,l.d);m4.setPosition(l.x,l.y,l.z);bulbs.setMatrixAt(i,m4)});bulbs.name='Pier lanterns';world.add(bulbs);state.bulbs=bulbs;
    state.localLights=[];for(let i=0;i<3;i++){const l=new T.PointLight(0xffc47b,0,12,1.8);world.add(l);state.localLights.push(l)}
  }
  function updateWindowLights(s){const w=state.windowLighting;let count=0;
    windows.forEach((v,i)=>{const active=(state.mode==='lab')===(v.group===labGroup)&&v.group.visible,n=active?DSDayNight.windowSchedule(s.hour,v):0;w.levels[i]=n;if(n*s.night>.2)count++;});w.mesh.geometry.attributes.xsLight.needsUpdate=true;state.stats.litWindows=count;
    const lampPower=XSEnvironment.smooth(.1,.7,s.night);state.bulbs.visible=state.mode==='lab'&&lampPower>.01;state.bulbs.material.color.setRGB(1,.64,.24).multiplyScalar(.5+lampPower*.8);
    state.localLights.forEach((l,i)=>{const p=lamps[2+i*2];if(p)l.position.set(p.x,p.y-.2,p.z);l.intensity=state.mode==='lab'?lampPower*11:0;});
  }
  function buildSky(){
    const m=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,fog:false,uniforms,
      vertexShader:'varying vec3 vSky;void main(){vSky=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w*.999999;}',
      fragmentShader:`varying vec3 vSky;uniform vec3 uSun;uniform float uDay,uNight,uTwilight,uSoftness,uClock;
      ${shaderFunctions.replace(/float xsFog[\s\S]*/, '')}
      void main(){vec3 d=normalize(vSky);float y=max(d.y,0.);vec3 horizon=mix(vec3(.022,.037,.065),vec3(.34,.53,.58),uDay);vec3 zenith=mix(vec3(.006,.014,.035),vec3(.065,.25,.43),uDay);float glow=pow(max(dot(d,uSun),0.),5.);vec3 c=mix(horizon,zenith,pow(y,.45));c=mix(c,vec3(.78,.44,.23),uTwilight*glow*.54);c=mix(c,mix(vec3(.065,.08,.10),vec3(.48,.55,.54),uDay),uSoftness*.28*(1.-y*.7));float disc=smoothstep(.99982,.99994,dot(d,uSun))*smoothstep(-.025,.015,uSun.y);c+=vec3(5.,3.9,2.7)*disc;float moon=smoothstep(.99978,.99991,dot(d,-uSun))*uNight;c+=vec3(.5,.57,.57)*moon;vec2 starsUV=vec2(atan(d.z,d.x)*180.,asin(clamp(d.y,-1.,1.))*180.);float star=step(.998,xsHash(floor(starsUV)))*pow(1.-length(fract(starsUV)-.5),9.);c+=vec3(.6,.69,.74)*star*uNight*(1.-uSoftness*.8)*smoothstep(.06,.25,d.y);gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`});
    sky=new T.Mesh(new T.SphereGeometry(45000,28,16),m);sky.frustumCulled=false;sky.renderOrder=-20;scene.add(sky);
  }
  function createWater(){
    const textureMatrix=new T.Matrix4();
    const emptyLand=new T.DataTexture(new Uint8Array([0]),1,1,T.RedFormat);emptyLand.needsUpdate=true;
    waterMaterial=new T.ShaderMaterial({uniforms:{...uniforms,uTextureMatrix:{value:textureMatrix},uReflection:{value:null},uWindStrength:{value:.38},uEye:{value:new T.Vector3()},uWorldMode:{value:0},uLandMask:{value:emptyLand},uLandOrigin:{value:new T.Vector2()},uLandExtent:{value:new T.Vector2(1,1)},uTerrainFocus:{value:new T.Vector2()},uTerrainDistance:{value:175},uInland:{value:0},uHydroAtlas:{value:emptyLand},uHydroMap:{value:emptyLand},uHydroAtlasSize:{value:new T.Vector2(1,1)},uHydroMapSize:{value:new T.Vector2(1,1)},uHydroMapOrigin:{value:new T.Vector2()},uHydroColumns:{value:1},uDetailedBounds:{value:new T.Vector4()},uDetailedEnabled:{value:0}},transparent:false,depthWrite:true,
      vertexShader:'uniform mat4 uTextureMatrix;varying vec3 vWorld;varying vec4 vReflection;void main(){vec4 p=modelMatrix*vec4(position,1.);vWorld=p.xyz;vReflection=uTextureMatrix*p;gl_Position=projectionMatrix*viewMatrix*p;}',
      fragmentShader:`varying vec3 vWorld;varying vec4 vReflection;uniform sampler2D uReflection,uLandMask,uHydroAtlas,uHydroMap;uniform vec3 uSun,uEye,uFogColor;uniform float uClock,uDay,uNight,uSoftness,uFogDensity,uWindStrength,uWorldMode,uTerrainDistance,uInland,uHydroColumns,uDetailedEnabled;uniform vec4 uDetailedBounds;uniform vec2 uWind,uLandOrigin,uLandExtent,uTerrainFocus,uHydroAtlasSize,uHydroMapSize,uHydroMapOrigin;
        ${shaderFunctions}
        float xsSurfaceFlags(vec2 p,float cell){
          vec2 tile=floor(p/256.),index=tile-uHydroMapOrigin;if(any(lessThan(index,vec2(0.)))||any(greaterThanEqual(index,uHydroMapSize)))return 0.;
          vec2 code=texture2D(uHydroMap,(index+.5)/uHydroMapSize).rg;float slot=floor(code.r*255.+.5)+floor(code.g*255.+.5)*256.;if(slot<.5)return 0.;
          float cols=256./cell;vec2 origin=vec2(mod(slot,uHydroColumns)*192.,floor(slot/uHydroColumns)*128.);
          vec2 levelOffset=cols>127.?vec2(0.):cols>63.?vec2(128.,0.):vec2(192.-cols*2.,64.);
          vec2 pixel=origin+levelOffset+floor((p-tile*256.)/cell)+.5;return texture2D(uHydroAtlas,pixel/uHydroAtlasSize).r*255.;
        }
        bool xsTerrainCovers(vec2 p){
          if(uWorldMode<.5){
            vec2 c=floor(p/2.)*2.+1.;
            float shore=8.+sin(c.x*.022)*5.+sin(c.x*.007)*8.;
            float channel=-55.+sin(c.y*.025)*7.;float width=3.8*(1.-smoothstep(68.,94.,c.y));
            bool sampleBounds=c.x>=-240.&&c.x<280.&&c.y>=-20.&&c.y<430.;
            bool sampleLand=c.y>shore&&!(c.y<94.&&abs(c.x-channel)<width);
            bool farLand=p.x>=-3400.&&p.x<3400.&&p.y>=2100.&&p.y<4900.;
            return sampleBounds&&sampleLand||farLand;
          }
          vec2 chunk=floor(p/256.)*256.;float distanceToFocus=length(chunk+128.-uTerrainFocus);
          float cell=uTerrainDistance<1800.&&distanceToFocus<512.?4.:uTerrainDistance<5500.&&distanceToFocus<1500.?16.:64.;
          bool detailed=uDetailedEnabled>.5&&all(lessThan(chunk,uDetailedBounds.zw))&&all(greaterThan(chunk+256.,uDetailedBounds.xy));
          if(detailed&&uTerrainDistance<680.&&distanceToFocus<225.)cell=2.;
          if(xsSurfaceFlags(p,2.)>127.)return true;
          for(int i=0;i<5;i++){
            float flags=xsSurfaceFlags(p,cell),coast=mod(floor(flags/16.),4.);
            if(cell<=2.||flags<64.&&coast<2.5)break;
            cell*=.5;
          }
          float coast=mod(floor(xsSurfaceFlags(p,cell)/16.),4.);
          if(coast>.5)return coast>1.5;
          vec2 centre=chunk+floor((p-chunk)/cell)*cell+cell*.5;
          vec2 uv=(centre-uLandOrigin)/uLandExtent;
          if(any(lessThan(centre-uLandOrigin,vec2(16.)))||any(greaterThanEqual(centre-uLandOrigin,uLandExtent-16.)))return false;
          return texture2D(uLandMask,uv).r>.001;
        }
        void main(){vec2 p=vWorld.xz;if(uInland<.5&&xsTerrainCovers(p))discard;vec2 w=normalize(uWind+vec2(.00001));vec2 side=vec2(-w.y,w.x);float t=uClock;float phase1=dot(p,w)*.82-t*(1.+uWindStrength*1.5);float phase2=dot(p,w*.62+side*.78)*1.47+t*.82;float phase3=dot(p,w*.93-side*.36)*.23-t*.57;float fade=1.-smoothstep(1.,5.,length(fwidth(p)));vec2 slope=(w*cos(phase1)*.060+(w*.62+side*.78)*cos(phase2)*.032+(.93*w-.36*side)*cos(phase3)*.034)*(.28+uWindStrength*1.2)*(.3+fade*.7);float grain=xsNoise(p*1.6+w*t*.3)-.5;slope+=vec2(grain,-grain)*.018*fade;vec3 n=normalize(vec3(-slope.x,1.,-slope.y)),v=normalize(uEye-vWorld);float facing=max(dot(n,v),0.);float fresnel=.07+.79*pow(1.-facing,4.);vec2 uv=vReflection.xy/vReflection.w;uv+=n.xz*.035*clamp(1.-facing,.1,1.);float inside=smoothstep(0.,.045,uv.x)*smoothstep(0.,.045,1.-uv.x)*smoothstep(0.,.045,uv.y)*smoothstep(0.,.045,1.-uv.y);vec3 reflected=texture2D(uReflection,clamp(uv,.002,.998)).rgb;vec3 fallback=mix(vec3(.018,.036,.055),vec3(.39,.57,.58),uDay);reflected=mix(fallback,reflected,inside*(1.-uInland));vec3 body=mix(vec3(.013,.040,.047),vec3(.23,.40,.36),uDay);body=mix(body,mix(vec3(.009,.025,.034),vec3(.065,.25,.28),uDay),uInland*.8);body+=grain*.012*uDay;vec3 c=mix(body,reflected,fresnel);vec3 h=normalize(v+uSun);float spec=pow(max(dot(n,h),0.),140.)*smoothstep(-.02,.08,uSun.y)*(1.-uSoftness*.70);c+=vec3(1.,.84,.55)*spec*(.3+uWindStrength*.35);float moonSpec=pow(max(dot(n,normalize(v-uSun)),0.),180.)*uNight;c+=vec3(.19,.25,.28)*moonSpec*.24;c=mix(c,uFogColor,xsFog(vWorld,uEye));gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`});
    water=new T.Mesh(new T.PlaneGeometry(70000,70000),waterMaterial);water.rotation.x=-Math.PI/2;water.position.y=.025;water.name='Unified animated lake with planar reflections';world.add(water);
    reflectionCamera=new T.PerspectiveCamera();resizeReflection();
  }
  function resizeReflection(){const size=env.snapshot().quality==='fine'?1024:512;if(reflectionTarget&&reflectionTarget.width===size)return;if(reflectionTarget)reflectionTarget.dispose();reflectionTarget=new T.WebGLRenderTarget(size,size,{minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:true});waterMaterial.uniforms.uReflection.value=reflectionTarget.texture;lastReflection=-100;}
  function renderReflection(){
    const level=water.position.y,position=camera.position.clone(),direction=camera.getWorldDirection(new T.Vector3());
    reflectionCamera.position.set(position.x,2*level-position.y,position.z);reflectionCamera.up.set(0,-1,0);const target=position.clone().add(direction);target.y=2*level-target.y;reflectionCamera.lookAt(target);reflectionCamera.near=camera.near;reflectionCamera.far=camera.far;reflectionCamera.projectionMatrix.copy(camera.projectionMatrix);reflectionCamera.updateMatrixWorld();
    const matrix=waterMaterial.uniforms.uTextureMatrix.value;matrix.set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1);matrix.multiply(reflectionCamera.projectionMatrix).multiply(reflectionCamera.matrixWorldInverse);
    // World-space clipping preserves the regular depth distribution of the
    // mirror camera, including across the wide island heightfield.
    const oldTarget=renderer.getRenderTarget(),oldXR=renderer.xr.enabled,shadow=renderer.shadowMap.autoUpdate,oldPlanes=renderer.clippingPlanes,oldTerrainSide=landMaterial().side;landMaterial().side=T.DoubleSide;water.visible=false;renderer.xr.enabled=false;renderer.shadowMap.autoUpdate=false;renderer.clippingPlanes=[new T.Plane(new T.Vector3(0,1,0),-level)];
    try{renderer.setRenderTarget(reflectionTarget);renderer.clear();renderer.render(scene,reflectionCamera);}finally{renderer.setRenderTarget(oldTarget);renderer.xr.enabled=oldXR;renderer.shadowMap.autoUpdate=shadow;renderer.clippingPlanes=oldPlanes;landMaterial().side=oldTerrainSide;water.visible=true;}
    reflectionFrames++;state.stats.reflectionFrames=reflectionFrames;
  }
  function captureReflection(){renderFrame(performance.now(),true);const w=reflectionTarget.width,h=reflectionTarget.height,pixels=new Uint8Array(w*h*4);renderer.readRenderTargetPixels(reflectionTarget,0,0,w,h,pixels);const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const context=canvas.getContext('2d'),output=context.createImageData(w,h);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const a=(y*w+x)*4,b=((h-1-y)*w+x)*4;for(let c=0;c<3;c++)output.data[a+c]=Math.round(Math.pow(pixels[b+c]/255,1/2.2)*255);output.data[a+3]=255;}context.putImageData(output,0,0);return canvas.toDataURL('image/png');}
  function inspectRendering(points=[]){
    renderFrame(performance.now(),true);const gl=renderer.getContext(),old=renderer.getRenderTarget();renderer.setRenderTarget(null);const mainDepthBits=gl.getParameter(gl.DEPTH_BITS);renderer.setRenderTarget(reflectionTarget);const reflectionDepthBits=gl.getParameter(gl.DEPTH_BITS);renderer.setRenderTarget(old);
    const read=([x,y])=>{const a=new Uint8Array(4),ratio=renderer.domElement.width/window.innerWidth;gl.readPixels(Math.floor(x*ratio),renderer.domElement.height-1-Math.floor(y*ratio),1,1,gl.RGBA,gl.UNSIGNED_BYTE,a);return [...a]};
    const withWater=points.map(read),oldVisible=water.visible;water.visible=false;if(inlandWater)inlandWater.visible=false;renderer.render(scene,camera);if(inlandWater)inlandWater.visible=true;const withoutWater=points.map(read);water.visible=oldVisible;
    const ray=new T.Raycaster(),samples=points.map(([x,y],i)=>{ray.setFromCamera(new T.Vector2(x/window.innerWidth*2-1,1-y/window.innerHeight*2),camera);const hits=ray.intersectObjects([state.mode==='lab'?labGroup:islandGroup,water],true).slice(0,4).map(h=>({object:h.object.name,distance:h.distance,position:h.point.toArray(),normal:h.face?.normal.toArray(),ndc:h.point.clone().project(camera).toArray()}));return {screen:[x,y],hits,withWater:withWater[i],withoutWater:withoutWater[i],maxChannelDelta:Math.max(...withWater[i].map((v,j)=>Math.abs(v-withoutWater[i][j])))}});
    dirty=true;
    return {near:camera.near,far:camera.far,position:camera.position.toArray(),target:control.target.toArray(),mainDepthBits,reflectionDepthBits,samples};
  }
  function captureLayers(options={}){
    updateCamera();applyEnvironment(env.snapshot());const saved={water:water.visible,fog:uniforms.uFogDensity.value,shadows:renderer.shadowMap.enabled,side:landMaterial().side};
    try{if(options.water===false){water.visible=false;if(inlandWater)inlandWater.visible=false;}if(options.fog===false)uniforms.uFogDensity.value=0;if(options.shadows===false)renderer.shadowMap.enabled=false;if(options.doubleSide)landMaterial().side=T.DoubleSide;renderer.render(scene,camera);return renderer.domElement.toDataURL('image/png');}
    finally{water.visible=saved.water;if(inlandWater)inlandWater.visible=true;uniforms.uFogDensity.value=saved.fog;renderer.shadowMap.enabled=saved.shadows;landMaterial().side=saved.side;dirty=true;}
  }
  function geoSample(x,z){const g=window.XSGeography?.terrain;if(!g)return {h:0,land:0,cover:0};const fx=(x-g.minX)/g.step-.5,fz=(z-g.minZ)/g.step-.5,ix=Math.floor(fx),iz=Math.floor(fz);if(ix<0||iz<0||ix>=g.cols-1||iz>=g.rows-1)return {h:0,land:0,cover:0};
    const tx=fx-ix,tz=fz-iz,k=iz*g.cols+ix,h=lerp(lerp(g.heights[k],g.heights[k+1],tx),lerp(g.heights[k+g.cols],g.heights[k+g.cols+1],tx),tz)*g.heightQuantum;const nx=clamp(Math.round(fx),0,g.cols-1),nz=clamp(Math.round(fz),0,g.rows-1),id=nz*g.cols+nx;return {h,land:g.land[id],cover:g.cover?g.cover[id]:0};
  }
  const coverPalette={0:0x93967b,1:0x5b784e,2:0xa5ac69,3:0x8da55c,4:0xb3a58c,5:0x9faaa2,6:0x5e9598,7:0xbd7e62};
  function geoHeight(x,z){return q(Math.max(.6,geoSample(x,z).h))}
  function geoLand(x,z){return geoSample(x,z).land>0}
  function groundTextures(grid,layer){
    const colors=palette=>Object.values(palette).map(value=>{const color=new T.Color(value);return [color.r,color.g,color.b].map(channel=>Math.round(channel*255));});
    const make=(palette,soften)=>{
      const texture=new T.DataTexture(XSIslandTerrain.palettePixels(grid,colors(palette),soften),grid.cols,grid.rows,T.RGBAFormat);
      texture.minFilter=texture.magFilter=soften?T.LinearFilter:T.NearestFilter;
      texture.generateMipmaps=false;texture.unpackAlignment=1;texture.needsUpdate=true;return texture;
    };
    for(const [uniform,palette,soften] of [['uGround',XSIslandTerrain.naturalPalette,true],['uCover',coverPalette,false]]){
      groundUniforms[uniform+layer].value?.dispose();
      groundUniforms[uniform+layer].value=make(palette,soften);
    }
    groundUniforms['uGround'+layer+'Bounds'].value.set(grid.minX,grid.minZ,grid.cols*grid.step,grid.rows*grid.step);
  }
  function selectMajorCover(site){
    const selected=site?.major?site:null;
    if(selected===majorCoverSite)return;
    majorCoverSite=selected;
    if(selected)groundTextures(selected.cover,'Major');
    else groundUniforms.uGroundMajorBounds.value.set(0,0,0,0);
  }
  function prepareGround(){
    groundTextures(XSGeography.terrain,'Source');
    for(const [index,site] of [village,dongcun,tangli].entries())groundTextures(site.cover,groundLayers[index+1]);
    groundUniforms.uGroundReady.value=1;
  }
  function decodeGeography(){const g=window.XSGeography?.terrain;if(!g)return false;if(typeof g.heights==='string')g.heights=decode(g.heights,Int16Array);if(typeof g.land==='string')g.land=decode(g.land,Uint8Array);if(typeof g.cover==='string')g.cover=decode(g.cover,Uint8Array);return true;}
  function readSceneData(url){
    return new Promise((resolve,reject)=>{
      const script=document.createElement('script');script.src=url;script.onload=resolve;
      script.onerror=()=>reject(new Error('无法读取本地场景数据 '+url));document.head.appendChild(script);
    });
  }
  function prepareIsland(){
    const files=['data/geography.js','data/hydrography.js','data/mingyuewan.js','data/dongcun.js','data/tangli.js','data/mingyuewan-assets.js',
      ...XSMajorSites.entries().map(item=>item.file)];
    if(!islandLoading)islandLoading=Promise.all(files.map(readSceneData)).then(()=>{
      buildIsland();
      const coverage=XSGeography.coverage;
      $('coverageNote').textContent=coverage?.imageryAvailable?'分区为影像与地理约束支持的候选结果，按来源核图细化。':'地形已可浏览，地表分区以实际数据清单为准。';
    });
    return islandLoading;
  }
  function buildIsland(){islandGroup=new T.Group();islandGroup.name='Source-derived Xishan island';islandGroup.visible=false;world.add(islandGroup);
    if(!decodeGeography())throw new Error('请保留完整的西山岛地形数据。');
    const sourceGrid=XSGeography.terrain,landTexture=new T.DataTexture(new Uint8Array(sourceGrid.land),sourceGrid.cols,sourceGrid.rows,T.RedFormat);landTexture.minFilter=landTexture.magFilter=T.NearestFilter;landTexture.generateMipmaps=false;landTexture.unpackAlignment=1;landTexture.needsUpdate=true;waterMaterial.uniforms.uLandMask.value.dispose();waterMaterial.uniforms.uLandMask.value=landTexture;waterMaterial.uniforms.uLandOrigin.value.set(sourceGrid.minX,sourceGrid.minZ);waterMaterial.uniforms.uLandExtent.value.set(sourceGrid.cols*sourceGrid.step,sourceGrid.rows*sourceGrid.step);
    village={id:'mingyuewan',name:'明月湾',caption:'明月湾古村 · 房院、石板街与湖岸',views:'villageViews',...XSMingyuewan.create(XSMingyuewanData)};
    dongcun={id:'dongcun',name:'东村',caption:'东村古村 · 老街、巷门与院落',views:'dongcunViews',...XSMingyuewan.create(XSDongcunData),
      emitLandmark:XSDongcunLandmarks.emitHall,buildDetails:XSDongcunLandmarks.build};
    tangli={id:'tangli',name:'堂里',caption:'堂里古村 · 河西巷、雕花楼与山池',views:'tangliViews',...XSMingyuewan.create(XSTangliData),
      emitLandmark:XSTangliLandmarks.emitMuseum,buildDetails:XSTangliLandmarks.build};
    village.anchorId=XSGeography.anchors.find(place=>place.name.includes('明月湾'))?.id;
    dongcun.anchorId=dongcun.data.anchorId;
    tangli.anchorId=tangli.data.anchorId;
    detailSites.push(village,dongcun,tangli);
    for(const entry of XSMajorSites.entries()){
      const data=XSMajorSites.get(entry.id);
      if(!data)throw new Error('缺少场所数据 '+entry.name);
      const site={...XSMingyuewan.create(data),id:data.id,name:data.name,caption:data.caption,
        views:'majorViews',major:true,buildDetails:XSMajorSites.build,emitLandmark:XSMajorSites.emitHall,anchorId:data.anchorId};
      majorSites.set(site.id,site);
      majorPlaceViews.set(data.anchorId,{site,view:'village'});
      for(const id of data.aliases)majorPlaceViews.set(id,{site,view:'village'});
      for(const pin of data.pins)majorPlaceViews.set(pin.id,{site,view:pin.view});
      detailSites.push(site);
    }
    coastline=XSIslandTerrain.makeCoast(XSGeography.coastline,sourceGrid);prepareGround();
    buildHydrography();
    islandRoads=new T.Group();islandRoads.name='Source roads and sites';islandGroup.add(islandRoads);
    const guides=(XSGeography.sites||[]).filter(site=>site.id!==tangli.data.museum.id&&!majorPlaceViews.has(site.id))
      .flatMap(site=>(site.rings||[]).map((ring,i)=>({id:'site-guide:'+site.id+':'+i,points:ring,width:2.4,guide:true,kind:'site-guide'})));
    const lanes=detailSites.flatMap(site=>site.data.lanes),pier=village.data.pier;
    const detailedRoads=new Set(detailSites.filter(site=>site!==village).flatMap(site=>site.data.lanes.map(lane=>lane.sourceId)).filter(Boolean));
    const islandRoutes=XSGeography.roads.filter(road=>!detailedRoads.has(road.id));
    const waterfront=pier?[pier]:[];
    if(pier?.approach)waterfront.push({...pier,id:'mingyuewan-pier-approach',points:pier.approach});
    roadIndex=XSVoxelRoads.create([...islandRoutes,...guides,...lanes,...waterfront,...detailSites.flatMap(site=>site.data.accessPaths)],{bounds:XSGeography.bounds,chunkSize:256,maxStep:4,sourceHeight:geoHeight});
    const placementAt=(x,z)=>hydroIndex.surfaceAt(x,z,4),waterAt=(x,z)=>hydroIndex.waterAt(x,z)||(!placementAt(x,z).land?{feature:'lake',level:water.position.y}:null);
    const kit={THREE:T,Batch,parent:islandGroup,material:craftMaterial(),assetGeometry,surfaceAt:geoSurfaceSample,terrainStepAt,placementAt,waterAt,inlandWaterMaterial};
    for(const site of detailSites){
      site.scene=XSMingyuewanScene.build(site.data,{...kit,emitLandmark:site.emitLandmark,buildDetails:site.buildDetails,localOnly:site.major});
      state.stats[site.id]=site.scene.stats;
    }
    islandLabels=document.createElement('div');islandLabels.className='island-labels ui';document.body.appendChild(islandLabels);islandLabels.hidden=true;
    const gate=dongcun.data.landmarks.gate;
    const museum=tangli.data.museum;
    const labelFor=(id,name,[x,z])=>({id,name,x,z,source:'OSM '+id});
    const localAnchors=[labelFor(gate.id,gate.name,gate.point),
      labelFor(tangli.anchorId,tangli.data.name,tangli.data.anchorPoint),labelFor(museum.id,museum.name,museum.point)];
    const choose=$('placeFocus');
    function addPlace(place,group=choose){
      const displayName=place.id===dongcun.anchorId?dongcun.data.name:place.id===dongcun.data.landmarks.hall.id?dongcun.data.landmarks.hall.name:place.name;
      const option=document.createElement('option');option.value=place.id;option.textContent=displayName;group.appendChild(option);
      const b=document.createElement('button');b.textContent=displayName;b.className='island-place';b.title=place.source+' · '+(place.identity||'源位置');
      b.addEventListener('click',()=>focusPlace(place.id));
      b.dataset.x=place.x;b.dataset.z=place.z;islandLabels.appendChild(b);
    }
    for(const place of [...XSGeography.anchors,...localAnchors.filter(local=>!XSGeography.anchors.some(place=>place.id===local.id))]){
      if(!majorPlaceViews.has(place.id))addPlace(place);
    }
    const groups=new Map();
    for(const {data} of majorSites.values()){
      if(!groups.has(data.category)){
        const group=document.createElement('optgroup');group.label=data.category;choose.appendChild(group);groups.set(data.category,group);
      }
      const [x,z]=data.cameras.village.point;
      addPlace({id:data.anchorId,name:data.name,x,z,source:'场所近景',identity:data.precision},groups.get(data.category));
      for(const pin of data.pins){
        const [px,pz]=pin.point;
        addPlace({id:pin.id,name:pin.name,x:px,z:pz,source:'场所机位',identity:data.precision},groups.get(data.category));
      }
    }
    state.geography={source:XSGeography.sources,coverage:XSGeography.coverage,originUTM:XSGeography.originUTM,cartography:'identity; east +X / south +Z / up +Y',terrainSourceResolutionMetres:30};
  }
  function focusPlace(id){
    if(id===village.anchorId)return focusVillage();
    if(id===dongcun.anchorId)return focusDongcun();
    if(id===dongcun.data.landmarks.hall.id)return focusDongcun('hall');
    if(id===dongcun.data.landmarks.gate.id)return focusDongcun('gate');
    if(id===tangli.anchorId)return focusTangli();
    if(id===tangli.data.museum.id)return focusTangli('gate');
    const major=majorPlaceViews.get(id);if(major)return focusMajor(major.site.id,major.view);
    const place=XSGeography.anchors.find(place=>place.id===id);if(!place)return;
    setSiteActive(null);$('placeFocus').value=id;
    state.view='place:'+id;moveCamera({target:[place.x,geoHeight(place.x,place.z)+12,place.z],distance:950,pitch:.43,yaw:control.yaw},true);dirty=true;
  }
  function buildHydrography(){
    if(!window.XSHydroData||!window.XSHydrography)throw new Error('请保留完整的水系数据与模块。');
    const refinements=new Map(),regions=new Map();
    for(const site of detailSites)for(const [key,item] of site.refinements){
      if(!regions.has(key)){
        regions.set(key,[site]);refinements.set(key,{...item,mask:item.mask.slice()});
      }else{
        regions.get(key).push(site);
        const combined=refinements.get(key).mask;
        item.mask.forEach((value,index)=>{if(value)combined[index]=value;});
      }
    }
    const refinement={
      refinements,
      restoredBanks:new Map(detailSites.flatMap(site=>[...site.restoredBanks])),
      waterChannels:detailSites.flatMap(site=>site.data.waterChannels?[site.data.waterChannels]:[]),
      adjustSource:(x,z,source)=>{
        const key=Math.floor(x/256)*256+','+Math.floor(z/256)*256;
        return regions.get(key)?.reduce((value,site)=>site.adjustSource(x,z,value),source)??source;
      },
      waterLevel:village.waterLevel,
    };
    hydroIndex=XSHydrography.create(XSHydroData,geoSample,refinement,coastline);const atlas=hydroIndex.makeAtlas();
    const mask=new T.DataTexture(atlas.atlas,atlas.width,atlas.height,T.RedFormat),map=new T.DataTexture(atlas.map,atlas.mapWidth,atlas.mapHeight,T.RGBAFormat);
    for(const texture of [mask,map]){texture.minFilter=texture.magFilter=T.NearestFilter;texture.generateMipmaps=false;texture.unpackAlignment=1;texture.needsUpdate=true;}
    const u=waterMaterial.uniforms;u.uHydroAtlas.value=mask;u.uHydroMap.value=map;u.uHydroAtlasSize.value.set(atlas.width,atlas.height);u.uHydroMapSize.value.set(atlas.mapWidth,atlas.mapHeight);u.uHydroMapOrigin.value.set(atlas.minX,atlas.minZ);u.uHydroColumns.value=atlas.columns;
    const surface=new Batch(),drops=new Batch(),stats=hydroIndex.buildWater(surface.quad.bind(surface),drops.quad.bind(drops));
    inlandWaterMaterial=new T.ShaderMaterial({uniforms:{...u,uInland:{value:1}},vertexShader:waterMaterial.vertexShader,fragmentShader:waterMaterial.fragmentShader,depthWrite:true});
    inlandWater=new T.Group();inlandWater.name='OSM inland water surfaces';islandGroup.add(inlandWater);const mesh=surface.mesh(inlandWater,inlandWaterMaterial);mesh.name='inland-water:voxel-surfaces';mesh.castShadow=mesh.receiveShadow=false;const risers=drops.mesh(inlandWater,craftMaterial());risers.name='inland-water:stream-drops';risers.castShadow=false;
    state.stats.hydrography={...XSHydroData.stats,...stats,shoreStepMetres:XSHydroData.step,waterLevelsAreDesignValues:true};
    const chooser=$('waterFocus'),localViews=[{key:'mingyuewan:water',label:'明月湾水岸'},
      ...village.data.waterPlants.filter(p=>p.kind!=='reeds').map(p=>({key:'mingyuewan:'+p.id,label:p.kind==='lotus'?'明月湾村外 · 荷塘':'明月湾村外 · 睡莲塘'})),
      {key:'tangli:garden',label:'堂里 · 雕花楼山池'},{key:'tangli:stream',label:'堂里 · 村北水道'}];
    for(const anchor of [...hydroIndex.anchors,...localViews]){const option=document.createElement('option');option.value=anchor.key;option.textContent=anchor.label;chooser.appendChild(option);}
    $('hydroNote').textContent=XSHydroData.stats.areaFeatures+' 处水面 · '+XSHydroData.stats.linearFeatures+' 段水道';
  }
  async function focusWater(key){
    if(!key)return;
    if(key.startsWith('mingyuewan:'))return focusVillage(key.slice(11));
    if(key.startsWith('tangli:'))return focusTangli(key.slice(7));
    if(state.mode!=='island')await setMode('island');
    if(state.mode!=='island')return;
    const anchor=hydroIndex.anchors.find(a=>a.key===key);if(!anchor)return;setSiteActive(null);const [x,z]=anchor.point,w=hydroIndex.waterAt(x,z),span=Math.max(anchor.bounds[2]-anchor.bounds[0],anchor.bounds[3]-anchor.bounds[1]);moveCamera({target:[x,(w?.level??geoHeight(x,z))+3,z],yaw:2.3,pitch:.62,distance:clamp(span*1.6,180,850)},true);dirty=true;
  }
  function buildIslandHeightfield(x,z,step){
    const batch=new Batch();let count=0;
    hydroIndex.visitDryCells(x,z,step,cell=>{
      const {x:cx,z:cz,size,h}=cell,x1=cx+size,z1=cz+size,color=0xffffff;count++;
      batch.quad([cx,h,z1],[x1,h,z1],[x1,h,cz],[cx,h,cz],[0,1,0],color);
      for(const [axis,edge,start,end,outside,normal,reverse] of [[0,cx,cz,z1,cx-.01,[-1,0,0],false],[0,x1,cz,z1,x1+.01,[1,0,0],true],[1,cz,cx,x1,cz-.01,[0,0,-1],true],[1,z1,cx,x1,z1+.01,[0,0,1],false]]){
        let p=start;
        while(p<end-.001){const neighbor=axis===0?geoSurfaceSample(outside,p+.01):geoSurfaceSample(p+.01,outside),next=Math.min(end,Math.max(p+.01,(axis===0?neighbor.z:neighbor.x)+neighbor.size)),nh=neighbor.land?neighbor.h:neighbor.water?neighbor.level-.8:-.8;
          if(h>nh+.001){let a=axis===0?[edge,p]:[p,edge],b=axis===0?[edge,next]:[next,edge];if(reverse)[a,b]=[b,a];
            const wall=(lower,upper,shade,aa=a,bb=b)=>batch.quad([bb[0],lower,bb[1]],[bb[0],upper,bb[1]],[aa[0],upper,aa[1]],[aa[0],lower,aa[1]],normal,shade);
            if(!neighbor.land&&cell.bank===2){
              const tones=[0xa7a191,0x9b9788,0x8f8c7e,0x969383];
              for(let bottom=nh,course=0;bottom<h-.001;course++){
                const top=Math.min(h,bottom+.4),split=.42+(course%2)*.2,center=[a[0]+(b[0]-a[0])*split,a[1]+(b[1]-a[1])*split];
                const shade=Math.floor(hash(p+course*7,edge)*4);
                wall(bottom,top,tones[shade],a,center);wall(bottom,top,tones[(shade+1)%4],center,b);bottom=top;
              }
            }else wall(nh,h,!neighbor.land&&cell.bank===1?0x777d59:color);
          }p=next;
        }
      }
    });
    const mesh=batch.mesh(islandGroup,landMaterial());mesh.userData.cells=count;return mesh;
  }
  function terrainStepAt(x,z){return XSIslandTerrain.stepForChunk(Math.floor(x/256)*256,Math.floor(z/256)*256,terrainFrame,terrainFrame.detailBounds);}
  function geoSurfaceSample(x,z){return hydroIndex.surfaceAt(x,z,terrainStepAt(x,z));}
  function roadStatistics(){const values=[...roadChunks.values()].map(m=>m.userData.voxelRoads);return {chunks:values.length,cells:values.reduce((n,v)=>n+v.cellCount,0),topFaces:values.reduce((n,v)=>n+v.topFaces,0),sideFaces:values.reduce((n,v)=>n+v.sideFaces,0),bottomFaces:values.reduce((n,v)=>n+v.bottomFaces,0),steps:[...new Set(values.map(v=>v.step))],sourceSegments:roadIndex?.stats.sourceSegments||0,style:'horizontal treads and vertical sides on the world voxel grid'};}
  function inspectRoadGeometry(){const result={meshes:roadChunks.size,faces:0,slopedFaces:0,offGridVertices:0,cloudMeshes:0};scene.traverse(o=>{if(/cloud/i.test(o.name))result.cloudMeshes++;});for(const mesh of roadChunks.values()){const p=mesh.geometry.attributes.position,n=mesh.geometry.attributes.normal;for(let i=0;i<p.count;i+=4){result.faces++;const normal=[n.getX(i),n.getY(i),n.getZ(i)],axis=normal.findIndex(v=>Math.abs(v)===1);if(axis<0||normal.filter(v=>v!==0).length!==1){result.slopedFaces++;continue;}const first=p.array[i*3+axis];for(let j=i;j<i+4;j++){if(Math.abs(p.array[j*3+axis]-first)>.002)result.slopedFaces++;for(let k=0;k<3;k++)if(Math.abs(p.array[j*3+k]*5-Math.round(p.array[j*3+k]*5))>.01)result.offGridVertices++;}}}return result;}
  function updateTerrainChunks(force=false){
    if(state.mode!=='island'||!window.XSGeography?.terrain)return;
    const site=siteAt(control.target.x,control.target.z,420);
    const chunk=256,key=[site?.id,Math.round(control.target.x/128),Math.round(control.target.z/128),Math.round(control.distance/400),control.distance<650,control.distance<680,control.distance<1800,control.distance<5500].join(',');
    if(!force&&key===lastChunkKey)return;lastChunkKey=key;terrainFrame.x=control.target.x;terrainFrame.z=control.target.z;terrainFrame.distance=control.distance;terrainFrame.detailBounds=site?.data.bounds||null;
    selectMajorCover(site);
    const u=waterMaterial.uniforms;
    u.uTerrainFocus.value.set(terrainFrame.x,terrainFrame.z);u.uTerrainDistance.value=terrainFrame.distance;u.uDetailedEnabled.value=site?1:0;
    if(site)u.uDetailedBounds.value.set(...site.data.bounds);
    const terrainKeys=new Set(),roadKeys=new Set(),b=XSGeography.bounds;
    for(let z=Math.floor(b.minZ/chunk)*chunk;z<b.maxZ;z+=chunk)for(let x=Math.floor(b.minX/chunk)*chunk;x<b.maxX;x+=chunk){
      const step=terrainStepAt(x,z),edges=[terrainStepAt(x-1,z),terrainStepAt(x+chunk,z),terrainStepAt(x,z-1),terrainStepAt(x,z+chunk)];
      const k=[x,z,step,...edges].join(',');terrainKeys.add(k);
      if(!terrainChunks.has(k)){
        let any=hydroIndex.hasChunk(x,z);for(let zz=z+step/2;zz<z+chunk&&!any;zz+=step)for(let xx=x+step/2;xx<x+chunk;xx+=step)if(geoLand(xx,zz)){any=true;break;}
        if(any){const mesh=buildIslandHeightfield(x,z,step);mesh.name='terrain:'+k;mesh.castShadow=step<64;terrainChunks.set(k,mesh);}
      }
      if(!roadIndex?.hasChunk(x,z))continue;
      const roadStep=step<=4?(terrainFrame.distance<650?.4:.8):step===16?2:4,rk=[x,z,step,roadStep,...edges].join(',');roadKeys.add(rk);
      if(!roadChunks.has(rk)){
        const batch=new Batch(),nearby=detailSites.filter(({data:{core}})=>x<core[2]+16&&x+chunk>core[0]-16&&z<core[3]+16&&z+chunk>core[1]-16);
        const meta=roadIndex.buildChunk(x,z,roadStep,{sampleAt:geoSurfaceSample,quad:batch.quad.bind(batch),blockedAt:nearby.length?(px,pz)=>nearby.some(region=>region.buildingAt(px,pz)):undefined});
        if(meta.cellCount){const mesh=batch.mesh(islandRoads,craftMaterial());mesh.name='voxel-road:'+rk;mesh.castShadow=false;mesh.userData.voxelRoads=meta;roadChunks.set(rk,mesh);}
      }
    }
    for(const [k,mesh] of terrainChunks)if(!terrainKeys.has(k)){islandGroup.remove(mesh);mesh.geometry.dispose();terrainChunks.delete(k);}
    for(const [k,mesh] of roadChunks)if(!roadKeys.has(k)){islandRoads.remove(mesh);mesh.geometry.dispose();roadChunks.delete(k);}
    state.stats.terrainChunks=terrainChunks.size;state.stats.terrainCells=[...terrainChunks.values()].reduce((n,m)=>n+m.userData.cells,0);state.stats.voxelRoads=roadStatistics();
  }
  function updatePlaceLabels(){
    if(!islandLabels||state.mode!=='island')return;
    const placed=[],reach=Math.max(800,control.distance*3);
    for(const b of islandLabels.children){
      const x=Number(b.dataset.x),z=Number(b.dataset.z);
      if(Math.hypot(x-control.target.x,z-control.target.z)>reach){b.hidden=true;continue;}
      const p=new T.Vector3(x,geoHeight(x,z)+36,z).project(camera);
      const sx=(p.x*.5+.5)*window.innerWidth,sy=(-p.y*.5+.5)*window.innerHeight;
      const visible=p.z>-1&&p.z<1&&Math.abs(p.x)<.9&&Math.abs(p.y)<.82&&!placed.some(a=>Math.abs(a.x-sx)<110&&Math.abs(a.y-sy)<34);
      b.hidden=!visible;
      if(visible){b.style.left=sx+'px';b.style.top=sy+'px';placed.push({x:sx,y:sy});}
    }
  }
  function labViews(){return {shore:{target:[35,7,52],yaw:2.28,pitch:.15,distance:175},house:{target:[42,7.5,63],yaw:2.45,pitch:.17,distance:62},bridge:{target:[channelX(48),3.7,48],yaw:-2.3,pitch:.23,distance:69},overview:{target:[8,20,124],yaw:2.65,pitch:.64,distance:620}}}
  function islandViews(){const g=window.XSGeography,b=g?.mainBounds||{minX:-7000,maxX:7000,minZ:-5000,maxZ:5000},center=[(b.minX+b.maxX)/2,65,(b.minZ+b.maxZ)/2],span=Math.max(b.maxX-b.minX,b.maxZ-b.minZ),peak=g?.peak||{x:0,z:0,h:300},south=g?.anchors?.find(p=>/明月湾/.test(p.name)),bridge=g?.bridgeAnchor;
    return {shore:{target:center,yaw:-.45,pitch:.74,distance:span*1.20},house:{target:south?[south.x,geoHeight(south.x,south.z)+12,south.z]:[center[0],20,b.maxZ-450],yaw:2.4,pitch:.35,distance:1500},bridge:{target:bridge?[bridge.x,12,bridge.z]:[b.maxX-1000,20,b.minZ+1500],yaw:-1.1,pitch:.5,distance:3900},overview:{target:[peak.x,peak.h*.5,peak.z],yaw:2.5,pitch:.48,distance:2700}};
  }
  function moveCamera(spec,immediate=false){if(immediate||window.matchMedia('(prefers-reduced-motion: reduce)').matches){control.target.set(...spec.target);control.yaw=spec.yaw;control.pitch=spec.pitch;control.distance=spec.distance;tween=null;updateCamera();dirty=true;return}let yaw=spec.yaw;while(yaw-control.yaw>Math.PI)yaw-=Math.PI*2;while(yaw-control.yaw< -Math.PI)yaw+=Math.PI*2;tween={t:0,from:{target:control.target.clone(),yaw:control.yaw,pitch:control.pitch,distance:control.distance},to:{...spec,yaw}};dirty=true;}
  function setPanelCollapsed(collapsed){
    document.querySelector('.environment-panel').classList.toggle('collapsed',collapsed);
    $('panelBody').hidden=collapsed;
    $('collapsePanel').textContent=collapsed?'展开 ＋':'收起 −';
    $('collapsePanel').setAttribute('aria-expanded',String(!collapsed));
  }
  function setSiteActive(site,view){
    activeSite=site||null;
    if(!panelToggled&&matchMedia('(max-width: 720px)').matches)setPanelCollapsed(!!site);
    $('villageViews').hidden=site!==village||!village;
    $('dongcunViews').hidden=site!==dongcun||!dongcun;
    $('tangliViews').hidden=site!==tangli||!tangli;
    const majorViews=$('majorViews');
    majorViews.hidden=!site?.major;
    if(site?.major&&majorViews.dataset.site!==site.id){
      majorViews.dataset.site=site.id;
      majorViews.setAttribute('aria-label',site.name+'机位');
      majorViews.style.setProperty('--view-count',Object.keys(site.data.cameras).length);
      majorViews.replaceChildren(...Object.entries(site.data.cameras).map(([key,camera])=>{
        const button=document.createElement('button');button.type='button';button.dataset.majorView=key;
        button.textContent=camera.label;return button;
      }));
    }
    for(const button of document.querySelectorAll('[data-mode],[data-village-view],[data-dongcun-view],[data-tangli-view],[data-major-view]')){
      const selected=button.dataset.mode?button.dataset.mode===state.mode:
        !!site&&button.parentElement.id===site.views&&(button.dataset.villageView||button.dataset.dongcunView||button.dataset.tangliView||button.dataset.majorView)===view;
      button.classList.toggle('selected',selected);button.setAttribute('aria-pressed',String(selected));
    }
    $('placeFocus').value=site?.anchorId||'';
    $('modeSubtitle').textContent=site?'西山主岛 · '+site.name:state.mode==='lab'?'天光 · 湖水 · 晨昏':'真实岛形 · 山势 · 道路 · 地表';
    $('sceneCaption').textContent=site?.caption||(state.mode==='lab'?'环境样件 · 用一段岸线校准一座岛的光':'西山主岛 · 源地理位置 · 北向与真实尺度');
    $('siteBasis').hidden=!site?.major;
    $('siteBasis').textContent=site?.data.precision||'';
  }
  function updateSiteNavigation(){
    const [id,view]=state.view.split(':'),requested=majorSites.get(id);
    const linked=requested?.data.cameras[view];
    let near=null;
    if(state.mode==='island'&&control.distance<1800){
      const {x,z}=control.target;
      near=siteAt(x,z)||null;
      if(linked?.linked&&Math.hypot(x-linked.point[0],z-linked.point[1])<240)near=requested;
    }
    if(near!==activeSite){
      setSiteActive(near,near?.id===id?view:null);
    }
  }
  function setView(name,immediate=false){
    viewSpecs=state.mode==='lab'?labViews():islandViews();if(!viewSpecs[name])return;
    setSiteActive(null);state.view=name;moveCamera(viewSpecs[name],immediate);
    for(const button of document.querySelectorAll('[data-view]')){
      const selected=button.dataset.view===name;button.classList.toggle('selected',selected);button.setAttribute('aria-pressed',String(selected));
    }
  }
  function aimVillage(name){
    const court=village.data.courts[0];
    const views={
      village:{point:village.data.anchors.village,offset:6,yaw:-.72,pitch:.41,distance:410},
      street:{point:[-277.04,4750.73],eye:[-277.26,4763.43],eyeHeight:1.95,pitch:.065},
      court:{point:court?[court.x,court.z]:village.data.anchors.village,offset:2.4,yaw:1.34,pitch:.63,distance:27},
      shore:{point:village.data.anchors.shore,offset:2.5,yaw:-1.03,pitch:.26,distance:156},
      water:{point:[-307.1,4827.2],offset:1.7,yaw:-.43,pitch:.30,distance:76}
    };
    for(const patch of village.data.waterPlants)if(patch.kind!=='reeds'){
      const center=patch.points.reduce(([x,z],[px,pz])=>[x+px/patch.points.length,z+pz/patch.points.length],[0,0]);
      views[patch.id]={point:center,offset:.35,yaw:patch.kind==='lotus'?-2.3:-1.35,pitch:.26,distance:24};
    }
    aimSite(village,name,views[name]);
  }
  function aimSite(site,name,view){
    if(!view)return;
    const [x,z]=view.point,terrain=hydroIndex.surfaceAt(x,z,4),ground=terrain.land?terrain.h:terrain.level??.6;
    state.view=site.id+':'+name;setSiteActive(site,name);
    const waterChooser=$('waterFocus');
    if((site===village&&['water','west','far-west'].includes(name))||(site===tangli&&['garden','stream'].includes(name)))waterChooser.value=state.view;
    else if(/^(mingyuewan|tangli):/.test(waterChooser.value))waterChooser.value='';
    for(const button of document.querySelectorAll('[data-view]')){button.classList.remove('selected');button.setAttribute('aria-pressed','false');}
    if(view.eye){
      const [eyeX,eyeZ]=view.eye,distance=Math.hypot(eyeX-x,eyeZ-z)/Math.cos(view.pitch);
      const eyeY=hydroIndex.surfaceAt(eyeX,eyeZ,4).h+view.eyeHeight;
      moveCamera({target:[x,eyeY-Math.sin(view.pitch)*distance,z],yaw:Math.atan2(eyeX-x,eyeZ-z),pitch:view.pitch,distance},true);
    }else moveCamera({target:[x,ground+view.offset,z],yaw:view.yaw,pitch:view.pitch,distance:view.distance},true);
  }
  function focusVillage(name='village'){
    if(state.mode!=='island')return setMode('island',name,'mingyuewan');
    if(village)aimVillage(name);
  }
  function focusDongcun(name='village'){
    if(state.mode!=='island')return setMode('island',name,'dongcun');
    if(dongcun)aimSite(dongcun,name,dongcun.data.cameras[name]);
  }
  function focusTangli(name='village'){
    if(state.mode!=='island')return setMode('island',name,'tangli');
    if(tangli)aimSite(tangli,name,tangli.data.cameras[name]);
  }
  function focusMajor(id,name='village'){
    if(!XSMajorSites.entries().some(entry=>entry.id===id))return;
    if(state.mode!=='island')return setMode('island',name,id);
    const site=majorSites.get(id);
    if(site){
      const view=Object.hasOwn(site.data.cameras,name)?name:'village';
      aimSite(site,view,site.data.cameras[view]);
    }
  }
  async function setMode(mode,siteView,siteId='mingyuewan'){
    if(!['lab','island'].includes(mode))return;
    const request=++modeRequest;
    if(mode==='island'&&!islandGroup){
      const button=document.querySelector('[data-mode="island"]');button.setAttribute('aria-busy','true');
      if(state.ready)toast('正在读取本地岛屿数据…');
      else $('loadingDetail').textContent='读取全岛地形、水系与村落';
      try{await prepareIsland();}
      catch(error){fail(error);return;}
      finally{button.removeAttribute('aria-busy');}
      if(request!==modeRequest)return;
      $('toast').hidden=true;
    }
    state.mode=mode;labGroup.visible=mode==='lab';if(islandGroup)islandGroup.visible=mode==='island';
    if(islandLabels)islandLabels.hidden=mode!=='island'||!$('showRoads').checked;
    $('islandLayers').hidden=mode!=='island';
    $('nearviewLink').hidden=mode!=='lab';
    const labels=mode==='lab'?['湖岸','屋舍','临水桥','总览']:['整岛','南岸','大桥','山势'];
    document.querySelectorAll('[data-view]').forEach((b,i)=>{b.innerHTML='<span>0'+(i+1)+'</span> '+labels[i];});
    lastChunkKey='';resize();
    if(mode==='island'&&siteView){
      if(siteId==='tangli')focusTangli(siteView);
      else if(siteId==='dongcun')focusDongcun(siteView);
      else if(majorSites.has(siteId))focusMajor(siteId,siteView);
      else aimVillage(siteView);
    }else setView('shore',true);
    updateTerrainChunks(true);applyEnvironment(env.snapshot(),true);dirty=true;
  }
  function updateCamera(){control.pitch=clamp(control.pitch,.045,1.40);control.distance=clamp(control.distance,8,state.mode==='lab'?4000:36000);const near=state.mode==='lab'?clamp(control.distance*.006,.1,8):clamp(control.distance*.02,.25,800),far=state.mode==='lab'?12000:clamp(control.distance*2.5,45000,95000);if(Math.abs(camera.near-near)>.0001||camera.far!==far){camera.near=near;camera.far=far;camera.updateProjectionMatrix();}const cp=Math.cos(control.pitch);camera.position.set(control.target.x+Math.sin(control.yaw)*cp*control.distance,control.target.y+Math.sin(control.pitch)*control.distance,control.target.z+Math.cos(control.yaw)*cp*control.distance);const ground=state.mode==='lab'?labHeight(camera.position.x,camera.position.z):geoSurfaceSample(camera.position.x,camera.position.z).h;camera.position.y=Math.max(camera.position.y,ground+1.1);camera.lookAt(control.target);camera.updateMatrixWorld();sky.position.copy(camera.position);waterMaterial.uniforms.uEye.value.copy(camera.position);updatePlaceLabels();}
  function applyEnvironment(s,force=false){currentSnapshot=s;const direction=s.solar.direction;uniforms.uClock.value=s.clock;uniforms.uSoftness.value=s.softness;uniforms.uDay.value=s.solar.day;uniforms.uNight.value=s.night;uniforms.uTwilight.value=s.solar.twilight;uniforms.uSun.value.set(...direction);uniforms.uWind.value.set(...s.windVector);uniforms.uFogDensity.value=Math.log(20)/(s.visibility*1000);waterMaterial.uniforms.uWindStrength.value=s.wind;waterMaterial.uniforms.uWorldMode.value=state.mode==='island'?1:0;waterMaterial.uniforms.uTerrainFocus.value.set(terrainFrame.x,terrainFrame.z);waterMaterial.uniforms.uTerrainDistance.value=terrainFrame.distance;
    const horizon=new T.Color(0xa6c4c2).lerp(new T.Color(0xd4af8e),s.solar.twilight*.35).lerp(new T.Color(0x1c303a),s.night);uniforms.uFogColor.value.copy(horizon);scene.background=horizon;sun.color.setHex(0xfff1d6).lerp(new T.Color(0xffb376),s.solar.twilight*.65);sun.intensity=2.45*XSEnvironment.smooth(-.02,.18,direction[1])*(1-s.softness*.34);moon.intensity=.30*s.night;hemi.color.setHex(0xd9e8de).lerp(new T.Color(0x728b9b),s.night);hemi.groundColor.setHex(0x71825f).lerp(new T.Color(0x253c3d),s.night);hemi.intensity=1.22-s.night*.90;renderer.toneMappingExposure=1.12+s.night*.06;
    const focus=control.target,shadowRadius=state.mode==='lab'?160:Math.min(1400,Math.max(180,control.distance*.45));sun.position.copy(focus).addScaledVector(uniforms.uSun.value,1800);sun.target.position.copy(focus);moon.position.copy(focus).addScaledVector(uniforms.uSun.value,-1600);moon.target.position.copy(focus);
    const shadowKey=[Math.round(focus.x/10),Math.round(focus.z/10),Math.round(s.hour*24),state.mode,Math.round(shadowRadius/40)].join(',');if(force||shadowKey!==lastShadowKey){const sh=sun.shadow.camera;sh.left=sh.bottom=-shadowRadius;sh.right=sh.top=shadowRadius;sh.updateProjectionMatrix();renderer.shadowMap.needsUpdate=true;lastShadowKey=shadowKey;}
    if(force||Math.abs((state.lastWindowHour??-100)-s.hour)>.008){updateWindowLights(s);state.lastWindowHour=s.hour;}
  }
  function updateUI(s){$('hour').value=s.hour;$('timeValue').value=timeString(s.hour);$('timeLabel').textContent=timeLabel(s.hour);$('timePlay').textContent=s.timeRunning?'Ⅱ 固定此刻':'▶ 时光流逝';$('timePlay').setAttribute('aria-pressed',String(s.timeRunning));$('animationToggle').setAttribute('aria-pressed',String(s.animationPaused));$('animationToggle').classList.toggle('paused',s.animationPaused);$('animationLabel').textContent=s.animationPaused?'湖面已暂停':'湖面正在流动';$('animationAction').textContent=s.animationPaused?'继续 ▶':'暂停 Ⅱ';document.body.classList.toggle('night-ui',s.night>.6);
    for(const [id,value] of [['softness',s.softness*100],['wind',s.wind*100],['windDirection',s.windDirection],['visibility',s.visibility]]){$(id).value=value;const min=Number($(id).min)||0,max=Number($(id).max);$(id).style.setProperty('--progress',((value-min)/(max-min)*100)+'%')}$('hour').style.setProperty('--progress',(s.hour/24*100)+'%');$('softnessValue').value=Math.round(s.softness*100)+'%';$('windValue').value=s.wind<.12?'平静':s.wind<.50?'微风':s.wind<.8?'和风':'较强';const names=['北','东北','东','东南','南','西南','西','西北'];$('windDirectionValue').value=names[Math.round(s.windDirection/45)%8]+' · '+Math.round(s.windDirection)+'°';$('visibilityValue').value=s.visibility+' km';document.querySelectorAll('[data-weather]').forEach(b=>{const p=XSEnvironment.presets[b.dataset.weather],selected=Math.abs(s.softness-p.softness)<.015&&Math.abs(s.visibility-p.visibility)<.05;b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',String(selected))});}
  function toast(text){$('toast').textContent=text;$('toast').hidden=false;clearTimeout(state.toastTimer);state.toastTimer=setTimeout(()=>$('toast').hidden=true,4200);}
  function resize(){renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,env.snapshot().quality==='fine'?1.5:1));renderer.setSize(window.innerWidth,window.innerHeight);camera.aspect=window.innerWidth/window.innerHeight;if(state.mode==='island'&&window.innerWidth>720)camera.setViewOffset(window.innerWidth,window.innerHeight,window.innerWidth*.085,40,window.innerWidth,window.innerHeight);else camera.clearViewOffset();camera.updateProjectionMatrix();lastReflection=-100;dirty=true;}
  function bind(){
    $('placeFocus').onchange=event=>focusPlace(event.target.value);
    for(const button of document.querySelectorAll('[data-village-view]'))button.onclick=()=>focusVillage(button.dataset.villageView);
    for(const button of document.querySelectorAll('[data-dongcun-view]'))button.onclick=()=>focusDongcun(button.dataset.dongcunView);
    for(const button of document.querySelectorAll('[data-tangli-view]'))button.onclick=()=>focusTangli(button.dataset.tangliView);
    $('majorViews').onclick=event=>{
      const view=event.target.closest('[data-major-view]')?.dataset.majorView;
      if(activeSite?.major&&view)focusMajor(activeSite.id,view);
    };
    for(const [id,key,scale] of [['softness','softness',.01],['wind','wind',.01],['windDirection','windDirection',1],['visibility','visibility',1],['hour','hour',1]])$(id).addEventListener('input',e=>{env.set({[key]:Number(e.target.value)*scale});applyEnvironment(env.snapshot(),true);updateUI(env.snapshot());lastReflection=-100;dirty=true;});
    document.querySelectorAll('[data-weather]').forEach(b=>b.onclick=()=>{env.preset(b.dataset.weather);updateUI(env.snapshot());dirty=true;});document.querySelectorAll('[data-hour]').forEach(b=>b.onclick=()=>state.setEnvironment({hour:Number(b.dataset.hour)}));document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>setView(b.dataset.view));document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>setMode(b.dataset.mode));
    $('collapsePanel').onclick=()=>{panelToggled=true;setPanelCollapsed(!$('panelBody').hidden);};
    $('timePlay').onclick=()=>state.setEnvironment({timeRunning:!env.snapshot().timeRunning});$('animationToggle').onclick=()=>state.setEnvironment({animationPaused:!env.snapshot().animationPaused});$('quality').onchange=e=>{env.set({quality:e.target.value});resizeReflection();resize();dirty=true;};$('hideUI').onclick=()=>document.body.classList.toggle('bare');$('infoButton').onclick=()=>$('infoDialog').showModal();$('closeInfo').onclick=()=>$('infoDialog').close();$('infoDialog').onclick=e=>{if(e.target===$('infoDialog'))$('infoDialog').close()};$('waterFocus').onchange=e=>{focusWater(e.target.value);};$('showCover').onchange=e=>{coverShown=e.target.checked;groundUniforms.uCoverShown.value=coverShown?1:0;dirty=true;};$('showRoads').onchange=e=>{if(islandRoads)islandRoads.visible=e.target.checked;if(islandLabels)islandLabels.hidden=!e.target.checked;dirty=true;};
    const canvas=$('scene');canvas.addEventListener('contextmenu',e=>e.preventDefault());canvas.addEventListener('pointerdown',e=>{if(e.button!==0&&e.button!==2)return;canvas.focus();canvas.setPointerCapture(e.pointerId);tween=null;drag={x:e.clientX,y:e.clientY,pan:e.button===2||e.shiftKey,id:e.pointerId};});canvas.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.id)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(drag.pan){const factor=control.distance/window.innerHeight*.65;control.target.x-=dx*Math.cos(control.yaw)*factor;control.target.z+=dx*Math.sin(control.yaw)*factor;control.target.x-=dy*Math.sin(control.yaw)*factor;control.target.z-=dy*Math.cos(control.yaw)*factor;}else{control.yaw-=dx*.005;control.pitch+=dy*.004;}drag.x=e.clientX;drag.y=e.clientY;dirty=true;});for(const name of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(name,()=>drag=null);canvas.addEventListener('wheel',e=>{e.preventDefault();tween=null;control.distance*=Math.exp(e.deltaY*.001);dirty=true;},{passive:false});
    window.addEventListener('keydown',e=>{if(/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)||document.querySelector('dialog[open]'))return;if(e.key.toLowerCase()==='h'){document.body.classList.toggle('bare');return}if('1234'.includes(e.key)){setView(['shore','house','bridge','overview'][Number(e.key)-1]);return}if(['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE'].includes(e.code)){heldKeys.add(e.code);e.preventDefault();}});window.addEventListener('keyup',e=>heldKeys.delete(e.code));window.addEventListener('blur',()=>{heldKeys.clear();drag=null});window.addEventListener('resize',resize);document.addEventListener('visibilitychange',()=>{last=performance.now();lastDraw=0;if(document.hidden)heldKeys.clear();else dirty=true;});
  }
  function renderFrame(now,force=false){const start=performance.now();updateCamera();applyEnvironment(env.snapshot());updateSiteNavigation();
    if(state.mode==='island'){
      updateTerrainChunks();
      const environment=env.snapshot(),lampPower=XSEnvironment.smooth(.1,.7,environment.night),lamps=[];
      state.stats.litWindows=0;
      for(const {scene:detail} of detailSites){
        if(detail.update(camera,control,coverShown))renderer.shadowMap.needsUpdate=true;
        state.stats.litWindows+=detail.updateLights(environment,true);
        if(lampPower>.01)lamps.push(...detail.nearLamps(camera.position));
      }
      state.localLights.forEach((light,index)=>{
        const spot=lamps[index];light.intensity=spot?lampPower*6.4:0;
        if(spot)light.position.set(spot.x,spot.y-.18,spot.z);
      });
    }
    if(force||now-lastReflection>(env.snapshot().quality==='fine'?65:140)){renderReflection();lastReflection=now;}
    renderer.render(scene,camera);renderedFrames++;state.stats={...state.stats,drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,geometries:renderer.info.memory.geometries,textures:renderer.info.memory.textures,lastFrameMs:Math.round((performance.now()-start)*10)/10,frames:renderedFrames,reflectionFrames};dirty=false;
  }
  function animate(now){requestAnimationFrame(animate);const dt=Math.min(.1,Math.max(0,(now-last)/1000));last=now;if(document.hidden||!state.ready)return;const s=env.update(dt);if(!s.animationPaused||s.timeRunning)dirty=true;
    if(tween){tween.t=Math.min(1,tween.t+dt/1.1);const t=tween.t*tween.t*(3-2*tween.t),f=tween.from,to=tween.to;control.target.copy(f.target).lerp(new T.Vector3(...to.target),t);control.yaw=lerp(f.yaw,to.yaw,t);control.pitch=lerp(f.pitch,to.pitch,t);control.distance=lerp(f.distance,to.distance,t);if(tween.t>=1)tween=null;dirty=true;}
    if(heldKeys.size){tween=null;const speed=Math.max(4,control.distance*.3)*dt,x=(heldKeys.has('KeyD')?1:0)-(heldKeys.has('KeyA')?1:0),z=(heldKeys.has('KeyS')?1:0)-(heldKeys.has('KeyW')?1:0);control.target.x+=(x*Math.cos(control.yaw)+z*Math.sin(control.yaw))*speed;control.target.z+=(-x*Math.sin(control.yaw)+z*Math.cos(control.yaw))*speed;control.target.y+=((heldKeys.has('KeyE')?1:0)-(heldKeys.has('KeyQ')?1:0))*speed;dirty=true;}
    if(dirty&&now-lastDraw>(s.quality==='fine'?16:32)){lastDraw=now;try{renderFrame(now)}catch(error){fail(error);return}}
    if(now-lastUI>220){updateUI(s);lastUI=now;}
  }
  function fail(error){state.errors.push(error.stack||error.message||String(error));$('error').hidden=false;$('error').textContent='场景载入遇到问题：'+(error.message||error);$('loading').style.display='none';console.error(error)}
  async function init(){if(!T||!window.XSAssets)throw new Error('请保留完整的西山岛_场景目录。');renderer=new T.WebGLRenderer({canvas:$('scene'),antialias:true,powerPreference:'high-performance',preserveDrawingBuffer:true});renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;renderer.info.autoReset=true;
    scene=new T.Scene();camera=new T.PerspectiveCamera(45,1,.25,95000);world=new T.Group();world.name='One coherent Xishan world';scene.add(world);sun=new T.DirectionalLight(0xfff1db,2.2);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);sun.shadow.camera.near=10;sun.shadow.camera.far=4500;sun.shadow.bias=-.00008;sun.shadow.normalBias=.13;sun.shadow.radius=2;moon=new T.DirectionalLight(0xb6cbdb,.12);hemi=new T.HemisphereLight(0xdce8db,0x6b795f,1.2);scene.add(sun,sun.target,moon,moon.target,hemi);
    buildSky();createWater();$('loadingDetail').textContent='搭建岸坡、完整房屋与树木样件';await new Promise(r=>setTimeout(r,0));buildLab();buildWindowLights();
    Object.assign(state,{setEnvironment(patch){const s=env.set(patch);applyEnvironment(s,true);updateUI(s);lastReflection=-100;dirty=true;return s;},getEnvironment:()=>env.snapshot(),setMode,setView:(name)=>setView(name,true),setCamera(spec){tween=null;if(spec.target)control.target.set(...spec.target);for(const key of ['yaw','pitch','distance'])if(Number.isFinite(spec[key]))control[key]=spec[key];dirty=true;},getCamera:()=>({target:control.target.toArray(),position:camera.position.toArray(),yaw:control.yaw,pitch:control.pitch,distance:control.distance,fov:camera.fov,width:window.innerWidth,height:window.innerHeight,dpr:renderer.getPixelRatio()}),render(){renderFrame(performance.now(),true)},capture(){renderFrame(performance.now(),true);return renderer.domElement.toDataURL('image/png');},setBare(value){document.body.classList.toggle('bare',!!value)},focusWater,getHydroStats:()=>({...state.stats.hydrography}),surface:{waterAt:(x,z)=>state.mode==='island'?hydroIndex.waterAt(x,z):null,displayAt:(x,z)=>state.mode==='island'?geoSurfaceSample(x,z):null,heightAt:(x,z)=>state.mode==='lab'?labSurfaceHeight(x,z):geoSurfaceSample(x,z).h,landAt:(x,z)=>state.mode==='lab'?labLand(x,z):!!geoSurfaceSample(x,z).land,sourceHeightAt:geoHeight,sourceLandAt:geoLand,waterLevel:.025},getStats:()=>({...state.stats,assets:geometries.size,windowCount:windows.length,sourceTerrainResolution:30,displayDetailGrid:.2,cloudMeshes:scene.children.filter(o=>/cloud/i.test(o.name)).length,voxelRoads:roadStatistics()})});
    state.captureReflection=captureReflection;state.getRoadStats=roadStatistics;state.inspectRoadGeometry=inspectRoadGeometry;
    state.focusVillage=focusVillage;state.focusDongcun=focusDongcun;state.focusTangli=focusTangli;
    state.focusMajor=focusMajor;
    state.getMajorStats=id=>{
      const site=majorSites.get(id);
      return site?{...site.scene.stats,focused:activeSite===site}:null;
    };
    state.getVillageStats=()=>village?{...village.scene.stats,active:state.mode==='island',focused:activeSite===village,pierCells:[...roadChunks.values()].reduce((n,mesh)=>n+mesh.userData.voxelRoads.pierCells,0)}:null;
    state.getDongcunStats=()=>dongcun?{...dongcun.scene.stats,active:state.mode==='island',focused:activeSite===dongcun}:null;
    state.getTangliStats=()=>tangli?{...tangli.scene.stats,active:state.mode==='island',focused:activeSite===tangli}:null;
    state.getTerrainStats=()=>({coast:coastline?.stats,baseSteps:[...new Set([...terrainChunks.keys()].map(key=>Number(key.split(',')[2])))],groundColor:'soft surface cover; no altitude colours',renderedCells:state.stats.terrainCells});
    state.inspectRendering=inspectRendering;state.captureLayers=captureLayers;
    bind();resize();
    if(location.hash==='#mingyuewan')await focusVillage();
    else if(location.hash==='#dongcun')await focusDongcun();
    else if(location.hash==='#tangli')await focusTangli();
    else if(XSMajorSites.entries().some(entry=>entry.id===location.hash.slice(1).split('/')[0])){
      const [id,view]=location.hash.slice(1).split('/');
      await focusMajor(id,view);
    }
    else setView('shore',true);
    if(state.errors.length)return;
    applyEnvironment(env.snapshot(),true);updateUI(env.snapshot());state.ready=true;renderFrame(performance.now(),true);$('loading').style.opacity='0';setTimeout(()=>$('loading').style.display='none',550);requestAnimationFrame(animate);window.dispatchEvent(new CustomEvent('xishan:ready'));
  }
  init().catch(fail);
})();
