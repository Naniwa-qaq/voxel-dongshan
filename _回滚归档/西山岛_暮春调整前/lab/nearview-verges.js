/* Small garden boundaries, with gaps for mapped lanes, bridges and door links. */
window.XSNearviewVerges = (() => {
  'use strict';
  function edges({grid,opt,Batch,grey,hash,material,blocked,lamps,trees,obstacles},root) {
    const counts = {fenceBays:0,wallBays:0,gardenPlants:0,planters:0};
    const batch = new Batch(), white = opt.surface==='white', sculpt = opt.terrain==='sculpt';
    const segments = [];
    for (const road of grid.pack.roads) for (let i=1;i<road.points.length;i++) {
      const [x,z]=road.points[i-1], [ex,ez]=road.points[i], length = Math.hypot(ex-x,ez-z);
      if (length>.01) segments.push({x,z,length,dx:(ex-x)/length,dz:(ez-z)/length,road});
    }
    const entries = grid.pack.houses.filter(h=>h.door).map(h=>h.door.point);
    const clear = (x,z) => {
      if (!grid.landAt(grid.at(x,z)) || blocked(x,z) ||
        lamps.some(l=>Math.hypot(x-l.baseX,z-l.baseZ)<.52) ||
        entries.some(([a,b])=>Math.hypot(x-a,z-b)<2.2)) return false;
      for (const s of segments) {
        const a=x-s.x,b=z-s.z, t=Math.max(0,Math.min(s.length,a*s.dx+b*s.dz));
        const r = s.road.width*.5 + (s.road.bridge ? 2 : .57);
        if ((a-t*s.dx)**2+(b-t*s.dz)**2<r*r) return false;
      }
      return true;
    };
    for (const s of segments) {
      if (!s.road.walkway || s.road.bridge || s.road.access || s.length<3.8) continue;
      const {x,z,dx,dz,length}=s;
      for (const side of [-1,1]) {
        const seed = hash(Math.floor(x*4)+side,Math.floor(z*4),871);
        if (seed<.19) continue;
        const stone = seed>.69, width = s.road.width*.5+.85;
        const point=(u,v)=>[x+dx*u-dz*side*(width+v),z+dz*u+dx*side*(width+v)];
        // Transform short, local runs once. Face normals use a right-handed frame on either verge.
        const place = (u,y,v,w,h,d,c) => {
          const [cx,cz] = point(u,v);
          const a = batch.positions.length;
          batch.box(0,y,0,w,h,d,white?grey:c);
          for(let i=a;i<batch.positions.length;i+=3) {
            const X=batch.positions[i], Z=batch.positions[i+2];
            batch.positions[i]=cx+dx*X-dz*Z;
            batch.positions[i+2]=cz+dz*X+dx*Z;
            const nx=batch.normals[i], nz=batch.normals[i+2];
            batch.normals[i]=dx*nx-dz*nz; batch.normals[i+2]=dz*nx+dx*nz;
          }
        };
        for(let j=0;1.37+j*1.12<length-.24;j++) {
          const u=.81+j*1.12;
          if (hash(Math.floor(x)+side*3,Math.floor(z)+Math.floor(j/5),271)<.22) continue;
          const test = [-.56,0,.56].flatMap(du=>[-.1,.25].map(v=>point(u+du,v)));
          if (!test.every(([a,b])=>clear(a,b))) continue;
          const heights = test.map(([a,b])=>grid.ground(a,b,sculpt));
          const hi=Math.max(...heights),lo=Math.min(...heights);
          if (hi-lo>.31) continue;
          const r = hash(Math.floor(x*16)+j,Math.floor(z*7)+side,521);
          const top = hi + (stone ? .37 : .088);
          const [fx,fz]=point(u,0);
          obstacles.push({x:fx,z:fz,r:.6});
          place(u,(top+lo)/2-.065,0,1.118,top-lo+.13,.28,stone?0x777467:0x857f70);
          if (stone) {
            counts.wallBays++;
            for (let row=0;row<2;row++) for(let k=0;k<3;k++) {
              const c = [0x998e7b,0xa09d8b,0x827865,0x928a77][Math.floor(hash(k+j*5,row+side,981)*4)];
              place(u+(k-1)*.368,hi+.089+row*.181,-.14,.354,.166,.05,c);
            }
            place(u,top+.045,0,1.10,.093,.36,0xb6b1a3);
          } else {
            counts.fenceBays++;
            place(u-.5,top+.41,0,.102,.85,.11,0x493d34);
            place(u-.5,top+.86,0,.115,.049,.123,0x66533e);
            for(const dy of [.19,.60]) place(u,top+dy,.041,1.121,.068,.065,0x4d4132);
            for(let k=0;k<6;k++) place(u-.345+k*.159,top+.38,-.032,.079,.7,.056,
              (j+k)%3===0 ? 0x725944 : 0x614a37);
          }
          if (r>.33) {
            const [a,b]=point(u,.48);
            if (!clear(a,b)) continue;
            const y=grid.ground(a,b,sculpt);
            if(Math.abs(y-hi)>.21) continue;
            counts.gardenPlants++;
            obstacles.push({x:a,z:b,r:.54});
            for(let k=0;k<5;k++) {
              const v=hash(Math.floor(b)+k,j+side,91), h=.43+v*.48;
              place(u-.365+.18*k,y+h*.46,.49+.11*Math.sin(k),.27,h+.11,.31,
                [0x4e693b,0x68883e,0x6b803e,0x799849,0x566f38][k]);
              if(r>.75) place(u-.36+.18*k,y+h+.052,.43,.072,.067,.074,k%3?0xf3d9a7:0xd99c6e);
            }
          }
        }
      }
    }
    // An entry can be known even where the source road graph stops. Use its outward
    // normal for small domestic details without inventing any connecting route.
    const pots=[];
    for(const house of grid.pack.houses) {
      const door=house.door;
      if (!door || !['home','shop'].includes(house.role)) continue;
      const [a,b]=door.point, [dx,dz]=door.outward, len=Math.hypot(dx,dz);
      if (!len) continue;
      const seed=hash(Math.floor(a*8),Math.floor(b*8),587);
      if (seed<.22) continue;
      const sign=seed>.61 ? -1 : 1;
      for (const side of [sign,-sign]) {
        const along=side*(door.width*.5+.57);
        const x=a+(dx*.53-along*dz)/len,z=b+(dz*.53+along*dx)/len;
        const y=grid.ground(x,z,sculpt);
        if (Math.abs(y-house.base)>.41 || lamps.some(l=>Math.hypot(x-l.baseX,z-l.baseZ)<.64) ||
            trees.some(t=>Math.hypot(x-t.x,z-t.z)<.69) || pots.some(p=>Math.hypot(x-p.x,z-p.z)<.8)) continue;
        const viable=[[-.25,-.25],[.25,-.25],[-.25,.25],[.25,.25]].every(([u,v])=>
          grid.landAt(grid.at(x+u,z+v)) && !blocked(x+u,z+v) && Math.abs(grid.ground(x+u,z+v,sculpt)-y)<.01);
        if (!viable || segments.some(s=>{
          const u=x-s.x,v=z-s.z,t=Math.max(0,Math.min(s.length,u*s.dx+v*s.dz));
          return (u-t*s.dx)**2+(v-t*s.dz)**2<(s.road.width*.5+.46)**2;
        })) continue;
        const clay=seed>.67 ? 0x955843 : 0x687670;
        const box=(u,h,v,w,t,d,c)=>batch.box(x+u,y+h,z+v,w,t,d,white?grey:c);
        box(0,.085,0,.31,.18,.31,clay);
        box(0,.23,0,.394,.21,.394,clay);
        box(0,.355,0,.45,.066,.45,seed>.67?0xc17b55:0x8a998c);
        box(0,.393,0,.37,.036,.37,0x493b31);
        for (let k=0;k<5;k++) {
          const angle=k*2.4, r=k?.147:0, u=r*Math.cos(angle),v=r*Math.sin(angle);
          const h=.13+.27*hash(Math.floor(a*16)+k,Math.floor(b*16),93);
          box(u,.38+h/2,v,.13,h,.126,[0x426342,0x547634,0x899e4b,0x63833e,0x627c42][k]);
          if (k%2===0) box(u,.405+h,v,.097,.087,.095,seed>.59?0xe98158:0xf4cf85);
        }
        pots.push({x,z});counts.planters++;
        obstacles.push({x,z,r:.32});
        break;
      }
    }
    const mesh=batch.add(root,material);
    if(mesh){mesh.castShadow=mesh.receiveShadow=true;mesh.name='gardenBoundary';}
    return counts;
  }

  function groundFinish(material,grid,trees,meadow,wear,life) {
    // One shared contact map, with no tile border seams. Bake small-scale occlusion
    // around trunk feet and wall edges, leaving directional shadows to the sun.
    const T=THREE, w=(grid.x1-grid.x0)*2,h=(grid.z1-grid.z0)*2;
    const texels=new Uint8Array(w*h*2);
    function stamp(x,z,r,intensity,growth=0) {
      const u=(x-grid.x0)*2-.5, v=(z-grid.z0)*2-.5, d=r*2;
      for(let j=Math.max(0,Math.ceil(v-d));j<=Math.min(h-1,v+d);j++) {
        for(let i=Math.max(0,Math.ceil(u-d));i<=Math.min(w-1,u+d);i++) {
          const amount=Math.max(0,1-((u-i)**2+(v-j)**2)/(d*d));
          const k=2*(j*w+i);
          texels[k]=Math.max(texels[k],Math.round(intensity*amount*amount));
          if(growth) texels[k+1]=Math.min(255,texels[k+1]+Math.round((48+growth*125)*amount));
        }
      }
    }
    meadow.contact(stamp);
    for(const p of trees) {
      stamp(p.x,p.z,2.65*p.width,57);
      stamp(p.x,p.z,1.04*p.width,164);
    }
    for (const house of grid.pack.houses) for (const ring of house.rings) for(let j=1;j<ring.length;j++) {
      const [x,z]=ring[j-1],[a,b]=ring[j], n=Math.ceil(Math.hypot(x-a,z-b)*3);
      for(let k=0;k<n;k++) stamp(x+(a-x)*k/n,z+(b-z)*k/n,1.28,117);
    }
    const contact=new T.DataTexture(texels,w,h,T.RGFormat);
    contact.magFilter=contact.minFilter=T.LinearFilter;contact.needsUpdate=true;
    material.onBeforeCompile = shader => {
      shader.uniforms.contactMap={value:contact};
      shader.uniforms.wearMap={value:wear||contact};
      shader.uniforms.life=wear ? life : {value:0};
      shader.vertexShader = 'varying vec3 site;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n site=position;');
      shader.fragmentShader = `
        varying vec3 site;
        uniform sampler2D contactMap,wearMap;
        uniform float life;
        float fleck(vec2 v){
          vec3 p=fract(vec3(v.xyx)*.1031);
          p+=dot(p,p.yzx+33.33);
          return fract((p.x+p.y)*p.z);
        }
        `+shader.fragmentShader.replace('#include <color_fragment>',`
          #include <color_fragment>
          vec3 ax=abs(cross(dFdx(site),dFdy(site)));
          vec2 p=ax.y>max(ax.x,ax.z) ? site.xz : ax.x>ax.z ? site.zy : site.xy;
          float nearDetail = 1.-smoothstep(15.,94.,length(vViewPosition));
          // Fine block accents overlay the interpolated geographic base colour.
          vec2 cell = floor(p*5.);
          float patchTone = fleck(floor(cell*.5));
          float speck = fleck(cell);
          float light = .12*(step(.72,patchTone)-step(patchTone,.22))+
                        .09*(step(.83,speck)-step(speck,.17));
          diffuseColor.rgb *= 1.+nearDetail*light;
          float fieldMask = smoothstep(.23,.79,diffuseColor.a);
          float row = (site.z+2.*sin(site.x*.1))*.25;
          float ridge = floor(4.*smoothstep(.04,.43,abs(fract(row+.5)-.5)))*.25;
          float path = 1.-smoothstep(.012,.027,abs(fract((site.x+.2*site.z)/19.)-.5));
          float fade = 1.-smoothstep(95.,270.,length(vViewPosition));
          diffuseColor.rgb *= 1.+fieldMask*fade*(vec3(.086,.121,.038)-ridge*.23-path*.14);
          vec2 understory=texture2D(contactMap,vMapUv).rg;
          vec2 usage=texture2D(wearMap,vMapUv).rg*life;
          float traffic=usage.r;
          understory.g*=1.-traffic;
          float grass=understory.g*step(max(ax.x,ax.z),ax.y);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.14,.235,.063)*(1.+nearDetail*light),grass*.65);
          diffuseColor.rgb*=1.-understory.r;
          diffuseColor.rgb*=1.-traffic*vec3(.10,.23,.25);
          diffuseColor.rgb*=1.-usage.g*.62;
          diffuseColor.a = 1.;
        `);
    };
    return contact;
  }

  function lighting(lamps,root,dusk,detail) {
    if (!lamps.length) return {update:()=>0,dispose:()=>{}};
    // Use actual local light on nearby paving and walls. A single sprite map serves every fixture.
    const T = THREE, group=new T.Group(), pixels=new Uint8Array(64*64*4);
    for(let i=0;i<64*64;i++) {
      const r = Math.hypot(i%64-31.5,Math.floor(i/64)-31.5)/32;
      pixels.set([255,255,255,Math.round(255*(Math.max(0,1-r)**3*.46+.54*Math.exp(-r*r*125)))],i*4);
    }
    const map=new T.DataTexture(pixels,64,64);
    map.magFilter = map.minFilter = T.LinearFilter; map.needsUpdate=true;
    const glow = new T.SpriteMaterial({map,color:0xffb35c,depthWrite:false,blending:T.AdditiveBlending});
    for (const lamp of lamps) {
      const sprite=new T.Sprite(glow);
      sprite.position.set(lamp.x,lamp.y,lamp.z);
      sprite.scale.setScalar(1.45);
      group.add(sprite);
    }
    root.add(group);
    const pool=Array.from({length:Math.min(4,lamps.length)},()=>new T.PointLight(0xffbd70,31,9,2));
    group.add(...pool);
    const bulb = new T.Color(0xffe2a6);
    detail.onBeforeCompile=shader=>{
      shader.uniforms.evening=dusk;
      shader.uniforms.bulbTint={value:bulb};
      shader.fragmentShader='uniform float evening; uniform vec3 bulbTint;\n'+shader.fragmentShader.replace(
        '#include <opaque_fragment>',`
          if(distance(diffuseColor.rgb,bulbTint)<.004) outgoingLight+=evening*vec3(2.,1.15,.42);
          #include <opaque_fragment>`);
    };
    function update(x,z) {
      group.visible = dusk.value>0;
      if (!group.visible) return 0;
      const ranked = lamps.map(l=>({l,d:Math.hypot(l.x-x,l.z-z)})).sort((a,b)=>a.d-b.d);
      pool.forEach((lamp,i)=>{
        const {l,d}=ranked[i];
        lamp.position.set(l.x,l.y-.29,l.z);
        lamp.intensity=33*Math.max(0,Math.min(1,(42-d)/14));
      });
      return pool.filter(l=>l.intensity>0).length;
    }
    return {update,dispose:()=>map.dispose()};
  }
  return {edges,groundFinish,lighting};
})();
