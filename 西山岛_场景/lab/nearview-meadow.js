/* Fine understory in local metres. These are relative planting weights,
   not surveyed plant occurrences or measurements of soil water content. */
window.XSNearviewMeadow=(()=>{
  'use strict';
  const clamp=v=>Math.max(0,Math.min(1,v));
  const types=['fern','daisy','gold','violet'];
  // Sixteen original stepped silhouettes. The red channel stores leaf value,
  // alpha cuts gaps between the blades. Empty texels keep a value for mipmaps.
  function blades(hash,white,grey,wear,life) {
    const T=THREE,N=32,W=N*4,data=new Uint8Array(W*W*4);
    for(let i=0;i<data.length;i+=4) data[i]=150;
    for(let t=0;t<16;t++) {
      const left=(t%4)*N, bottom=(t>>2)*N;
      const count=12+t%5, wind=hash(t,6,7723)*5-2.5;
      for(let j=0;j<count;j++) {
        const side=(j+.5)/count*2-1;
        const root=15.5+side*6.4+(hash(j,t,4367)-.5)*3;
        const bend=side*(4.3+3.6*hash(t,j,1081))+wind+hash(t,j,2029)*3-1.5;
        const len=Math.round((13+17*hash(j,t,5146))*(1-.34*side*side));
        const light=hash(t,j,3883)*.28-.14;
        for(let y=0;y<len;y++) {
          const v=y/len;
          const x=Math.round(root+bend*(v*.48+v*v*.52));
          const width=v>.7 ? 1 : v>.34 ? 2 : 3;
          for(let k=0;k<width;k++){
            const a=x+k-1;
            if(a<1 || a>=N-1) continue;
            const index=4*((bottom+y+1)*W+left+a);
            const value=.28+.14*Math.floor(4*v)+light+(k===0 ? .07 : 0)+.14*v;
            data[index]=Math.min(255,Math.round(248*value));
            data[index+3]=255;
          }
        }
      }
    }
    const atlas=new T.DataTexture(data,W,W);
    atlas.magFilter=T.NearestFilter;
    atlas.minFilter=T.LinearMipmapLinearFilter;
    atlas.generateMipmaps=true;
    atlas.needsUpdate=true;
    const material=new T.MeshLambertMaterial({map:atlas,alphaTest:.36,side:T.DoubleSide});
    const solid=new T.Color(grey);
    material.onBeforeCompile=shader=>{
      if(wear) {
        shader.uniforms.wearMap={value:wear};
        shader.uniforms.life=life;
        shader.vertexShader='uniform sampler2D wearMap; uniform float life;\n'+shader.vertexShader;
      }
      shader.vertexShader='attribute float panel; attribute vec4 rootHeight; attribute vec4 grassStyle; varying vec3 bladeTint;\n'+shader.vertexShader
        .replace('#include <begin_vertex>',`
          // Instance positions are in the parent tile, so atlas choice and
          // exposure are fixed even when the camera passes a chunk boundary.
          vec3 root=rootHeight.xyz;
          float range=length((modelViewMatrix*vec4(root,1.)).xyz);
          float keep=1.-smoothstep(32.+grassStyle.z*22.,74.+grassStyle.z*16.,range);
          ${wear ? `
            vec2 site=(modelMatrix*vec4(root,1.)).xz;
            vec2 uvSite=.5+site*3./vec2(textureSize(wearMap,0));
            keep*=1.-life*smoothstep(.06,.71,texture2D(wearMap,uvSite).r);
          ` : ''}
          float yaw=grassStyle.x*3.141593;
          vec2 dir=mat2(cos(yaw),sin(yaw),-sin(yaw),cos(yaw))*position.xz;
          float width=.47+rootHeight.w*.75;
          vec3 transformed=root+vec3(dir.x*width,position.y*rootHeight.w*keep-.012,dir.y*width);
          if(keep<=0.) transformed=root;
          float variant=mod(floor(grassStyle.y*15.+.5)+panel*5.,16.);
          vMapUv=(vec2(mod(variant,4.),floor(variant/4.))+vec2(.025,.037)+uv*vec2(.95,.92))*.25;
          bladeTint=mix(vec3(.062,.198,.066),vec3(.242,.348,.086),grassStyle.w);
          bladeTint*=.82+.30*grassStyle.z;
        `);
      shader.fragmentShader='varying vec3 bladeTint;\n'+shader.fragmentShader
        .replace('#include <map_fragment>',`
          vec4 leaf=texture2D(map,vMapUv);
          diffuseColor.a=leaf.a;
          diffuseColor.rgb=${white ? 'vec3('+solid.toArray().join(',')+')' : 'bladeTint*(.29+leaf.r)'};
        `)
        .replace('#include <normal_fragment_begin>',`
          #include <normal_fragment_begin>
          // Both sides of a clump receive the same sky and ground lighting.
          normal*=faceDirection;
        `);
    };
    material.customProgramCacheKey=()=>white?'xs-blade-clay':wear?'xs-blade-worn':'xs-blade-colour';
    function add(parent,locations,looks) {
      if(!locations.length) return;
      const geo=new T.InstancedBufferGeometry();
      // Slightly splayed crossed planes keep volume at an oblique viewing angle.
      geo.setAttribute('position',new T.Float32BufferAttribute([
        -.5,0,0,.5,0,0,.5,1,.10,-.5,1,.10,
        0,0,.5,0,0,-.5,.12,1,-.5,.12,1,.5],3));
      geo.setAttribute('normal',new T.Float32BufferAttribute(Array(8).fill([0,1,0]).flat(),3));
      geo.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,1,1,0,1, 0,0,1,0,1,1,0,1],2));
      geo.setAttribute('panel',new T.Float32BufferAttribute([0,0,0,0,1,1,1,1],1));
      geo.setIndex([0,1,2,0,2,3,4,5,6,4,6,7]);
      geo.setAttribute('rootHeight',new T.InstancedBufferAttribute(new Float32Array(locations),4));
      geo.setAttribute('grassStyle',new T.InstancedBufferAttribute(new Uint8Array(looks),4,true));
      geo.instanceCount=locations.length/4;
      const box=new T.Box3(),p=new T.Vector3();
      for(let i=0;i<locations.length;i+=4) box.expandByPoint(p.set(locations[i],locations[i+1],locations[i+2]));
      geo.boundingSphere=box.expandByScalar(1).getBoundingSphere(new T.Sphere());
      const mesh=new T.Mesh(geo,material);
      mesh.name='meadow-blades';
      mesh.receiveShadow=true;
      parent.add(mesh);
      return geo;
    }
    return {add,bytes:data.byteLength,dispose:()=>atlas.dispose()};
  }

  function model(kind,Batch,grey,white) {
    const mesh=new Batch(), u=.052;
    const block=(x,y,z,w,h,d,c)=>mesh.box(x*u,(y+h/2)*u,z*u,w*u,h*u,d*u,white ? grey : c,false);
    if(kind==='fern') {
      // Alternating, broad leaves of a shade clump.
      block(0,0,0,2,5,2,0x476437);
      for(const s of [-1,1]) {
        block(s*2,2,0,2,2,2,0x648c41);
        block(s*3,4,0,2,1,2,0x89a947);
        block(0,1,s*2,2,2,2,0x517b3c);
        block(0,3,s*3,2,1,2,0x91ae4b);
      }
      block(-.5,5,0,1,2,1,0xa1bc59);
    } else {
      const c=kind==='gold' ? 0xffbf28 : kind==='violet' ? 0xb29be1 : 0xfff7d5;
      block(0,0,0,1,7,1,0x698632);
      block(1,1,0,1,2,1,0x8daa3c);
      block(-1,3,0,1,1,1,0x779439);
      block(0,0,-1,1,3,1,0x425f33);
      if(kind==='violet') {
        block(0,6,0,2,2,2,0x8966bb);
        block(0,8,0,1,2,1,c);
        block(0,10,0,1,1,1,0xe8c9eb);
      } else {
        block(0,7,0,1,1.35,1,kind==='gold'?0xb7691e:0xf5b526);
        for(const s of [-1,1]) {
          block(s,7,0,1,1,1,c);
          block(0,7,s,1,1,1,c);
        }
      }
    }
    return mesh.geometry();
  }

  function create({grid,Batch,hash,opt,material,grey,trees,lamps,blocked,wear,life,marks},tiles) {
    const {cols,rows,step,tileMetres,roads,houses}=grid.pack;
    const count=cols*rows, white=opt.surface==='white';
    const field=()=>new Float32Array(count);
    const shade=field(), moisture=field(), margin=field();
    const turf=blades(hash,white,grey,wear,life),nearTrees=new Map();
    function noise(x,z,salt) {
      const i=Math.floor(x),j=Math.floor(z);
      const smooth=t=>t*t*(3-2*t);
      const u=smooth(x-i),v=smooth(z-j);
      const row=b=>(1-u)*hash(i,b,salt)+u*hash(i+1,b,salt);
      return (1-v)*row(j)+v*row(j+1);
    }
    const clearings=new Map(), segments=new Map();
    const bounds=(x0,z0,x1,z1,fn)=>{
      const left=Math.max(0,Math.floor((x0-grid.x0)/step)), top=Math.max(0,Math.floor((z0-grid.z0)/step));
      const right=Math.min(cols-1,Math.floor((x1-grid.x0)/step)), bottom=Math.min(rows-1,Math.floor((z1-grid.z0)/step));
      for(let r=top;r<=bottom;r++) for(let c=left;c<=right;c++)
        fn(r*cols+c,grid.x0+(c+.5)*step,grid.z0+(r+.5)*step);
    };
    for(const {x,z,width,kind} of trees) {
      const r=(kind==='broadleaf'||kind==='pine'?3.6:2.48)*width;
      bounds(x-r,z-r,x+r,z+r,(i,a,b)=>{
        const d=Math.hypot(a-x,b-z);
        if(d<.36*width+.11+step*.71) {
          if(!nearTrees.has(i)) nearTrees.set(i,[]);
          nearTrees.get(i).push({x,z,width});
        }
        shade[i]=Math.max(shade[i],clamp(1-(d/r)**2));
      });
    }
    function reserve(x,z,r) {
      const pad=r+1.1;
      bounds(x-pad,z-pad,x+pad,z+pad,i=>{
        if(!clearings.has(i)) clearings.set(i,[]);
        clearings.get(i).push({x,z,r});
      });
    }
    for(const h of houses) if(h.door) {
      reserve(...h.door.point,1.3);
      if(h.door.landing) reserve(...h.door.landing,.95);
    }
    for(const {x,z,r} of marks)reserve(x,z,r*.35);
    for(const p of lamps) reserve(p.baseX,p.baseZ,.43);
    for(const road of roads) for(let j=1;j<road.points.length;j++) {
      const [x,z]=road.points[j-1],[a,b]=road.points[j],dx=a-x,dz=b-z;
      const radius=road.width/2,pad=radius+5;
      const distance=(px,pz)=>{
        const t=clamp(((px-x)*dx+(pz-z)*dz)/(dx*dx+dz*dz||1));
        return Math.hypot(px-x-dx*t,pz-z-dz*t)-radius;
      };
      bounds(Math.min(a,x)-pad,Math.min(b,z)-pad,Math.max(a,x)+pad,Math.max(b,z)+pad,(i,c,r)=>{
        const d=distance(c,r);
        if(d<.76+.71*step) {
          if(!segments.has(i)) segments.set(i,[]);
          segments.get(i).push(distance);
        }
        if(!road.bridge && !road.access && d>0) margin[i]=Math.max(margin[i],
          clamp(1-(d-1)/3.6)*(road.walkway ? .72 : 1));
      });
    }
    const zones={};
    for(const k of ['shore','bank','wood','verge','open']) zones[k]={cells:0,clumps:0,flowers:0};
    const counts={tuft:0,fern:0,daisy:0,gold:0,violet:0};
    const groups=new Map(), levels=[], geo={}, dummy=new THREE.Object3D();
    const seed=(x,z,k)=>hash(Math.floor(x*10),Math.floor(z*10),k);
    const roll=(x,z)=>.5+.19*Math.sin(x*.59+z*.41)+.18*Math.cos(z*.96-x*.24)+.13*Math.cos(x*1.55+z*.34);
    const water=field(), density=field();
    const nSide=Math.max(1,Math.round(step*3));
    // Both terrain modes must support the crossed roots. Compress the sampling
    // interval only at a drop, keeping the same seeds and heights across modes.
    const lip=Math.min(.30,step*.2);
    function setback(i,k) {
      return !grid.landAt(k) || grid.height(k,true)<grid.height(i,true) ||
        grid.height(k,false)<grid.height(i,false) ? lip : 0;
    }
    const coverage={sparse:0,partial:0,dense:0};
    let fingerprint=0;
    for(let i=0;i<count;i++){
      if(!grid.landAt(i)) continue;
      const c=i%cols,r=Math.floor(i/cols),x=grid.x0+(c+.5)*step,z=grid.z0+(r+.5)*step;
      const y=grid.height(i,true);
      let sum=0,n=0,bank=0;
      for(let dz=-2;dz<=2;dz++) for(let dx=-2;dx<=2;dx++) {
        const k=grid.index(c+dx,r+dz);
        if(k<0) continue;
        if(grid.landAt(k)) {sum+=grid.height(k,true);n++;}
        else bank=Math.max(bank,clamp(1-Math.abs(y-grid.height(k,true))/1.8));
      }
      water[i]=bank*clamp(1-grid.wetDistance[i]/8);
      const low=clamp((sum/n-y)*.9), steep=clamp(grid.slope[i]/32);
      moisture[i]=clamp(.19+.81*water[i]+.28*low+.25*shade[i]-.24*steep);
      if(grid.paved[i] || grid.occupied[i] || grid.slope[i]>44) continue;
      const k=i*XSNearviewMaterialCover.classes,w=grid.materialWeights;
      const green=clamp(w[k+1]+w[k+2]+.58*w[k+3]);
      const zone=water[i]>.15 ? 'shore' : grid.wetDistance[i]<=5 ? 'bank' :
        margin[i]>.32 ? 'verge' : shade[i]>.24 ? 'wood' : 'open';
      const stat=zones[zone];
      stat.cells++;
      const riverEdge=clamp(1-grid.wetDistance[i]/7);
      const drift=noise(x/15,z/15,32101)-.5;
      const strength=.14+.26*green+.235*drift+.23*shade[i]+.23*riverEdge+.19*water[i]+.33*margin[i]+.20*moisture[i]-.18*steep;
      const tile=tiles.get(Math.floor(x/tileMetres)*tileMetres+','+Math.floor(z/tileMetres)*tileMetres);
      if(!tile) continue;
      if(!groups.has(tile)) groups.set(tile,{locations:[],looks:[],growth:[],...Object.fromEntries(types.map(t=>[t,[]]))});
      const list=groups.get(tile);
      const baseY=grid.height(i,opt.terrain==='sculpt');
      const bloom=seed(x,z,452)<(.11+.35*margin[i]+.24*riverEdge+.14*moisture[i])*(1-.52*shade[i]);
      const hue=roll(x*.37+9,z*.58);
      const flower=(water[i]>.24 && hue>.43 || shade[i]>.64) ? 'violet' : hue<.52 ? 'daisy' : 'gold';
      // Jitter one root in each short interval. Evaluate the growth field per
      // root, never decide the fate of an entire 2 m terrain cell at once.
      const left=setback(i,grid.index(c-1,r)),right=setback(i,grid.index(c+1,r));
      const top=setback(i,grid.index(c,r-1)),bottom=setback(i,grid.index(c,r+1));
      const gx0=Math.round((x-step*.5)*nSide/step),gz0=Math.round((z-step*.5)*nSide/step);
      const deep=clamp(.9*moisture[i]+.45*shade[i]+.2*green);
      const nearest=nearTrees.get(i),clear=clearings.get(i),roadsHere=segments.get(i);
      let accepted=0;
      for(let row=0;row<nSide;row++) for(let col=0;col<nSide;col++) {
        const gx=gx0+col,gz=gz0+row;
        const a=x-step*.5+left+(col+.12+.76*hash(gx,gz,51327))*(step-left-right)/nSide;
        const b=z-step*.5+top+(row+.12+.76*hash(gx,gz,91023))*(step-top-bottom)/nSide;
        const patch=.50*noise(a/6.4,b/6.4,70121)+.34*noise(a/2.25,b/2.25,6043)+.16*noise(a/.86,b/.86,90296);
        let edge=1;
        if(clear) for(const p of clear)
          edge=Math.min(edge,clamp((Math.hypot(a-p.x,b-p.z)-p.r-.3)/.8));
        const cover=edge*clamp(strength+2.46*(patch-.51));
        if(hash(gx,gz,25467)>=cover || roadsHere?.some(d=>d(a,b)<.76) || blocked(a,b)) continue;
        if(nearest && nearest.some(p=>(p.x-a)**2+(p.z-b)**2<(.36*p.width+.11)**2)) continue;
        const tuft=hash(gx,gz,903497);
        const heat=clamp(.81-.77*deep+.21*drift+.29*(hue-.5)+.19*(tuft-.5));
        const tall=clamp(.24+.25*drift+1.42*(patch-.5)+.26*green+.14*deep+.15*margin[i]);
        const h=(.105+.46*tall)*(.59+.71*tuft)*(1-.2*steep)*(.55+.45*edge);
        list.locations.push(a-tile.x,baseY,b-tile.z,h);
        list.looks.push(hash(gx,gz,6011)*255,hash(gx,gz,91931)*255,tuft*255,heat*255);
        if(opt.surface==='material') list.growth.push(Math.round(255*cover));
        accepted++;
        counts.tuft++;
        stat.clumps++;
        fingerprint=(Math.imul(fingerprint,31)+Math.round(a*100)*37+Math.round(b*100)*131+Math.round(h*1000))>>>0;
        // A flower or fern emerges from a supported patch, never from bare soil.
        if(cover<.32 || Math.abs(a-x)>.79 || Math.abs(b-z)>.79) continue;
        const accent=hash(gx,gz,314597);
        const flowering=bloom && accent<.18;
        if(!flowering && accent> .009+.043*shade[i]+.016*water[i]) continue;
        const kind=flowering ? flower : 'fern';
        const size=.76+.32*hash(gx,gz,14173);
        dummy.position.set(a-tile.x,baseY,b-tile.z);
        dummy.scale.set(size,flowering ? Math.max(size,(h*.82+.08)/.4) : .85*size,size);
        dummy.rotation.y=Math.floor(hash(gx,gz,956113)*4)*Math.PI/2;
        dummy.updateMatrix();
        list[kind].push(dummy.matrix.clone());
        stat.clumps++; counts[kind]++;
        if(flowering) stat.flowers++;
        fingerprint=(Math.imul(fingerprint,31)+types.indexOf(kind))>>>0;
      }
      density[i]=accepted/(nSide*nSide);
      coverage[density[i]<.15 ? 'sparse' : density[i]>.65 ? 'dense' : 'partial']++;
    }

    for(const [tile,lists] of groups){
      const g=new THREE.Group();
      g.position.set(tile.x,0,tile.z);
      tile.group.add(g);
      const bladesGeo=turf.add(g,lists.locations,lists.looks);
      const growth=new Uint8Array(lists.growth);
      for(const kind of types) {
        const list=lists[kind];
        if(!list.length) continue;
        geo[kind] ||= model(kind,Batch,grey,white);
        const mesh=new THREE.InstancedMesh(geo[kind],material,list.length);
        const tones=[0xffffff,0xdee8ca,0xf5f2d3,0xc3dfec].map(c=>new THREE.Color(c));
        list.forEach((m,i)=>{
          mesh.setMatrixAt(i,m);
          if(!white && kind==='fern') mesh.setColorAt(i,tones[i%4]);
        });
        mesh.name='meadow-'+kind;
        mesh.receiveShadow=true;
        mesh.computeBoundingSphere();
        g.add(mesh);
      }
      if(bladesGeo) {
        const sphere=bladesGeo.boundingSphere;
        levels.push({g,bladesGeo,growth,x:tile.x+sphere.center.x,y:sphere.center.y,z:tile.z+sphere.center.z,r:sphere.radius});
      }
    }
    function update(eyeX,eyeZ,eyeY) {
      for(const tile of levels) {
        const dist=Math.hypot(eyeX-tile.x,eyeZ-tile.z,eyeY-tile.y)-tile.r;
        tile.g.visible=dist<90;
        for(const mesh of tile.g.children)
          mesh.visible=mesh.name==='meadow-blades' || dist<52;
      }
    }
    function paint(canvas,layer){
      const ctx=canvas.getContext('2d');
      canvas.width=cols; canvas.height=rows;
      const data=ctx.createImageData(cols,rows);
      const mask={moisture,shade,margin,density}[layer];
      const tint=layer==='moisture' ? [30,111,143] : [43,104,58];
      for(let i=0;i<count;i++) {
        const rgb=!grid.landAt(i) ? [160,203,218] : grid.occupied[i] || grid.paved[i] ? [179,175,163] :
          tint.map((v,j)=>[243,239,209][j]*(1-mask[i])+v*mask[i]);
        data.data.set([...rgb,255],4*i);
      }
      ctx.putImageData(data,0,0);
    }
    function contact(stamp) {
      for(const level of levels) {
        const roots=level.bladesGeo.attributes.rootHeight.array;
        const offset=level.g.position;
        for(let j=0;j<level.growth.length;j++)
          stamp(roots[j*4]+offset.x,roots[j*4+2]+offset.z,.84,46,level.growth[j]/255);
        level.growth=null;
      }
    }
    const maskBytes=shade.byteLength+moisture.byteLength+margin.byteLength+density.byteLength;
    return {update,paint,contact,dispose:turf.dispose,textureBytes:turf.bytes,stats:{zones,counts,coverage,fingerprint,maskBytes}};
  }
  return {create};
})();
