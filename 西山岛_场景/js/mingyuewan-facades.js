(function(global){
  'use strict';
  const snap=value=>Math.round(value*5)/5;
  const grain=(seed,offset)=>((Math.imul(seed+21,76151101)^Math.imul(offset+57,668265263))>>>0)%997/997;
  const schemes={
    timber:{wood:0x625143,wall:0xe1dbcb,form:'tall',sill:1.05,width:1.2,height:1.4,positions:[.2,.5,.79]},
    shutter:{wood:0x6b7762,wall:0xd9dbcc,form:'shutter',sill:1.05,width:1.4,height:1.2,positions:[.27,.72]},
    asymmetric:{wood:0x6c5344,wall:0xe5dfd0,form:'split',sill:1.2,width:1.6,height:1.2,positions:[.22,.62,.83]},
    lattice:{wood:0x56473a,wall:0xddd8c7,form:'lattice',sill:1.05,width:1.0,height:1.2,positions:[.16,.39,.63,.84]},
    gable:{wood:0x675d50,wall:0xd7d5c8,form:'high',sill:1.55,width:.8,height:.8,positions:[.31,.7]},
    shopfront:{wood:0x695343,wall:0xe3dbca,form:'shop',sill:.8,width:2.2,height:1.6,positions:[.2,.50,.80]},
    hall:{wood:0x6d4739,wall:0xd6cfb5,form:'lattice',sill:1.35,width:1.4,height:1.25,positions:[.2,.8]},
    school:{wood:0x65716c,wall:0xdedbce,form:'split',sill:1.0,width:1.9,height:1.45,positions:[.14,.33,.52,.71,.88]},
    service:{wood:0x676050,wall:0xc6c6b3,form:'vent',sill:1.6,width:.8,height:.6,positions:[.56]}
  };
  const roofs=[0x3d4a49,0x4b5655,0x48514c,0x51605a,0x444e50,0x555c52];
  const tighten=(value,low,high)=>Math.min(high,Math.max(low,value));

  function section(house){
    const floorHeight=house.role==='utility'?2.6:house.role==='worship'?3.55:house.role==='school'?3.2:house.facade==='gable'?2.7:house.facade==='shopfront'?3:2.8+(house.index%3)*.2;
    return {floorHeight,eave:snap(.2+floorHeight*house.floors),shade:schemes[house.facade]||schemes.timber};
  }

  function facade(house,axis,sign,a,b,normal,face,glow,level){
    const length=snap(Math.hypot(b[0]-a[0],b[1]-a[1])),{floorHeight,eave,shade}=section(house);
    const door=house.door,fixed=a[axis===0?0:1],start=a[axis===0?1:0],end=b[axis===0?1:0];
    const entry=door&&door.axis===axis&&door.sign===sign&&Math.abs(door.edge-fixed)<.11&&door.along>=Math.min(start,end)+door.width/2-.02&&door.along<=Math.max(start,end)-door.width/2+.02;
    const main=door?door.axis===axis&&door.sign===sign:axis===1&&sign===house.front;
    const far=level==='far',close=level==='near',dongcun=house.regionalStyle==='dongcun-street';
    const tangli=house.regionalStyle==='tangli-street'&&house.role==='home',stoneCourse=dongcun||tangli;
    const stone=stoneCourse?0x878881:0x8e8d80,doorTop=house.role==='worship'?2.8:house.role==='food'||house.role==='school'?2.4:house.role==='utility'?1.9:2.2;
    const wall=dongcun?[0xd9d5c8,0xd0cdbc,0xe0dbcf,0xd5d3c6][house.index%4]:tangli?[0xe2d9c8,0xd2d2c4,0xdad1c0,0xe0ddd1][house.index%4]:shade.wall;
    const place=(u,y,inset=0)=>[a[0]+(b[0]-a[0])*u/length-normal[0]*inset,y,a[1]+(b[1]-a[1])*u/length-normal[2]*inset];
    const along=[(b[0]-a[0])/length,0,(b[1]-a[1])/length];
    const oppose=v=>v.map(n=>-n);
    function panel(left,right,lower,upper,color,inset=0,callback=face){
      if(right-left>.015&&upper-lower>.015)callback(place(right,lower,inset),place(right,upper,inset),place(left,upper,inset),place(left,lower,inset),normal,color);
    }
    function depth(left,right,lower,upper,front,back,color,reverse=false){
      const sill=[place(left,lower,front),place(right,lower,front),place(right,lower,back),place(left,lower,back)];
      const head=[place(left,upper,back),place(right,upper,back),place(right,upper,front),place(left,upper,front)];
      const jambLeft=[place(left,lower,front),place(left,lower,back),place(left,upper,back),place(left,upper,front)];
      const jambRight=[place(right,lower,back),place(right,lower,front),place(right,upper,front),place(right,upper,back)];
      function surface(points,n){face(...(reverse?points.slice().reverse():points),reverse?oppose(n):n,color);}
      surface(sill,[0,1,0]);surface(head,[0,-1,0]);surface(jambLeft,along);surface(jambRight,oppose(along));
    }
    function raised(left,right,lower,upper,out,back,color){
      if(upper-lower<.012||right-left<.012)return;
      panel(left,right,lower,upper,color,out);depth(left,right,lower,upper,out,back,color,true);
    }
    const foot=-(house.footing||1.4);
    panel(0,length,foot,-.2,stone);
    panel(0,length,-.2,.2,stoneCourse?0x97968c:house.role==='worship'?0xa29b87:0xa7a396);
    if(close&&stoneCourse){
      for(let u=.09;u<length-.12;u+=.86){
        raised(u,Math.min(length,u+.81),-.18,.08,-.055,0,grain(house.index,u*11)>.55?0xa09e92:0x8f9088);
      }
    }
    if(far||length<1.55){
      panel(0,length,.2,eave,wall);return {door:0,windows:0};
    }
    const openings=[];
    function add(center,width,bottom,height,form){
      const left=snap(center-width/2),right=snap(center+width/2),top=snap(bottom+height);
      if(left<.17||right>length-.17||top>eave-.3||right-left<.38||openings.some(o=>left<o.right+.20&&right>o.left-.20&&bottom<o.top+.12&&top>o.bottom-.12))return;
      openings.push({left,right,bottom,top,form});
    }
    if(entry)add(Math.abs(door.along-start),door.width,.2,doorTop-.2,'door');
    const localSeed=house.index*5+axis*31+sign*2+Math.round(fixed*5),narrow=length<4.5;
    for(let floor=0;floor<house.floors;floor++){
      const y0=floor*floorHeight,back=!main||!entry&&length<4.6;
      // Optional lab scheme. Keep the source door and the same opening collision tests.
      const layout=house.nearviewKit;
      if(layout && house.role==='utility' && back && length>=2.4) {
        if(length>3.1 || grain(localSeed,15)>.45)
          add(snap(length*.5),length>4.5 ? 1.2 : .8,1.6,.6,'vent');
        continue;
      }
      if (layout && length>=3.1 && house.role==='home') {
        const secondary=back || !entry && floor===0;
        if (secondary) {
          if (length>5.8 || grain(localSeed,floor)>.33) {
            const pair=length>7.5 && layout.paired;
            for(const ratio of pair ? [.28,.72] : [.38+.24*grain(localSeed,19+floor)])
              add(snap(length*ratio),layout.slot,y0+1.4,layout.slot<=.8 ? .8 : 1,'high');
          }
        } else if (floor>0 && length>4.8 && layout.gallery) {
          const bays=Math.min(5,Math.max(2,Math.floor((length-.5)/1.75)));
          const pitch=(length-.8)/bays;
          for(let j=0;j<bays;j++)
            add(snap(.4+(j+.5)*pitch),snap(Math.min(2,pitch-.4)),y0+.8,1.6,'tall');
        } else if (!entry) {
          add(snap(length*.5),layout.slot,y0+1.4,.8,'high');
        } else {
          const m=Math.abs(door.along-start);
          for(const [lo,hi] of [[.35,m-door.width/2-.38],[m+door.width/2+.38,length-.35]]) {
            if(hi-lo<.85) continue;
            const count=hi-lo>4.3 && layout.paired ? 2 : 1;
            const pitch=(hi-lo)/count;
            const span=snap(Math.min(layout.width,pitch-.24));
            for(let j=0;j<count;j++)
              add(snap(lo+(j+.5)*pitch),span,y0+layout.sill,layout.height,shade.form);
          }
        }
        continue;
      }
      if(length<3.1||back&&(house.role==='worship'||house.role==='utility'||grain(localSeed,floor)>.57))continue;
      const positions=back?[.28+grain(localSeed,floor+11)*.4]:narrow?[.31,.70]:shade.positions;
      for(const [index,ratio] of positions.entries()){
        if(index>0&&floor>0&&(house.facade==='asymmetric'||house.facade==='lattice')&&grain(localSeed,index*11+floor)>.64)continue;
        const shift=(grain(localSeed,index*19+floor)-.5)*(house.facade==='asymmetric'?.95:.44);
        const width=tighten(snap(shade.width+(grain(localSeed,index+8)-.47)*.66),.6,back?.9:narrow?1.15:2.3);
        const bottom=snap(y0+(back?1.55:shade.sill)+(floor&&grain(localSeed,index+17)>.60?.2:0));
        const form=back?'high':shade.form;
        add(snap(length*ratio+shift),width,bottom,back?.8:shade.height,form);
      }
    }
    const breaks=[...new Set([.2,eave,...openings.flatMap(o=>[o.bottom,o.top])])].sort((aa,bb)=>aa-bb);
    for(let i=1;i<breaks.length;i++){
      const bottom=breaks[i-1],top=breaks[i];
      const span=openings.filter(o=>o.bottom<top-.01&&o.top>bottom+.01).sort((aa,bb)=>aa.left-bb.left);
      let u=0;
      for(const o of span){panel(u,o.left,bottom,top,wall);u=o.right;}
      panel(u,length,bottom,top,wall);
    }
    let doors=0,windows=0;
    for(const o of openings){
      const {left,right,bottom,top,form}=o,mid=(left+right)/2;
      const inset=form==='door'?.31:close?.26:.19,inner=shade.wood;
      depth(left,right,bottom,top,0,inset,form==='door'?0x8b7f68:0xa3a093);
      if(form==='door'){
        doors++;
        panel(left,right,bottom,top,house.role==='utility'?0x6b6253:0x4e4033,inset);
        panel(left+.06,right-.06,bottom+.09,top-.1,inner,inset-.028);
        raised(left-.1,left+.09,bottom,top+.11,-.065,.03,inner);
        raised(right-.09,right+.1,bottom,top+.11,-.065,.03,inner);
        raised(left-.10,right+.10,top-.02,top+.15,-.12,.03,inner);
        raised(left-.1,right+.1,bottom-.13,bottom,-.54,.02,0xb0aa9b);
        if(close){
          const double=(right-left)>1.18;
          if(double)raised(mid-.038,mid+.038,bottom+.1,top-.1,inset-.07,inset-.025,0x453b33);
          const pull=double?.14:.25;
          raised(mid+pull-.03,mid+pull+.035,bottom+.78,bottom+.93,inset-.10,inset-.025,0xaaa17d);
          if(double)raised(mid-pull-.03,mid-pull+.035,bottom+.78,bottom+.93,inset-.10,inset-.025,0xaaa17d);
          if(house.role==='worship'||house.facade==='lattice'||house.facade==='gable'){
            raised(left-.20,right+.20,top+.16,top+.31,-.19,.02,house.role==='worship'?0x765447:0x989285);
            raised(left-.18,right+.18,top+.31,top+.40,-.23,.02,0x4b5651);
          }
          if(house.role==='food'){
            raised(Math.max(0,left-.6),Math.min(length,right+.6),top+.16,top+.31,-.64,.02,0x6e5746);
            raised(Math.max(0,left-.7),Math.min(length,right+.7),top+.31,top+.42,-.72,.02,0x565e58);
          }
        }
        continue;
      }
      windows++;
      const glass=form==='shop'?0x465751:form==='high'||form==='vent'?0x555347:0x353f3d;
      panel(left,right,bottom,top,glass,inset);
      raised(left,right,bottom-.08,bottom+.055,-.18,.04,0x969486);
      if(close&&stoneCourse&&(form==='lattice'||form==='high')){
        raised(left-.08,right+.08,top+.05,top+.17,-.135,.02,0x9e9b8d);
      }
      const bar=close?.057:.049,lip=close?.10:.065,lightMask=Math.floor(grain(house.index,Math.round(left*5+fixed*7+bottom*21))*4);
      for(const center of form==='lattice'?[left+(right-left)/3,right-(right-left)/3]:form==='shop'||form==='split'||form==='tall'?[mid]:[]){
        raised(center-bar,center+bar,bottom,top,inset-.107,inset-.01,inner);
      }
      if(close&&(form==='lattice'||form==='tall'||form==='shop'))raised(left,right,bottom+(top-bottom)*.56-bar,bottom+(top-bottom)*.56+bar,inset-.126,inset-.01,inner);
      if(form==='high'||form==='vent'){
        raised(left,right,bottom+(top-bottom)*.55-.05,bottom+(top-bottom)*.55+.05,inset-.06,inset-.015,inner);
      }else{
        raised(left,left+lip,bottom,top,-.048,.05,inner);raised(right-lip,right,bottom,top,-.048,.05,inner);
        raised(left,right,top-lip,top+.025,-.065,.05,inner);
      }
      if(form==='shutter'){
        const which=grain(localSeed,Math.round(left*5))>.5?1:-1,side=which===1?right:left,sw=Math.min(.42,which===1?length-side-.13:side-.13);
        raised(which===1?side:side-sw,which===1?side+sw:side,bottom,top,-.084,.05,inner);
        if(close&&sw>.15)for(let yy=bottom+.17;yy<top-.1;yy+=.21)raised(which===1?side:side-sw,which===1?side+sw:side,yy,yy+.043,-.106,-.07,0x4f5a4c);
      }
      if(glow&&form!=='vent'&&form!=='high'&&grain(house.index,Math.round(left*5+fixed*9+bottom*11))<.68){
        panel(left+.09,right-.09,bottom+.095,top-.09,0xffb366,inset-.012,(p0,p1,p2,p3,n,color)=>glow(lightMask,p0,p1,p2,p3,n,color));
      }
    }
    return {door:doors,windows};
  }

  global.XSMingyuewanFacades=Object.freeze({section,facade,roofs,granule:grain});
})(typeof window==='undefined'?globalThis:window);
