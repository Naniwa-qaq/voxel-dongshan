(function(global){
  'use strict';
  const wood=0x645142,heartwood=0x79614d,stone=0xa4a196,brick=0x92918a,plaster=0xd4cfc0;
  const tile=0x555d59,tileEnds=0x646c65,ridge=0x747a70;

  function frame(Batch,quad,x,y,z,angle){
    const cs=Math.cos(angle),sn=Math.sin(angle);
    const point=([u,v,w])=>[x+u*cs-w*sn,y+v,z+u*sn+w*cs];
    const face=(a,b,c,d,n,color)=>quad(point(a),point(b),point(c),point(d),[n[0]*cs-n[2]*sn,n[1],n[0]*sn+n[2]*cs],color);
    return {box:Batch.prototype.box.bind({quad:face}),face};
  }

  function roof({box,face},x,z,width,depth,eave,rise,tiers,alongZ,detail){
    const left=x-width/2,right=x+width/2,front=z-depth/2,back=z+depth/2;
    face([left,eave,front],[right,eave,front],[right,eave,back],[left,eave,back],[0,-1,0],0x544a3e);
    for(let tier=0;tier<tiers;tier++){
      const ratio=1-tier/tiers,y=eave+(tier+.5)*rise/tiers;
      const w=alongZ?width*ratio:width,d=alongZ?depth:depth*ratio;
      box(x,y,z,w,rise/tiers+.015,d,tier===0?tileEnds:tile);
      if(!detail)continue;
      const length=alongZ?d:w,offset=(alongZ?w:d)/2;
      for(let u=-length/2+.15;u<length/2-.08;u+=.39){
        for(const side of [-1,1]){
          const trim=alongZ?[x+side*(offset-.075),z+u,.14,.070]:[x+u,z+side*(offset-.075),.070,.14];
          box(trim[0],y+.05,trim[1],trim[2],rise/tiers+.016,trim[3],tileEnds);
        }
      }
    }
    box(x,eave+rise+.06,z,alongZ?.23:width+.16,.18,alongZ?depth+.16:.23,ridge);
  }

  function emitHall(house,quad,level,Batch,glow){
    if(house.landmark!=='xu-hall')return null;
    const model=frame(Batch,quad,house.x,house.base,house.z,house.angle),{box}=model;
    const near=level==='near',far=level==='far',door=house.door;
    const warmFace=glow?frame(Batch,(...args)=>glow(0,...args),house.x,house.base,house.z,house.angle).face:null;
    const entryX=Math.min(house.width/2-2.65,door.along),east=door.edge-.04,west=7.45;
    const north=-30.2,south=house.width/2-.28,innerZ=(east+west)/2,axisWidth=west-east;
    const surrounds=(left,right,z,height)=>{
      if(right-left<.12)return;
      box((left+right)/2,height/2,z,right-left,height,.36,brick);
      box((left+right)/2,height+.11,z,right-left+.08,.22,.53,tileEnds);
      if(near)box((left+right)/2,.28,z,right-left,.56,.47,stone);
    };
    box((north+south)/2,.01,innerZ,south-north,.30,axisWidth,stone);
    if(near){
      const tones=[0xa9a395,0xb5afa1,0xa49f94,0xb9b1a0];
      for(let u=north+.5;u<south-.42;u+=.94)for(let v=east+.6;v<west-.43;v+=1.19){
        box(u,.165,v,.91,.04,1.15,tones[Math.abs(Math.floor(u*11)+Math.floor(v*3))%tones.length]);
      }
    }
    surrounds(north,entryX-2.4,east+.22,2.35);
    surrounds(entryX+2.4,south,east+.22,2.35);
    surrounds(north,south,west-.22,2.63);
    box(north+.15,1.24,innerZ,.32,2.48,axisWidth,brick);
    box(south-.18,1.34,innerZ,.36,2.68,axisWidth,brick);
    box(north+.15,2.53,innerZ,.54,.18,axisWidth+.10,tileEnds);
    box(south-.18,2.74,innerZ,.54,.18,axisWidth+.10,tileEnds);

    const porchZ=east+2.15,opening=2.5;
    box(entryX,.17,east+.15,4.76,.34,3.0,stone);
    for(const [out,top,depth] of [[.12,.29,1.55],[.57,.21,.96],[.90,.12,.68]]){
      box(entryX,top/2,east-out,4.68,top,depth,stone);
    }
    for(const z of [east+.18,east+3.76]){
      for(const u of [-2.28,-1.33,1.33,2.28]){
        box(entryX+u,.39,z,.39,.22,.42,brick);
        box(entryX+u,1.92,z,.20,3.18,.23,wood);
      }
      box(entryX,3.51,z,4.86,.25,.29,heartwood);
    }
    for(const side of [-1,1]){
      const x=entryX+side*1.80;
      box(x,.84,east+.19,.92,.76,.14,heartwood);
      box(x,2.25,east+.22,.89,1.94,.085,0xb8a786);
      if(near){
        for(let row=0;row<6;row++)box(x,1.35+row*.3,east+.13,.92,.040,.075,wood);
        for(let col=-3;col<=3;col++)box(x+col*.13,2.24,east+.13,.038,1.9,.076,wood);
        box(x,3.03,east+.51,.25,.26,.25,0x994a39);
        box(x,3.18,east+.51,.22,.08,.22,wood);
        box(x,2.87,east+.51,.17,.07,.17,0x7e4534);
      }
      box(entryX+side*(opening/2+.50),1.70,porchZ,.26,2.93,3.8,brick);
    }
    box(entryX,3.25,east+.04,opening,.31,.185,wood);
    box(entryX,3.26,east-.065,1.62,.16,.09,0x7c6048);
    roof(model,entryX,porchZ,5.2,5.66,3.57,1.39,far?3:7,true,near);
    for(const u of [-2.52,2.52]){
      for(let step=0;step<3;step++){
        box(entryX+u,3.35+step*.35,porchZ,.29,.43,4.88-step*1.05,step===2?tileEnds:plaster);
      }
    }

    const mainHalls=[{x:-23.6,width:11.0,eave:4.1},{x:-7.4,width:9.4,eave:3.75},{x:9.1,width:12.4,eave:4.52}];
    for(const hall of mainHalls){
      const {x,width,eave}=hall,z=innerZ+.35,span=axisWidth-2.62,southFront=x+width/2;
      box(x,.23,z,width,.46,span,stone);
      box(x-width/2+.15,2.04,z,.30,3.88,span,plaster);
      for(const side of [-1,1]){
        box(x,1.94,z+side*(span/2-.22),width,3.73,.44,plaster);
        for(let course=0;course<3;course++){
          box(x,4.02+course*.36,z+side*(span/2-.18),width-course*2.2,.40,.42,course===2?tileEnds:brick);
        }
      }
      box(southFront-.08,eave-.29,z,.27,.84,span,heartwood);
      for(let bay=-3;bay<=3;bay++){
        const bayZ=z+bay*1.85;
        box(southFront-.07,2.17,bayZ,.22,3.38,.24,wood);
        if(near&&bay>=-2&&bay<=2&&bay!==0){
          box(southFront-.21,2.17,bayZ-.74,.11,1.62,1.02,heartwood);
          box(southFront-.14,2.26,bayZ-.74,.035,1.06,.76,0x9d8d6b);
          for(let bar=-2;bar<=2;bar++)box(southFront-.11,2.26,bayZ-.74+bar*.15,.052,1.06,.035,wood);
          for(let row=-2;row<=2;row++)box(southFront-.10,2.26+row*.2,bayZ-.74,.05,.034,.80,wood);
          if(warmFace){
            const faceX=southFront-.097;
            warmFace([faceX,1.79,bayZ-1.115],[faceX,2.72,bayZ-1.115],[faceX,2.72,bayZ-.365],[faceX,1.79,bayZ-.365],[1,0,0],0xffffff);
          }
        }
      }
      roof(model,x,z,width+.72,span+.76,eave,1.9,far?3:8,true,near);
    }
    for(const x of [-15.8,.75,18.65]){
      box(x,.26,innerZ,.92,.22,7.7,0xb1aaa0);
      if(near){
        for(const side of [-1,1])box(x,.26,innerZ+side*5.14,1.55,.24,2.72,brick);
      }
    }
    return {cells:1,doors:far?0:1,windows:near?12:0};
  }

  function emitGate(gate,model){
    const {box}=model;
    const w=gate.width,d=gate.depth,h=gate.postHeight;
    const x1=w/2-.115,z1=d/2-.115;
    for(const side of [-1,1]){
      const x=side*x1;
      for(const z of [-z1,z1]){
        box(x,.12,z,.30,.24,.30,stone);
        box(x,h/2+.05,z,.18,h-.08,.18,wood);
        box(x,h-.10,z,.29,.20,.31,heartwood);
        box(x,h+.065,z,.43,.16,.40,wood);
      }
      box(x,.51,0,.27,.12,d-.24,heartwood);
      box(x,h-.20,0,.18,.23,d+.01,wood);
      box(x,.32,-.42,.19,.38,.17,wood);
      box(x,.32,.42,.19,.38,.17,wood);
    }
    for(const z of [-z1,z1]){
      box(0,h-.03,z,w+.06,.22,.22,wood);
      box(0,h+.16,z,w+.29,.15,.33,heartwood);
    }
    box(0,h-.37,-z1,.82,.18,.13,0x665245);
    roof(model,0,0,w+.60,d+.52,h+.23,.72,6,false,true);
    box(0,h+1.06,0,w+.37,.15,.17,ridge);
    for(const side of [-1,1]){
      const x=side*(w/2+.16);
      box(x,h+1.15,0,.26,.20,.16,tileEnds);
      box(x+side*.12,h+1.23,0,.13,.19,.14,ridge);
      box(x+side*.18,h+1.29,0,.10,.14,.12,ridge);
    }
    box(0,.095,0,w-.22,.23,d-.06,stone);
    for(const [left,right,height] of [[-3.25,-1.11,1.67],[1.11,2.48,1.39]]){
      const length=right-left,center=(left+right)/2;
      box(center,(height-.34)/2,.08,length,height+.34,.33,brick);
      box(center,height+.07,.08,length+.14,.14,.44,tileEnds);
      const colors=[0x929187,0x9d9a8f,0x868780,0xa39f94];
      for(let row=0;row<Math.floor(height/.255);row++){
        const start=left+(row%2)*.21-.415;
        for(let x=start;x<right;x+=.415){
          const a=Math.max(x,left),b=Math.min(x+.398,right);
          if(b-a>.045)box((a+b)/2,.14+row*.255,-.092,b-a,.241,.04,colors[(row+Math.round(x*9)+100)%colors.length]);
        }
      }
    }
  }

  function build(data,kit){
    const {Batch,parent,material,terrainStepAt,surfaceAt}=kit,gate=data.landmarks.gate,[gx,gz]=gate.point;
    const batch=new Batch();
    emitGate(gate,frame(Batch,batch.quad.bind(batch),gx,gate.base,gz,gate.angle));
    const gateMesh=batch.mesh(parent,material);
    gateMesh.name='dongcun:qixian-gate';

    const stats={gatePosts:4,gateClearOpening:gate.width-.41,visibleDrains:0};
    let drainage,drainKey='';
    function update(camera,control){
      const active=control.distance<620&&Math.hypot(camera.position.x-gx,camera.position.z-gz)<1100;
      if(!active){
        if(drainage)drainage.visible=false;
        stats.visibleDrains=0;
        return false;
      }
      const key=data.drains.map(drain=>terrainStepAt(...drain.from)).join(',');
      if(key!==drainKey){
        drainKey=key;
        if(drainage){parent.remove(drainage);drainage.geometry.dispose();}
        const drains=new Batch(),quad=drains.quad.bind(drains);
        let sections=0;
        for(const drain of data.drains){
          const [ax,az]=drain.from,[bx,bz]=drain.to,dx=bx-ax,dz=bz-az,length=Math.hypot(dx,dz);
          const steps=Math.ceil(length/.42);
          for(let i=0;i<steps;i++){
            const t=(i+.5)/steps,x=ax+t*dx,z=az+t*dz,grade=surfaceAt(x,z);
            if(!grade.land||grade.pad)continue;
            const {box}=frame(Batch,quad,x,grade.h,z,Math.atan2(dz,dx));
            box(0,.065,0,length/steps+.018,.13,.22,0x5b6154);
            for(const side of [-1,1])box(0,.09,side*.145,length/steps-.01,.18,.10,brick);
            sections++;
          }
        }
        drainage=drains.mesh(parent,material);
        drainage.name='dongcun:street-drainage';drainage.castShadow=false;
        drainage.userData.sections=sections;
      }
      drainage.visible=true;
      stats.visibleDrains=drainage.userData.sections;
      return false;
    }
    return {update,stats};
  }

  global.XSDongcunLandmarks=Object.freeze({build,emitHall});
})(typeof window==='undefined'?globalThis:window);
