/* Small garden boundaries, with gaps for mapped lanes, bridges and door links. */
window.XSNearviewVerges = (() => {
  'use strict';
  // Permanent traces of use are independent of the two movable prop layers.
  // Choose a real, unobstructed edge of each parcel. There are no camera inputs.
  function springEdges({grid,hash,blocked,builtAt,trees,lowPlants,sculpt,clear,obstacles,reserved,record},
    batch,white,grey,counts) {
    const {houses}=grid.pack;
    const marks=[], sites=[];
    Object.assign(counts,{thresholds:0,herbBeds:0,drains:0,climbers:0,hedges:0,fernBanks:0,fernClumps:0});
    const ground=(x,z)=>grid.ground(x,z,sculpt);
    const dry=(x,z)=>grid.landAt(grid.at(x,z))&&!builtAt(x,z)&&!grid.paved[grid.at(x,z)];
    // Restrict spacing tests to neighbours, also across the 64 m tile seams.
    const bins=new Map(),cell=(x,z)=>Math.floor(x/4)+8192*Math.floor(z/4);
    for(const p of [...trees,...lowPlants]){
      const key=cell(p.x,p.z);
      if(!bins.has(key))bins.set(key,[]);
      bins.get(key).push({x:p.x,z:p.z,r:p.width?p.width*.42:p.r*.81});
    }
    function isFree(x,z,r){
      if(reserved(x,z,r)||obstacles.some(p=>(x-p.x)**2+(z-p.z)**2<(p.r+r)**2))return false;
      const k=cell(x,z);
      for(let j=-1;j<2;j++)for(let i=-1;i<2;i++)
        if(bins.get(k+i+j*8192)?.some(p=>(x-p.x)**2+(z-p.z)**2<(p.r+r)**2))return false;
      return true;
    }
    function local(x,z,dx,dz){
      return (u,h,v,w,t,d,color)=>{
        const start=batch.positions.length;
        batch.box(0,h+t/2,0,w,t,d,white?grey:color,false);
        for(let j=start;j<batch.positions.length;j+=3){
          const a=batch.positions[j]+u,b=batch.positions[j+2]+v;
          const nx=batch.normals[j],nz=batch.normals[j+2];
          batch.positions[j]=x+a*dx-b*dz;
          batch.positions[j+2]=z+a*dz+b*dx;
          batch.normals[j]=nx*dx-nz*dz;
          batch.normals[j+2]=nx*dz+nz*dx;
        }
      };
    }
    const stone=[0x877e6a,0x968f7e,0x787869,0xaca38e,0x868572];
    const greens=[0x4a7545,0x698e42,0x8fab52,0x4f8347,0x749950];
    for(const h of houses){
      const id=h.index,seed=hash(id,31,967);
      if(h.door){
        const [x,z]=h.door.point,[a,b]=h.door.outward;
        // Wear runs only as far as a real landing, or the immediate doorstep.
        const landing=h.door.landing;
        const far=landing?Math.min(3,Math.hypot(landing[0]-x,landing[1]-z)):1.12+.63*seed;
        let y=h.base;
        for(let j=.16;j<=Math.max(1,far);j+=.27){
          const X=x+a*j,Z=z+b*j,base=grid.ground(X,Z,true);
          if(!grid.landAt(grid.at(X,Z))||Math.abs(base-y)>.43)break;
          if(!grid.paved[grid.at(X,Z)]&&!blocked(X,Z)){
            marks.push({x:X,z:Z,r:.73+seed*.42-.12*j,power:.83});
            if(j<.33){counts.thresholds++;record?.('thresholds',X,Z);}
          }
          y=base;
        }
      }
      if(seed<.17||h.role==='utility')continue;
      const ring=h.rings[0],edges=[];
      for(let j=1;j<ring.length;j++){
        const [a,b]=ring[j-1],[c,d]=ring[j],len=Math.hypot(c-a,d-b);
        if(len>2.55)edges.push({a,b,dx:(c-a)/len,dz:(d-b)/len,len,order:hash(id,j,56317)});
      }
      edges.sort((a,b)=>a.order-b.order);
      for(const {a,b,dx,dz,len,order} of edges){
        const along=len*.5+(len-2.5)*(order-.5)*.65,ax=a+along*dx,az=b+along*dz;
        const sign=builtAt(ax-.61*dz,az+.61*dx,h)?-1:1;
        const vx=dx*sign,vz=dz*sign;
        const anchor=(s,t)=>[ax+s*vx-t*vz,az+s*vz+t*vx];
        const [x,z]=anchor(0,.87);
        if(!builtAt(...anchor(0,-.56),h)||!dry(x,z)||!clear(x,z))continue;
        const base=ground(x,z);
        if(Math.abs(grid.ground(x,z,true)-h.base)>.44)continue;
        const n=len>4.4&&order>.26?5:3;
        const points=Array.from({length:n},(_,i)=>anchor((i-(n-1)/2)*.54,.87));
        if(!points.every(([u,v])=>dry(u,v)&&clear(u,v)&&isFree(u,v,.46)&&
          Math.abs(grid.ground(u,v,true)-grid.ground(x,z,true))<=.21&&
          [-.36,.36].every(d=>dry(u-vz*d,v+vx*d)&&!blocked(u-vz*d,v+vx*d))))continue;
        const wet=grid.wetDistance[grid.at(x,z)]<8;
        const kind=wet||seed<.36?'drains':seed<.59?'herbBeds':seed<.8?'climbers':'hedges';
        if(sites.some(s=>Math.hypot(s.x-x,s.z-z)<(s.kind===kind?15:4)))continue;
        sites.push({x,z,kind});counts[kind]++;record?.(kind,x,z);
        const box=local(x,z,vx,vz), H=1.48+.68*order;
        for(const [i,[u,v]] of points.entries()){
          const q=(i-(n-1)/2)*.54,y=ground(u,v), r=hash(id,i,823);
          const tone=stone[Math.floor(r*stone.length)];
          obstacles.push({x:u,z:v,r:.42});
          marks.push({x:u,z:v,r:.59,power:.47});
          if(kind==='drains'){
            box(q,y-.13,0,.53,.16,.41,0x666657);
            for(const side of [-1,1])box(q,y-.15,side*.21,.531,.245,.085,tone);
            if(r>.72)box(q,y+.09,0,.477,.058,.52,0x9b978a);
            else box(q,y+.029,.012,.511,.009,.29,0x56685c);
          }else if(kind==='herbBeds'){
            box(q,y-.24,0,.54,.396,.66,0x725839);
            for(const side of [-1,1])box(q,y-.23,side*.32,.534,.451,.087,tone);
            for(let t=0;t<3;t++){
              const cx=q+(t-1)*.16,cz=.117*Math.sin(t*4+i),hgt=.13+.18*hash(i+t,id,864);
              box(cx,y+.15,cz,.057,hgt,.061,greens[(t+i)%4]);
              for(const sign of [-1,1])box(cx+.056*sign,y+.116+hgt*.63,cz,.128,.068,.129,greens[(i+t+2)%5]);
            }
          }else if(kind==='climbers'){
            // Open cane lattice, tied to its own uprights. Leave occasional bare bays.
            if(i%2===0)box(q,y-.08,0,.058,base+H-y+.17,.056,0x9d7549);
            if(i<n-1)for(const f of [.32,.63,.96])box(q+.27,base+H*f,0,.548,.045,.053,0x96724a);
            if(i%2===1||r<.15)continue;
            const height=(base+H-y)*(.66+.36*r);
            for(let k=0;k<9;k++){
              const d=.075*Math.sin(k*.83+i), yy=y+height*k/9;
              box(q+d,yy,.052,.088,height/9+.025,.071,greens[k%3]);
              box(q+d+(k%2?-.078:.078),yy+.02,.084,.202,.122,.164,greens[(i+k)%5]);
              if(k>4&&r>.77)box(q+d,yy,.177,.086,.136,.068,0xb0a2bf);
            }
          }else{
            const high=.34+.39*r;
            box(q,y-.13,0,.532,.32,.52,tone);
            box(q,y+.17,0,.52,high,.42,greens[i%2]);
            box(q+.048,y+high+.16,.027,.372,.129,.36,greens[2+i%3]);
          }
        }
        break;
      }
    }
    // Stable fixtures have a narrow worn approach. Exclude it from the
    // seasonal prop pressure map so changing density never erases the path.
    const fixed=grid.pack.id==='mingyuewan' ?
      [[-212.53,4750.05,-210.34,4748.88],[-275.01,4747.39,-276.09,4747.54]] :
      grid.pack.id==='jiangdong' ? [[6381.55,-2205.19,6379.75,-2207.65]] : [];
    for(const [x,z,u,v] of fixed){
      const n=Math.ceil(Math.hypot(x-u,z-v)*4);
      for(let j=0;j<=n;j++){
        const a=x+(u-x)*j/n,b=z+(v-z)*j/n;
        if(!dry(a,b))break;
        marks.push({x:a,z:b,r:.81-.11*j/n,power:.79});
      }
    }
    // Vary the reach and density of fern banks with the actual water boundary.
    if(!houses.length)for(const {x,z,width} of trees){
      const i=grid.at(x,z), r=hash(x,z,3071);
      const bank=grid.wetDistance[i]<=16;
      // Fronds follow cool hollows in small patches. Leave sunlit stretches open.
      const thicket=Math.sin(x*.163+z*.098)+Math.cos(z*.27-x*.051);
      if(grid.slope[i]>20 || (bank?r>.35:r>.57||thicket<.05))continue;
      const dx=Math.cos(r*21),dz=Math.sin(r*21),u=x+dx*width*.92,v=z+dz*width*.92;
      if(!dry(u,v)||!isFree(u,v,.39))continue;
      const box=local(u,v,dx,dz), y=ground(u,v);
      if(!bank){
        for(let k=-1;k<=1;k++){
          const px=u+dx*k*.51,pz=v+dz*k*.51,base=ground(px,pz);
          if(!dry(px,pz)||Math.abs(y-base)>.21||!isFree(px,pz,.26))continue;
          const h=.29+hash(i,k,379)*.32;
          box(k*.51,base-.12,0,.13,h,.15,0x405e36);
          for(const side of [-1,1])for(let n=0;n<3;n++){
            const l=.08+n*.109;
            box(k*.51+side*l,base+h*(.37+n*.19),side*l*.43,.157,.146,.143,
              [0x40683f,0x5d8343,0x87a64e][n]);
            box(k*.51,base+h*(.26+n*.18),-side*l,.101,.135,.157,
              [0x366038,0x507d40,0x72954b][n]);
          }
        }
        counts.fernClumps++;record?.('fernClumps',u,v);
        obstacles.push({x:u,z:v,r:.78});
        continue;
      }
      for(let k=-2;k<=2;k++){
        const X=u+dx*k*.24,Z=v+dz*k*.24;
        if(!dry(X,Z)||Math.abs(y-ground(X,Z))>.21)continue;
        const h=.13+.21*hash(i,k,432), top=ground(X,Z)+h;
        box(k*.24,top-h-.13,0,.297,h+.13,.37,stone[(k+2)%5]);
        if(k%2===0)box(k*.24,top-.018,0,.25,.06,.29,0x70864b);
        else for(const sign of [-1,1]){
          box(k*.24,top-.09,sign*.16,.072,.29,.084,greens[k+1]);
          box(k*.24,top+.12,sign*.21,.113,.095,.195,greens[k+3]);
        }
      }
      counts.fernBanks++;record?.('fernBanks',u,v);
      obstacles.push({x:u,z:v,r:.68});
    }
    return marks;
  }

  function edges({grid,opt,Batch,grey,hash,material,blocked,builtAt,lamps,trees,lowPlants,obstacles,marks,reserved},root) {
    const counts = {fenceBays:0,wallBays:0,gardenPlants:0,planters:0};
    const batch = new Batch(), white = opt.surface==='white', sculpt = opt.terrain==='sculpt';
    const segments = [];
    for (const road of grid.pack.roads) for (let i=1;i<road.points.length;i++) {
      const [x,z]=road.points[i-1], [ex,ez]=road.points[i], length = Math.hypot(ex-x,ez-z);
      if (length>.01) segments.push({x,z,length,dx:(ex-x)/length,dz:(ez-z)/length,road});
    }
    const entries = grid.pack.houses.filter(h=>h.door).map(h=>h.door.point);
    const clear = (x,z) => {
      if (reserved(x,z,.38)||!grid.landAt(grid.at(x,z)) || blocked(x,z) ||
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
            for(let k=0;k<6;k++){
              const ht=.67+.09*hash(j,k,913);
              place(u-.345+k*.159,top+.027+ht/2,-.032,.079,ht,.056,
                (j+k)%3===0 ? 0x725944 : 0x614a37);
            }
          }
          if (r>.33) {
            const [a,b]=point(u,.48);
            if (!clear(a,b)) continue;
            const y=grid.ground(a,b,sculpt);
            if(Math.abs(y-hi)>.21) continue;
            counts.gardenPlants++;
            // Let a few sprays tip over the boundary, away from the mapped walk.
            if(r>.847){
              const hue=r<.914?0xebead1:0xb5a6c4;
              for(let k=0;k<5;k++){
                const v=.46-.156*k,h=top+(stone?.21:.73)+.104*Math.sin(k*.91);
                place(u-.14+.067*k,h,v,.31,.217,.253,k%2?0x688944:0x507946);
                if(k>=3){
                  place(u-.163+.065*k,h-.131,v-.059,.19,.16,.17,hue);
                  place(u-.163+.065*k,h-.263,v-.059,.125,.129,.114,hue);
                }
              }
              if(!stone)place(u-.14,y+.63,.46,.085,1.3,.09,0x5c7738);
            }
            obstacles.push({x:a,z:b,r:.54});
            for(let k=0;k<5;k++) {
              const v=hash(Math.floor(b)+k,j+side,91), h=.43+v*.48;
              place(u-.365+.18*k,y+h*.46,.49+.11*Math.sin(k),.27,h+.11,.31,
                [0x4e693b,0x68883e,0x6b803e,0x799849,0x566f38][k]);
              if(v>.48){
                const sx=u-.365+.18*k,sz=.49+.11*Math.sin(k);
                place(sx+.055,y+h+.033,sz,.187,.112,.217,v>.82?0x96af57:0x789948);
                place(sx-.038,y+h*.73,sz-.169,.135,.137,.169,0x638647);
              }
              if(r>.75&&v>.56) place(u-.36+.18*k,y+h+.114,.49+.11*Math.sin(k),.072,.067,.074,k%3?0xf3d9a7:0xd99c6e);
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
      if (seed<.73) continue;
      const sign=seed>.85 ? -1 : 1;
      for (const side of [sign,-sign]) {
        const along=side*(door.width*.5+.57);
        const x=a+(dx*.53-along*dz)/len,z=b+(dz*.53+along*dx)/len;
        const y=grid.ground(x,z,sculpt);
        if (reserved(x,z,.33)|| Math.abs(y-house.base)>.41 || lamps.some(l=>Math.hypot(x-l.baseX,z-l.baseZ)<.64) ||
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
    marks.push(...springEdges({grid,hash,blocked,builtAt,trees,lowPlants,sculpt,clear,obstacles,reserved,record:opt.recordSite},batch,white,grey,counts));
    const mesh=batch.add(root,material);
    if(mesh){mesh.castShadow=mesh.receiveShadow=true;mesh.name='gardenBoundary';}
    return counts;
  }

  function groundFinish(material,grid,trees,meadow,wear,life,marks) {
    // One shared contact map, with no tile border seams. Bake small-scale occlusion
    // around trunk feet and wall edges, leaving directional shadows to the sun.
    const T=THREE, w=(grid.x1-grid.x0)*2,h=(grid.z1-grid.z0)*2;
    const texels=new Uint8Array(w*h*4);
    function stamp(x,z,r,intensity,growth=0) {
      const u=(x-grid.x0)*2-.5, v=(z-grid.z0)*2-.5, d=r*2;
      for(let j=Math.max(0,Math.ceil(v-d));j<=Math.min(h-1,v+d);j++) {
        for(let i=Math.max(0,Math.ceil(u-d));i<=Math.min(w-1,u+d);i++) {
          const amount=Math.max(0,1-((u-i)**2+(v-j)**2)/(d*d));
          const k=4*(j*w+i);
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
    for(const {x,z,r,power} of marks){
      const u=(x-grid.x0)*2-.5,v=(z-grid.z0)*2-.5,d=r*2;
      for(let j=Math.max(0,Math.ceil(v-d));j<=Math.min(h-1,v+d);j++)
        for(let i=Math.max(0,Math.ceil(u-d));i<=Math.min(w-1,u+d);i++){
          const k=(j*w+i)*4+2;
          texels[k]=Math.max(texels[k],Math.round(255*power*Math.max(0,1-((u-i)**2+(v-j)**2)/(d*d))));
        }
    }
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
      const index=grid.at(grid.x0+(i+.5)/2,grid.z0+(j+.5)/2);
      texels[(j*w+i)*4+3]=Math.round(255*Math.max(0,1-grid.wetDistance[index]/6));
    }
    const contact=new T.DataTexture(texels,w,h,T.RGBAFormat);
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
          float row = (site.z-1.-.42*sin(site.x*.086+site.z*.025))*.25;
          float ridge = floor(4.*smoothstep(.04,.43,abs(fract(row+.5)-.5)))*.25;
          float path = 1.-smoothstep(.012,.027,abs(fract((site.x+.2*site.z)/19.)-.5));
          float fade = 1.-smoothstep(95.,270.,length(vViewPosition));
          diffuseColor.rgb *= 1.+fieldMask*fade*(vec3(.086,.121,.038)-ridge*.23-path*.14);
          vec4 surroundings=texture2D(contactMap,vMapUv);
          vec2 understory=surroundings.rg;
          float wet=surroundings.a*(.75+.25*patchTone);
          diffuseColor.rgb*=1.-wet*vec3(.36,.23,.16);
          vec2 usage=texture2D(wearMap,vMapUv).rg*life;
          float traffic=max(usage.r,surroundings.b);
          understory.g*=1.-traffic;
          float grass=understory.g*step(max(ax.x,ax.z),ax.y);
          diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.174,.273,.082),vec3(.062,.168,.067),min(1.,understory.r*2.3+wet*.65))*(1.+nearDetail*light),grass*.65);
          diffuseColor.rgb*=1.-understory.r;
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.339,.257,.152)*(1.+light),surroundings.b*.76);
          diffuseColor.rgb*=1.-usage.r*vec3(.10,.19,.23);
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
