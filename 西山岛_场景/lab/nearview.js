(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const canvas = $('view');
  const controls = $('options');
  const select = $('sample');
  const presets = Object.fromEntries(['near','lifeView','stillView','orchard','walk','detail','roof','yard','grass','overview'].map(id=>[id,$(id)]));
  const vignettes = {lifeView:XSNearviewLife.views,stillView:XSNearviewNeighbours.views,
    orchard:{jiangdong:{label:'青枇杷',camera:{target:[6212.94,5.76,-2294.63],distance:7.12,bearing:-.19,pitch:.034}}}};
  const limits = (value,min,max) => Math.max(min,Math.min(max,value));
  const entries = XSNearviewManifest.samples;
  const state = {ready:false};
  window.XSNearview = state;

  function error(message) {
    $('error').textContent = message;
    $('error').hidden = false;
    state.error = message;
  }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  } catch (failure) {
    error(`浏览器无法启动 WebGL 场景。${failure.message}`);
    return;
  }
  renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xbacdd1);
  scene.fog = new THREE.Fog(0xbacdd1, 145, 690);
  const sun = new THREE.DirectionalLight(0xffefd8,2.35);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048,2048);
  Object.assign(sun.shadow.camera,{left:-56,right:56,top:56,bottom:-56,near:6,far:176});
  sun.shadow.normalBias = .036;
  sun.shadow.bias = -.00012;
  const hemi = new THREE.HemisphereLight(0xf1f5f4,0x7e806f,1.35);
  scene.add(hemi,sun,sun.target);
  const camera = new THREE.PerspectiveCamera(45,1,.12,1500);
  let grid, model, view, request, rendering, frame, dragging, activePreset, motion;
  const frustum = new THREE.Frustum(), clip = new THREE.Matrix4();
  function waterMotion() {
    clearTimeout(motion);
    if (document.hidden || !$('ripples').checked || !model || $('surface').value==='white') return;
    frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    if (!model.waterMeshes.some(mesh=>frustum.intersectsObject(mesh))) return;
    // Only the glints move. Reuse the last reflection and shadow maps while the camera is fixed.
    const next = () => {
      if (document.hidden || !state.ready || !$('ripples').checked) return;
      model.waterClock.value = performance.now()*.001;
      renderer.shadowMap.autoUpdate = false;
      try { renderer.render(scene,camera); } finally { renderer.shadowMap.autoUpdate = true; }
      motion = setTimeout(next,55);
    };
    motion = setTimeout(next,55);
  }
  document.addEventListener('visibilitychange',waterMotion);

  const currentOptions = () => Object.fromEntries(new FormData(controls));
  const label = id => $(id).selectedOptions[0].textContent;

  let settle=0;
  function draw(moving=false) {
    clearTimeout(settle);
    if (!view || !model) return null;
    const width = Math.max(1, canvas.clientWidth), height = Math.max(1, canvas.clientHeight);
    // A street-level near plane wastes most of a 24-bit depth buffer in the aerial view.
    const near = Math.max(.12,(view.distance*Math.sin(view.pitch)-25)*.24);
    if (camera.near !== near || camera.aspect !== width/height || renderer.getSize(new THREE.Vector2()).x !== width ||
        renderer.getSize(new THREE.Vector2()).y !== height) {
      camera.near = near;
      camera.aspect = width/height;
      camera.updateProjectionMatrix();
      renderer.setSize(width,height,false);
    }
    const [cx,cz] = model.center, [x,y,z] = view.target;
    const flat = Math.cos(view.pitch)*view.distance;
    camera.position.set(x-cx+Math.sin(view.bearing)*flat,y+Math.sin(view.pitch)*view.distance,
      z-cz+Math.cos(view.bearing)*flat);
    camera.lookAt(x-cx,y,z-cz);
    const evening = $('light').value==='dusk' && $('surface').value!=='white';
    model.dusk.value = Number(evening);
    model.life.value = Number($('life').checked && !$('lifeControl').hidden);
    model.density.value = Number($('density').value);
    $('density').disabled=!model.life.value;
    scene.fog.color.set(evening ? 0xc09288 : 0xdce9e4);
    scene.fog.near = Math.max(48, view.distance*.94);
    scene.fog.far = Math.max(238, view.distance*3.6);
    const details = model.updateDetails(x,z,view.distance,camera.position.x+cx,camera.position.z+cz,camera.position.y,moving);
    if(details.waiting)settle=setTimeout(()=>draw(),175);
    model.overlay.visible = $('source').checked;
    $('sourceKey').hidden = !model.overlay.visible;
    const direct = $('light').value !== 'soft';
    renderer.shadowMap.enabled = direct;
    sun.visible = direct;
    hemi.intensity = evening ? 1.05 : direct ? 2.12 : 2.95;
    hemi.color.set(evening ? 0x9cb6ea : 0xf0f7ff);
    hemi.groundColor.set(evening ? 0x847594 : 0xb6b69e);
    sun.color.set(evening ? 0xffae78 : 0xfff3dd);
    sun.intensity = evening ? .92 : 2.29;
    if (direct) {
      sun.target.position.set(x-cx,y,z-cz);
      const radius = view.distance < 125 ? Math.max(36,view.distance*.87) : Math.max(grid.x1-grid.x0,grid.z1-grid.z0)*.72;
      const direction = evening ? new THREE.Vector3(-1,.28,-.27) : new THREE.Vector3(-60,67,32);
      sun.position.copy(sun.target.position).add(direction.setLength(radius+52));
      const shadow = sun.shadow.camera;
      if (shadow.right !== radius) {
        Object.assign(shadow,{left:-radius,right:radius,top:radius,bottom:-radius,far:radius*2+110});
        shadow.updateProjectionMatrix();
      }
    }
    camera.updateMatrixWorld();
    if (!$('ripples').checked) model.waterClock.value = 0;
    // The reflection and main camera share the directional shadow map. Render
    // it once, even for a one-off frame immediately after a density switch.
    const refresh=renderer.shadowMap.autoUpdate;
    if(model.reflect(renderer,scene,camera,view)) renderer.shadowMap.autoUpdate=false;
    try { renderer.render(scene,camera); } finally { renderer.shadowMap.autoUpdate=refresh; }
    waterMotion();
    frame = {...details,triangles:renderer.info.render.triangles,calls:renderer.info.render.calls,
      geometries:renderer.info.memory.geometries,textures:renderer.info.memory.textures};
    $('triangles').textContent = frame.triangles.toLocaleString('zh-CN');
    $('calls').textContent = frame.calls.toLocaleString('zh-CN');
    return frame;
  }

  function repaint() {
    if (rendering) return;
    rendering = requestAnimationFrame(() => { rendering = 0; draw(true); });
  }

  function compareLink() {
    const id=grid.pack.id;
    let shot=activePreset;
    if(!['lifeView','stillView','walk','detail'].includes(shot)) {
      if(id!=='mingyuewan') shot='near';
      else if(shot==='grass') shot='yard-low';
      else if(shot==='yard') shot='yard';
      else shot=$('light').value==='dusk'?'dusk':'street';
    }
    $('compare').hash=id+'-'+shot;
    $('routes').hash=id;
  }

  function markPreset(preset) {
    activePreset = preset;
    compareLink();
    for (const [key,button] of Object.entries(presets)) button.setAttribute('aria-pressed', String(preset === key));
  }

  function shorelinePreset(pack) {
    const candidates = [];
    const [fx,fz] = pack.focus;
    for (let z = grid.z0+1; z < grid.z1; z+=pack.step) for (let x = grid.x0+1; x < grid.x1; x+=pack.step) {
      const i = grid.at(x,z);
      if (grid.landAt(i) && grid.wetDistance[i] <= 2) candidates.push([x,z]);
    }
    candidates.sort((a,b) => Math.hypot(a[0]-fx,a[1]-fz)-Math.hypot(b[0]-fx,b[1]-fz));
    const [x,z] = candidates[0] || pack.focus;
    let wetNeighbor;
    for (const [dx,dz] of [[2,0],[-2,0],[0,2],[0,-2]]) {
      const i = grid.at(x+dx,z+dz);
      if (i >= 0 && !grid.landAt(i)) { wetNeighbor = [dx/2,dz/2]; break; }
    }
    const [dx,dz] = wetNeighbor || [0,1];
    const ax = x-dx*7, az = z-dz*7;
    return {target:[ax,grid.ground(ax,az,true)+.8,az],bearing:Math.atan2(dx,dz)+.38,pitch:.21,distance:38};
  }

  function nearPreset(pack) {
    if (pack.eye) {
      const [x,z] = pack.focus, [ex,ez] = pack.eye;
      const eye = grid.ground(ex,ez,true) + 1.95;
      const range = Math.hypot(ex-x,ez-z), y = eye-.82;
      return {target:[x,y,z],distance:Math.hypot(range,eye-y),
        bearing:Math.atan2(ex-x,ez-z),pitch:Math.atan2(eye-y,range)};
    }
    if (pack.shorelines.length && !pack.houses.length) return shorelinePreset(pack);
    const [x,z] = pack.focus;
    const candidate = pack.houses.filter(h => h.door && h.entranceStatus === 'connected to mapped lane')
      .sort((a,b) => Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z))[0];
    if (candidate) {
      const [dx,dz] = candidate.door.outward, [ax,az] = candidate.door.point;
      return {target:[ax,candidate.base+1.65,az],distance:14,bearing:Math.atan2(dx,dz)-.32,pitch:.13};
    }
    return {target:[x,grid.ground(x,z,true)+2,z],distance:30,bearing:pack.bearing,pitch:.22};
  }

  function preset(name) {
    if (!grid) return;
    const pack = grid.pack;
    const [ax,az] = model.center;
    const stroll = {
      'mingyuewan':[-305.5,4801.55,22,.18,.32,5.7],
      'southwest-shore':[-3033,4234,14,-2.12,.101],
      'jiangdong':[6215,-2269,37,.31,.38]
    }[pack.id];
    const detail={
      'mingyuewan':[-187.41,4761.16,11.4,9.3,1.48,.04],
      'jiangdong':[6195.59,-2455.85,7.8,12.2,-2.70,.22],
      'southwest-shore':[-3024,4212,2.25,6,-1.4,.15],
    }[pack.id];
    const roof={
      'mingyuewan':[-211.88,4705.12,13.6,15.6,-.61,.46],
      'jiangdong':[6137.8,-2484.83,9.25,15.8,.97,.46],
      'southwest-shore':[-3019,4220,1.65,6,-2.61,.15],
    }[pack.id];
    const vignette=vignettes[name]?.[pack.id];
    if(vignettes[name] && !vignette) name='near';
    if(name==='orchard' && vignette)
      vignette.camera.target[1]=grid.ground(6212.94,-2294.63,true)+2.16;
    view = vignette ? {...vignette.camera,target:[...vignette.camera.target]} :
      name==='grass' && pack.id==='mingyuewan' ?
      {target:[-211.5,8.65,4751.5],distance:4.7,bearing:5.4,pitch:.21} :
      name==='yard' && pack.id==='mingyuewan' ?
      {target:[-211.5,10.1,4751.5],distance:29,bearing:5.4,pitch:.36} :
      name==='roof' && roof ?
      {target:[roof[0],roof[2],roof[1]],distance:roof[3],bearing:roof[4],pitch:roof[5]} :
      name==='detail' && detail ?
      {target:[detail[0],detail[2],detail[1]],distance:detail[3],bearing:detail[4],pitch:detail[5]} :
      name === 'near' ? nearPreset(pack) : name === 'walk' && stroll ?
      {target:[stroll[0],stroll[5] ?? grid.ground(stroll[0],stroll[1],true)+1,stroll[1]],
        distance:stroll[2],bearing:stroll[3],pitch:stroll[4]} : {target:[ax,grid.ground(ax,az,true)+1,az],
      distance: Math.max(grid.x1-grid.x0,grid.z1-grid.z0)*1.50,bearing:pack.bearing,pitch:.72};
    // Store the actual framing distance so orbit and zoom start at the displayed view.
    if(vignette) view.distance*=limits(1.23*canvas.clientHeight/canvas.clientWidth,1,1.76);
    markPreset(name);
    return draw();
  }

  function rebuild() {
    const opt = currentOptions();
    const next = XSNearviewMesh.build(grid,opt);
    model?.dispose();
    model = next;
    scene.add(next.root);
    model.paintHabitat($('habitatMap'),$('mask').value);
    $('waterControl').hidden = !model.waterMeshes.length || opt.surface==='white';
    $('lifeControl').hidden = opt.surface==='white' || opt.building==='block';
    $('modeTitle').textContent = `${label('terrain')} · ${label('surface')} · ${label('building')}`;
    if (view) draw();
  }

  function readSample(id) {
    return new Promise((resolve,reject) => {
      const script = document.createElement('script');
      script.src = `data/${id}.js`;
      script.onload = () => {
        const pack = window.XSNearviewSample;
        window.XSNearviewSample = undefined;
        script.remove();
        if (pack?.id === id) resolve(pack);
        else reject(new Error(`样区数据与目录不一致（${id}）。`));
      };
      script.onerror = () => { script.remove(); reject(new Error(`无法读取本地样区（${id}）。`)); };
      document.head.appendChild(script);
    });
  }

  async function load(id) {
    if (!entries.some(s => s.id === id)) throw new Error(`未知样区 ${id}`);
    if (grid?.pack.id === id && state.ready) return;
    if (request) await request;
    select.disabled = true;
    state.ready = false;
    $('sampleFact').textContent = '读取本地样区…';
    const started = performance.now();
    request = readSample(id);
    try {
      const next = XSNearviewMesh.decode(await request);
      grid = next;
      select.value = id;
      const {pack} = grid, {audit} = pack;
      $('sampleTitle').textContent = pack.title;
      for(const [key,views] of Object.entries(vignettes)) {
        presets[key].hidden=!views[pack.id];
        presets[key].textContent=views[pack.id]?.label || '近景';
      }
      $('yard').hidden=$('grass').hidden=pack.id!=='mingyuewan';
      $('roof').textContent=pack.id==='southwest-shore' ? '草花' : '屋顶';
      $('detail').textContent=pack.id==='southwest-shore' ? '林下' : '门楼';
      $('walk').textContent = pack.id==='southwest-shore'?'水岸':pack.id==='jiangdong'?'田边':'石桥';
      $('assumptions').textContent = audit.houses ? '立面、庭院和生活静物为风貌推演。可叠加源线核对轮廓。' :
        '岸石、动植物和渔事场景为风貌推演。水色随离岸距离变化，不代表实测水深。';
      $('sampleFact').textContent = audit.houses ? `${pack.use} · ${audit.unresolvedEntrances} 处入户关系待核` :
        `${pack.use} · 依据源岛界与陆水掩膜试作近岸形体`;
      $('houses').textContent = audit.houses.toLocaleString('zh-CN');
      $('doors').textContent = audit.connectedEntrances.toLocaleString('zh-CN');
      const link = $('existing');
      link.hidden = !pack.existing;
      if (pack.existing) link.href = pack.existing;
      else link.removeAttribute('href');
      view = null;
      rebuild();
      preset(activePreset && !presets[activePreset].hidden ? activePreset : 'near');
      if(sharedCamera && initial.id===id) {
        const [x,y,z,distance,bearing,pitch]=sharedCamera;
        if(x>=grid.x0 && x<=grid.x1 && z>=grid.z0 && z<=grid.z1 &&
          distance>=1 && distance<=600 && Math.abs(y)<500 && Math.abs(pitch)<=1.55 && Math.abs(bearing)<7)
          state.setCamera({target:[x,y,z],distance,bearing,pitch});
        sharedCamera=null;
      }
      state.sampleMs = performance.now() - started;
      state.ready = true;
      $('error').hidden = true;
      delete state.error;
      if (location.hash !== `#${id}`) location.hash = id;
    } catch (failure) {
      error(failure.message);
    } finally {
      request = null;
      select.disabled = false;
    }
  }

  for (const {id,title} of entries) select.append(new Option(title,id));
  $('mask').addEventListener('change',()=>model?.paintHabitat($('habitatMap'),$('mask').value));
  controls.addEventListener('change', event => {
    if (event.target === select) void load(select.value);
    else if (grid) {
      if (['source','light','ripples','life','density'].includes(event.target.id)) draw();
      else rebuild();
      if(event.target.id==='light') compareLink();
    }
  });
  for (const [name,button] of Object.entries(presets)) button.onclick = () => preset(name);
  function zoom(factor) {
    if (!view) return;
    view.distance = limits(view.distance*factor,1.4,650);
    markPreset(null); repaint();
  }
  $('zoomIn').onclick = () => zoom(.78);
  $('zoomOut').onclick = () => zoom(1.28);
  canvas.addEventListener('wheel', event => { event.preventDefault(); zoom(Math.exp(limits(event.deltaY,-180,180)*.002)); }, {passive:false});
  canvas.addEventListener('contextmenu', event => event.preventDefault());
  canvas.addEventListener('pointerdown', event => {
    canvas.setPointerCapture(event.pointerId);
    dragging = {id:event.pointerId,x:event.clientX,y:event.clientY,pan:event.button === 2 || event.shiftKey};
  });

  function pan(dx,dz) {
    view.target[0] = limits(view.target[0]+dx,grid.x0,grid.x1);
    view.target[2] = limits(view.target[2]+dz,grid.z0,grid.z1);
    view.target[1] = grid.ground(view.target[0],view.target[2],true)+1.8;
  }
  canvas.addEventListener('pointermove', event => {
    if (!view || dragging?.id !== event.pointerId) return;
    const dx = event.clientX-dragging.x, dy = event.clientY-dragging.y;
    if (dragging.pan) {
      const scale = view.distance*.0017, sin = Math.sin(view.bearing), cos = Math.cos(view.bearing);
      pan((-dx*cos+dy*sin)*scale,(dx*sin+dy*cos)*scale);
    } else {
      view.bearing -= dx*.006;
      view.pitch = limits(view.pitch+dy*.005,.025,1.45);
    }
    dragging.x = event.clientX; dragging.y = event.clientY;
    markPreset(null); repaint();
  });
  for (const name of ['pointerup','pointercancel','lostpointercapture'])
    canvas.addEventListener(name, () => { dragging = null; });
  const directions = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
  canvas.addEventListener('keydown', event => {
    if (!view || !directions[event.key]) return;
    event.preventDefault();
    const [dx,dz] = directions[event.key], step = event.shiftKey ? 16 : 3;
    pan(dx*step,dz*step); markPreset(null); repaint();
  });
  new ResizeObserver(repaint).observe(canvas);
  canvas.addEventListener('webglcontextlost', () => error('WebGL 环境已中断，请刷新样区。'));
  Object.assign(state, {
    load, preset, draw,
    setCamera({target,bearing,pitch,distance}) {
      view = {target:target.slice(),bearing,pitch,distance};
      markPreset(null);
      return draw();
    },
    setOptions(changes) {
      for (const [key,value] of Object.entries(changes)) {
        if (controls.elements[key].type === 'checkbox') $(key).checked = value;
        else controls.elements[key].value = value;
      }
      rebuild();
    },
    move(x,z,distance) { pan(x-view.target[0],z-view.target[2]); view.distance = distance; return draw(true); },
    snapshot() {
      const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
      return {...frame,...model.stats(), sample:grid.pack.id, stats:grid.pack.audit, options:currentOptions(),
        waveTime:model.waterClock.value,
        camera:{...view, target:[...view.target]}, width:canvas.width,height:canvas.height,
        dpr:renderer.getPixelRatio(), renderer:ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
        version:THREE.REVISION, sampleMs:state.sampleMs};
    },
    surface(x,z) { const i = grid.at(x,z); return {land:grid.landAt(i),base:grid.height(i,false),height:grid.height(i,true)}; },
    probe(x,z) {
      const [cx,cz] = model.center;
      const ray = new THREE.Raycaster(new THREE.Vector3(x-cx,1500,z-cz),new THREE.Vector3(0,-1,0));
      const hit = ray.intersectObjects(model.surfaces,false)[0];
      return hit ? {height:hit.point.y,land:hit.object.name === 'terrain'} : null;
    },
  });
  window.addEventListener('hashchange', () => {
    const id = location.hash.slice(1);
    if (entries.some(item => item.id === id) && id !== grid?.pack.id && !request) void load(id);
  });
  const initial = entries.find(item => item.id === location.hash.slice(1)) || entries[0];
  const query=new URLSearchParams(location.search);
  const requested=query.get('view');
  const values=query.get('camera')?.split(',').map(Number);
  let sharedCamera=values?.length===6 && values.every(Number.isFinite) ? values : null;
  if(['0','1'].includes(query.get('density'))) $('density').value=query.get('density');
  if(query.get('light')==='dusk') $('light').value='dusk';
  if(Object.hasOwn(presets,requested)) activePreset=requested;
  if (initial) void load(initial.id);
  else error('样区目录为空。');
})();
