'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{pathToFileURL}=require('node:url');
const {chromium}=require('C:/Users/YHJ/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'..'),app=path.join(root,'西山岛_场景'),qa=path.join(app,'qa');
const entry=pathToFileURL(path.join(app,'index.html')).href;
const manifest=JSON.parse(fs.readFileSync(path.join(root,'西山岛_数据/derived/dongcun/manifest.json'),'utf8'));
const referencePath=path.join(root,'西山岛_资料储备/2026-12-01_东村/sources.json');
const references=JSON.parse(fs.readFileSync(referencePath,'utf8'));
const checks=[],errors=[],shots=[];
const sha=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
function check(name,passed,detail){
  checks.push({name,passed:!!passed,...(detail===undefined?{}:{detail})});
  if(!passed)console.error('FAILED',name,detail??'');
}
check('geography, sources and cover agree with the build receipts',manifest.sources.every(source=>sha(path.join(root,source.path))===source.sha256));
const photos=references.sources.flatMap(source=>source.images||[]);
check('original local photographs match their receipts',photos.length>=6&&photos.every(photo=>sha(path.join(path.dirname(referencePath),photo.local))===photo.sha256),photos.length);
const geometry=JSON.parse(fs.readFileSync(path.join(root,'西山岛_数据/derived/dongcun/source_buildings_utm51n.geojson'),'utf8'));
const identities=new Set(geometry.features.map(feature=>feature.properties.id));
check('the footprint export preserves every source identity',identities.size===manifest.stats.sourceFootprints&&identities.has(manifest.landmarks.hall.building),identities.size);
const detailBytes=fs.statSync(path.join(app,'data/dongcun.js')).size;
check('the second village keeps its data in a separate compact file',detailBytes<1.5*1024**2,detailBytes);

async function verify(){
  const browser=await chromium.launch({
    executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless:true,
    args:['--no-proxy-server','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu-sandbox'],
  });
  try{
    const options={viewport:{width:1440,height:900},deviceScaleFactor:1,reducedMotion:'reduce'};
    const page=await browser.newPage(options);
    const observe=target=>{
      target.on('pageerror',error=>errors.push(error.message));
      target.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
      target.on('requestfailed',request=>errors.push(request.url()+' '+request.failure()?.errorText));
    };
    const ready=async target=>{
      await target.waitForFunction(()=>window.Xishan?.ready||window.Xishan?.errors.length,null,{timeout:120000});
      const error=await target.evaluate(()=>Xishan.errors[0]);
      if(error)throw new Error(error);
    };
    observe(page);
    await page.goto(process.env.XISHAN_TEST_URL||entry,{waitUntil:'load',timeout:120000});
    await ready(page);
    check('the environment laboratory starts before island files load',await page.evaluate(()=>Xishan.mode==='lab'&&!window.XSDongcunData&&!window.XSMingyuewanData&&!window.XSGeography));
    check('the top switch still has two maps',await page.locator('.mode-switch button').allTextContents().then(labels=>labels.join('|')==='环境试验场|全岛地形'));
    await page.getByRole('button',{name:'全岛地形',exact:true}).click();
    const chooser=page.locator('#placeFocus');
    await chooser.selectOption({label:'东村古村'},{timeout:90000});
    await page.evaluate(()=>{Xishan.setEnvironment({hour:10.3,softness:.32,animationPaused:true});Xishan.render();});
    const desktop=await page.evaluate(()=>({mode:Xishan.mode,view:Xishan.view,detail:Xishan.getDongcunStats(),terrain:Xishan.getTerrainStats(),lit:Xishan.getStats().litWindows}));
    check('the Dongcun scene opens inside the selected island',desktop.mode==='island'&&desktop.view==='dongcun:village'&&desktop.detail.focused&&await page.locator('#dongcunViews').isVisible()&&!(await page.locator('#villageViews').isVisible()));
    check('all houses have renderable volumes and the nearby terrain uses two-metre cells',desktop.detail.sourceVolumes===manifest.stats.sourceFootprints&&desktop.terrain.baseSteps.includes(2)&&desktop.terrain.baseSteps.includes(64),desktop.detail);
    check('source streets, forecourts and lamp fixtures are present',desktop.detail.stoneLanes===manifest.laneSources.length&&desktop.detail.stoneCourts===10&&desktop.detail.installedLamps>=45&&desktop.detail.visibleDrains>700);
    const layout=await page.evaluate(()=>{
      const data=XSDongcunData,region=XSMingyuewan.create(data),at=(x,z)=>Xishan.surface.displayAt(x,z);
      const emitted=data.buildings.filter(house=>!house.landmark).map(house=>[house,XSMingyuewan.emitHouse(house,()=>{},'mid')]);
      const landings=data.buildings.filter(house=>house.door).map(house=>({house,surface:at(...house.door.landing),tie:at(...house.door.networkTie)}));
      const badLandings=landings.filter(({house,surface,tie})=>!surface.land||!tie.land||Math.abs(surface.h-house.base)>.41).map(({house})=>house.id);
      const routes=[...data.accessPaths,data.lanes.find(lane=>lane.id==='dongcun-gate-link')],faults=[];
      let samples=0,highestRise=0;
      for(const route of routes){
        let previous,blocked=0,maxRise=0;
        for(let index=1;index<route.points.length;index++){
          const [ax,az]=route.points[index-1],[bx,bz]=route.points[index],count=Math.ceil(Math.hypot(bx-ax,bz-az)/.24);
          for(let step=0;step<=count;step++){
            const x=ax+(bx-ax)*step/count,z=az+(bz-az)*step/count,surface=at(x,z);
            if(!surface.land||region.buildingAt(x,z))blocked++;
            if(previous!==undefined)maxRise=Math.max(maxRise,Math.abs(previous-surface.h));
            previous=surface.h;
            samples++;
          }
        }
        highestRise=Math.max(highestRise,maxRise);
        if(blocked||maxRise>.42)faults.push({id:route.id,blocked,maxRise});
      }
      const gate=data.landmarks.gate,hall=data.buildings.find(house=>house.landmark==='xu-hall');
      const highlight=window.XSGeography.anchors.find(place=>place.id===data.landmarks.hall.id);
      return {
        badLandings,samples,highestRise,faults,
        mismatchDoors:emitted.filter(([house,shape])=>!!house.door!==(shape.doors===1)).length,
        forms:new Set(emitted.map(([house])=>house.facade)).size,
        windowLayouts:new Set(emitted.map(([,shape])=>shape.windows)).size,
        gateGrade:at(...gate.point).h,gateOffset:gate.base,gatePath:routes.at(-1).points,
        hallDoorDirection:hall.door.outward[0],hallSourceGap:Math.hypot(hall.x-highlight.x,hall.z-highlight.z),
      };
    });
    check('drawn doors use the dry landings recorded by the terrain build',!layout.badLandings.length&&layout.mismatchDoors===0&&desktop.detail.visibleDoors===manifest.stats.doors,{bad:layout.badLandings.slice(0,5),doorMismatch:layout.mismatchDoors});
    check('drawn facades vary in form and number of windows',layout.forms>=6&&layout.windowLayouts>=10,{forms:layout.forms,layouts:layout.windowLayouts});
    check('dry approaches avoid house interiors and keep manageable steps',layout.samples>70000&&!layout.faults.length&&layout.highestRise<=.42,{samples:layout.samples,highestRise:layout.highestRise,faults:layout.faults.slice(0,5)});
    check('the timber gate stands at grade and its path bends between footprints',Math.abs(layout.gateGrade-layout.gateOffset)<.21&&layout.gatePath.length===5&&desktop.detail.gatePosts===4&&desktop.detail.gateClearOpening>1.65);
    check('the Xu ancestral hall uses its sourced block and an east-facing approach',layout.hallSourceGap<1&&layout.hallDoorDirection>.98);
    for(const name of ['village','street','gate','hall','court']){
      const button=page.locator('[data-dongcun-view="'+name+'"]');
      await button.click();
      const focused=await page.evaluate(()=>{Xishan.setBare(true);Xishan.render();return Xishan.view;});
      check('view '+name+' is reachable',focused==='dongcun:'+name&&await button.getAttribute('aria-pressed')==='true');
      const filename='dongcun-'+name+'.png';
      await page.screenshot({path:path.join(qa,filename),timeout:60000});
      shots.push(filename);
      await page.evaluate(()=>Xishan.setBare(false));
    }
    await chooser.selectOption({label:'栖贤巷门'});
    const night=await page.evaluate(()=>{
      Xishan.setEnvironment({hour:21.5});Xishan.render();
      return {view:Xishan.view,windows:Xishan.getStats().litWindows,lamps:Xishan.getDongcunStats().litLamps};
    });
    check('the gate is a named destination and village lighting follows the clock',night.view==='dongcun:gate'&&desktop.lit===0&&night.windows>25&&night.lamps>0,night);
    await chooser.selectOption({label:'明月湾古村'});
    await page.evaluate(()=>Xishan.render());
    check('the two village menus switch within the same island',await page.locator('#villageViews').isVisible()&&!(await page.locator('#dongcunViews').isVisible())&&await page.locator('[data-mode="island"]').getAttribute('aria-pressed')==='true');

    const mobile=await browser.newPage({...options,viewport:{width:412,height:820},offline:true,isMobile:true,hasTouch:true});
    observe(mobile);
    await mobile.goto(entry+'#dongcun',{waitUntil:'load',timeout:120000});
    await ready(mobile);
    check('the offline mobile link starts in Dongcun with room for five views',await mobile.evaluate(()=>Xishan.view==='dongcun:village'&&document.querySelector('#dongcunViews').getBoundingClientRect().right<=innerWidth&&document.querySelector('#panelBody').hidden));
    await mobile.close();
    check('the browser has no page, WebGL or resource errors',errors.length===0,errors);
  }finally{
    await browser.close();
  }
}

verify().catch(error=>check('browser verification completes',false,error.message)).finally(()=>{
  const passed=checks.every(result=>result.passed);
  fs.writeFileSync(path.join(qa,'dongcun-runtime.json'),JSON.stringify({at:new Date().toISOString(),passed,checks,shots},null,2)+'\n');
  console.log(JSON.stringify({passed,checks:checks.length,failed:checks.filter(result=>!result.passed),shots}));
  if(!passed)process.exitCode=1;
});
