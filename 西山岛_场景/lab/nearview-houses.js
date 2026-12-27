/* Lab-only finish for the existing cell roof, recessed openings and surveyed footprints.
   The extra coordinates are local to each house, so patterns survive chunk/LOD changes. */
globalThis.XSNearviewHouses = (() => {
  'use strict';
  const {section, granule} = XSMingyuewanFacades;
  const plaster = [0xf4efe2,0xdbded6,0xf5f4ed,0xe8dfcf,0xe2e6e1];
  const tiles = [0x46525c,0x505b5e,0x3e4a53,0x536064,0x485357,0x505754];
  const timber = [0x794736,0x725041,0x5e4439,0x76452f];
  const glass = new Set([0x465751,0x555347,0x353f3d]);
  const solid = new Array(12).fill(0);
  const panelUV = code => [1,0,code, 1,1,code, 0,1,code, 0,0,code];
  const up = [0,1,0], down = [0,-1,0];
  const fixed = n => Math.round(n*10000)/10000;

  // houseCoord.z carries the finish ID and a constant per-face parameter.
  // Fine detail fades before its pitch reaches the projected pixel size.
  const shaderHelpers = `
    varying vec3 vHouse;
    uniform float houseDusk;
    uniform float livedIn;
    float houseHash(vec2 q){
      vec3 h = fract(vec3(q.xyx)*vec3(.1031,.1030,.0973));
      h += dot(h,h.yzx+33.33);
      return fract((h.x+h.y)*h.z);
    }
    float houseMortar(vec2 p, vec2 width, vec2 pixel){
      vec2 d = abs(fract(p+.5)-.5);
      vec2 line = 1.0-smoothstep(width,width+max(pixel*.72,vec2(.001)),d);
      line *= 1.0-smoothstep(width*1.6,width*7.0,pixel);
      return max(line.x,line.y);
    }
    vec3 houseMasonry(vec2 p, vec2 pixel){
      vec2 pitch = vec2(1.25,4.);
      vec2 tile = p*pitch;
      tile.x += .5*floor(tile.y);
      float stone = houseHash(floor(tile));
      float split = houseMortar(tile,vec2(.013,.036),pixel*pitch);
      return mix(vec3(.222,.222,.207),vec3(.432,.420,.379),stone)*(.98-.45*split);
    }
  `;
  const shaderFinish = `
    vec2 p = vHouse.xy;
    vec2 pixel = fwidth(p);
    float kind = floor(vHouse.z);
    float style = fract(vHouse.z);
    if(kind==8.0) {
      // Exposed courses on utility walls and selected end walls.
      vec2 course=p*vec2(2.5,6.);
      course.x+=.5*mod(floor(course.y),2.);
      float tone=floor(houseHash(floor(course))*4.);
      float mortar=houseMortar(course,vec2(.02,.05),pixel*vec2(2.5,6.));
      vec3 brick=mix(vec3(.24,.236,.22),vec3(.39,.36,.31),tone/3.);
      diffuseColor.rgb=brick*(1.-.33*mortar)*(.77+.23*step(.6,p.y));
      if(p.y<.5) diffuseColor.rgb=houseMasonry(p,pixel);
    }else if(kind==1.0 || kind==6.0 || kind==7.0){
      vec2 block = floor(p*5.);
      float whitewash = floor(3.*houseHash(block))-1.;
      float shade = step(style*64.-.20,p.y);
      float aged = step(.64,houseHash(vec2(floor(block.x*.25),3.)));
      float stain = step(block.y,3.+2.*aged+whitewash);
      diffuseColor.rgb *= 1.-.19*shade+.028*whitewash-.075*stain;
      diffuseColor.rgb *= mix(vec3(.88,.89,.85),vec3(1.),step(.6+.2*step(.6,houseHash(vec2(block.x,1.))),p.y));
      float brickTop = .4+.2*step(.64,houseHash(vec2(floor(p.x*1.5),2.)))+.2*aged;
      if(stain>.5 && p.y>.49 && p.y<brickTop) {
        vec2 bond=p*vec2(2.5,6.);
        bond.x+=.5*floor(bond.y);
        diffuseColor.rgb = vec3(.32,.305,.265)*(.72+.48*houseHash(floor(bond)));
        diffuseColor.rgb *= 1.-.28*houseMortar(bond,vec2(.018,.04),pixel*vec2(2.5,6.));
      }
      if(p.y<.5) diffuseColor.rgb = houseMasonry(p,pixel)*(.78+.22*step(.25,p.y));
      // Broad, broken patches of damp lime and short drips, in wall metres.
      // Phase depends on the wall, so it continues across separate window bays.
      if (p.y>.48) {
        vec2 cell=floor(p*10.);
        float leak=houseHash(vec2(floor(cell.x/6.),style));
        float fringe=houseHash(vec2(cell.x,17.));
        float bay=houseHash(vec2(floor(p.x*.31),style*91.));
        float damp=1.-smoothstep(.31,.66+.35*leak+.25*fringe+.56*bay,cell.y*.1);
        float base=step(cell.y,5.+floor(4.*fringe+2.*leak));
        float moss=base*step(.54,bay)*step(.37,leak);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.186,.228,.128),moss*(.22+.36*damp));
        // Local repairs on lime walls and short runnels below a projecting eave.
        float coat=houseHash(floor(cell/vec2(18.,9.))+style*73.);
        if(coat>.935 && fringe+leak>.63)
          diffuseColor.rgb*=vec3(.9,.93,.93);
        if(leak>.79 && fringe>.62)
          diffuseColor.rgb*=1.-.137*smoothstep(-1.9,0.,cell.y*.1-style*64.);
        float worn=houseHash(floor(cell/vec2(7.,4.)));
        float shadeLine=1.-smoothstep(0.,.56+.55*leak+.24*fringe,style*64.-cell.y*.1);
        diffuseColor.rgb*=1.-vec3(.27,.23,.24)*damp-.14*shadeLine-.065*step(.81,worn);
        if (worn+.19*fringe>1.01 && damp>.21)
          diffuseColor.rgb=mix(diffuseColor.rgb,houseMasonry(p,pixel),.5);
      }
      if(kind>=6.0) {
        vec2 d = p-vec2(0.,kind==6.0 ? 1.90 : 2.20);
        totalEmissiveRadiance += houseDusk*vec3(.24,.124,.05)*exp(-dot(d,d)*3.7);
      }
    }else if(kind==2.0){
      // Two block values per roll tile with a shared phase on every tread.
      vec2 uv = p*vec2(2.5,2.5);
      float v = fract(uv.x);
      float roll = step(.43,v)*.48-step(.73,v)*.73;
      float lip = step(.82,fract(uv.y));
      float visible = 1.-smoothstep(.17,.8,pixel.x*2.5);
      float variation = floor(3.*houseHash(floor(uv)))-1.;
      diffuseColor.rgb *= 1.+visible*(roll-.12*lip+.09*variation);
      {
        // Repaired runs follow the original rows. Keep the variation in small
        // groups, broken at individual tile ends, instead of tinting a full roof.
        vec2 course=floor(uv);
        float repair=houseHash(floor(course/vec2(4.,3.))+floor(style*1000.+.1));
        float fleck=houseHash(course+13.);
        vec3 patina=repair>.87 ? vec3(.64,.72,.84) :
          repair<.12 ? vec3(1.39,1.28,1.10) : vec3(1.);
        if(repair<.075 && fleck>.59) patina=vec3(1.04,1.31,.78);
        diffuseColor.rgb*=mix(vec3(1.),patina,visible*step(.16,fleck));
      }
    }else if(kind==3.0){
      float plank = floor(3.*houseHash(vec2(floor(p.x*6.),1.)))-1.;
      diffuseColor.rgb *= .87+.09*plank;
    }else if(kind==4.0){
      // Sashes are geometry. Thin secondary lattice stays on the glass behind them.
      vec2 pitch = style>.58 ? vec2(6.,4.) : vec2(4.,3.);
      float lattice = houseMortar(p*pitch,vec2(.042,.043),pixel*pitch);
      float pane = houseHash(floor(p*pitch)+vec2(style*63.,5.));
      vec3 reflected = diffuseColor.rgb*(.72+.45*step(.5,p.y)+.24*pane);
      diffuseColor.rgb = mix(reflected,vec3(.115,.065,.037),lattice);
      float lit = houseDusk*step(.40,style)*(1.-lattice);
      totalEmissiveRadiance += vec3(.87,.488,.214)*lit*(.42+.26*step(.5,p.y)+.13*pane);
      // A blind just inside a few unlit sashes. The vent code is 4.11.
      if(livedIn>.5 && ((style>.128 && style<.37) || (style>.05 && style<.09))) {
        float hem=.15+.135*mod(floor(style*28.),4.);
        float cane=floor(p.y*23.);
        float tone=.82+.25*houseHash(vec2(cane,style));
        float tapes=step(abs(abs(p.x-.5)-.32),.015);
        float slat=1.-.38*step(fract(p.y*23.),.135)-.34*tapes;
        vec3 bamboo=vec3(.47,.275,.105)*tone*slat;
        if(p.y<hem+.04) bamboo=vec3(.19,.093,.042);
        diffuseColor.rgb=mix(diffuseColor.rgb,bamboo,step(hem,p.y)*.91);
      }
    }else if(kind==5.0){
      totalEmissiveRadiance += (style>.5 ? vec3(.66,.365,.124) : vec3(.74,.136,.032))*houseDusk;
    }
  `;

  function material(duskUniform = {value:0},life = {value:0}) {
    const mat = new THREE.MeshLambertMaterial({vertexColors:true});
    mat.onBeforeCompile = shader => {
      shader.uniforms.houseDusk = duskUniform;
      shader.uniforms.livedIn = life;
      shader.vertexShader = 'attribute vec3 houseCoord; varying vec3 vHouse;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vHouse=houseCoord;');
      shader.fragmentShader = shaderHelpers + shader.fragmentShader
        .replace('#include <color_fragment>', '#include <color_fragment>\n' + shaderFinish);
    };
    mat.customProgramCacheKey = () => 'xs-nearview-houses-v1';
    return mat;
  }

  function attach(mesh,coords) {
    if (mesh && coords.length) {
      if (mesh.geometry.attributes.position.count*3 !== coords.length) throw new Error('房屋材质坐标数量不符。');
      mesh.geometry.setAttribute('houseCoord',new THREE.Float32BufferAttribute(coords,3));
    }
  }

  // Work in a right-handed frame along the wall, up, and out. Closed faces are
  // used only for pieces that hang free, otherwise the wall hides the back.
  function frame(house,quad,n,plane) {
    const r = [n[2],0,-n[0]], left = [-r[0],0,-r[2]], back = [-n[0],0,-n[2]];
    const point = (u,h,d) => [house.x+r[0]*u+n[0]*(plane+d),house.base+h,house.z+r[2]*u+n[2]*(plane+d)];
    return (lo,hi,y0,y1,d0,d1,rgb,close=false,code=0) => {
      const a=point(lo,y0,d1), b=point(hi,y0,d1), c=point(hi,y1,d1), d=point(lo,y1,d1);
      const e=point(lo,y0,d0), f=point(hi,y0,d0), g=point(hi,y1,d0), h=point(lo,y1,d0);
      const uv = code ? panelUV(code) : solid;
      quad(a,b,c,d,n,rgb,uv);
      quad(b,f,g,c,r,rgb,uv);
      quad(e,a,d,h,left,rgb,uv);
      quad(d,c,g,h,up,rgb,uv);
      quad(e,f,b,a,down,rgb,uv);
      if (close) quad(f,e,h,g,back,rgb,uv);
    };
  }

  function doorHood(box,lo,hi,top,seed,compact,near,porchLight) {
    const wood = 0x684636, cap = 0x465054;
    const out = compact ? .32 : .48;
    box(lo-.17,hi+.17,top+.11,top+.22,0,out-.08,wood);
    box(lo-.22,hi+.22,top+.22,top+.32,0,out,cap);
    if (!near) return;
    if (porchLight) {
      const x=lo-.09;
      box(x-.075,x+.075,top-.12,top+.11,.119,.269,0x52493a,true);
      box(x-.066,x+.066,top-.10,top+.074,.110,.278,0xe1cea3,true,5.75);
      return;
    }
    box(lo-.13,hi+.13,top+.32,top+.39,0,out-.14,0x606869);
    for (const x of [lo,hi]) {
      box(x-.055,x+.055,top-.025,top+.115,.06,.27,wood);
      box(x-.095,x+.095,.025,.32,0,.165,0x918b7d);
    }
    if (seed<.24) {
      const x = seed<.12 ? hi+.08 : lo-.08;
      box(x-.025,x+.025,top-.055,top+.115,.316,.366,0x493932,true);
      box(x-.085,x+.085,top-.105,top-.055,.256,.426,0x60402a,true);
      box(x-.128,x+.128,top-.402,top-.105,.213,.469,0xc8482e,true,5.25);
      box(x-.082,x+.082,top-.457,top-.402,.259,.423,0x9b622f,true);
      box(x-.023,x+.023,top-.555,top-.457,.318,.364,0xa23520,true);
    }
  }

  function planter(box,mid,bottom,seed) {
    // The box sits on the existing projecting sill, even on a steep site.
    const h = bottom+.055;
    box(mid-.215,mid+.215,h,h+.14,.016,.17,0x955940,true);
    box(mid-.24,mid+.24,h+.14,h+.185,.01,.19,0xb37451,true);
    box(mid-.19,mid+.17,h+.185,h+.31,.02,.22,0x546c3b,true);
    box(mid-.14,mid+.005,h+.31,h+.415,.045,.18,0x788c45,true);
    box(mid+.055,mid+.205,h+.265,h+.36,.10,.245,0x829954,true);
    if (seed>.91) box(mid+.08,mid+.155,h+.36,h+.426,.15,.22,0xd66c4e,true);
  }

  // One kit per source building. The same proportions drive masonry openings,
  // woodwork and roof terminations on all sides and at both LODs.
  function kit(house) {
    const seed=house.index, pick=k=>granule(seed,k);
    const type=house.facade, modest=house.role==='utility';
    const gallery=['timber','lattice','asymmetric'].includes(type);
    const screen=type==='lattice' || type==='timber' && pick(318)>.42;
    const wing=type==='gable' || type==='lattice' && pick(819)>.28;
    const finish=modest ? 'board' : screen ? 'screen' : type==='shutter' ? 'shutter' :
      type==='gable' ? 'stone' : 'rail';
    return {
      masonry:modest || !gallery && pick(88)<.31,
      boarded:gallery && house.floors===2 && (type==='timber' || screen && pick(42)>.5),
      finish,screen,wing, gallery, paired:gallery || pick(192)>.56,
      slot:type==='gable' ? .6 : gallery ? 1.2 : .8,
      width:screen ? 1.8 : type==='gable' ? 1 : gallery ? 1.6 : 1.4,
      sill:type==='gable' ? 1.2 : gallery ? .8 : 1,
      height:type==='gable' ? 1 : gallery ? 1.6 : 1.2,
      cap:modest ? 'plain' : wing ? 'stepped' : type==='asymmetric' && house.width>house.depth*.83 ? 'short' : gallery && pick(227)>.44 ? 'swept' : 'straight',
      door:modest ? 'shed' : wing ? 'portal' : screen ? 'light' : pick(751)>.58 ? 'red' : 'plank',
      wood:modest ? 0x776958 : screen ? 0x51392c : type==='shutter' ? 0x495f54 : timber[seed%timber.length],
      roof:tiles[seed%tiles.length], projection:modest ? .24 : wing ? .56 : gallery ? .49 : .39,
    };
  }

  function windowTrim(box,lo,hi,low,high,kit,highWindow,near,variant) {
    const w=hi-lo,h=high-low;
    const timber=kit.wood, sill=kit.wing ? 0xada99c : 0x817468;
    const hood=highWindow || kit.wing || kit.finish==='shutter' || variant>.55;
    // Tiled eyebrows over deep recesses, with a thin fascia and timber brackets.
    if(hood) {
      const reach=highWindow ? .27 : .38;
      box(lo-.10,hi+.10,high+.038,high+.13,0,reach,kit.roof);
      box(lo-.05,hi+.05,high+.13,high+.21,0,reach-.12,0x606765);
      if(near) for(const x of [lo+.09,hi-.09])
        box(x-.055,x+.055,high-.06,high+.038,0,reach-.045,timber);
    }
    if(highWindow) {
      for(const x of [lo+.04,hi-.04]) box(x-.04,x+.04,low+.05,high,-.18,.035,sill);
      if(near) for(let j=1;j<4;j++){
        const x=lo+j*w/4;
        box(x-.029,x+.029,low,high,-.245,-.10,timber,true);
      }
      return;
    }
    // A sliding panel parked partly across selected openings. Its visible
    // width stays constant as the glazing switches detail levels.
    const sliding=variant<.22 && w>.82 && h>.74 && !kit.screen;
    const shade=!sliding && variant>.35 && variant<.48 && w>.84 && h>.87 && !kit.boarded;
    if(shade) {
      // A slatted rush blind, partly rolled. All pieces sit inside this window bay.
      const end=high-h*(.26+(variant-.35)*3.2);
      box(lo+.04,hi-.04,end,high+.022,.057,.086,variant>.425?0xb99c67:0xae835a,true);
      box(lo+.02,hi-.02,high-.016,high+.042,-.03,.102,timber);
      box(lo+.04,hi-.04,end-.038,end+.029,.049,.119,0x795b3c,true);
      if(near){
        for(let y=end+.09;y<high-.06;y+=.085)
          box(lo+.04,hi-.04,y,y+.013,.085,.092,0x806344);
        for(const x of [lo+w*.22,hi-w*.22])
          box(x-.011,x+.011,end-.026,high,.091,.102,0x67533d);
      }
    }
    if(sliding){
      const right=variant<.108,q=w*(right?.26:.34);
      const a=right?hi-q:lo,b=right?hi:lo+q;
      const tint=kit.finish==='shutter'?0x4b645a:variant<.13?0x576f67:0x85634a;
      box(a,b,low+.06,high-.05,-.031,.031,tint,true);
      for(const y of [low+.16,high-.21])box(a,b,y,y+.065,.031,.06,timber);
      if(near)for(let j=1;j<4;j++){
        const u=a+j*(b-a)/4;
        box(u-.008,u+.008,low+.07,high-.06,.03,.035,0x493e31);
      }
    }
    if(!near) return;
    const transom=high-Math.min(.35,h*.26);
    box(lo+.04,hi-.04,transom-.038,transom+.038,-.24,-.045,timber,true);
    const bars=kit.screen ? (w>1.4 ? 8 : 6) : 4;
    for(let j=1;j<bars;j++) {
      const x=lo+w*j/bars;
      box(x-.023,x+.023,kit.screen ? low+.08 : transom+.038,high-.05,-.235,-.092,timber,true);
    }
    if(kit.screen && h>=1.34) {
      box(lo+.08,hi-.08,low+.06,low+.30,-.215,-.07,timber,true);
      box(lo+.04,hi-.04,low+.30,low+.37,-.16,.015,0x82533d,true);
    } else if (!sliding && !shade && (kit.finish==='shutter' || variant<.32)) {
      // A partly closed leaf lies inside the opening, clear of adjoining doors.
      const x=variant<.5 ? lo+.08 : hi-.08-w*.24;
      box(x,x+w*.24,low+.055,high-.08,-.08,.02,0x4c6154,true);
      for(let j=0;j<5;j++) {
        const y=low+.14+j*(h-.27)/5;
        box(x+.02,x+w*.24-.02,y,y+.065,.02,.055,0x74816a);
      }
    } else if (w>1.2) {
      for(const x of [lo+.18,hi-.18])
        box(x-.05,x+.05,low-.20,low-.08,0,.15,sill);
    }
  }

  function portal(box,lo,hi,top,kit,near) {
    const stone=kit.wing ? 0x858986 : 0xa7a091;
    if(kit.door==='portal') {
      for(const x of [lo-.05,hi+.05]) {
        box(x-.09,x+.09,.20,top+.1,0,.14,stone);
        box(x-.13,x+.13,.09,.36,0,.20,0x757772);
        box(x-.13,x+.13,top-.05,top+.11,0,.21,0xb2ad9d);
      }
      box(lo-.24,hi+.24,top+.32,top+.53,0,.28,0xb0aea2);
      box(lo-.29,hi+.29,top+.53,top+.62,0,.35,kit.roof);
      box(lo-.22,hi+.22,top+.62,top+.69,0,.20,0x656c6b);
      if(near) for(const x of [lo-.19,hi+.19])
        box(x-.09,x+.09,top+.69,top+.80,.02,.23,0x454e53,true);
    } else if (kit.door==='red' || kit.door==='light') {
      const color=kit.door==='red' ? 0x9e3925 : kit.wood;
      for(const x of [lo,hi]) box(x-.06,x+.06,.36,top-.05,0,.087,color);
      box(lo-.07,hi+.07,top-.015,top+.08,0,.14,color);
    }
    if(!near || kit.door==='shed') return;
    const centre=(lo+hi)*.5;
    box(centre-.34,centre+.34,top+.115,top+.215,.39,.45,0x4c3428,true);
    for(let x=lo-.11;x<hi+.16;x+=.24)
      box(x-.06,x+.06,top+.24,top+.35,.30,.515,kit.roof,true);
  }

  function emit(house,quad,level='mid') {
    const {eave,shade} = section(house);
    const near=level==='near', compact=house.role==='utility', seed=house.index;
    const turn = house.facade==='gable' && house.width<13;
    // Narrow end entries have little room for a sidelight or hanging lantern.
    const endEntry = house.role==='home' && house.door?.axis===(turn ? 1 : 0) &&
      (turn ? house.width : house.depth)<6 && house.door.width<=1.2;
    const porchLight = compact || endEntry;
    const cs=Math.cos(house.angle), sn=Math.sin(house.angle);
    const ridge=[turn ? -sn : cs,0,turn ? cs : sn], across=[-ridge[2],0,ridge[0]];
    const coord = (a,v) => fixed((a[0]-house.x)*v[0]+(a[2]-house.z)*v[2]);
    const y = a => fixed(a[1]-house.base);
    const wall = compact ? 0xd5cfbc : plaster[Math.floor(granule(seed,13)*plaster.length)];
    const style=kit(house), {roof,wood}=style;
    const doorWood=style.door==='red' ? 0x933922 : style.door==='portal' ? 0x59382a : wood;
    const origin = seed%41;
    const tileFace = (a,b,c,d,n) => {
      const uv=[];
      for (const p of [a,b,c,d])
        uv.push(coord(p,ridge),n[1] ? coord(p,across) : y(p),2.25+(seed%37)/128);
      quad(a,b,c,d,n,roof,uv);
    };
    const walls = (a,b,c,d,n) => {
      const right=[n[2],0,-n[0]], door=house.door;
      const lit = porchLight && door?.outward &&
        n[0]*door.outward[0]+n[2]*door.outward[1]>.99 && Math.abs(coord(a,n)-door.edge*door.sign)<.01;
      const offset = lit ? .09+door.width/2-door.along*door.sign*(door.axis ? 1 : -1) : origin;
      const side=house.door?.outward && n[0]*house.door.outward[0]+n[2]*house.door.outward[1]<.5;
      const code=style.masonry && side ? 8 : (lit && near ? (compact ? 6 : 7) : 1)+Math.min(.95,eave/64);
      const x=coord(a,right)+offset, u=coord(c,right)+offset, low=y(a), high=y(c);
      quad(a,b,c,d,n,wall,[x,low,code,x,high,code,u,high,code,u,low,code]);
      if (near && low<.50 && high>0 && x-u>.08) {
        const box=frame(house,quad,n,coord(a,n));
        const stone=[0x9e9d92,0xaca99b,0x94958d,0xb4b1a4];
        // Clip each offset course to the original wall span, including openings.
        for (let row=0;row<2;row++) {
          const bottom=Math.max(row*.25,low),top=Math.min(row*.25+.25,high);
          if(top-bottom<.035) continue;
          for(let i=Math.floor((u+.4*row)/.8);i*.8-.4*row<x;i++) {
            const start=i*.8-.4*row;
            const left=Math.max(u,start),right=Math.min(x,start+.8);
            if(right-left<.04) continue;
            const tone=granule(seed,Math.abs(i)*7+row*3+23);
            if(row===0 && tone<.22 && right-left>.23){
              const q=(left+right)*.5-offset;
              box(q-.08,q+.08,.016,.081,.075,.092,0x67704b);
            }
            box(left-offset+.009,right-offset-.009,bottom+.006,top-.006,
              0,row ? .055 : .08,stone[Math.floor(tone*4)]);
          }
        }
      }
    };
    const ridgeRuns = [];
    const result = XSMingyuewan.emitHouse({...house,nearviewKit:style},(a,b,c,d,n,rgb) => {
      if (n[1]===1 && y(a)>=eave-.001) {
        const x=coord(a,ridge), u=coord(c,ridge), z=coord(a,across), v=coord(c,across);
        tileFace(a,b,c,d,n);
        if (!compact && Math.max(z,v)===0) ridgeRuns.push({lo:Math.min(x,u),hi:Math.max(x,u),h:y(a)});
        return;
      }
      if (n[1]!==0 || y(a)>=y(b) || y(b)!==y(c)) {
        quad(a,b,c,d,n,rgb,solid);
        return;
      }
      const low=y(a), high=y(b);
      if (low>=eave-.001 && high>eave+.001) {
        if (low>eave+.001) {
          // Use half a cell of the existing lower roof, never an open courtyard.
          // Both LODs share this 40 cm tread and the same tile phase.
          if (high-low<.25) {
            tileFace(a,b,c,d,n);
            return;
          }
          const m=[a[0],(a[1]+b[1])/2,a[2]], w=[d[0],m[1],d[2]];
          const out = p => [p[0]+n[0]*.4,p[1],p[2]+n[2]*.4];
          const am=out(m), dw=out(w), ao=out(a), doo=out(d);
          tileFace(m,b,c,w,n);
          tileFace(ao,am,dw,doo,n);
          tileFace(am,m,w,dw,up);
          quad(a,m,am,ao,[n[2],0,-n[0]],roof,solid);
          quad(doo,dw,w,d,[-n[2],0,n[0]],roof,solid);
          return;
        }
        // The end wall continues up to the stepped coping. Only the two
        // downhill sides carry broad eaves and projecting timber supports.
        walls(a,b,c,d,n);
        const along = [n[2],0,-n[0]], lo=coord(c,along), hi=coord(a,along);
        const box = frame(house,quad,n,coord(a,n));
        if (Math.abs(n[0]*ridge[0]+n[2]*ridge[2])>.9) {
          // Raised party walls follow only the original exposed gable steps.
          const offset=style.wing ? .38 : style.cap==='swept' ? .12 : 0;
          if(offset) {
            box(lo,hi,high-.04,high+offset,-.13,.06,wall,true);
            box(lo,hi,high+offset-.09,high+offset,-.15,.10,0xaaa99c,true);
          }
          const edge=high+offset;
          box(lo,hi,edge-.025,edge+.095,-.19,.17,roof,true);
          if(style.wing) box(lo,hi,edge+.095,edge+.18,-.10,.08,0x64696a,true);
        } else {
          const out=style.projection;
          if(style.gallery && house.floors>1 && hi-lo>3.2) {
            const rail=.2+section(house).floorHeight;
            box(lo,hi,rail-.10,rail+.08,0,.085,wood);
            box(lo,hi,rail+.08,rail+.19,0,.22,roof);
          }
          box(lo,hi,high-.16,high,0,out,roof);
          box(lo,hi,high-.24,high-.14,0,out-.12,0x594139);
          if (near && !compact && hi-lo>2.1) {
            for(let u=lo+.2;u<hi-.12;u+=.4) {
              box(u-.085,u+.085,high-.15,high+.066,0,out+.065,0x424d53,true);
              box(u-.075,u+.075,high-.32,high-.16,0,out-.04,0x745343);
            }
          }
        }
        return;
      }
      if (rgb===shade.wall || high<=.201 && (rgb===0x8e8d80 || rgb===0xa7a396)) {
        walls(a,b,c,d,n);
        return;
      }
      const along=[n[2],0,-n[0]], lo=coord(c,along), hi=coord(a,along);
      if (glass.has(rgb)) {
        // Remove the LOD-specific recess before picking stable per-window variants.
        const plane = fixed(coord(a,n)+(near ? .26 : .19));
        const bay = Math.round((lo+origin)*13+low*11+plane*7+n[0]*39+n[2]*51);
        const pane = granule(seed,bay+31), flowers = granule(seed,bay+119);
        const vent = compact || rgb===0x555347 && high-low<.7;
        if(compact && near) {
          const slats=frame(house,quad,n,plane);
          for(let j=1;j<=3;j++) {
            const h=low+j*(high-low)*.25;
            slats(lo,hi,h-.038,h+.038,-.135,.038,wood,true);
          }
        }
        if(style.boarded && low>2.65 && rgb!==0x555347) {
          const framing=frame(house,quad,n,plane);
          framing(lo-.09,hi+.09,low-.41,low-.09,0,.088,wood);
          for(const x of [lo,hi]) framing(x-.065,x+.065,low-.41,high+.035,.0,.10,wood);
          if(near) {
            const bays=Math.max(2,Math.round((hi-lo)/.42));
            for(let j=0;j<bays;j++)
              framing(lo+.035+j*(hi-lo)/bays,lo-.035+(j+1)*(hi-lo)/bays,low-.35,low-.15,.088,.119,0x76513b);
          }
        }
        if(!compact) windowTrim(frame(house,quad,n,plane),lo,hi,low,high,style,rgb===0x555347,near,flowers);
        quad(a,b,c,d,n,style.screen ? 0x687570 : 0x495b60,panelUV(4.01+(vent ? .1 : .97*pane)));
        if (near && !compact && hi-lo>.86 && low<1.5 && flowers>.82)
          planter(frame(house,quad,n,plane),(lo+hi)/2+(hi-lo)*.14,low,flowers);
        return;
      }
      if (rgb===shade.wood && high-low>1.45 && hi-lo>.55 && low<.32) {
        quad(a,b,c,d,n,doorWood,panelUV(porchLight && near ? 3.05 : hi-lo>1.06 ? 3.75 : 3.25));
        const box=frame(house,quad,n,coord(a,n)+.282);
        if (near) {
          const panel=frame(house,quad,n,coord(a,n));
          const leaves=hi-lo>1.06 ? 2 : 1; // Reuse the facade's original metal pulls.
          for (let j=0;j<leaves;j++) {
            const l=lo+j*(hi-lo)/leaves, r=l+(hi-lo)/leaves;
            const light=style.door==='light' || style.door==='portal' && style.screen;
            const rails=light ? [low+.10,low+.65,high-.75,high-.10] :
              style.door==='plank' ? [low+.11,high-.13] : [low+.09,low+.59,high-.10];
            for (const h of rails)
              panel(l+.02,r-.02,h-.05,h+.05,0,.045,style.door==='red' ? 0x733624 : 0x78503b);
            if(light) {
              panel(l+.095,r-.095,high-.695,high-.155,0,.018,0x66706a,false,4.62);
              for(let k=1;k<4;k++) {
                const x=l+(r-l)*k/4;
                panel(x-.02,x+.02,high-.71,high-.14,.018,.05,wood);
              }
            } else if(style.door==='red' || style.door==='portal') {
              for(const h of [low+.35,high-.32]) for(const x of [l+.14,r-.14])
                panel(x-.028,x+.028,h-.028,h+.028,0,.07,0xb49254);
            }
            for(const x of [l+.06,r-.06])
              panel(x-.04,x+.04,low+.14,high-.15,0,.05,wood);
          }
        }
        portal(box,lo-.06,hi+.06,high+.10,style,near);
        doorHood(box,lo-.06,hi+.06,high+.10,granule(seed,house.floors),compact,near,porchLight);
        return;
      }
      quad(a,b,c,d,n,rgb===shade.wood ? wood : rgb,solid);
    },level);

    // Merge ridge strips split by the original near-view tile shading.
    ridgeRuns.sort((a,b)=>a.lo-b.lo);
    for (let i=0;i<ridgeRuns.length;) {
      const {lo,h}=ridgeRuns[i], box=frame(house,quad,across,0);
      let hi=ridgeRuns[i++].hi;
      while (i<ridgeRuns.length && hi===ridgeRuns[i].lo && h===ridgeRuns[i].h) hi=ridgeRuns[i++].hi;
      box(lo,hi,h-.06,h+.165,-.155,.155,0x697377,true);
      if(near) for(let p=lo+.2;p<hi-.06;p+=.4)
        box(p-.055,p+.055,h+.09,h+.195,-.18,.18,0x434f54,true);
      if(style.cap==='short' && hi-lo<1.61) continue;
      if (style.cap!=='straight') box(lo,hi,h+.165,h+.265,-.085,.085,0x384649,true);
      if (hi-lo>2) for(const end of [-1,1]) {
        const u=end<0 ? lo+.15 : hi-.15;
        const lift=style.cap==='swept' ? .33 : style.wing ? .24 : .115;
        box(u-.15,u+.15,h+.165,h+.165+lift,-.175,.175,0x515e62,true);
        if(style.cap==='swept') {
          box(u-.35,u+.35,h+.265,h+.37,-.115,.115,0x666f70,true);
          box(u+end*.15-.14,u+end*.15+.14,h+.46,h+.62,-.12,.12,roof,true);
        }
      }
    }
    return result;
  }

  return Object.freeze({emit,material,attach,kit});
})();
