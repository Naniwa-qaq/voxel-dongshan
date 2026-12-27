/* One lake datum, several inland water levels. All distances in scene metres. */
window.XSNearviewLake = (() => {
  'use strict';
  const T = THREE;
  const noise = `
    float seed(vec2 p) {
      vec3 q = fract(p.xyx * vec3(.1031,.11369,.13787));
      q += dot(q, q.yzx + 19.19);
      return fract((q.x + q.y) * q.z);
    }
    float field(vec2 p) {
      vec2 d = fract(p), a = floor(p);
      d = d*d*(3.-2.*d);
      return mix(mix(seed(a),seed(a+vec2(1.,0.)),d.x),
        mix(seed(a+vec2(0.,1.)),seed(a+1.),d.x),d.y);
    }`;

  function sky(dusk) {
    const geometry = new T.SphereGeometry(900,32,16);
    const material = new T.ShaderMaterial({
      uniforms:{evening:dusk}, depthWrite:false, side:T.BackSide,
      vertexShader:`
        varying vec3 ray;
        void main(){
          ray = position;
          gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
          gl_Position.z = gl_Position.w;
        }`,
      fragmentShader:`
        varying vec3 ray;
        uniform float evening;
        ${noise}
        void main(){
          vec3 d = normalize(ray);
          float h = max(0.,d.y);
          vec3 haze = mix(vec3(.79,.879,.85), vec3(.59,.326,.247), evening);
          vec3 air = mix(vec3(.213,.466,.688), vec3(.036,.071,.188), evening);
          vec3 c = mix(haze, air, 1.-exp(-h*4.8));
          float sun = max(dot(d, normalize(mix(vec3(-.72,.69,.4),vec3(-1.,.095,-.27),evening))),0.);
          c += vec3(.6,.39,.16) * pow(sun,24.) + .72 * smoothstep(.99976,.99986,sun);
          vec2 p = floor(d.xz / (h+.07) * vec2(14.,28.)) / 16.;
          float vapour = field(p)*.57 + field(p*2.7)*.29 + field(p*6.2)*.14;
          float layer = (.46*step(.53,vapour)+.32*step(.58,vapour)+.22*step(.64,vapour))*smoothstep(.01,.24,h);
          c = mix(c, mix(vec3(.98,.97,.92),vec3(.87,.46,.26),evening),layer*.63);
          c = mix(c, mix(vec3(.58,.714,.72),vec3(.12,.145,.20),evening),smoothstep(.0,.5,-d.y));
          gl_FragColor = vec4(c,1.);
          #include <colorspace_fragment>
        }`
    });
    const dome = new T.Mesh(geometry,material);
    dome.frustumCulled = false;
    dome.renderOrder = -100;
    return dome;
  }

  // Only steep cuts above the waterline use masonry. Low soft banks keep their grass.
  function revetment(white,grey) {
    const mat = new T.MeshLambertMaterial({color:white ? grey : 0xffffff});
    if (white) return mat;
    mat.onBeforeCompile = shader=>{
      shader.vertexShader = 'varying vec2 blockUV;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n blockUV=vec2(position.x+position.z,position.y);');
      shader.fragmentShader='varying vec2 blockUV;\n'+noise+'\n'+shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 p = blockUV * vec2(1.25,2.5);
        p.x += .5*mod(floor(p.y),2.);
        vec2 mortar = step(vec2(.032,.055),fract(p));
        float tone = .19+.055*floor(4.*seed(floor(p)));
        float moss = step(.64,field(floor(blockUV*5.)*.34));
        diffuseColor.rgb = tone*mix(vec3(1.,.959,.86),vec3(.58,.68,.44),moss);
        diffuseColor.rgb *= (.66+.34*mortar.x*mortar.y)*(.66+.34*step(.4,blockUV.y));
        `);
    };
    return mat;
  }

  // Chamfer distance on the complete sample, before tiling. This controls tint, never bathymetry.
  function bankDistance(grid) {
    const {cols,rows,step} = grid.pack;
    const dist = Float32Array.from(grid.water,(_,i)=>grid.landAt(i) ? 0 : 1000);
    for (const dir of [1,-1]) {
      for (let j=0;j<dist.length;j++) {
        const i = dir===1 ? j : dist.length-1-j, x = i%cols, z = Math.floor(i/cols);
        if (!dist[i]) continue;
        for (const [dx,dz] of [[-dir,0],[0,-dir],[-dir,-dir],[dir,-dir]]) {
          const k = grid.index(x+dx,z+dz);
          if (k>=0) dist[i] = Math.min(dist[i],dist[k]+(dx && dz ? Math.SQRT2 : 1));
        }
      }
    }
    const pixels = Uint8Array.from(dist,n=>Math.min(255,Math.round(n*step*10)));
    const map = new T.DataTexture(pixels,cols,rows,T.RedFormat);
    map.minFilter = map.magFilter = T.LinearFilter;
    map.needsUpdate = true;
    return map;
  }

  function create({grid,opt,dusk,grey,hash,Batch,material,life}) {
    const white = opt.surface === 'white', sculpt = opt.terrain === 'sculpt';
    const {step,tileMetres} = grid.pack;
    const lake = XSNearviewManifest.lakeDisplayHeightMetres;
    const counts = {waterCells:0,lakeCells:0,bankEdges:0,rocks:0,floatingLeaves:0};
    const wet = [], lakePoints = [];
    for (let i=0;i<grid.water.length;i++) if (!grid.landAt(i)) {
      counts.waterCells++;
      if (Math.abs(grid.height(i,false)-lake) < .001) {
        counts.lakeCells++;
        lakePoints.push(grid.point(i%grid.pack.cols+.5,Math.floor(i/grid.pack.cols)+.5));
      }
    }
    const distanceMap = !white && counts.waterCells ? bankDistance(grid) : null;
    const boat=XSNearviewLife.mooring;
    const uniform = {
      boatVisible:grid.pack.id==='southwest-shore' ? life : {value:0},
      hull:{value:new T.Vector4(boat.x-(grid.x0+grid.x1)/2,boat.z-(grid.z0+grid.z1)/2,
        Math.cos(boat.yaw),Math.sin(boat.yaw))},
      clockTime:{value:0}, evening:dusk, bankMap:{value:distanceMap}, lakeY:{value:lake},
      hasMirror:{value:0}, mirrorMap:{value:null}, mirrorVP:{value:new T.Matrix4()},
    };
    const water = new T.MeshLambertMaterial({vertexColors:true,color:white ? 0x969da0 : 0xffffff});
    if (distanceMap) water.onBeforeCompile = shader => {
      Object.assign(shader.uniforms,uniform);
      shader.vertexShader = 'varying vec3 lakePosition; varying vec2 shoreUV;\n'+
        shader.vertexShader.replace('#include <begin_vertex>',`
          #include <begin_vertex>
          lakePosition = (modelMatrix * vec4(position,1.)).xyz;
          shoreUV = uv;`);
      shader.fragmentShader = `
        varying vec3 lakePosition;
        varying vec2 shoreUV;
        uniform sampler2D bankMap, mirrorMap;
        uniform float clockTime, evening, hasMirror, lakeY;
        uniform float boatVisible;
        uniform vec4 hull;
        uniform mat4 mirrorVP;
        ${noise}
        `+shader.fragmentShader.replace('#include <opaque_fragment>',`
          vec3 dir = normalize(cameraPosition-lakePosition);
          float bank = max(0.,texture2D(bankMap,shoreUV).r*25.5-1.);
          float reach = smoothstep(.0,12.,bank);
          float inland = step(.01,abs(lakePosition.y-lakeY));
          // Sample the reflection on the lake's own lattice. The glint phase
          // advances in discrete steps without moving the grid with the camera.
          vec2 p = lakePosition.xz;
          vec2 cell = floor(p*5.);
          vec2 centre = (cell+.5)*.2;
          float fade = 1.-smoothstep(34.,142.,length(cameraPosition-lakePosition));
          float tick = floor(clockTime*3.);
          float wide = field(floor(p*1.25)*.12);
          vec2 strip = floor(cell/vec2(5.,2.));
          float wave = seed(strip);
          float offset = floor(8.*seed(vec2(cell.y,73.)));
          vec2 run = vec2(floor((cell.x+offset)/8.),cell.y);
          float phase = mod(cell.x+offset+tick,8.);
          float bright = step(.88,seed(run))*step(phase,2.);
          float dark = step(.84,seed(run+41.))*step(phase,3.);
          vec3 shoal = mix(vec3(.173,.404,.319),vec3(.12,.29,.205),inland);
          vec3 deep = mix(vec3(.064,.244,.308),vec3(.047,.205,.196),inland);
          vec3 body = mix(shoal,deep,clamp(reach+.055*(floor(wide*5.)-2.),0.,1.));
          body *= (1.+fade*(.072*(floor(wave*3.)-1.)-.11*dark))*mix(.68,1.,smoothstep(.0,2.,bank));
          float glance = pow(1.-clamp(dir.y,0.,1.),3.);
          vec3 reflected = mix(vec3(.445,.68,.783),vec3(.75,.32,.19),evening);
          if (hasMirror > .5 && inland < .5) {
            vec4 proj = mirrorVP * vec4(centre.x,lakePosition.y,centre.y,1.);
            vec2 uv = .5+.5*proj.xy/proj.w;
            uv.y += (floor(wave*5.)-2.)*.008*fade;
            reflected = floor(texture2D(mirrorMap,clamp(uv,.001,.999)).rgb*12.+.5)/12.;
          }
          vec3 surface = body*mix(.72+.31*outgoingLight,vec3(.295,.33,.43),evening);
          surface = mix(surface,reflected, .10+.41*glance);
          float lip = .16*step(bank,.46)*step(.45,wave);
          surface += (.26*bright+lip)*fade*mix(vec3(.63,.79,.8),vec3(.55,.26,.1),evening);
          if(boatVisible>.5 && distance(p,hull.xy)<4. && fade>0.){
            // Local waterline shadow and broken glints beneath the lantern.
            vec2 q=mat2(hull.z,hull.w,-hull.w,hull.z)*(p-hull.xy);
            float keel=length(vec2(max(abs(q.x)-1.46,0.)*.73,q.y));
            float edge=keel+.085*(wave-.5);
            surface*=.52+.48*smoothstep(.72,1.32,edge);
            float wake=1.-smoothstep(.015,.07,abs(edge-.94));
            surface+=fade*wake*step(.53,wave)*vec3(.088,.15,.13);
            float glow=1.-smoothstep(.2,1.69,length(q-vec2(1.25,-.51)));
            surface+=evening*glow*glow*(.28+.76*seed(run+tick))*vec3(.82,.39,.11);
          }
          outgoingLight = surface;
          #include <opaque_fragment>
        `);
    };

    // Dress only surveyed land/water boundaries. Every bank belongs to the dry tile.
    function buildTile(tile) {
      const work = new Batch();
      const stone = [0x888778,0x999785,0x777770,0xa19d88,0x716d5f,0x787c6c];
      const box = (x,y,z,w,h,d,c)=>work.box(x,y,z,w,h,d,white?grey:c);
      for (let x=tile.x+step/2;x<tile.x+tileMetres;x+=step) for (let z=tile.z+step/2;z<tile.z+tileMetres;z+=step) {
        const i = grid.at(x,z);
        if (!grid.landAt(i) || grid.occupied[i] || grid.paved[i]) continue;
        const top = grid.height(i,sculpt);
        for (const [dx,dz] of [[0,1],[0,-1],[1,0],[-1,0]]) {
          const k = grid.at(x+dx*step,z+dz*step);
          if (k<0 || grid.landAt(k)) continue;
          const y = grid.height(k,sculpt), bank = top-y;
          if (bank<.03) continue;
          counts.bankEdges++;
          const cx = x+dx*step*.5, cz = z+dz*step*.5;
          const damp = Math.min(bank,.105);
          box(cx,y+damp*.42,cz,dx?.048:step-.008,damp,dz?.048:step-.008,0x5d644d);
          const group = Math.sin(cx*.13+cz*.28)+.66*Math.cos(cz*.38-cx*.15);
          const boulders = bank>1.1 || group>-.12;
          const n = boulders ? 3+Math.floor(hash(cx,cz,78)*3) : 2;
          for (let j=0;j<n;j++) {
            const r = hash(cx*8+j,cz,302), s = hash(cx,cz*11+j,71);
            if (!boulders && r<.68) continue;
            const along = ((j+.5)/n-.5)*step, into = .11+.18*r;
            const a = cx+dx*into+dz*along, b = cz+dz*into+dx*along;
            const w = step/n*(.69+.42*s), d = .29+r*.55;
            const h = Math.min(.62,bank+.04)*(.3+.76*s);
            box(a,y+h*.43-.035,b,dx?d:w,h+.085,dz?d:w,stone[Math.floor(r*stone.length)]);
            if (s>.58) box(a-dx*.023,y+h*.87,b-dz*.023,(dx?d:w)*.64,h*.31,(dz?d:w)*.71,0xaaa78e);
            counts.rocks++;
          }
          if (group<-.71 && bank<.82 && hash(cx,cz,845)>.44) {
            // Low patches of floating leaves in the lee of a reed bank.
            for (let j=0;j<9;j++) {
              const r = hash(cx*9+j,cz,113), s = hash(cx,cz*7+j,15);
              const a = cx+dx*(.51+r*.98)+dz*(s-.5)*1.54;
              const b = cz+dz*(.51+r*.98)+dx*(s-.5)*1.54;
              if (grid.at(a,b)!==k) continue;
              const h = y+.012+j*.0016, w = .049+.074*r;
              work.quad([a-w,h,b+w],[a+w,h,b+w],[a+w,h,b-w],[a-w,h,b-w],[0,1,0],
                white?grey:(s>.46 ? 0x839848:0x567e4d));
              counts.floatingLeaves++;
            }
          }
        }
      }
      const edge = work.add(tile.group,material);
      if (edge) {edge.name='shoreBank'; edge.castShadow = edge.receiveShadow = true;}
    }

    let target;
    const mirror = new T.PerspectiveCamera(), dir = new T.Vector3(), point = new T.Vector3();
    const frustum = new T.Frustum(), clip = new T.Matrix4();
    function reflect(renderer,scene,camera,view,center,overlay) {
      uniform.hasMirror.value = 0;
      if (!distanceMap || !lakePoints.length || view.distance>120 || camera.position.y<lake+.12) return;
      frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      if (!lakePoints.some(([x,z])=>Math.abs(x-view.target[0])<49 && Math.abs(z-view.target[2])<49 &&
          frustum.containsPoint(point.set(x-center[0],lake,z-center[1])))) return;
      if (!target) target = new T.WebGLRenderTarget(640,384,{depthBuffer:true});
      mirror.copy(camera);
      camera.getWorldDirection(dir);
      mirror.position.y = 2*lake-camera.position.y;
      dir.y *= -1;
      mirror.up.set(0,-1,0);
      mirror.lookAt(dir.add(mirror.position));
      mirror.updateMatrixWorld();
      uniform.mirrorVP.value.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
      const previous = renderer.getRenderTarget(), lines = overlay.visible;
      const saved = renderer.info.autoReset;
      renderer.info.autoReset = false;
      // Let the first pass refresh the sun's shadow map. Otherwise a change of
      // camera, light or prop density leaves the old reflection for one frame.
      overlay.visible = false;
      for (const surface of wet) surface.visible = false;
      try {
        renderer.setRenderTarget(target);
        renderer.render(scene,mirror);
        uniform.mirrorMap.value = target.texture;
        uniform.hasMirror.value = 1;
        return true;
      } finally {
        renderer.setRenderTarget(previous);
        renderer.info.autoReset = saved;
        for (const surface of wet) surface.visible = true;
        overlay.visible = lines;
      }
    }
    return {water,wet,counts,buildTile,reflect,clock:uniform.clockTime,
      stats:()=>({reflection:Boolean(uniform.hasMirror.value),waterMapBytes:distanceMap?.image.data.byteLength??0,
        mirrorPixels:target ? target.width*target.height : 0}),
      dispose:()=>{target?.dispose(); distanceMap?.dispose();}};
  }
  return {create,sky,revetment};
})();
