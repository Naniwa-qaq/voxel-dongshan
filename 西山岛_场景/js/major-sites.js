/* Source-positioned places and site-specific additions to the island scene. */
(function (global) {
  'use strict';
  let entries = [];
  const records = new Map();
  const stone = [0xb4ada0, 0xa49d90, 0x969185, 0xc3baaa];
  const limestone = [0xb6ac96, 0xa69e8a, 0x908875, 0xc6bcab, 0x807f6d];
  const tile = 0x48524f, ridge = 0x626860, wood = 0x64453c, plaster = 0xddd5bd;
  const q = value => Math.round(value*5)/5;
  const mix = (a,b,t) => a+(b-a)*t;
  const variation = (x,z) => ((Math.imul(Math.round(x*13),73856093)^Math.imul(Math.round(z*29),19349663))>>>0)/4294967296;
  const pick = (palette,x,z) => palette[Math.floor(variation(x,z)*palette.length)];

  function frame(batch, point, angle=0) {
    const [x,z] = point, cs = Math.cos(angle), sn = Math.sin(angle);
    const world = (u,v) => [x+u*cs-v*sn,z+u*sn+v*cs];
    const place = ([u,y,v]) => { const [px,pz] = world(u,v); return [px,y,pz]; };
    const quad = (a,b,c,d,n,color) => batch.quad(place(a),place(b),place(c),place(d),
      [n[0]*cs-n[2]*sn,n[1],n[0]*sn+n[2]*cs],color);
    const oriented = {quad};
    return {world, box: batch.box.bind(oriented)};
  }

  function stoneFloor(box, y, width, length, step=1.1) {
    for(let z=-length/2, row=0; z<length/2-.03; z+=step,row++) {
      const back=Math.min(z+step-.027,length/2);
      for(let x=-width/2-(row%2)*step/2; x<width/2-.03; x+=step) {
        const left=Math.max(x,-width/2),right=Math.min(x+step-.028,width/2);
        if(right-left>.04)box((left+right)/2,y-.1,(z+back)/2,right-left,.2,back-z,pick(stone,left,z));
      }
    }
  }

  function roof(box, width, depth, y, rise, steps=7, hips=false) {
    box(0,y-.10,0,width,.2,depth,wood);
    for(let i=0;i<steps;i++) {
      const t=i/steps, w=width*(hips?1-t*.56:1), d=mix(depth,.6,t);
      const base=y+i*rise/steps;
      box(0,base+rise/(2*steps),0,w,rise/steps+.025,d,i===0?ridge:tile);
      if(i<3)for(let x=-w/2+.24;x<w/2-.1;x+=.46)for(const side of [-1,1])
        box(x,base+.1,side*(d/2-.065),.115,.16,.17,i%2?tile:ridge);
    }
    box(0,y+rise+.10,0,width*(hips?.51:1.015),.20,.36,ridge);
    for(const side of [-1,1]) {
      const x=side*width*(hips?.25:.5);
      box(x,y+rise+.28,0,.3,.26,.40,ridge);
      box(x+side*.14,y+rise+.43,0,.22,.18,.25,ridge);
    }
  }

  function pavilion(batch, object, sample) {
    const {point,width:w,angle} = object, {box} = frame(batch,point,angle);
    const y=q(sample(...point).h), d=object.depth||w*.78, deck=y+.65, eave=deck+3.35;
    box(0,y+.14,0,w+.9,.65,d+.9,stone[2]);
    stoneFloor(box,deck,w+.72,d+.62);
    for(let i=0;i<3;i++)box(0,y+.08+.22*i,d/2+.89-.29*i,w*.65,.22+.17*i,.43,stone[i]);
    for(const x of [-w*.39,w*.39])for(const z of [-d*.38,d*.38]) {
      box(x,deck+.19,z,.62,.36,.62,stone[2]);
      box(x,deck+1.77,z,.28,3.15,.28,wood);
      box(x,eave-.22,z,.64,.28,.64,0x886052);
    }
    for(const side of [-1,1]) {
      const x=side*w*.39;
      box(x,eave-.29,0,.27,.32,d*.85,wood);
      box(x,deck+.92,0,.17,.15,d*.76,wood);
      for(let z=-d*.30;z<d*.34;z+=.62)box(x,deck+.56,z,.10,.66,.10,wood);
    }
    box(0,eave-.23,0,w*.89,.28,d*.83,wood);
    roof(box,w,d,eave,1.42,7,true);
    if(object.double)roof(box,w*.67,d*.64,eave+1.35,1.08,6,true);
  }

  function gate(batch, object, sample) {
    const {point,width:w,angle} = object, {box} = frame(batch,point,angle);
    const y=q(sample(...point).h), d=object.depth||2.55;
    const walls=object.form!=='open', h=walls?3.5:3.05;
    const wallColor=object.temple?0xc79849:plaster;
    stoneFloor(box,y+.24,w+2,d+3.4);
    for(const side of [-1,1]) {
      const x=side*w*.41;
      box(x,y+.31,0,1.04,.64,1.15,stone[1]);
      box(x,y+h/2+.23,0,.56,h-.40,.60,walls?0x817a70:wood);
      box(x,y+h-.34,0,.82,.36,.79,0x918980);
      if(walls) {
        box(side*(w/2+.74),y+1.4,0,2.17,2.8,.46,wallColor);
        box(side*(w/2+.74),y+2.87,0,2.36,.25,.72,tile);
        for(let row=0;row<3;row++)for(let i=0;i<6;i++)
          box(side*(w/2+.74)+(i-2.5)*.33,y+.16+.18*row,.25,.312,.161,.065,pick(stone,i,row));
      }
    }
    box(0,y+h,0,w,.66,d*.77,0x70635b);
    for(let x=-w/2+.3;x<w/2-.1;x+=.38)
      box(x,y+h+.055,d*.40,.18,.39,.14,pick(stone,x,d));
    box(0,y+h-.01,d*.44,w*.42,.40,.12,0x5c5146);
    roof(box,w+.69,d+.45,y+h+.33,1.02);
    if(object.temple) {
      for(const side of [-1,1]) {
        const x=side*(w/2+.32);
        box(x,y+h+.66,d*.43,.59,.19,.33,tile);
        box(x+side*.24,y+h+.79,d*.43,.32,.16,.28,ridge);
        box(side*w*.30,y+h-.56,d*.47,.30,.34,.30,0xb35c48);
      }
    }
  }

  function stoneposts(batch, object, sample) {
    const {point,width:w,angle}=object, {box}=frame(batch,point,angle);
    const y=q(sample(...point).h);
    for(const x of [-w/2,w/2]) {
      box(x,y+.28,0,.88,.72,.98,stone[2]);
      box(x,y+1.75,0,.44,2.86,.49,stone[1]);
      box(x,y+3.20,0,.54,.21,.57,stone[0]);
    }
  }

  function stonePortal(batch, object, sample) {
    const {point,width:w,angle}=object,{box}=frame(batch,point,angle);
    const y=q(sample(...point).h),entrance=2.08,threshold=y+.56;
    stoneFloor(box,threshold,w,2.8,.75);
    for(let i=0;i<3;i++){
      const top=y+.18*(i+1);
      box(0,(y+top)/2,2.38-i*.36,entrance+.58,.18*(i+1),.46,stone[i]);
    }
    for(const side of [-1,1]){
      const jamb=side*(entrance/2+.11),wing=(w-entrance)/2;
      box(jamb,threshold+1.10,.58,.24,2.2,.44,stone[1]);
      box(side*(entrance/2+wing/2),threshold+1.05,.30,wing,2.10,.42,plaster);
      box(side*(entrance/2+wing/2),threshold+2.18,.30,wing+.12,.19,.56,tile);
      box(side*(w/2-.11),threshold+1.05,-.64,.22,2.10,1.85,plaster);
      for(let j=0;j<7;j++) {
        const x=side*(j+.49)*entrance/14;
        box(x,threshold+.92,.01,.137,1.83,.16,pick([wood,0x765947,0x5d4639],x,point[1]));
      }
    }
    box(0,threshold+2.02,.06,entrance, .34,.19,wood);
    box(0,threshold+2.30,.53,entrance+.53,.31,.52,stone[2]);
    box(0,threshold+2.54,.53,entrance+.73,.21,.62,stone[0]);
    box(0,threshold+2.58,.85,1.09,.19,.08,0x827d71);
    roof(box,entrance+.85,1.70,threshold+2.70,.62,5);
    const marker=w/2-.59;
    box(marker,y+.28,1.91,.73,.36,.56,stone[2]);
    box(marker,y+.65,1.91,.51,.60,.20,stone[1]);
  }

  function stations(points, spacing) {
    const positions = [];
    for(let i=1;i<points.length;i++) {
      const [ax,az]=points[i-1], [bx,bz]=points[i];
      const length=Math.hypot(bx-ax,bz-az), count=Math.ceil(length/spacing);
      const angle=Math.atan2(bz-az,bx-ax);
      for(let k=0;k<count;k++) {
        const t=(k+.5)/count;
        positions.push({point:[mix(ax,bx,t),mix(az,bz,t)],angle,length:length/count});
      }
    }
    return positions;
  }

  function steps(batch, object, sample) {
    const stationsOnPath=stations(object.points,.87);
    for(const [i,station] of stationsOnPath.entries()) {
      const {point,angle,length}=station, cell=sample(...point);
      if(!cell.land)continue;
      const {box}=frame(batch,point,angle);
      const top=q(cell.h+.20)+.02;
      const before=i?sample(...stationsOnPath[i-1].point):cell;
      const low=Math.min(cell.h-.24,before.land?before.h-.12:cell.h-.24);
      box(0,(top+low)/2,0,length+.064,top-low,object.width,pick(stone,...point));
      box(0,top+.005,0,length-.042,.025,object.width-.16,pick(stone,i,point[1]));
      if(i%3===0) {
        box(0,top-.03,object.width/2+.075,length+.03,.21,.16,stone[2]);
        box(0,top-.03,-object.width/2-.075,length+.03,.21,.16,stone[2]);
      }
    }
  }

  function bridge(batch, object, sample) {
    const [a,b]=object.points, span=Math.hypot(b[0]-a[0],b[1]-a[1]);
    const theta=Math.atan2(b[1]-a[1],b[0]-a[0]), center=[(a[0]+b[0])/2,(a[1]+b[1])/2];
    const {box}=frame(batch,center,theta), w=object.width;
    const ya=q(sample(...a).h+.2), yb=q(sample(...b).h+.2);
    const arch=object.form==='arch', rise=arch?Math.min(1.6,span*.18):0;
    const n=Math.ceil(span/(arch?.65:1.15)), tick=span/n;
    for(let i=0;i<n;i++) {
      const t=(i+.5)/n,x=(t-.5)*span,y=q(mix(ya,yb,t)+Math.sin(Math.PI*t)*rise);
      box(x,y-.175,0,tick+.026,.35,w,pick(stone,i,span));
      for(const side of [-1,1]) {
        box(x,y+.16,side*(w/2-.13),tick+.04,.30,.23,stone[1]);
        if(i%2===0)box(x,y+.46,side*(w/2-.13),.21,.70,.24,stone[0]);
        if(arch)box(x,y-.33,side*(w/2-.10),tick+.044,.26,.31,stone[2]);
      }
    }
    for(const side of [-1,1]) {
      const y=side<0?ya:yb;
      box(side*(span/2-.38),y-.69,0,1.10,1.26,w+.38,stone[2]);
      const x=side*(span/2+.75);
      box(x,y-.18,0,1.75,.36,w+.45,stone[0]);
    }
  }

  function rock(batch, object, sample) {
    const {point,angle,size:[width,depth,height]}=object;
    const {world,box}=frame(batch,point,angle);
    const ground=q(sample(...point).h), step=.86;
    for(let z=-depth/2;z<depth/2;z+=step)for(let x=-width/2;x<width/2;x+=step) {
      const index=Math.max(Math.abs(x)/(width/2),Math.abs(z)/(depth/2));
      const grain=variation(x+point[0],z+point[1]);
      if(index>.7+grain*.26)continue;
      const cell=sample(...world(x,z));
      if(!cell.land)continue;
      const base=Math.min(ground,cell.h)-.35;
      const top=Math.max(base+.2,q(ground+height*(.57+(1-index)*.46)+grain));
      const tunnel=object.opening&&z>-depth*.24&&Math.abs(x)<2.7&&
        (z<depth*.28||Math.abs(x)<2.0);
      const bottom=tunnel?Math.min(top,ground+2.15+Math.max(0,1-Math.abs(x)/2.7)*.95):base;
      if(top-bottom<.12)continue;
      for(let low=bottom;low<top-.06;low+=1.25) {
        const high=Math.min(top,low+1.25);
        box(x,(high+low)/2,z,step+.022,high-low+.035,step+.022,pick(limestone,x+low,z));
      }
    }
    if(object.opening) {
      box(0,ground+.08,0,5.6,.24,depth*.66,0x9e9580);
      box(0,ground+1.34,-depth*.27,5.0,2.3,.37,0x393c34);
      for(let i=0;i<6;i++)box(-2.05+i*.77,ground+.15,depth*.33,.65,.28,.83,stone[i%4]);
    }
  }

  function quay(batch, object, sample, wetland) {
    const wooden=wetland||object.material==='wood';
    const treads=stations(object.points,wooden?.49:.78);
    for(const [i,station] of treads.entries()) {
      const {point,angle,length}=station, {box}=frame(batch,point,angle);
      const cell=sample(...point), base=cell.land?cell.h:cell.level??.025;
      const fixed=object.deck??1.45, y=wetland?q(base+.44):cell.land?Math.max(fixed,q(base+.19)):fixed;
      const w=object.width, tone=wooden?pick([0x886c52,0x948064,0x9c8669],...point):pick(stone,...point);
      box(0,y-.15,0,length-.012,.30,w,tone);
      for(const side of [-1,1]) {
        const z=side*(w/2-.14);
        box(0,y+.07,z,length+.07,.20,.23,wooden?0x685944:stone[2]);
        if(i%5===0) {
          box(0,y+.49,z,.16,1.0,.16,wooden?0x6b5946:0x888678);
          if(!cell.land)box(0,(y-.70)/2,z,.35,y+.65,.40,wooden?0x655642:stone[2]);
        }
        if(wetland||i<treads.length-5)
          box(0,y+.95,z,length+.045,.13,.15,wooden?0x695746:0x8e897b);
      }
    }
    if(!wetland) {
      const end=treads.at(-1);
      if(!end)return;
      const {box}=frame(batch,end.point,end.angle);
      const y=object.deck??1.45,w=object.width;
      for(const z of [-w*.38,w*.38]) {
        box(-.45,y+.17,z,.26,.4,.27,0x514b43);
        box(-.45,y+.38,z,.38,.13,.38,0x62584b);
      }
      for(let k=0;k<3;k++)box(.68+k*.47,y-.26-k*.23,0,.48,.26,w*.75,stone[k]);
    }
  }

  function bridgeApproach(batch, object, sample) {
    for(const route of object.routes) {
      const deck=route.deckHeight;
      for(const [i,station] of stations(route.points,5.4).entries()) {
        const {point,angle,length}=station, {box}=frame(batch,point,angle);
        const cell=sample(...point), y=Math.max(deck,cell.land?q(cell.h+.2):deck);
        const width=route.width;
        for(const side of [-1,1]) {
          const z=side*(width/2-.20);
          box(0,y+.14,z,length+.04,.28,.34,0xb6b8ae);
          box(0,y+.74,z,length+.055,.17,.17,0x84938f);
          box(length*.15,y+.50,z,.17,.57,.18,0x8d9a93);
        }
        if(i%5===2&&!cell.land) {
          const height=y+.86;
          for(const side of [-1,1])box(0,y-height/2-.25,side*width*.27,2.25,height,width*.16,0xa9aaa0);
          box(0,y-.75,0,2.85,.43,width*.72,0x9d9e95);
        }
      }
    }
  }

  function terrace(batch, object, sample) {
    const {point,width:w,angle}=object, {box}=frame(batch,point,angle);
    const d=object.depth||w*.65,y=q(sample(...point).h+.4);
    box(0,y-.32,0,w,.55,d,stone[2]);
    stoneFloor(box,y,w,d);
    for(let x=-w/2+.4;x<w/2-.08;x+=1.4)
      box(x,y+.48,-d/2+.2,.27,.98,.30,stone[1]);
    box(0,y+.91,-d/2+.2,w,.18,.29,stone[1]);
    if(object.stele) {
      box(0,y+.2,-d*.22,w*.42,.44,.76,stone[2]);
      box(0,y+1.34,-d*.22,w*.26,2.3,.46,0x918a77);
      box(0,y+2.49,-d*.22,w*.30,.20,.60,stone[0]);
      for(let k=0;k<5;k++)box(.10,y+1.00+k*.27,-d*.22+.24,w*.14,.055,.033,0x625f51);
    }
  }

  function well(batch, object, sample) {
    const {point,angle}=object, {box}=frame(batch,point,angle), y=q(sample(...point).h);
    stoneFloor(box,y+.24,6.4,4.9,.87);
    for(const x of [-1.26,1.26]) {
      for(const z of [-.61,.61])box(x,y+.54,z,1.47,.64,.27,stone[1]);
      for(const u of [-.60,.60])box(x+u,y+.54,0,.27,.64,1.16,stone[0]);
      box(x,y+.14,0,1.10,.18,1.14,0x484c42);
    }
    for(const x of [-2.28,2.28])for(const z of [-1.58,1.58]) {
      box(x,y+.38,z,.62,.42,.64,stone[2]);
      box(x,y+1.66,z,.24,2.6,.24,wood);
    }
    roof(box,5.2,3.8,y+2.9,1.2,7,true);
  }

  function shop(batch, object, sample) {
    const {point,width:w,depth:d,angle}=object, {box}=frame(batch,point,angle);
    const y=q(sample(...point).h), eye=d/2, eave=y+3.65, bay=w/3;
    const wall=0xc5bcb0, plank=[0x654a38,0x74533a,0x795943,0x503a30];
    box(0,y+.02,0,w+.24,.42,d+.31,stone[2]);
    stoneFloor(box,y+.23,w+.45,d+.50);
    box(0,y+1.78,-eye+.12,w,3.18,.33,wall);
    for(const side of [-1,1])box(side*(w/2-.12),y+1.78,0,.32,3.18,d,wall);
    for(let i=0;i<=3;i++) {
      const x=(i-1.5)*bay;
      box(x,y+.4,eye-.14,.37,.36,.40,stone[1]);
      box(x,y+1.87,eye-.14,.19,3.05,.22,wood);
    }
    for(let i=0;i<3;i++) {
      const x=(i-1)*bay, rear=eye-(i===0?.30:1.12);
      box(x,y+2.66,rear,bay-.25,.78,.29,wood);
      if(i!==1) {
        for(let j=0;j<8;j++)
          box(x+(j-3.5)*(bay-.30)/8,y+1.35,rear,(bay-.36)/8,2.21,.13,pick(plank,j,i));
        box(x,y+.63,rear+.10,bay-.30,.19,.24,wood);
      } else {
        box(x,y+.85,rear-.46,bay-.37,1.23,.5,0x725641);
        for(let j=0;j<3;j++)box(x+(j-1)*.43,y+1.55,rear-.42,.30,.16,.40,0x968064);
      }
    }
    roof(box,w+.72,d+.87,eave,1.34,8);
  }

  function riceField(batch, object, sample) {
    const [x0,z0,x1,z1]=object.bounds;
    for(let z=z0;z<z1;z+=2.45)for(let x=x0;x<x1;x+=2.9) {
      const cell=sample(x,z);
      if(!cell.land)continue;
      const top=q(cell.h+.04), shade=pick([0x829e53,0x6f8d45,0x95a95d],x,z);
      batch.box(x,top+.04,z,2.64,.08,.85,0x929d64);
      for(let i=-.89;i<1;i+=.45) {
        const h=.27+variation(x+i,z)*.23;
        batch.box(x+i,top+h/2+.07,z,.15,h,.16,shade);
        batch.box(x+i+.07,top+h*.72,z,.25,.09,.19,shade);
      }
    }
  }

  function plumGrove(batch, object, sample, data) {
    const [x0,z0,x1,z1]=object.bounds;
    const leaves=[0x456937,0x597844,0x6e894e,0x83994f];
    const lanes=data.lanes.flatMap(lane=>lane.points.slice(1).map(([bx,bz],index)=>{
      const [ax,az]=lane.points[index],dx=bx-ax,dz=bz-az;
      return {ax,az,dx,dz,l2:dx*dx+dz*dz,radius:lane.width/2+1.20};
    })).filter(segment=>segment.l2>.01);
    for(let z=z0+3;z<z1;z+=6.7)for(let x=x0+3;x<x1;x+=7.4) {
      const dx=(variation(x,z)-.5)*2.4,dz=(variation(z,-x)-.5)*2.4;
      const px=x+dx,pz=z+dz,ground=sample(px,pz);
      if(!ground.land||lanes.some(({ax,az,dx,dz,l2,radius})=>{
        const t=Math.max(0,Math.min(1,((px-ax)*dx+(pz-az)*dz)/l2));
        return Math.hypot(px-ax-dx*t,pz-az-dz*t)<radius;
      }))continue;
      const h=1.35+variation(px,pz)*.7,y=ground.h;
      batch.box(px,y+h/2,pz,.23,h,.26,0x574939);
      const {box}=frame(batch,[px,pz],variation(z,x)*Math.PI*2);
      for(const side of [-1,1]) {
        for(let j=0;j<5;j++)
          box(side*j*.24,y+h*.6+j*.22,side*j*.09,.30,.36,.29,0x5d4d3a);
        for(let j=0;j<6;j++) {
          const u=side*(.37+j%3*.43),v=(Math.floor(j/3)-.5)*.75;
          const dy=variation(px+u,pz+v);
          box(u,y+h+.16+dy*.45,v,.87+dy*.55,.48+dy*.19,.94,pick(leaves,px+u,pz+v));
        }
      }
      box(0,y+h+.91,.08,1.08,.55,.96,pick(leaves,px,pz));
    }
  }

  function emitHall(house, quad, level, Batch) {
    if(level!=='near')return null;
    const h=house.hallHeight, w=house.width, d=house.depth, y=house.base;
    const {box}=frame({quad,box:Batch.prototype.box},[house.x,house.z],house.angle+(house.hallTurn||0));
    const front=d/2,eave=y+h*.64,deck=y+.43;
    box(0,y+.15,0,w+.24,.60,d+.30,stone[2]);
    stoneFloor(box,deck,w+.45,d+.45);
    box(0,(eave+deck)/2,-front+.20,w,eave-deck,.42,0xc59a52);
    for(const side of [-1,1]) {
      box(side*(w/2-.24),(eave+deck)/2,-.76,.45,eave-deck,d-1.15,0xc59a52);
      for(const x of [w*.16,w*.43]) {
        box(side*x,deck+.22,front-.38,.58,.44,.58,stone[1]);
        box(side*x,(eave+deck)/2,front-.38,.34,eave-deck,.34,wood);
      }
      box(side*w*.29,deck+1.15,front-.48,w*.23,2.22,.23,0x695146);
      for(let j=0;j<6;j++)box(side*w*.29+(j-2.5)*w*.035,deck+1.28,front-.34,.09,1.93,.11,0x86624d);
    }
    box(0,eave-.43,front-.37,w*.96,.47,.33,wood);
    for(let x=-w*.43;x<=w*.43;x+=.27)
      box(x,eave-.09,front-.25,.11,.36,.24,0x776052);
    for(let i=0;i<3;i++)box(0,y+.13+.09*i,front+.8-.24*i,w*.45,.22+.12*i,.41,stone[i%4]);
    roof(box,w+.82,d+.85,eave,h*.34,9,true);
    return {cells:1,doors:1,windows:2};
  }

  const craft = {
    pavilion,gate,stoneposts,steps,bridge,rock,terrace,well,shop,rice:riceField,'plum-grove':plumGrove,'stone-portal':stonePortal,
    dock:(batch,object,sample)=>quay(batch,object,sample,false),
    boardwalk:(batch,object,sample)=>quay(batch,object,sample,true),
    'road-bridge':bridgeApproach,
  };

  function build(data, kit) {
    const {THREE,Batch,parent,placementAt,material}=kit;
    const group=new THREE.Group();
    group.name=data.id+':landmarks';parent.add(group);
    const stats={landmarkMeshes:0,landmarkFaces:0,visibleLandmarks:0};
    const items=data.objects.map(object=>({
      object, mesh:null, center:object.point||object.points?.[0]||
        (object.bounds&&[(object.bounds[0]+object.bounds[2])/2,(object.bounds[1]+object.bounds[3])/2])||
        object.routes[0].points[0]
    }));
    return {stats,update(camera,control) {
      let changed=false;
      stats.visibleLandmarks=0;
      for(const item of items) {
        const [x,z]=item.center;
        const far=item.object.type==='road-bridge'?2300:960;
        const visible=control.distance<3300&&Math.hypot(camera.position.x-x,camera.position.z-z)<far;
        if(!visible&&item.mesh) {
          group.remove(item.mesh);item.mesh.geometry.dispose();item.mesh=null;changed=true;
        }
        if(visible&&!item.mesh) {
          const batch=new Batch();
          craft[item.object.type](batch,item.object,placementAt,data);
          if(batch.i.length) {
            item.mesh=batch.mesh(group,material);item.mesh.name=data.id+':'+item.object.name;changed=true;
          }
        }
        if(item.mesh)stats.visibleLandmarks++;
      }
      stats.landmarkMeshes=group.children.length;
      stats.landmarkFaces=group.children.reduce((sum,mesh)=>sum+mesh.geometry.index.count/6,0);
      return changed;
    }};
  }

  global.XSMajorSites=Object.freeze({
    build,emitHall,
    register(data){records.set(data.id,data);},
    setIndex(index){entries=index;},
    entries:()=>entries,
    get:id=>records.get(id),
  });
})(typeof window==='undefined'?globalThis:window);
