/* Courtyards and garden of Renbentang, interpreted within the mapped museum perimeter. */
(function (global) {
  'use strict';

  const stone = 0x9a998c, coping = 0xb5aea0, plaster = 0xd5cfc1;
  const brick = 0x858782, darkBrick = 0x6d746f, relief = 0x9d9e95;
  const timber = 0x594438, trim = 0x765b49, darkWood = 0x403934;
  const tile = 0x485452, ridge = 0x636d64;
  const slabs = [0xbab2a1, 0xa8a398, 0xada796, 0xb4ae9f];

  function courtyardFrame(layout, emit) {
    const [x,z] = layout.origin;
    const cs = Math.cos(layout.angle), sn = Math.sin(layout.angle);
    const place = ([u,y,v]) => [x+u*cs-v*sn, y, z+u*sn+v*cs];
    const quad = (a,b,c,d,n,color) => emit(place(a),place(b),place(c),place(d),
      [n[0]*cs-n[2]*sn,n[1],n[0]*sn+n[2]*cs],color);
    return {quad, place};
  }

  function roof(box, u, v, width, depth, eave, rise, level) {
    const steps = level==='far' ? 3 : level==='mid' ? 5 : 9;
    box(u,eave-.095,v,width,.19,depth,timber);
    for (let row=0; row<steps; row++) {
      const span = depth-(depth-.27)*row/steps;
      const y = eave+(row+.5)*rise/steps;
      box(u,y,v,width,rise/steps+.015,span,row===0 ? ridge : tile);
      if (level!=='near' || row>1) continue;
      for (let x=u-width/2+.16; x<u+width/2-.1; x+=.33) {
        for (const side of [-1,1]) box(x,y+.035,v+side*(span/2-.036),.095,rise/steps+.02,.14,ridge);
      }
    }
    box(u,eave+rise+.075,v,width+.12,.185,.31,ridge);
    for (const side of [-1,1]) {
      box(u+side*(width/2-.11),eave+rise+.20,v,.30,.22,.26,ridge);
      if (level!=='far') box(u+side*(width/2+.03),eave+rise+.30,v,.19,.20,.20,ridge);
    }
  }

  function masonry(box, left, right, v, floor, height, thick, near) {
    const span = right-left, u = (left+right)/2;
    box(u,floor+height/2-.24,v,span,height+.48,thick,plaster);
    box(u,floor+.27,v,span+.025,.54,thick+.08,brick);
    box(u,floor+height+.055,v,span+.13,.19,thick+.24,tile);
    if (!near) return;
    for (let row=0; row<3; row++) {
      for (let x=left-(row%2)*.22; x<right-.05; x+=.44) {
        const a = Math.max(left+.025,x), b = Math.min(right-.025,x+.405);
        if (b>a+.04) box((a+b)/2,floor+.087+row*.17,v,b-a,.143,thick+.115,(Math.round(x*17)+row)%4 ? brick : relief);
      }
    }
  }

  function reliefBand(box, u, y, v, span, near) {
    box(u,y,v,span,.56,.32,darkBrick);
    box(u,y-.32,v,span+.13,.115,.40,relief);
    box(u,y+.31,v,span+.20,.13,.43,relief);
    if (!near) return;
    for (let x=u-span/2+.21; x<u+span/2-.13; x+=.29) {
      box(x,y,v+.185,.18,.32,.085,brick);
      box(x-.067,y+.065,v+.235,.082,.15,.077,relief);
      box(x+.066,y-.065,v+.235,.082,.15,.077,relief);
    }
  }

  function doorway(box, u, v, base, level, width, garden) {
    const near = level === 'near';
    const widthFrame = width+.84, beam = garden ? 3.23 : 3.68;
    box(u,base+.025,v+.75,widthFrame+.15,.33,2.15,coping);
    if (garden) box(u,base+.07,v-.12,widthFrame,.24,.58,stone);
    for (const side of [-1,1]) {
      const x = u+side*(width/2+.24);
      box(x,base+.25,v,.74,.50,.85,stone);
      box(x,base+(beam+.34)/2,v,.51,beam-.34,.63,darkBrick);
      box(x+side*.20,base+beam-.30,v,.66,.27,.76,relief);
      if (near) {
        box(x,base+1.58,v+.35,.097,2.22,.11,relief);
        box(x,base+2.48,v+.41,.33,.115,.11,coping);
        box(x,base+.54,v+.44,.51,.135,.205,coping);
      }
    }
    reliefBand(box,u,base+beam,v,widthFrame,near);
    box(u,base+beam-.055,v+.208,width*.49,.265,.10,0x62534a);
    roof(box,u,v,widthFrame+.92,2.22,base+beam+.44,.84,level);
  }

  function thresholdAndWalls(box, layout, level) {
    const [u,v] = layout.gate, base = layout.base, near = level === 'near';
    masonry(box,1.8,u-2.32,v,base,2.30,.52,near);
    masonry(box,u+2.32,46.2,v,base,2.30,.52,near);
    doorway(box,u,v,base,level,4.08,true);
    box(u,base+.040,v-1.73,6.25,.29,4.9,coping);
    if (level==='far') return;
    // Return walls leave the entrance and garden circulation open.
    for (const x of [1.8,46.0]) {
      const length = x<10 ? 17.4 : 23.5;
      box(x,base+.96,v-length/2,.49,2.34,length,plaster);
      box(x,base+2.19,v-length/2,.73,.23,length+.15,tile);
    }
    for (const side of [-1,1]) {
      const x = u+side*3.1;
      box(x,base+.24,v+.9,.77,.42,.77,stone);
      box(x,base+.47,v+.9,.64,.08,.64,coping);
      box(x,base+.64,v+.9,.36,.23,.39,0x536948);
    }
    if (!near) return;
    for (const [x,z,w,d] of [[u,-5.15,4.8,14.3],[28.7,-5.0,2.8,12.9],[31,-11.6,3.55,9.5]]) {
      paving(box,x,z,w,d,base+.14);
    }
  }

  function paving(box, u, v, width, depth, top) {
    for (let z=v-depth/2, row=0; z<v+depth/2-.02; z+=.73, row++) {
      const back = Math.min(z+.71,v+depth/2);
      for (let x=u-width/2-(row%2)*.51; x<u+width/2-.02; x+=1.02) {
        const a = Math.max(u-width/2,x), b = Math.min(u+width/2,x+.994);
        if (b-a>.04) box((a+b)/2,top-.075,(z+back)/2,b-a,.15,back-z,slabs[Math.abs(Math.floor(x*17)+row)%slabs.length]);
      }
    }
  }

  function lattice(box, emitLight, x, y, v, width, height, pattern, near) {
    const bottom = y-height/2;
    box(x,y,v,width+.18,height+.16,.22,trim);
    box(x,y,v+.122,width-.12,height-.14,.054,darkWood);
    if (emitLight) emitLight([x-width/2+.09,bottom+.11,v+.151],[x+width/2-.09,bottom+.11,v+.151],
      [x+width/2-.09,y+height/2-.11,v+.151],[x-width/2+.09,y+height/2-.11,v+.151],[0,0,1],0xffb876);
    for (let col=1; col<5; col++) {
      const barX = x+width*(col/5-.5);
      box(barX,y,v+.181,.048,height-.13,.065,timber);
      if (near && pattern%2===0) box(barX,y-.14,v+.20,.105,.105,.064,trim);
    }
    for (const ratio of (pattern%2 ? [.25,.50,.76] : [.17,.41,.68,.83])) {
      box(x,bottom+ratio*height,v+.174,width-.1,.043,.056,timber);
    }
    box(x,bottom-.07,v+.13,width+.34,.12,.32,stone);
  }

  function emitRoom(box, room, level, warm) {
    const {u,v,w,d,base,form} = room;
    const far = level==='far', near = level==='near', double = form==='gallery'||form==='hall';
    const front = v+d/2, back = v-d/2, eave = base+(double ? 6.00 : 3.55);
    const opening = form==='wing' ? 1.55 : 2.4;
    box(u,base-.36,v,w+.02,1.10,d+.02,stone);
    if (far) {
      box(u,(base+eave)/2,v,w,eave-base,d,plaster);
      roof(box,u,v,w+.55,d+.58,eave,double ? 2.22 : 1.52,level);
      return {doors:0,windows:0};
    }
    for (const side of [-1,1]) {
      const x = u+side*(w/2-.15), h = eave-base-.09;
      box(x,base+h/2+.10,v,.38,h,d,plaster);
      box(x,base+.39,v,.47,.69,d,brick);
      for (let step=0; step<4; step++) {
        box(x,eave+step*.41,v,.48,.45,d*(.89-step*.173),step===3 ? ridge : plaster);
      }
    }
    const lintel = base+2.93, bayCount = w>19 ? 5 : 3;
    const baySize = (w-.7)/bayCount;
    let windows = 0;
    for (let bay=0; bay<=bayCount; bay++) {
      const x = u+(bay-bayCount/2)*baySize;
      box(x,base+.33,front-.18,.46,.28,.49,coping);
      box(x,base+1.70,front-.14,.24,2.8,.27,timber);
      if (near) {
        box(x,lintel-.14,front-.10,.48,.17,.45,trim);
        box(x,lintel-.035,front-.07,.63,.13,.51,timber);
      }
    }
    box(u,lintel+.18,front-.13,w-.28,.32,.38,timber);
    box(u,lintel+.37,front-.02,w-.14,.12,.56,trim);
    for (let bay=0; bay<bayCount; bay++) {
      const x = u+(bay-(bayCount-1)/2)*baySize, central = bay === Math.floor(bayCount/2);
      const wallSpan = central ? (baySize-opening)/2 : baySize;
      if (central) {
        for (const side of [-1,1]) box(x+side*(opening+wallSpan)/2,base+1.53,front-.24,wallSpan,.03+2.68,.32,timber);
        box(x,base+2.81,front-.23,opening,.27,.34,timber);
        box(x,base+.14,front+.43,opening+.52,.29,1.18,coping);
        continue;
      }
      box(x,base+.62,front-.22,baySize-.18,.91,.26,timber);
      const width = Math.min(1.14,(baySize-.4)/2);
      for (const side of [-1,1]) {
        lattice(box,warm,x+side*(width/2+.022),base+1.88,front-.18,width,1.62,bay+(side>0?1:0),near);
        windows++;
      }
    }
    for (const side of [-1,1]) {
      const span = (w-opening)/2;
      box(u+side*(span+opening)/2,base+1.56,back+.14,span,2.72,.33,plaster);
    }
    if (double) {
      box(u,base+3.49,front-.30,w-.15,.48,.55,darkWood);
      box(u,base+4.66,back+.18,w,2.62,.35,plaster);
      for (let bay=0; bay<bayCount; bay++) {
        const x = u+(bay-(bayCount-1)/2)*baySize;
        for (const side of [-1,1]) {
          lattice(box,warm,x+side*.77,base+4.62,front-.24,1.40,1.71,bay+2,near);
          windows++;
        }
        if (near && bay%2===0) {
          box(x,base+3.44,front+.095,.19,.31,.22,0x9d553f);
          box(x,base+3.26,front+.095,.16,.055,.18,trim);
        }
      }
      box(u,eave-.34,front-.19,w-.12,.46,.34,timber);
    } else {
      box(u,base+3.21,back+.17,w,.51,.37,plaster);
    }
    roof(box,u,v,w+.80,d+1.0,eave,double ? 2.20 : 1.54,level);
    if (near) reliefBand(box,u,lintel+.52,front-.23,Math.min(4.0,baySize+.08),true);
    return {doors:1,windows};
  }

  function steps(box, u, from, to, base, rise, width) {
    const risers = Math.ceil(rise/.23), run = (from-to)/risers;
    for (let index=0; index<risers; index++) {
      const y = (index+1)*rise/risers;
      box(u,base+y/2,from-(index+.5)*run,width,y,run+.024,slabs[index%slabs.length]);
    }
  }

  function innerCourt(box, layout, level) {
    const {base,court} = layout;
    if (level==='far') return;
    box(court.x,base+.085,court.z+1.22,court.width,.20,4.1,stone);
    if (level==='near') paving(box,court.x,court.z+1.15,court.width,4.05,base+.217);
    steps(box,court.x,-24.1,-28.16,base+.12,1.02,4.04);
    steps(box,court.x,-39.2,-44.04,base+1.12,1.4,4.04);
    doorway(box,court.x,-26.0,base+.55,level,2.92,false);
    for (const side of [-1,1]) {
      const x = court.x+side*(court.width/2-1.42);
      box(x,base+.28,-24.6,1.44,.56,4.6,stone);
      box(x,base+.61,-24.6,1.56,.12,4.7,coping);
      if (level==='near') {
        box(x,base+.85,-24.8,.72,.39,.79,0x817260);
        box(x-.15,base+1.17,-24.81,.78,.30,.70,0x597148);
        box(x+.21,base+1.06,-24.67,.47,.25,.72,0x69815a);
      }
    }
    for (const x of [2.9,30.4]) {
      for (const [z,y] of [[-24.7,base+.15],[-40.7,base+1.45]]) {
        box(x,y-.065,z,2.38,.22,6.8,stone);
        for (const v of [z-2.6,z+2.6]) box(x,y+1.25,v,.19,2.48,.24,timber);
        box(x,y+2.60,z,.29,.24,6.84,trim);
        box(x,y+2.78,z,2.85,.18,6.87,tile);
        box(x,y+2.94,z,1.87,.16,6.87,tile);
        box(x,y+3.10,z,.70,.17,6.87,ridge);
      }
    }
  }

  function emitMuseum(house, quad, level, Batch, glow) {
    if (house.landmark!=='renbentang') return null;
    const layout = house.museum, frame = courtyardFrame(layout,quad);
    const box = Batch.prototype.box.bind(frame);
    const warm = glow ? courtyardFrame(layout,(...face)=>glow(1,...face)).quad : null;
    thresholdAndWalls(box,layout,level);
    innerCourt(box,layout,level);
    let doors = level==='far' ? 0 : 2, windows = 0;
    for (const room of layout.rooms) {
      const counts = emitRoom(box,room,level,warm);
      doors += counts.doors;
      windows += counts.windows;
    }
    return {cells:1,doors,windows};
  }

  function gardenStonework(box, layout) {
    const {base,pool} = layout;
    const wallTop = base+.32, wallBottom = pool.base-.82;
    const rimY = (wallTop+wallBottom)/2, rimHeight = wallTop-wallBottom, rim = .57;
    for (const [i,[a,b,c,d]] of pool.rows.entries()) {
      for (const x of [a,b]) box(x,rimY,(c+d)/2,rim,rimHeight,d-c+.07,brick);
      const adjacent = [pool.rows[i-1],pool.rows[i+1]];
      for (const [edge,next] of [[d,adjacent[0]],[c,adjacent[1]]]) {
        const ends = next ? [[a,Math.min(b,next[0])],[Math.max(a,next[1]),b]] : [[a,b]];
        for (const [l,r] of ends) if (r>l) box((l+r)/2,rimY,edge,r-l+rim,rimHeight,rim,brick);
      }
      for (let z=c; z<d-.02; z+=.77) {
        const length = Math.min(.748,d-z);
        for (const x of [a,b]) box(x,base+.375,z+length/2,.77,.13,length,coping);
      }
    }
    for (const [x,z,w,d] of [[32.1,-10.15,1.15,15.6],[39.7,-4.82,11.9,2.05],[38.7,-24.9,10.4,1.34]]) {
      paving(box,x,z,w,d,base+.18);
    }
    rockery(box,base);
    for (const [x,z,w,d] of [[33.8,-14.3,1.9,1.0],[35.9,-15.2,1.53,1.16],[37.6,-16.1,1.55,1.10],
      [38.6,-17.7,1.26,1.41],[39,-19.5,1.50,1.18],[39.5,-21.25,1.43,1.30],[39.7,-22.9,1.58,1.48]]) {
      box(x,pool.base-.11,z,w,.54,d,stone);
    }
    steps(box,37.3,-24.1,-30.6,base+.09,2.76,1.31);
    const x=40.9, z=-30.3, y=base+2.94;
    box(x,y-.13,z,5.2,.37,4.77,coping);
    for (const dx of [-2.10,2.10]) for (const dz of [-1.87,1.87]) {
      box(x+dx,y+.14,z+dz,.36,.24,.36,stone);
      box(x+dx,y+1.40,z+dz,.18,2.52,.18,timber);
      box(x+dx,y+2.61,z+dz,.43,.24,.43,trim);
    }
    for (const dz of [-1.87,1.87]) box(x,y+2.73,z+dz,4.80,.23,.25,timber);
    for (const px of [-1.35,0,1.35]) box(x+px,y+.55,z-1.87,.13,1.06,.14,trim);
    box(x,y+1.01,z-1.87,4.29,.15,.20,trim);
    box(x,y+.45,z-1.87,4.29,.13,.16,trim);
    roof(box,x,z,5.63,5.21,y+2.86,1.35,'near');
    for (const [i,[u,v]] of [[31,-6.1],[47.3,-10.8],[46.7,-18.7],[34.7,-25.2]].entries()) {
      box(u,base+.42,v,.91,.66,.90,0x8c7c69);
      box(u,base+.77,v,1.04,.12,1.02,stone);
      box(u,base+1.03,v,.74,.46,.67,0x516b48);
      box(u-.2,base+1.22,v-.11,.52,.30,.57,0x668251);
      if (i===0) box(u-.34,base+1.32,v-.185,.19,.16,.19,0xaa826e);
    }
  }

  function rockery(box, base) {
    const outcrops = [
      [41.1,-24.5,3.45,2.85,1.7],[43.9,-25.4,3.31,2.81,2.72],[39.45,-27.2,2.86,2.96,2.11],
      [41.1,-30.2,4.40,3.15,3.10],[44.4,-30.3,2.34,2.75,2.74],[40.7,-30.4,3.5,2.55,3.16],
      [36.8,-26.2,1.61,1.34,1.28],[44.2,-22.5,1.26,1.06,.82],[45.7,-27.8,1.61,2.29,1.73],
    ];
    const tones = [0x8c8e85,0x9c9d91,0x797d72,0x858981,0x929389,0x777d69];
    const cell = .48;
    for (let iz=0; iz<27; iz++) for (let ix=0; ix<28; ix++) {
      const x=34.15+ix*cell, z=-34.6+iz*cell;
      if (Math.abs(x-37.3)<.75 && z>-30.6 && z<-24.1) continue;
      const seed = ((Math.imul(ix+7,73856093)^Math.imul(iz+83,19349663))>>>0)%997/997;
      let height = 0;
      for (const [u,v,w,d,h] of outcrops) {
        const edge = ((x-u)/w)**2+((z-v)/d)**2;
        if (edge<.75+seed*.38) height=Math.max(height,h*(1-.58*edge)+(seed-.5)*.37);
      }
      if (height<.30) continue;
      const cap = Math.round(height/.19)*.19;
      const tone = tones[(Math.floor(seed*17)+Math.floor(cap/.6))%tones.length];
      box(x,base+(cap-.65)/2,z,cell+.014,cap+.65,cell+.014,tone);
      if(seed>.84 && cap<1.65) box(x-.075,base+cap+.045,z+.04,cell*.60,.09,cell*.53,0x6f8460);
    }
  }

  function build(data, kit) {
    const {THREE:T,Batch,parent,material,inlandWaterMaterial,assetGeometry,placementAt} = kit;
    const layout = data.buildings.find(house=>house.landmark==='renbentang').museum;
    const group = new T.Group(), garden = new Batch(), water = new Batch();
    group.name = 'tangli:renbentang-garden';
    parent.add(group);
    const frame = courtyardFrame(layout,garden.quad.bind(garden));
    const box = Batch.prototype.box.bind(frame);
    gardenStonework(box,layout);
    garden.mesh(group,material).name = 'tangli:rockery-and-pavilion';
    const face = courtyardFrame(layout,water.quad.bind(water)).quad;
    const {base,rows} = layout.pool;
    for (const [a,b,c,d] of rows) face([a,base,d],[b,base,d],[b,base,c],[a,base,c],[0,1,0],0xffffff);
    const pool = water.mesh(group,inlandWaterMaterial);
    pool.castShadow=pool.receiveShadow=false;
    pool.name='tangli:garden-pool';

    const leafBatch = new Batch();
    XSMingyuewanWaterfront.emitPlant(leafBatch,'lily',true);
    const lilies = new T.InstancedMesh(leafBatch.geometry(),material,4);
    const pose = new T.Matrix4();
    for (const [i,[x,z]] of [[44.1,-12.7],[44.5,-14.2],[43.3,-13.8],[43.9,-16.3]].entries()) {
      pose.makeRotationY(i*1.8).scale(new T.Vector3(.64+i*.064,.72,.64+i*.064));
      pose.setPosition(...frame.place([x,base,z]));
      lilies.setMatrixAt(i,pose);
    }
    lilies.name='tangli:garden-water-lilies';
    lilies.computeBoundingSphere();
    group.add(lilies);
    const gardenTrees = new T.InstancedMesh(assetGeometry('loquat'),material,2);
    gardenTrees.name='tangli:courtyard-trees';
    for(const [i,[u,v,scale]] of [[47.6,-24.4,.50],[7.1,-6.5,.39]].entries()){
      const [x,,z]=frame.place([u,0,v]);
      pose.makeRotationY(i*1.9).scale(new T.Vector3(scale,scale,scale));
      pose.setPosition(x,placementAt(x,z).h,z);
      gardenTrees.setMatrixAt(i,pose);
    }
    gardenTrees.castShadow=gardenTrees.receiveShadow=true;
    gardenTrees.computeBoundingSphere();
    group.add(gardenTrees);
    return {update(camera,control,coverShown) {
      const visible = Math.hypot(camera.position.x-layout.entry[0],camera.position.z-layout.entry[1])<1700;
      const changed = visible!==group.visible || gardenTrees.visible===coverShown;
      group.visible = visible;
      lilies.visible = !coverShown && control.distance<290;
      gardenTrees.visible = !coverShown;
      return changed;
    }, stats:{gardenPonds:1,gardenLilyClumps:lilies.count}};
  }

  global.XSTangliLandmarks = Object.freeze({build,emitMuseum});
})(typeof window==='undefined' ? globalThis : window);
