/* Regional plant forms, inferred from continuous cover, relief and exposure.
   A planting position is a design choice, never a surveyed tree or tea plot. */
window.XSNearviewVegetation = (() => {
  'use strict';
  const T = THREE, clamp = v => Math.min(1,Math.max(0,v));
  const kinds = ['broadleaf','sapling','pine','fruit','loquat','loquatB','tea','shrub','reed'];
  const woody = new Set(kinds.slice(0,6));

  function prototype(kind, Batch, white, grey, hash, near=false) {
    const batch = new Batch();
    // One occupancy lattice per prototype, shared by every instance. Crown masses
    // use coarser multiples of the branch pitch. Only exposed faces survive.
    const pitch={broadleaf:.20,pine:.20,fruit:.16,sapling:.16,loquat:.12,loquatB:.12,tea:.10,shrub:.10,reed:.10}[kind];
    // Each model fits in a signed 128-cell span on all three axes.
    const cells=new Map(), key=(x,y,z)=>x+128*y+16384*z;
    const set=(x,y,z,c)=>cells.set(key(x,y,z),{p:[x,y,z],c});
    const box = (x,y,z,w,h,d,color) => {
      const unit=w<.3 ? 1 : kind==='broadleaf' || kind==='pine' ? 3 : 2;
      const scale=unit*pitch;
      const [a,b,c]=[w,h,d].map(v=>Math.max(1,Math.round(v/scale)));
      const start=[x,y,z].map((v,i)=>Math.round(v/scale-[a,b,c][i]*.5)*unit);
      for(let i=0;i<a;i++) for(let j=0;j<b;j++) for(let k=0;k<c;k++) {
        const X=start[0]+i*unit,Y=start[1]+j*unit,Z=start[2]+k*unit;
        const roll=hash(X+Y*83,Z,9874);
        const corner=(i===0||i===a-1)&&(k===0||k===c-1);
        if (corner && a>=3 && c>=3 && roll<.35) continue;
        const shade=roll<.16 ? .82 : roll>.87 ? 1.18 : 1;
        const tone=new T.Color(color).multiplyScalar(shade).getHex();
        for(let u=0;u<unit;u++) for(let v=0;v<unit;v++) for(let r=0;r<unit;r++)
          set(X+u,Y+v,Z+r,tone);
        if (near && unit>1 && roll>.84) {
          const side=i===0 ? -1 : i===a-1 ? unit : 0;
          set(X+side,Y+unit-1,Z+1,color);
          if (j===b-1) set(X,Y+unit,Z+1,tone);
        }
      }
    };
    // Trace joints one axis at a time so even diagonal branches share full faces.
    function stem(x,y,z,tx,ty,tz,diameter,tip,color) {
      const start=[x,y,z].map(v=>Math.floor(v/pitch));
      const end=[tx,ty,tz].map(v=>Math.floor(v/pitch));
      const steps=Math.max(1,...end.map((v,i)=>Math.abs(v-start[i])));
      const pos=start.slice();
      for(let j=0;j<=steps;j++) {
        const w=Math.max(1,Math.round((diameter+(tip-diameter)*j/steps)/pitch));
        for (const axis of [1,0,2]) {
          const value=Math.round(start[axis]+(end[axis]-start[axis])*j/steps);
          if (pos[axis]===value && (j || axis!==1)) continue;
          pos[axis]=value;
          for(let u=0;u<w;u++) for(let v=0;v<w;v++)
            set(pos[0]+u-Math.floor(w/2),pos[1],pos[2]+v-Math.floor(w/2),color);
        }
      }
    }
    if (kind === 'broadleaf') {
      // Offset forks and openings in the lower canopy keep sky visible from the lane.
      stem(0,-.16,0,.1,.62,0,.66,.44,0x65503d);
      stem(.1,.56,0,-.08,2.7,.06,.45,.34,0x7e6550);
      stem(-.08,2.47,.06,-1.57,4.22,-.55,.32,.15,0x69533e);
      stem(-.08,2.52,.06,.48,5.06,-.33,.31,.17,0x846b4b);
      stem(.1,3.17,-.04,1.95,4.64,.21,.25,.13,0x795e45);
      stem(-.52,3.05,-.1,-.37,4.43,1.74,.22,.11,0x71553e);
      box(-1.56,4.32,-.56,2.44,1.23,2.18,0x3c7046);
      box(-2.35,4.83,.14,1.54,.95,1.6,0x618c48);
      box(-1.12,5.33,-.83,2.37,1.44,2.67,0x608a46);
      box(-1.43,5.07,-2,1.38,.93,1.01,0x78a34c);
      box(-.41,4.65,1.55,2.21,1.28,1.95,0x46774b);
      box(-1.14,5.42,1.54,1.72,.99,1.66,0x83a852);
      box(1.6,4.79,.34,2.7,1.33,2.16,0x487946);
      box(1.29,5.38,-1.03,1.91,1.55,2.41,0x69974a);
      box(2.35,5.65,.1,1.33,.91,1.65,0x86ad52);
      box(.84,5.85,1.2,2.43,1.29,2.03,0x6c9a4f);
      box(-.09,6.26,-.15,2.86,1.12,2.67,0x78a24e);
      box(-1.51,6.38,-.66,1.54,.85,1.29,0x95b758);
      box(.33,6.93,-.48,1.95,.88,1.32,0x8db657);
      box(-.49,6.91,.34,1.15,.51,1.49,0x7cad48);
      box(.72,7.34,-.57,.96,.54,.98,0x9fbf62);
      box(.56,6.63,1.59,1.26,.66,1.14,0x8baa52);
    } else if (kind === 'pine') {
      stem(0,-.14,0,.21,4.4,.09,.41,.25,0x885c40);
      stem(.21,4.23,.09,-.16,8.32,.04,.26,.1,0xa2734e);
      for (let j=0;j<5;j++) {
        const scale=1-j*.12, h=3.24+j*1.02;
        const x=Math.cos(j*2.42)*1.47*scale, z=Math.sin(j*2.42)*1.47*scale;
        stem(.12-j*.04,h-.85,.05,x,h+.1,z,.19*scale,.085,0x705641);
        box(x,h,z,2.63*scale,.81,2.26*scale,0x2f644b);
        box(x*.81,h+.58,z*.82,1.97*scale,.66,1.84*scale,j%2 ? 0x639255 : 0x507e4a);
      }
      box(-.15,7.91,.11,1.65,.98,1.74,0x44794d);
      box(-.21,8.59,.21,.92,.8,1.03,0x76a45d);
    } else if (kind === 'fruit') {
      stem(0,-.12,0,.09,1.32,-.1,.27,.19,0x7a5840);
      stem(.06,1.02,-.08,-1.12,2.08,.2,.22,.08,0x675038);
      stem(.06,1.14,-.07,.99,2.28,.39,.18,.1,0x74593c);
      box(-.97,2.18,.21,1.75,1.13,1.83,0x407646);
      box(.86,2.34,.32,1.92,1.47,1.72,0x498344);
      box(-.03,2.64,-.78,2.61,1.18,1.55,0x527c39);
      box(-.73,2.97,.36,1.58,.87,1.62,0x7ea442);
      box(.69,3.29,-.27,1.68,.78,1.94,0x729b3b);
      box(.1,2.7,1.03,1.55,.71,1.22,0x6c9d42);
      box(-.36,3.49,-.2,1.54,.58,1.31,0x99b74e);
    } else if (kind==='loquat'||kind==='loquatB') {
      // Forking trunk, evergreen fans and lime tips. Fruit hangs below terminal shoots.
      const tall=kind==='loquatB', fork=tall?1.5:1.04;
      stem(0,-.15,0,.08,fork+.24,.04,.32,.18,0x705540);
      const shoots=tall ? [[-.8,.61,.73],[.87,.83,.69],[-1.17,1.27,-.34],
        [.91,1.4,-.85],[.33,1.75,.22],[-.44,2.01,-.23]] :
        [[1.38,.84,.32],[-1.16,.73,.62],[-.15,1.14,1.18],[-.82,1.15,-.82],
        [.85,1.34,-.94],[-.32,1.59,.1],[.45,1.8,.12]];
      const leaves=[0x315f45,0x3b6c48,0x42734f,0x578744,0x81a54e,0x9ab953];
      for(const [j,[x,h,z]] of shoots.entries()){
        const y=fork+h, facing=Math.atan2(z,x), a=Math.cos(facing), c=Math.sin(facing);
        const ax=x*.53,az=z*.53;
        stem(.08,fork,.04,ax,y-.45,az,.185,.13,0x725439);
        stem(ax,y-.45,az,x,y,z,.135,.09,0x7b6045);
        box(x,y,z,1.35,.69,1.21,leaves[j%3]);
        box(x-.12*a,y+.40,z-.12*c,1.22,.48,1.18,leaves[3+j%2]);
        box(x-.23*a,y+.67,z-.23*c,.68,.25,.70,leaves[4+j%2]);
        if(!near)continue;
        for(let k=-2;k<=2;k++){
          const u=Math.cos(facing+.83*k),v=Math.sin(facing+.83*k),dy=k%2?.07:-.06;
          stem(x,y+.19,z,x+u*.84,y+dy,z+v*.84,.14,.12,leaves[2+(j+k+4)%2]);
          stem(x+u*.84,y+dy,z+v*.84,x+u*.91,y+dy-.23,z+v*.91,.11,.08,leaves[(k+j+4)%3]);
          if(k===0||k===-2)
            stem(x+.41*u,y+.38,z+.41*v,x+.84*u,y+.49,z+.84*v,.13,.09,leaves[4+j%2]);
        }
        if(j>=(tall?3:5))continue;
        const fx=Math.floor((x+.51*a)/pitch),fz=Math.floor((z+.51*c)/pitch),fy=Math.floor(y/pitch);
        stem(x,y,z,(fx+.5)*pitch,y,(fz+.5)*pitch,.1,.09,0x6b7840);
        for(let t=1;t<=4;t++)set(fx,fy-t,fz,0x667636);
        set(fx,fy-4,fz,0x99b047);
        set(fx,fy-5,fz,0xa5b74c);
        set(fx+1,fy-4,fz,0x839d3e);
        set(fx,fy-5,fz+1,0xb0bf59);
      }
    } else if (kind==='sapling') {
      stem(0,-.15,0,-.12,2.05,.06,.26,.16,0x756248);
      for(let i=0;i<6;i++){
        const r=i===5?.18:1.18-i*.11, u=r*Math.sin(i*2.44),v=r*Math.cos(i*2.44);
        const h=2.45+.41*i;
        stem(-.12,1.73,.06,u,h,v,.15,.09,0x796449);
        box(u,h,v,1.48,.87,1.52,[0x507c4b,0x699345,0x749b4c][i%3]);
        box(u+.08,h+.51,v,1.11,.51,1.07,i<3?0x8daa55:0xa3bd65);
        if(near)box(u+.14,h+.78,v,.5,.23,.58,0xb6cb70);
      }
    } else if (kind==='tea') {
      box(0,.21,0,1.84,.52,.74,0x315c40);
      box(0,.51,0,2.01,.44,.99,0x427446);
      box(.05,.74,.02,1.84,.26,.84,0x659343);
      for(let i=-2;i<=2;i++){
        const z=.11*Math.sin(i*5);
        box(.39*i,.86,z,.43,.14,.53,i%2?0x87ad4c:0x93b656);
        if(near)box(.39*i+.07,.98,z+.06,.18,.10,.14,0xaec65c);
      }
    } else if (kind === 'shrub') {
      box(-.24,.22,.13,.63,.51,.6,0x4e793d);
      box(.22,.31,-.09,.65,.72,.65,0x76963e);
      box(-.23,.6,-.13,.52,.4,.55,0x8cac51);
      box(.19,.78,-.08,.41,.27,.42,0x9eb854);
      if(near)for(let k=0;k<6;k++){
        const a=k*2.39,x=Math.cos(a),z=Math.sin(a),h=.39+.18*(k%3);
        stem(0,.35,0,x*.55,h,z*.5,.1,.08,0x50723c);
        stem(x*.55,h,z*.5,x*.61,h+.13,z*.54,.08,.08,k%2?0xa9bf58:0x86aa55);
      }
    } else {
      const colors=[0x547e4f,0x86a851,0xa5bd68,0x659162];
      for (let j=0;j<9;j++) {
        const dx=Math.cos(2.4*j), dz=Math.sin(2.4*j), r=.42;
        const x=r*dx, z=r*dz, h=1.07*(.82+.36*Math.cos(j*4.1));
        stem(x*.52,-.046,z*.52,x,h,z,.11,.035,colors[j%4]);
        if(j%2===0)stem(x*.78,h*.5,z*.78,x*1.54,h*.79,z*1.54,.10,.08,colors[(j+1)%4]);
      }
    }
    for(let axis=0;axis<3;axis++) for (const sign of [-1,1]) {
      const u=(axis+1)%3,v=(axis+2)%3,normal=[0,0,0];
      normal[axis]=sign;
      const faces=new Map(), delta=sign*128**axis;
      for(const [id,cell] of cells) if (!cells.has(id+delta)) faces.set(id,cell);
      const du=128**u,dv=128**v;
      // Grow contiguous, equally coloured patches on each exposed plane.
      for(const [id,{p,c}] of faces) {
        let w=1,h=1;
        while(faces.get(id+w*du)?.c===c) w++;
        extend: for(;;h++) for(let j=0;j<w;j++)
          if(faces.get(id+h*dv+j*du)?.c!==c) break extend;
        for(let i=0;i<h;i++) for(let j=0;j<w;j++) faces.delete(id+i*dv+j*du);
        const corner=(a,b)=>{
          const q=p.slice();
          if(sign>0) q[axis]++;
          q[u]+=a; q[v]+=b;
          return q.map(t=>t*pitch);
        };
        const points=[corner(0,0),corner(w,0),corner(w,h),corner(0,h)];
        if(sign<0) points.reverse();
        const shade=axis===1 ? (sign>0 ? 1.09 : .56) : axis===0 ? .78 : .91;
        batch.quad(...points,normal,white ? grey : new T.Color(c).multiplyScalar(shade).getHex());
      }
    }
    const geometry=batch.geometry();
    geometry.userData.pitch=pitch;
    return geometry;
  }

  // Compute distances to real segments at jittered root positions. The 2 m masks
  // alone miss narrow entries and sub-cell corners of houses.
  function sites(grid,hash,lamps) {
    const {step,cols,rows,houses,roads}=grid.pack, n=cols*rows;
    const xs=new Float32Array(n), zs=new Float32Array(n);
    const wall=new Float32Array(n).fill(6), street=new Float32Array(n).fill(6), lamp=new Float32Array(n).fill(6);
    for (let i=0;i<n;i++) {
      const x=grid.x0+(i%cols+.5)*step, z=grid.z0+(Math.floor(i/cols)+.5)*step;
      xs[i]=x+(hash(x,z,13131)-.5)*step*.42;
      zs[i]=z+(hash(x,z,19571)-.5)*step*.42;
    }
    function trace(line,out,radius) {
      const pad=radius+6+step/2;
      for (let j=1;j<line.length;j++) {
        const [ax,az]=line[j-1], [bx,bz]=line[j], dx=bx-ax, dz=bz-az;
        const x0=Math.max(0,Math.floor((Math.min(ax,bx)-grid.x0-pad)/step));
        const x1=Math.min(cols,Math.ceil((Math.max(ax,bx)-grid.x0+pad)/step));
        const z0=Math.max(0,Math.floor((Math.min(az,bz)-grid.z0-pad)/step));
        const z1=Math.min(rows,Math.ceil((Math.max(az,bz)-grid.z0+pad)/step));
        for (let z=z0;z<z1;z++) for (let x=x0;x<x1;x++) {
          const i=z*cols+x, u=xs[i]-ax, v=zs[i]-az;
          const t=clamp((u*dx+v*dz)/(dx*dx+dz*dz || 1));
          const rx=u-t*dx, rz=v-t*dz, length=Math.sqrt(rx*rx+rz*rz);
          if (out) out[i]=Math.min(out[i],length-radius);
          else if (length>radius && length<radius+1.67) {
            // Pull roots away from paving into the verge, within their own land cell.
            const shift=(radius+1.67-length)/length;
            const move=(p,d,low)=>low+step*(.18+.64*clamp(((p+shift*d-low)/step-.18)/.64));
            xs[i]=move(xs[i],rx,grid.x0+x*step);
            zs[i]=move(zs[i],rz,grid.z0+z*step);
          }
        }
      }
    }
    for (const road of roads) if (!road.access) trace(road.points,null,road.width/2);
    for (const h of houses) {
      for (const ring of h.rings) trace(ring,wall,0);
      if (h.door) trace([h.door.point,h.door.point],street,1.1);
    }
    for (const road of roads) trace(road.points,street,road.width/2);
    for (const l of lamps) trace([[l.baseX,l.baseZ],[l.x,l.z]],lamp,0);
    return {xs,zs,wall,street,lamp};
  }

  function create({grid,opt,Batch,grey,hash,blocked,material,reserved,lamps=[]}) {
    const {step,tileMetres,cols}=grid.pack, weights=grid.materialWeights;
    const white=opt.surface==='white', sculpt=opt.terrain==='sculpt';
    const prototypes=Object.fromEntries(kinds.map(k=>[k,prototype(k,Batch,white,grey,hash)]));
    const levels=[];
    const counts=Object.fromEntries(kinds.map(k=>[k,0]));
    const {xs,zs,wall,street,lamp}=sites(grid,hash,lamps);
    const sampleKinds=[], priority=new Float32Array(xs.length).fill(1);
    // A retaining bank beside a canal can be several metres above the water.
    // Use the completed profile for habitat, so a terrain A/B test only moves roots vertically.
    function marsh(i) {
      let nearest=Infinity, rise=Infinity;
      const radius=Math.ceil(4/step);
      for (let dz=-radius;dz<=radius;dz++) for (let dx=-radius;dx<=radius;dx++) {
        const j=grid.index(i%cols+dx,Math.floor(i/cols)+dz);
        const d=dx*dx+dz*dz;
        if (d>=nearest || j<0 || grid.landAt(j)) continue;
        nearest=d;
        rise=grid.height(i,true)-grid.height(j,true);
      }
      return rise>=0 ? clamp((1.4-rise)/.65) : 0;
    }
    // Select over the whole sample, so changing tile order cannot move trees.
    for (let i=0;i<xs.length;i++) {
      if (!grid.landAt(i) || grid.occupied[i] || grid.paved[i] || wall[i]<.49 || street[i]<1.43 || lamp[i]<.8) continue;
      const x=xs[i], z=zs[i], start=i*XSNearviewMaterialCover.classes;
      const forest=weights[start+1], open=weights[start+2], crop=weights[start+3];
      const green=forest+open+crop, wet=grid.wetDistance[i], slope=grid.slope[i];
      const group=.5+.28*Math.sin(x*.14+z*.09)+.22*Math.cos(z*.25-x*.044);
      const verge=clamp((4.5-street[i])/2.3), village=clamp((6-wall[i])/3);
      const r=hash(x,z,51283);
      if (wet<=4) {
        const stand=(green+.45*weights[start+4])*(.25+.62*group)*(wet<=2 ? 1 : .54)*marsh(i);
        if (r<stand) sampleKinds[i]='reed';
        continue;
      }
      const orchard=grid.pack.id==='southwest-shore' ? 0 : clamp((crop+.62*open+.25*forest)*clamp((17-slope)/9)*clamp((wet-5)/10)*
        clamp((group-.32)*2.3)*(1-verge)*(1-village));
      const shade=clamp(green+.12*weights[start+5])*(.66*verge+.064*village);
      const canopy=.26*forest+.016*open+.01*crop+.16*orchard+shade;
      if (r<canopy) {
        const pick=hash(x,z,74321);
        const fruit=orchard*.20, pine=forest*clamp((slope-1)/10)*.14*(1-verge);
        const seed=hash(x,z,4891);
        const young=seed<(.19+.19*village+.12*group);
        const species=pick*canopy<fruit ? (seed<.16?'fruit':seed<.62?'loquat':'loquatB') :
          pick*canopy<fruit+pine ? 'pine' : young ? 'sapling' : 'broadleaf';
        if (wall[i]>2.0 && lamp[i]>2.0) {
          priority[i]=r/canopy;
          sampleKinds[i]=species;
          continue;
        }
      }
      // Every other band keeps a passage. A gentle contour joins adjacent bushes.
      const mid=grid.z0+(Math.floor(i/cols)+.5)*step, axis=grid.x0+(i%cols+.5)*step;
      const lane=Math.sin(axis*.086+mid*.025),row=(Math.floor(i/cols)%2)===0;
      const plot=orchard+.16*Math.cos(axis*.22+mid*.12)+.11*lane;
      const endPath=Math.abs(Math.sin(axis*.107+mid*.041))<.118;
      const tea=row && !endPath && orchard>.16 && plot>.34 && street[i]>2.45 && wall[i]>1.7 && lamp[i]>1.5 ?
        Math.min(.95,.42+plot*.74) : 0;
      const shrub=.06*green*group+(.23*verge+.075*village)*green;
      const pick=hash(x,z,35371);
      if(pick<tea){
        sampleKinds[i]='tea';
        xs[i]=axis+.12*(xs[i]-axis);
        zs[i]=mid+.42*lane+.10*(zs[i]-mid);
      }
      else if (pick<tea+shrub && street[i]>1.86 && wall[i]>.89) sampleKinds[i]='shrub';
    }
    const dummy=new T.Object3D(), tones=[0xffffff,0xdeeefc,0xe9f6ec,0xfff9d6,0xc3e0ed].map(c=>new T.Color(c));
    const shades=[material];
    const trees=[],lowPlants=[];
    function buildTile(tile) {
      const lists=Object.fromEntries(kinds.map(k=>[k,[]]));
      const meshes=[];
      const stand=new T.Group();
      stand.position.set(tile.x,0,tile.z);
      tile.group.add(stand);
      for (let z=tile.z+step/2;z<tile.z+tileMetres;z+=step) for (let x=tile.x+step/2;x<tile.x+tileMetres;x+=step) {
        const i=grid.at(x,z), kind=sampleKinds[i];
        if (!kind || blocked(xs[i],zs[i])) continue;
        const tree=woody.has(kind);
        if (tree) {
          let skip=false;
          for (let dz=-1;dz<=1;dz++) for (let dx=-1;dx<=1;dx++) {
            const j=grid.index(i%cols+dx,Math.floor(i/cols)+dz);
            if (j>=0 && priority[j]<priority[i]) skip=true;
          }
          if (skip) continue;
        }
        const size=kind==='tea'?1.04:kind==='reed'?.61+.58*hash(x,z,10337):.75+.125*Math.floor(hash(x,z,10337)*5);
        const reach=kind==='broadleaf'||kind==='pine' ? 3.68 : 2.54;
        const width=tree ? Math.min(size,(wall[i]-.33)/reach,(lamp[i]-.23)/reach) : size;
        const height=kind==='tea'?.84+.19*hash(x,z,65651):Math.round((size+width)*4*(.86+.32*hash(x,z,65651)))/8;
        if(reserved(xs[i],zs[i],(tree?.32:kind==='tea'?1.02:kind==='reed'?.38:.61)*width))continue;
        if (tree) trees.push({x:xs[i],z:zs[i],width,kind});
        else lowPlants.push({x:xs[i],z:zs[i],kind,r:(kind==='reed'?.36:kind==='tea'?1.03:.66)*width});
        // Keep high-magnitude UTM offsets out of individual instance transforms.
        dummy.position.set(xs[i]-tile.x,grid.height(i,sculpt),zs[i]-tile.z);
        dummy.rotation.y=kind==='tea' ? 0 : Math.floor(hash(x,z,98653)*4)*Math.PI/2;
        dummy.scale.set(width,tree && street[i]<4 ? Math.max(1,height) : height,width);
        dummy.updateMatrix();
        const tone=white ? 0 : Math.floor(hash(x,z,61723)*tones.length);
        lists[kind].push({matrix:dummy.matrix.clone(),tone});
      }
      for (const [kind,list] of Object.entries(lists)) {
        if (!list.length) continue;
        counts[kind]+=list.length;
        const attach=mesh=>{
          mesh.name='plant-'+kind;
          mesh.castShadow=kind!=='reed';
          mesh.receiveShadow=true;
          stand.add(mesh);
          if (kind!=='reed') meshes.push({kind,mesh});
        };
        if (opt.mesh==='merged') {
          const mesh=new T.InstancedMesh(prototypes[kind],material,list.length);
          list.forEach(({matrix,tone},i)=>{
            mesh.setMatrixAt(i,matrix);
            if (!white) mesh.setColorAt(i,tones[tone]);
          });
          mesh.computeBoundingSphere();
          attach(mesh);
        } else for (const {matrix,tone} of list) {
          if (!shades[tone]) {
            shades[tone]=material.clone();
            shades[tone].onBeforeCompile=material.onBeforeCompile;
            shades[tone].color.multiply(tones[tone]);
          }
          const mesh=new T.Mesh(prototypes[kind],shades[tone]);
          mesh.matrix.copy(matrix);
          mesh.matrixAutoUpdate=false;
          attach(mesh);
        }
      }
      if (meshes.length) levels.push({x:tile.x+tileMetres/2,z:tile.z+tileMetres/2,meshes,near:false});
    }
    function updateDetails(x,z,distance) {
      for (const tile of levels) {
        const near=distance<58 && Math.hypot(x-tile.x,z-tile.z)<tileMetres*.76;
        if (near===tile.near) continue;
        tile.near=near;
        for (const {kind,mesh} of tile.meshes) {
          const key=near ? kind+'Near' : kind;
          prototypes[key] ||= prototype(kind,Batch,white,grey,hash,true);
          mesh.geometry=prototypes[key];
          if (mesh.isInstancedMesh) mesh.computeBoundingSphere();
        }
      }
    }
    return {buildTile,prototypes,counts,updateDetails,trees,lowPlants};
  }
  return Object.freeze({create,prototype,kinds:Object.freeze(kinds)});
})();
