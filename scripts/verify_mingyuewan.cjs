'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {pathToFileURL}=require('node:url');
const {chromium}=require('C:/Users/YHJ/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'..'),app=path.join(root,'西山岛_场景'),output=path.join(app,'qa');
const manifest=JSON.parse(fs.readFileSync(path.join(root,'西山岛_数据/derived/mingyuewan/manifest.json'),'utf8'));
const checks=[],shots=[],errors=[];
const entry=path.join(app,'index.html'),html=fs.readFileSync(entry,'utf8');
const initialScripts=[...html.matchAll(/<script src="([^"]+)"/g)].map(match=>match[1]);
const initialScriptBytes=initialScripts.reduce((total,script)=>total+fs.statSync(path.join(app,script)).size,0);
const islandScriptBytes=['geography','hydrography','mingyuewan','dongcun','mingyuewan-assets'].reduce((total,script)=>total+fs.statSync(path.join(app,'data',script+'.js')).size,0);
function check(name,passed,detail){
  checks.push({name,passed:!!passed,...(detail===undefined?{}:{detail})});
  if(!passed)console.error('FAILED',name,detail??'');
}
check('source files match the Mingyuewan provenance',manifest.sources.every(source=>crypto.createHash('sha256').update(fs.readFileSync(path.join(root,source.path))).digest('hex')===source.sha256));

async function verify(){
  const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--no-proxy-server','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu-sandbox']});
  const page=await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:1,reducedMotion:'reduce'});
  page.on('pageerror',error=>{errors.push(error.message);console.error(error.message);});
  page.on('console',message=>{if(message.type()==='error'){errors.push(message.text());console.error(message.text().slice(0,1000));}});
  page.on('requestfailed',request=>errors.push(request.url()+' '+request.failure()?.errorText));
  const ready=async(p)=>{await p.waitForFunction(()=>window.Xishan?.ready||window.Xishan?.errors.length,null,{timeout:120000});const error=await p.evaluate(()=>Xishan.errors[0]);if(error)throw new Error(error);};
  async function shot(name,bare=true){
    await page.evaluate(bare=>{Xishan.setBare(bare);Xishan.render();},bare);
    await page.screenshot({path:path.join(output,`mingyuewan-${name}.png`),timeout:60000});
    shots.push(`mingyuewan-${name}.png`);console.log('Captured',name);
    await page.evaluate(()=>Xishan.setBare(false));
  }
  try{
    await page.goto(process.env.XISHAN_TEST_URL||'http://127.0.0.1:8877/',{waitUntil:'load',timeout:120000});await ready(page);
    const firstScreen=await page.evaluate(()=>({mode:Xishan.mode,localData:!!window.XSMingyuewanData,geography:!!window.XSGeography,requests:performance.getEntriesByType('resource').map(resource=>resource.name)}));
    check('the default scene has no island data requests',firstScreen.mode==='lab'&&!firstScreen.localData&&!firstScreen.geography&&!firstScreen.requests.some(url=>/\/data\/(mingyuewan|dongcun|geography|hydrography)/.test(url)),{htmlBytes:Buffer.byteLength(html),initialScriptBytes,islandScriptBytes});
    check('the header offers only the island and environment maps',await page.locator('.mode-switch button').count()===2);
    await page.getByRole('button',{name:'全岛地形',exact:true}).click();
    await page.waitForFunction(()=>Xishan.mode==='island'||Xishan.errors.length,null,{timeout:120000});
    const villageId=await page.locator('#placeFocus option').filter({hasText:'明月湾'}).getAttribute('value');
    await page.locator('#placeFocus').selectOption(villageId);
    await page.waitForFunction(()=>Xishan.view==='mingyuewan:village'||Xishan.errors.length,null,{timeout:120000});
    await page.evaluate(()=>{Xishan.setEnvironment({hour:15.5,animationPaused:true});Xishan.render();});
    const figures=await page.evaluate(()=>({stats:Xishan.getVillageStats(),view:Xishan.view,lit:Xishan.getStats().litWindows}));
    check('Mingyuewan remains part of the selected island map',await page.locator('[data-mode="island"]').getAttribute('aria-pressed')==='true'&&await page.locator('#viewButtons').isVisible());
    const ground=await page.evaluate(()=>Xishan.getTerrainStats());
    check('the village has local two-metre terrain and the island has a shared fine shoreline',ground.baseSteps.includes(2)&&ground.baseSteps.includes(64)&&ground.coast.shoreStepMetres===2&&ground.coast.tiles>200,ground);
    check('the visible Mingyuewan entry opens prepared buildings and planting',figures.view==='mingyuewan:village'&&figures.stats.active&&figures.stats.sourceVolumes===manifest.stats.sourceFootprints&&figures.stats.visibleDoors>275&&figures.stats.visibleTrees>100&&figures.stats.pierCells>0,figures);
    await shot('village-ui',false);
    await shot('village');
    const foundations=await page.evaluate(()=>{
      const data=XSMingyuewanData,at=(x,z)=>Xishan.surface.displayAt(x,z);
      const emitted=data.buildings.map(house=>({id:house.id,model:XSMingyuewan.emitHouse(house,()=>{},'mid'),base:house.base,ground:at(...house.door.landing),sourceTie:at(...house.door.networkTie),form:house.facade,width:house.door.width}));
      const samples=data.buildings.filter(b=>b.rectangularity>.94).map(b=>({id:b.id,y:b.base,terrain:at(b.x,b.z)}));
      const p=data.pier,first=p.points[0],land=p.approach?.[1];
      const connectedWater={};
      for(let x=-370;x<-275;x+=2)for(let z=4764;z<4880;z+=2){
        const water=Xishan.surface.waterAt(x+.7,z+.7);
        if(water&&data.waterLevels[water.feature]!==undefined)(connectedWater[water.feature]??=[]).push(water.level);
      }
      return {samples,emitted,connectedWater,wetPier:at(...first),dryApproach:land&&at(...land)};
    });
    const groundErrors=foundations.samples.filter(s=>!s.terrain.land||!s.terrain.pad||Math.abs(s.terrain.h-s.y)>.21);
    check('rectangular source footprints have solid ground at the building floor',groundErrors.length===0,groundErrors.slice(0,8));
    const badEntrances=foundations.emitted.filter(s=>s.model.doors!==1||!s.ground.land||!s.sourceTie.land||Math.abs(s.ground.h-s.base)>.42);
    check('each footprint has a modelled doorway and a viable dry landing near its floor',badEntrances.length===0,badEntrances.slice(0,8));
    const paths=await page.evaluate(()=>{
      const data=XSMingyuewanData,layout=XSMingyuewan.create(data),faults=[];
      let high=0,bank=0,samples=0;
      for(const route of data.accessPaths){
        let previous,maxRise=0,blocked=0;
        for(let index=1;index<route.points.length;index++){
          const [ax,az]=route.points[index-1],[bx,bz]=route.points[index],segments=Math.ceil(Math.hypot(bx-ax,bz-az)/.25);
          for(let i=0;i<=segments;i++){
            const x=ax+(bx-ax)*i/segments,z=az+(bz-az)*i/segments,cell=Xishan.surface.displayAt(x,z);
            if(!cell.land||layout.buildingAt(x,z))blocked++;
            if(previous!==undefined)maxRise=Math.max(maxRise,Math.abs(cell.h-previous));
            previous=cell.h;samples++;
          }
        }
        high=Math.max(high,maxRise);
        if(blocked||maxRise>.42)faults.push({id:route.id,blocked,maxRise});
      }
      for(let z=4765;z<4877;z+=2)for(let x=-370;x<-280;x+=2){
        const surface=Xishan.surface.displayAt(x+.8,z+.8);
        if(surface.bank)bank=Math.max(bank,surface.h-.025);
      }
      return {samples,maxRise:high,faults,bank};
    });
    check('approach paths avoid walls and water and their display rises stay bounded',paths.samples>20000&&paths.faults.length===0,{samples:paths.samples,maxRise:paths.maxRise,faults:paths.faults.slice(0,8)});
    check('the waterway edge uses low banks or retaining faces',paths.bank>0&&paths.bank<=1.60,paths.bank);
    check('facade proportions and layouts differ across the village',new Set(foundations.emitted.map(s=>s.form)).size>=7&&new Set(foundations.emitted.map(s=>s.width)).size>=5&&new Set(foundations.emitted.map(s=>s.model.windows)).size>=10);
    const waterLevels=Object.values(foundations.connectedWater);
    check('the joined channel reaches share the lake level',waterLevels.length===2&&waterLevels.every(levels=>levels.length>10&&levels.every(level=>level===.025)),waterLevels.map(levels=>[levels.length,[...new Set(levels)]]));
    check('water plants occupy only eligible patches and local fittings have been built',figures.stats.skippedWaterClumps===0&&figures.stats.plantedWaterClumps>=35&&figures.stats.installedLamps>15&&figures.stats.railBeams>4);
    check('each water body has only one of the designed plant forms',manifest.waterPlants.every(patch=>patch.points.length<=16&&manifest.waterPlants.filter(other=>other.sourceId===patch.sourceId).every(other=>other.kind===patch.kind)));
    check('the OSM pier sits over lake water and its designed approach reaches land',!foundations.wetPier.land&&!!foundations.dryApproach?.land,{wet:foundations.wetPier,dry:foundations.dryApproach});
    await page.getByRole('button',{name:'石板街',exact:true}).click();
    check('street camera is reachable from the village menu',await page.getByRole('button',{name:'石板街',exact:true}).getAttribute('aria-pressed')==='true');
    await shot('street');
    const eye=await page.evaluate(()=>{const [x,y,z]=Xishan.getCamera().position;return y-Xishan.surface.heightAt(x,z);});
    check('street viewpoint stays at pedestrian height',eye>=1.55&&eye<=2.2,eye);
    await page.evaluate(()=>{Xishan.setEnvironment({hour:21});Xishan.render();});
    const night=await page.evaluate(()=>({windows:Xishan.getStats().litWindows,lamps:Xishan.getVillageStats().litLamps}));
    check('recessed windows and street lamps light up after dark',figures.lit===0&&night.windows>25&&night.lamps>0,night);
    await shot('night');
    await page.evaluate(()=>{Xishan.setEnvironment({hour:15.5});Xishan.render();});
    await page.getByRole('button',{name:'房院',exact:true}).click();await shot('court');
    await page.getByRole('button',{name:'水岸',exact:true}).click();await shot('waterfront');
    await page.locator('#waterFocus').selectOption('mingyuewan:west');await shot('lotus');
    await page.locator('#waterFocus').selectOption('mingyuewan:far-west');await shot('lily');
    await page.getByRole('button',{name:'古码头',exact:true}).click();await shot('shore');
    await page.evaluate(()=>{
      const hall=XSMingyuewanData.buildings.filter(house=>house.role==='worship').sort((aa,bb)=>bb.sourceArea-aa.sourceArea)[0];
      const [dx,dz]=hall.door.outward;
      Xishan.setCamera({target:[hall.x,hall.base+3.1,hall.z],distance:32,pitch:.25,yaw:Math.atan2(dx,dz)+.55});Xishan.render();
    });
    await shot('hall');
    await page.getByRole('button',{name:'村落',exact:true}).click();
    await page.locator('#showCover').check();await shot('cover');
    check('the cover comparison leaves the building volumes and hides foreground planting',await page.evaluate(()=>{const s=Xishan.getVillageStats();return s.visibleTrees===0&&s.visibleWaterClumps===0&&s.sourceVolumes===s.sourceFootprints;}));
    await page.locator('#showCover').uncheck();
    await page.evaluate(()=>{Xishan.setView('shore');Xishan.render();});
    check('the village camera row hides when returning to the island overview',await page.locator('#villageViews').isHidden()&&await page.locator('[data-mode="island"]').getAttribute('aria-pressed')==='true');
    await page.getByRole('button',{name:'环境试验场',exact:true}).click();
    check('returning to the lab hides the site navigation',await page.locator('#villageViews').isHidden());
    if(!process.argv.includes('--preview')){
      await page.close();
      const offline=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,reducedMotion:'reduce'});
      offline.on('pageerror',error=>errors.push('offline: '+error.message));
      await offline.goto(pathToFileURL(path.join(app,'index.html')).href+'#mingyuewan',{waitUntil:'domcontentloaded',timeout:120000});await ready(offline);
      check('direct local-file entry works on a narrow viewport',await offline.evaluate(()=>Xishan.getVillageStats().active&&document.documentElement.scrollWidth<=innerWidth));
      check('local direct entry keeps the island map selected on mobile',await offline.locator('[data-mode="island"]').getAttribute('aria-pressed')==='true');
      check('the mobile panel starts collapsed in the village',await offline.locator('#panelBody').isHidden());
      await offline.screenshot({path:path.join(output,'mingyuewan-mobile.png'),timeout:60000});shots.push('mingyuewan-mobile.png');
      await offline.locator('#collapsePanel').click();
      await offline.getByRole('button',{name:'房院',exact:true}).click();
      check('the mobile panel preserves the user setting when changing views',await offline.locator('#panelBody').isVisible());
      await offline.close();
    }
    check('the scene loads and renders without errors',errors.length===0,errors);
  }finally{await browser.close();}
}
verify().catch(error=>{check('verification flow completes',false,error.message);}).finally(()=>{
  const report={at:new Date().toISOString(),passed:checks.every(c=>c.passed),checks,shots,errors};
  fs.writeFileSync(path.join(output,'mingyuewan-runtime.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({passed:report.passed,checks:checks.length,failed:checks.filter(c=>!c.passed),shots,errors:errors.length}));
  if(!report.passed)process.exitCode=1;
});
