'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.XISHAN_PLAYWRIGHT || (require('node:fs').existsSync(require('node:path').join(require('node:os').homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'))?require('node:path').join(require('node:os').homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'):'playwright'));

const workspace = path.join(__dirname,'..');
const app = path.join(workspace,'西山岛_场景');
const lab = path.join(app,'lab');
const output = process.env.XISHAN_NEARVIEW_QA_DIR || path.join(app,'qa','nearview','spring','current');
const manifest = JSON.parse(fs.readFileSync(path.join(lab,'data','manifest.json'),'utf8'));
const quick = process.argv.includes('--quick');
const software = process.argv.includes('--software');
const checks = [], errors = [], remote = [], shots = [];
const sha = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const round = n => Math.round(n*100)/100;
const view = {width:1440,height:1000};

function check(name, pass, detail) {
  checks.push({name,pass:!!pass,detail});
  if (!pass) console.error('FAIL',name,detail ?? '');
}

function verifyDisplayCover() {
  let everyChangeSupported = true;
  let materialEvidencePresent = true;
  let mingyuewan;
  const prefix = 'window.XSNearviewSample=';
  for (const sample of manifest.samples) {
    const script = fs.readFileSync(path.join(lab,'data',`${sample.id}.js`),'utf8');
    const pack = JSON.parse(script.trim().slice(prefix.length,-1));
    const cover = Buffer.from(pack.cover,'base64'), rendered = Buffer.from(pack.displayCover,'base64');
    const pavement = Buffer.from(pack.paved,'base64'), buildings = Buffer.from(pack.occupied,'base64');
    const water = Buffer.from(pack.water,'base64');
    const delta = Buffer.from(pack.delta,'base64'), base = Buffer.from(pack.base,'base64');
    let probes=0, peak=0, maxGradeEdit=0;
    for (const road of pack.roads) {
      if (road.bridge || road.access) continue;
      let previous;
      for (let j=1;j<road.points.length;j++) {
        const [x,z]=road.points[j-1],[a,b]=road.points[j],n=Math.ceil(Math.hypot(a-x,b-z)/.2);
        for (let k=0;k<=n;k++) {
          const ix=Math.floor((x+(a-x)*k/n-pack.bounds[0])/pack.step);
          const iz=Math.floor((z+(b-z)*k/n-pack.bounds[1])/pack.step);
          if (ix<0 || iz<0 || ix>=pack.cols || iz>=pack.rows) {previous=undefined; continue;}
          const i=iz*pack.cols+ix;
          if (water.readInt32LE(i*4)!==-2147483648) {previous=undefined; continue;}
          const change=delta.readInt16LE(i*2);
          const h=base.readInt16LE(i*2)+change;
          if (previous!==undefined) peak=Math.max(peak,Math.abs(previous-h));
          previous=h;
          maxGradeEdit=Math.max(maxGradeEdit,Math.abs(change)); probes++;
        }
      }
    }
    if (probes) check(`${sample.id} shore grading leaves every dry source road probe intact`,
      maxGradeEdit===0 && sample.roadbedDisturbedCells===0,{probes,peakCellStepMetres:peak/5,maxEditMetres:maxGradeEdit/5});
    const grid = pack.materialCover;
    if (grid) {
      const evidence = Buffer.from(grid.weights,'base64');
      materialEvidencePresent &&= grid.step === manifest.landCoverMetres &&
        evidence.length === grid.cols*grid.rows*XSNearviewMaterialCover.classes && evidence.some(value => value > 0);
    } else materialEvidencePresent = false;
    let recovered = 0;
    for (let i=0; i<cover.length; i++) {
      const dry = water.readInt32LE(i*4) === -2147483648;
      if (!dry || pavement[i] || buildings[i]) everyChangeSupported &&= rendered[i] === cover[i];
      else if (rendered[i] !== cover[i]) {
        const restored = cover[i] === 5 && rendered[i] >= 1 && rendered[i] <= 3;
        everyChangeSupported &&= restored;
        recovered += Number(restored);
      }
    }
    everyChangeSupported &&= rendered.length === cover.length && recovered === sample.coverRecoveredVegetationCells;
    if (sample.id === 'mingyuewan') {
      const expected = manifest.lakeDisplayHeightMetres*1000;
      const linked = Object.keys(sample.connectedWaterLevels).length;
      const wet = Array.from({length:cover.length},(_,i)=>water.readInt32LE(i*4)).filter(v=>v!==-2147483648);
      check('Both reaches of the Mingyuewan canal meet the lake without an artificial drop',
        linked===2 && wet.length>0 && wet.every(y=>y===expected),{linked,cells:wet.length,mm:expected});
      const at = (x,z) => Math.floor((z-pack.bounds[1])/pack.step)*pack.cols + Math.floor((x-pack.bounds[0])/pack.step);
      const probes = [[-325,4651,1],[-317,4662,1],[-365,4825,1],[-351,4855,1],[-320,4656,5],[-357,4827,5]];
      mingyuewan = probes.map(([x,z,wanted]) => {
        const i = at(x,z);
        return {x,z,source:cover[i],display:rendered[i],wanted,hard:Boolean(pavement[i] || buildings[i])};
      });
    }
  }
  check('Display cover restores vegetation on exposed land and keeps water and hard surfaces',everyChangeSupported);
  check('Samples carry exposed-ground class weights at the original raster scale',materialEvidencePresent);
  if (mingyuewan) check('Mingyuewan forest and roadside pixels shed the coarse gray spill',mingyuewan.every(p =>
    p.source === 5 && p.display === p.wanted && p.hard === (p.wanted === 5)),mingyuewan);
}

function verifyMaterialInterpolation() {
  const {classes,resample} = XSNearviewMaterialCover;
  let smooth = true, peakChange = 0;
  for (let first=0; first<classes; first++) for (let second=first+1; second<classes; second++) {
    for (const horizontal of [true,false]) {
      const weights = new Uint8Array(36*classes);
      for (let i=0; i<36; i++) weights[i*classes+((horizontal ? i%6 : Math.floor(i/6)) < 3 ? first : second)] = 255;
      const source = {cols:6,rows:6,minX:-60,minZ:-60,step:20,weights};
      const target = {cols:horizontal ? 50 : 1,rows:horizontal ? 1 : 50,step:2,
        minX:horizontal ? -50 : 0,minZ:horizontal ? 0 : -50,fallback:new Uint8Array(50)};
      const sampled = resample(source,target);
      let previous = 1, mixed = 0;
      for (let i=0; i<50; i++) {
        const one = sampled[i*classes+first], two = sampled[i*classes+second];
        smooth &&= Math.abs(one+two-1) < 1e-6 && one <= previous+1e-6;
        peakChange = Math.max(peakChange,previous-one);
        mixed += Number(one > .01 && two > .01);
        previous = one;
      }
      smooth &&= sampled[first] > .999 && previous < .001 && mixed >= 16;
    }
  }
  check('All material pairs feather continuously between source pixels',smooth && peakChange < .08,
    {pairs:classes*(classes-1)/2,axes:2,maximumWeightChangePer2m:peakChange});
}

function monitor(page) {
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', line => { if (line.type() === 'error') errors.push(line.text()); });
  page.on('request', request => { if (/^https?:/i.test(request.url())) remote.push(request.url()); });
  return page;
}

// Re-render both densities with the same shadows and camera, including water
// reflections. Keep the earlier archives exactly as they were delivered.
const pairs=new Set(['mingyuewan-street','mingyuewan-dusk','yard-low',
  'jiangdong-near','southwest-shore-near',...manifest.samples.flatMap(({id})=>
    ['walk','detail','lifeView','stillView'].map(preset=>id+'-'+preset))]);
async function shot(page, name, canvas = true) {
  const filename = `${name}.png`;
  const options = {path:path.join(output,filename),timeout:45000,
    style:canvas ? '.scene-note,.view-tools{visibility:hidden}' : undefined};
  const image=canvas ? await page.locator('#view').screenshot(options) : await page.screenshot(options);
  shots.push(filename);
  if(!canvas || !pairs.has(name)) return;
  const before='previous/'+filename;
  const view=page.locator('#view');
  await page.selectOption('#density','0');
  const old=await view.screenshot({...options,path:path.join(output,before)});
  shots.push(before);
  await page.selectOption('#density','1');
  const restored=await view.screenshot({style:options.style,timeout:options.timeout});
  check(name+' recovers the same frame after switching density',
    restored.equals(image),{changed:!old.equals(image),restored:restored.equals(image)});
}

async function boot(page, sample) {
  const url = pathToFileURL(path.join(lab,'nearview.html')).href;
  const start = performance.now();
  await page.goto(`${url}#${sample}`,{waitUntil:'load',timeout:45000});
  await page.waitForFunction(() => window.XSNearview?.ready || window.XSNearview?.error, null, {timeout:45000});
  const result = await page.evaluate(() => XSNearview.error || XSNearview.snapshot());
  if (typeof result === 'string') throw new Error(result);
  return {...result,coldReadyMs:round(performance.now()-start)};
}

async function change(page, changes) {
  return page.evaluate(patch => {
    const start = performance.now();
    XSNearview.setOptions(patch);
    return {...XSNearview.snapshot(),rebuildMs:performance.now()-start};
  },changes);
}

async function sampleSeams(page, sample) {
  return page.evaluate(({bounds}) => {
    const [x0,z0,x1,z1] = bounds;
    const misses = [];
    let samples = 0;
    const checkAt = (x,z) => {
      const expected = XSNearview.surface(x,z), found = XSNearview.probe(x,z);
      samples++;
      if (!found || found.land !== expected.land || Math.abs(found.height-expected.height) > .002) misses.push({x,z,expected,found});
    };
    for (let x=x0+64; x<x1; x+=64) for (let z=z0+5; z<z1; z+=18) {
      checkAt(x-.02,z); checkAt(x+.02,z);
    }
    for (let z=z0+64; z<z1; z+=64) for (let x=x0+7; x<x1; x+=18) {
      checkAt(x,z-.02); checkAt(x,z+.02);
    }
    return {samples,misses:misses.length,firstMiss:misses[0]};
  },sample);
}

async function sampleTrail(page, sample) {
  return page.evaluate(async ({bounds}) => {
    const [x0,z0,x1,z1] = bounds;
    const x = (x0+x1)/2, z = (z0+z1)/2;
    const trace = [], frameTime = [], drawTime = [];
    let peakBytes = 0, peakGeometries = 0;
    XSNearview.move(x-47,z-26,65);
    let previous = await new Promise(requestAnimationFrame);
    for (let i=0; i<22; i++) {
      const now = await new Promise(requestAnimationFrame);
      const distance = i>=16 ? 210 : 65;
      const start = performance.now();
      const draw = XSNearview.move(x-47+i*4.8,z-26+i*2.3,distance);
      drawTime.push(performance.now()-start);
      frameTime.push(now-previous); previous = now;
      const saved = XSNearview.snapshot();
      peakBytes = Math.max(peakBytes,saved.meshBytes);
      peakGeometries = Math.max(peakGeometries,saved.geometries);
      trace.push(draw.nearTiles);
    }
    const summary = trace => {
      const sorted = [...trace].sort((a,b) => a-b);
      const percentile = p => Math.round(sorted[Math.ceil(p*sorted.length)-1]*100)/100;
      return {median:percentile(.5),p95:percentile(.95),max:percentile(1)};
    };
    return {frameMs:summary(frameTime.slice(1)),drawSubmitMs:summary(drawTime),nearTiles:trace,
      peakMeshBytes:peakBytes,peakGeometries};
  },sample);
}

// Reconstruct filled cells from bottom/top faces and flood from ground level.
function inspectPlants() {
  const errors=[],samples={};
  for(const kind of XSNearviewVegetation.kinds) for(const near of [false,true]) {
    const name=kind+(near ? 'Near' : '');
    const mesh=XSNearviewMesh.plantGeometry(kind,near), {position,normal}=mesh.attributes;
    const pitch=mesh.userData.pitch, occupied=new Set();
    const key=(x,y,z)=>x+128*y+16384*z;
    const columns=new Map();
    for(let i=0;i<position.count;i+=4) {
      const n=[normal.getX(i),normal.getY(i),normal.getZ(i)];
      if(n.filter(v=>v!==0).length!==1 || Math.max(...n.map(Math.abs))!==1) errors.push(name+' normal');
      const pts=Array.from({length:4},(_,j)=>[0,1,2].map(axis=>{
        const v=position.array[(i+j)*3+axis]/pitch;
        if(Math.abs(v-Math.round(v))>.0001) errors.push(name+' pitch');
        return Math.round(v);
      }));
      if(!n[1]) continue;
      const xs=pts.map(p=>p[0]),zs=pts.map(p=>p[2]);
      for(let x=Math.min(...xs);x<Math.max(...xs);x++) for(let z=Math.min(...zs);z<Math.max(...zs);z++) {
        const id=key(x,0,z);
        if(!columns.has(id)) columns.set(id,[]);
        columns.get(id).push([pts[0][1],n[1]]);
      }
    }
    const queue=[];
    for(const [id,spans] of columns) {
      spans.sort((a,b)=>a[0]-b[0]);
      for(let i=0;i<spans.length;i+=2) {
        if(spans[i][1]!==-1 || spans[i+1]?.[1]!==1) {errors.push(name+' open');break;}
        for(let y=spans[i][0];y<spans[i+1][0];y++) {
          occupied.add(id+y*128);
          if(y<=0) queue.push(id+y*128);
        }
      }
    }
    samples[name]=occupied.size;
    while(queue.length) {
      const i=queue.pop();
      if(occupied.delete(i)) for(const d of [1,-1,128,-128,16384,-16384]) queue.push(i+d);
    }
    if(occupied.size || !samples[name]) errors.push(name+' disconnected '+occupied.size);
    mesh.dispose();
  }
  return {errors:[...new Set(errors)],samples};
}

async function compareImage(page) {
  return page.evaluate(() => {
    const canvas = document.getElementById('view');
    const scaled = document.createElement('canvas');
    scaled.width=320; scaled.height=220;
    const ctx=scaled.getContext('2d',{willReadFrequently:true});
    const sample = value => {
      XSNearview.setOptions({mesh:value});
      XSNearview.draw();
      ctx.drawImage(canvas,0,0,scaled.width,scaled.height);
      return ctx.getImageData(0,0,scaled.width,scaled.height).data;
    };
    const merged = sample('merged'), faces = sample('faces');
    let difference = 0, nonzero = 0;
    for (let i=0; i<merged.length; i+=4) {
      const delta = Math.abs(merged[i]-faces[i]) + Math.abs(merged[i+1]-faces[i+1]) + Math.abs(merged[i+2]-faces[i+2]);
      difference += delta;
      nonzero += Number(delta > 6);
    }
    XSNearview.setOptions({mesh:'merged'});
    return {meanChannelDifference:difference/(scaled.width*scaled.height*3),significantPixelFraction:nonzero/(scaled.width*scaled.height)};
  });
}

async function verify() {
  fs.mkdirSync(path.join(output,'previous'),{recursive:true});
  check('Source fingerprints match',manifest.sources.every(s => sha(path.join(workspace,s.path)) === s.sha256));
  check('Config and sample fingerprints match',sha(path.join(lab,'nearview-project.json')) === manifest.configSha256 &&
    manifest.samples.every(s => sha(path.join(lab,'data',`${s.id}.js`)) === s.sha256));
  check('Ground edits observe water and source road protection',manifest.samples.every(s => !s.wetDisturbedCells && !s.pavedDisturbedCells));
  check('Outer coast display obeys the 2 m source-mask grid',manifest.samples.some(s =>
    s.shore.edgeSamples > 20 && s.shore.p95Metres <= 2 && s.shore.maxMetres <= 2));
  require(path.join(lab,'nearview-material-cover.js'));
  verifyDisplayCover();
  verifyMaterialInterpolation();
  require(path.join(app,'js','mingyuewan-facades.js'));
  require(path.join(app,'js','mingyuewan.js'));
  require(path.join(lab,'nearview-houses.js'));
  const ring = extent => [[-extent,-extent],[extent,-extent],[extent,extent],[-extent,extent],[-extent,-extent]];
  const testHouse = {x:0,z:0,angle:0,base:0,footing:1,width:8,depth:8,index:1,floors:1,
    role:'home',facade:'timber',front:1,localRings:[ring(4),ring(1.6)]};
  const spans = (points,axis,p) => Math.min(...points.map(pt=>pt[axis])) < p && Math.max(...points.map(pt=>pt[axis])) > p;
  let hasRoof = false, fillsCourt = false;
  globalThis.XSNearviewHouses.emit(testHouse,(a,b,c,d,normal) => {
    if (normal[1] !== 1) return;
    const points = [a,b,c,d];
    hasRoof ||= spans(points,0,2.1) && spans(points,2,2.1);
    fillsCourt ||= spans(points,0,.31) && spans(points,2,.31);
  },'near');
  check('The type roof preserves a synthetic source courtyard ring',hasRoof && !fillsCourt);

  const args = ['--no-proxy-server','--ignore-gpu-blocklist'];
  if (software) args.push('--use-angle=swiftshader','--enable-unsafe-swiftshader');
  const browser = await chromium.launch({headless:true,args,
    executablePath:process.env.XISHAN_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  const measurements = {};
  try {
    for (const sample of manifest.samples) {
      const page = monitor(await browser.newPage({offline:true,viewport:view,deviceScaleFactor:1,reducedMotion:'reduce'}));
      try {
        const first = await boot(page,sample.id);
        const entry = measurements[sample.id] = {first};
        check(`${sample.id} draws terrain with its material texture offline`,
          first.sample === sample.id && first.triangles > 0 && first.terrainMapHasColor,first.renderer);
        await shot(page,`${sample.id}-near`, sample.id !== 'mingyuewan');
        if (sample.id === 'mingyuewan') await shot(page,'mingyuewan-street');
        const {density,items,extra,spread}=first.life;
        const available={...items,...extra};
        const signs={mingyuewan:['awning','tea','laundry','pump','teaBreak'],
          jiangdong:['trellis','beds','tools','chessTable'],'southwest-shore':['skiff','netRack','creel']}[sample.id];
        check(sample.id+' has spring activities in suitable locations',density===1 &&
          signs.every(key=>available[key]>0) && first.life.active>0,{items,extra,spread});
        const harvest=['stall','scale','harvest','sorting','fruitRack','cart','pickingLadder','fallenFruit','crateStack','hangingHarvest'];
        check(sample.id+' has no ripe-fruit tableaux in either layer',!harvest.some(k=>available[k]),available);
        const v=first.vegetation;
        check(sample.id+' places loquats and tea only in the two village samples',
          sample.houses ? v.loquat>0&&v.loquatB>0&&v.tea>0 : v.tea+v.loquat+v.loquatB===0,v);
        await page.click('#lifeView');
        const on=await page.evaluate(()=>XSNearview.snapshot());
        await shot(page,`${sample.id}-lifeView`);
        await page.uncheck('#life');
        const off=await page.evaluate(()=>XSNearview.snapshot());
        const inactive=await page.isDisabled('#density') && off.life.density===null;
        await shot(page,`${sample.id}-lifeView-before`);
        await page.check('#life');
        const again=await page.evaluate(()=>XSNearview.snapshot());
        const states=await page.evaluate(()=>{
          const select=document.getElementById('density');
          return ['1','0','1'].map(value=>{
            select.value=value;
            select.dispatchEvent(new Event('change',{bubbles:true}));
            const s=XSNearview.snapshot();
            return [s.life.density,s.life.active,s.triangles,s.meshBytes,JSON.stringify(s.camera),s.meadow.fingerprint];
          });
        });
        const [rich,old,restored]=states;
        check(`${sample.id} density restores earlier details in place and switches back without a rebuild`,
          inactive && rich[0]===1 && old[0]===0 && old[1]>0 && rich[1]>0 && old[2]>0 && rich[2]>0 &&
          JSON.stringify(rich.slice(3))===JSON.stringify(old.slice(3)) &&
          JSON.stringify(rich)===JSON.stringify(restored),{rich,old,restored});
        // Idle prefetch may finish other house tiles between browser screenshots.
        // Sample both transitions in one task to isolate the switch itself.
        const buffers=await page.evaluate(()=>{
          const bytes=()=>XSNearview.snapshot().meshBytes;
          const input=document.getElementById('life'),sizes=[bytes()];
          input.click();sizes.push(bytes());
          input.click();sizes.push(bytes());
          return sizes;
        });
        check(`${sample.id} details toggle preserves view, vegetation and mesh residency`,
          off.life.active===0 && on.life.active>0 && off.triangles>0 && on.triangles>0 &&
          again.triangles===on.triangles && new Set(buffers).size===1 &&
          on.meadow.fingerprint===off.meadow.fingerprint &&
          [again,off].every(m=>JSON.stringify(m.camera)===JSON.stringify(on.camera)),buffers);
        await page.selectOption('#light','dusk');
        await shot(page,`${sample.id}-lifeView-dusk`);
        await page.selectOption('#light','sun');
        await page.click('#stillView');
        await shot(page,`${sample.id}-stillView`);
        check(`${sample.id} links to the matching still-life comparison`,
          (await page.getAttribute('#compare','href')).endsWith('#'+sample.id+'-stillView'));
        await page.click('#near');
        if(sample.id==='mingyuewan') {
          const voxels=await page.evaluate(inspectPlants);
          check('Both plant LODs have voxel vertices, axial normals and ground-connected cells',!voxels.errors.length,voxels);
          check('Street slabs have raised geometry',first.streets.raisedSlabs>0,first.streets.raisedSlabs);
          if (!quick) {
            const nearImage=entry.streetComparison=await compareImage(page);
            check('Instanced street details match separate geometry at pedestrian height',
              nearImage.significantPixelFraction < .005 && nearImage.meanChannelDifference < .08,nearImage);
          }
        }
        const {zones,counts:herbs}=first.meadow;
        const {sparse,partial,dense}=first.meadow.coverage;
        const cells=Object.values(zones).reduce((n,z)=>n+z.cells,0);
        check(`${sample.id} meadow includes open soil, fringes and overlapping stands`,
          sparse+partial+dense===cells && sparse>.05*cells && partial>.2*cells && dense>.05*cells &&
          herbs.tuft>cells*5 && herbs.tuft>10*(herbs.daisy+herbs.gold+herbs.violet),
          {sparse,partial,dense,tufts:herbs.tuft});
        const rate=z=>z.clumps/Math.max(z.cells,1);
        check(`${sample.id} grass, shade foliage and three flower forms`,
          Object.values(herbs).every(n=>n>0) && rate(zones.wood)>rate(zones.open) &&
          (sample.id!=='mingyuewan'||rate(zones.verge)>rate(zones.open)) &&
          (sample.id!=='southwest-shore'||rate(zones.shore)>rate(zones.open)),zones);
        if(sample.houses) {
          const pack=JSON.parse(fs.readFileSync(path.join(lab,'data',sample.id+'.js'),'utf8')
            .trim().slice('window.XSNearviewSample='.length,-1));
          const kits=pack.houses.map(h=>XSNearviewHouses.kit(h));
          let doors=0,windows=0,bad=0;
          for(const h of pack.houses) {
            const near=XSNearviewHouses.emit(h,(a,b,c,d,n,rgb,uv)=>{
              if(!Number.isFinite(rgb)||uv.length!==12||![...a,...b,...c,...d,...n,...uv].every(Number.isFinite)) bad++;
            },'near');
            const mid=XSNearviewHouses.emit(h,()=>{},'mid');
            if(near.doors!==Number(!!h.door)||near.doors!==mid.doors||near.windows!==mid.windows) bad++;
            doors+=near.doors;
            windows+=near.windows;
          }
          check(`${sample.id} all generated openings and coordinates agree across LODs`,bad===0,{doors,windows,bad});
          const families=Object.fromEntries(['cap','door','finish'].map(key=>[key,[...new Set(kits.map(k=>k[key]))]]));
          check(`${sample.id} varied roof, door and window kits`,Object.values(families).every(v=>v.length>=4),families);
        }
        await page.click('#detail');
        await shot(page,`${sample.id}-detail`);
        await page.selectOption('#light','dusk');
        await shot(page,`${sample.id}-detail-dusk`);
        await page.selectOption('#light','sun');
        if(sample.id==='mingyuewan'){
          await page.click('#yard');
          check('Courtyard comparison keeps its own camera',(await page.getAttribute('#compare','href')).endsWith('#mingyuewan-yard'));
          await shot(page,'yard-after');
          await page.click('#grass');
          check('Grass comparison stays at eye level',(await page.getAttribute('#compare','href')).endsWith('#mingyuewan-yard-low'));
          await shot(page,'yard-low');
        }
        if(sample.id==='jiangdong'){
          await page.click('#orchard');
          const orchard=await page.evaluate(()=>XSNearview.snapshot().camera);
          check('Loquat preset sits next to a real generated orchard tree',Math.abs(orchard.target[0]-6212.94)<.01 && first.vegetation.loquat>0);
          await shot(page,'jiangdong-orchard');
        }
        await page.click('#roof');
        await shot(page,`${sample.id}-roof`);
        if (!quick) {
          await page.locator('.habitat summary').click();
          const layers=new Set();
          for(const layer of ['moisture','shade','margin','density']) {
            await page.selectOption('#mask',layer);
            const png=await page.locator('#habitatMap').evaluate(c=>c.toDataURL().split(',')[1]);
            layers.add(png);
            const file=`${sample.id}-${layer}.png`;
            fs.writeFileSync(path.join(output,file),Buffer.from(png,'base64'));
            shots.push(file);
          }
          check(`${sample.id} inspect four habitat layers`,layers.size===4,layers.size);
          await page.locator('.habitat summary').click();
        }
        await page.click('#near');
        const plants = first.vegetation, water = first.lake;
        check(`${sample.id} mixes canopy and ground cover`,plants.broadleaf>0 && herbs.tuft+plants.shrub+plants.reed>0,plants);
        if (water.waterCells) check(`${sample.id} dresses the shore`,water.bankEdges>0 && water.rocks>0,water);
        if (sample.id === 'southwest-shore') check('Lake reflects actual shoreline geometry',water.reflection);
        if (sample.id === 'mingyuewan') check('Garden boundaries and lane lights are present',
          first.gardens.fenceBays && first.lamps>0,{...first.gardens,lamps:first.lamps});
        if (sample.id === 'mingyuewan') check('Both stone bridges and the street and entrance courses are built',
          first.streets.stoneBridges===2 && first.streets.accessCells && first.streets.stoneCells,first.streets);
        await page.selectOption('#light','dusk');
        const evening = await page.evaluate(()=>XSNearview.snapshot());
        check(`${sample.id} twilight keeps camera position and lamp anchors`,
          JSON.stringify(evening.camera)===JSON.stringify(first.camera) && evening.lamps===first.lamps &&
          (sample.id!=='mingyuewan' || evening.activeLights>0),evening.activeLights);
        await shot(page,`${sample.id}-dusk`);
        await page.click('#walk');
        await shot(page,`${sample.id}-walk-dusk`);
        await page.selectOption('#light','sun');
        await shot(page,`${sample.id}-walk`);
        if (sample.id==='southwest-shore') {
          await page.check('#ripples');
          await page.waitForFunction(()=>XSNearview.snapshot().waveTime>0);
          const before = await page.evaluate(()=>XSNearview.snapshot());
          await page.waitForFunction(t=>XSNearview.snapshot().waveTime>t+.1,before.waveTime);
          const moving = await page.evaluate(()=>XSNearview.snapshot());
          await page.uncheck('#ripples');
          const stopped = await page.evaluate(()=>XSNearview.snapshot());
          check('Breeze animates the shore, reuses reflection and returns to a fixed comparison frame',
            moving.lake.reflection && moving.waveTime>before.waveTime && stopped.waveTime===0 &&
            JSON.stringify(moving.camera)===JSON.stringify(stopped.camera) && before.textures===moving.textures);
        }
        await page.click('#near');
        if (sample.id === 'mingyuewan') {
          await page.getByRole('button',{name:'斜俯',exact:true}).click();
          const {x,y} = await page.locator('#view').boundingBox();
          await page.mouse.move(x+240,y+190);
          await page.mouse.down();
          await page.mouse.move(x+618,y+334);
          await page.mouse.up();
          await page.evaluate(() => XSNearview.draw());
          await shot(page,'mingyuewan-cover-overview');
          await page.getByRole('button',{name:'近看',exact:true}).click();
        }
        console.log(sample.id, first.coldReadyMs, first.renderer, first.triangles, first.calls);
        if (quick) continue;

        const white = await change(page,{surface:'white'});
        check(`${sample.id} clay mode omits illustrative objects`,!white.life && await page.isHidden('#lifeControl'));
        await shot(page,`${sample.id}-white-sculpt`);
        const base = await change(page,{terrain:'base'});
        await shot(page,`${sample.id}-white-base`);
        check(`${sample.id} ground cover remains anchored across terrain and colour variants`,
          white.meadow.fingerprint===first.meadow.fingerprint && base.meadow.fingerprint===first.meadow.fingerprint);
        check(`${sample.id} comparison uses the same camera`,JSON.stringify(white.camera) === JSON.stringify(base.camera));
        const legacy = await change(page,{terrain:'sculpt',surface:'legacy'});
        check(`${sample.id} legacy colour contains palette data`,legacy.terrainMapHasColor);
        await shot(page,`${sample.id}-legacy-colour`);
        if (sample.houses) {
          const block = await change(page,{surface:'material',building:'block'});
          check(`${sample.id} block mode omits illustrative objects`,!block.life && await page.isHidden('#lifeControl'));
          await shot(page,`${sample.id}-block`);
          const detail = await change(page,{building:'type'});
          check(`${sample.id} maintains house IDs and adds openings`,detail.houses === block.houses && detail.windows > 0 && detail.doors > 0,
            {houses:detail.houses,doors:detail.doors,windows:detail.windows});
        } else await change(page,{surface:'material'});
        const seams = entry.seams = await sampleSeams(page,sample);
        check(`${sample.id} raycasts find adjacent surfaces at tile boundaries`,seams.misses === 0,seams);
        await page.getByRole('button',{name:'斜俯',exact:true}).click();
        check(`${sample.id} overview culls nearby props`,await page.evaluate(()=>XSNearview.snapshot().life.active===0));
        await page.getByLabel('叠加源建筑、道路、岸线').check();
        await shot(page,`${sample.id}-source`);
        await page.getByLabel('叠加源建筑、道路、岸线').uncheck();
        await shot(page,`${sample.id}-overview`);

        const image = entry.sameImage = await compareImage(page);
        // Independent draws and merged faces have slightly different edge and shadow rasterisation.
        check(`${sample.id} mesh optimization preserves appearance`,
          image.significantPixelFraction < .005 && image.meanChannelDifference < .08,image);
        for (const mesh of ['merged','faces']) {
          const snapshot = await change(page,{mesh});
          entry[mesh] = {snapshot,trail:await sampleTrail(page,sample)};
          await page.getByRole('button',{name:'斜俯',exact:true}).click();
        }
        check(`${sample.id} merged batches reduce surface quads`,entry.merged.snapshot.surfaceQuads < entry.faces.snapshot.surfaceQuads);
        if (sample.houses) check(`${sample.id} activates and hides close LOD`,
          entry.merged.trail.nearTiles.some(n=>n>0) && entry.merged.trail.nearTiles.at(-1) === 0);
      } finally {
        await page.close();
      }
    }
    if (!quick) {
      const mobile = monitor(await browser.newPage({offline:true,viewport:{width:390,height:844},
        deviceScaleFactor:1,isMobile:true,hasTouch:true}));
      try {
        await boot(mobile,'jiangdong');
        await mobile.getByLabel('样区',{exact:true}).selectOption('mingyuewan');
        await mobile.waitForFunction(() => XSNearview.ready && XSNearview.snapshot().sample === 'mingyuewan');
        check('Mobile layout stays within the viewport',await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await shot(mobile,'mobile',false);
        await mobile.click('#lifeView');
        await shot(mobile,'mobile-life',false);
        await mobile.click('#near');
        await mobile.selectOption('#light','dusk');
        await mobile.selectOption('#sample','southwest-shore');
        await mobile.waitForFunction(() => XSNearview.ready && XSNearview.snapshot().sample === 'southwest-shore');
        const coast = await mobile.evaluate(()=>XSNearview.snapshot());
        check('Switching from the village to the shore removes village lights and houses',
          coast.options.light==='dusk' && coast.activeLights===0 && coast.houses===0 && coast.lake.reflection);
      } finally {
        await mobile.close();
      }
      const main = monitor(await browser.newPage({offline:true,viewport:{width:1000,height:800},reducedMotion:'reduce'}));
      try {
        await main.goto(pathToFileURL(path.join(app,'index.html')).href,{waitUntil:'load',timeout:90000});
        const link = main.getByRole('link',{name:'打开近景对照试验'});
        check('Existing lab links to the near-view samples',await link.isVisible());
        await link.click();
        await main.waitForFunction(() => window.XSNearview?.ready,null,{timeout:45000});
        check('Lab link opens the ready offline experiment',await main.evaluate(() => XSNearview.snapshot().sample === 'mingyuewan'));
      } finally {
        await main.close();
      }
    }
  } finally {
    await browser.close();
  }
  check('No HTTP runtime requests or browser errors',!remote.length && !errors.length,{remote,errors});
  check('Every still-life comparison has a new pair of frames',
    Array.from(pairs).every(name=>shots.includes('previous/'+name+'.png')),pairs.size);
  const report = {date:new Date().toISOString(),chrome:browser.version(),viewport:view,software,checks,measurements,shots};
  fs.writeFileSync(path.join(output,quick ? 'preview.json' : 'runtime.json'),JSON.stringify(report,null,2)+'\n');
  console.log(`${checks.filter(c=>c.pass).length}/${checks.length} checks passed`);
  if (checks.some(c => !c.pass)) process.exitCode = 1;
}

module.exports={sampleTrail,view};
if(require.main===module)verify().catch(error => { console.error(error); process.exitCode = 1; });
