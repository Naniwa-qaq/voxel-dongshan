'use strict';

const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {pathToFileURL}=require('node:url');
const {chromium}=require((require('node:fs').existsSync(require('node:path').join(require('node:os').homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'))?require('node:path').join(require('node:os').homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'):'playwright'));

const root=path.resolve(__dirname,'..');
const app=path.join(root,'西山岛_场景');
const portal=path.join(root,'西山岛_数据','index.html');
const manifest=JSON.parse(fs.readFileSync(path.join(root,'西山岛_数据','derived','major-sites.json'),'utf8'));
const plan=JSON.parse(fs.readFileSync(path.join(root,'西山岛_数据','major-sites.json'),'utf8'));
const address=pathToFileURL(path.join(app,'index.html')).href;
const sha=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const output=process.env.XISHAN_POI_QA_DIR;
const errors=[];

function evaluate(dataCase,source){
  vm.runInNewContext(fs.readFileSync(path.join(app,source),'utf8'),{window:dataCase});
}

function verifyData(){
  assert.equal(manifest.sites.length,11);
  assert.equal(manifest.sites.filter(site=>site.category==='古村').length,5);
  assert.deepEqual(manifest.sites.map(site=>site.id),plan.sites.map(site=>site.id));
  for(const input of manifest.inputs)assert.equal(sha(path.join(root,input.path)),input.sha256,input.path);
  const records=new Map(),window={XSMajorSites:{register:site=>records.set(site.id,site)}};
  evaluate(window,'data/geography.js');
  const sourceRoads=new Map(window.XSGeography.roads.map(road=>[road.id,road]));
  const oldSites=[['mingyuewan','XSMingyuewanData'],['dongcun','XSDongcunData'],['tangli','XSTangliData']];
  for(const [id] of oldSites)evaluate(window,'data/'+id+'.js');
  const footprints=new Set(oldSites.flatMap(([,key])=>window[key].buildings.map(house=>house.id)));
  for(const item of manifest.sites){
    const file=path.join(app,item.file);
    assert.equal(sha(file),item.sha256,item.id);
    evaluate(window,item.file);
    const site=records.get(item.id);
    assert.ok(site.cameras.village&&site.objects.length>0,item.id);
    assert.equal(site.buildings.length,item.stats.sourceFootprints,item.id);
    assert.ok(item.sources.length&&item.pending.length,item.id);
    if(site.category==='古村'){
      assert.ok(site.buildings.length>=100,item.id);
      assert.ok(site.stats.connectedEntrances>=site.buildings.length*.85,item.id+' entry coverage');
    }
    for(const house of site.buildings){
      assert.ok(!footprints.has(house.id),site.id+' duplicate '+house.id);
      footprints.add(house.id);
    }
    for(const lane of site.lanes.filter(lane=>lane.sourceId)){
      assert.equal(JSON.stringify(lane.points),JSON.stringify(sourceRoads.get(lane.sourceId).points),lane.sourceId);
    }
  }
  assert.ok(records.get('luli').stats.designedWaterCells>0);
  assert.ok(records.get('xiaoxia').stats.waterPlants>0);
  return manifest.sites.reduce((sum,site)=>sum+site.stats.sourceFootprints,0);
}

async function verifyBrowser(){
  const browser=await chromium.launch({
    executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
    args:['--no-proxy-server','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu-sandbox'],
  });
  const open=async options=>{
    const page=await browser.newPage({reducedMotion:'reduce',...options});
    page.on('pageerror',error=>errors.push(error.message));
    page.on('console',log=>{if(log.type()==='error')errors.push(log.text());});
    page.on('requestfailed',request=>errors.push(request.url()+' '+request.failure()?.errorText));
    return page;
  };
  const expectReady=async page=>{
    await page.waitForFunction(()=>window.Xishan?.ready||window.Xishan?.errors.length,null,{timeout:120000});
    const failure=await page.evaluate(()=>Xishan.errors);
    assert.deepEqual(failure,[]);
  };
  const shot=async (page,id)=>{
    if(!output)return;
    fs.mkdirSync(output,{recursive:true});
    await page.screenshot({path:path.join(output,id+'.png'),animations:'disabled',timeout:90000});
  };
  const cameraFor={luli:'temple',shigong:'dock',caicun:'east',zhili:'street',linwu:'grove',
    piaomiao:'trail',baoshan:'court','taihu-bridgehead':'span',xiaoxia:'boardwalk',houpu:'well',hancun:'shop'};
  try{
    const page=await open({viewport:{width:1280,height:800},deviceScaleFactor:1});
    await page.goto(address,{timeout:120000});
    await expectReady(page);
    assert.equal(await page.evaluate(()=>Xishan.mode==='lab'&&!window.XSGeography),true);
    await page.getByRole('button',{name:'全岛地形',exact:true}).click();
    const chooser=page.locator('#placeFocus');
    await chooser.locator('optgroup').first().waitFor({state:'attached',timeout:120000});
    const initialWater=await page.evaluate(()=>({
      count:XSHydroData.stats.linearFeatures,design:Xishan.surface.waterAt(-5786,-1395)?.feature,
      legacy:Xishan.getVillageStats().sourceFootprints,
    }));
    assert.equal(initialWater.design,'luli:zhengjing');
    assert.equal(initialWater.legacy,384);

    for(const site of manifest.sites){
      await chooser.selectOption({value:site.anchorId},{timeout:90000});
      const key=cameraFor[site.id];
      await page.locator('#majorViews [data-major-view="'+key+'"]').click({timeout:90000});
      const observed=await page.evaluate(id=>{
        Xishan.render();
        const stats=Xishan.getMajorStats(id);
        return {view:Xishan.view,mode:Xishan.mode,stats,errors:Xishan.errors};
      },site.id);
      assert.equal(observed.mode,'island',site.id);
      assert.equal(observed.view,site.id+':'+key);
      assert.ok(observed.stats.focused&&observed.stats.visibleLandmarks>0,site.id+' close-up geometry');
      if(site.stats.sourceFootprints)assert.ok(observed.stats.sourceVolumes>0,site.id+' active house geometry');
      assert.deepEqual(observed.errors,[]);
      if(site.id==='xiaoxia')assert.ok(observed.stats.plantedWaterClumps>0);
      await shot(page,site.id+'-'+key);
      console.log(site.id,key,observed.stats.sourceVolumes,observed.stats.landmarkFaces);
      if(site.id==='xiaoxia'){
        await page.locator('#majorViews [data-major-view="outlet"]').click();
        assert.deepEqual(await page.evaluate(()=>{
          Xishan.render();
          return {view:Xishan.view,focused:Xishan.getMajorStats('xiaoxia').focused,
            channel:Xishan.surface.waterAt(-831,4620)?.feature,
            bank:!!Xishan.surface.displayAt(-821,4616).land,
            lake:!Xishan.surface.displayAt(-855,4654).land};
        }),{view:'xiaoxia:outlet',focused:true,channel:'way/198769424',bank:true,lake:true});
        await shot(page,'xiaoxia-outlet');
      }
      if(site.id==='houpu'){
        await page.locator('#majorViews [data-major-view="hall"]').click();
        assert.ok(await page.evaluate(()=>{
          Xishan.render();
          return Xishan.view==='houpu:hall'&&Xishan.getMajorStats('houpu').visibleLandmarks>=3;
        }));
        await shot(page,'houpu-hall');
      }
    }
    await page.evaluate(()=>{Xishan.focusMajor('luli','street');Xishan.setEnvironment({hour:21});Xishan.render();});
    assert.ok(await page.evaluate(()=>Xishan.getStats().litWindows>0&&Xishan.getMajorStats('luli').litLamps>0));
    await page.evaluate(()=>{Xishan.focusDongcun('street');Xishan.render();});
    assert.equal(await page.evaluate(()=>Xishan.getDongcunStats().focused&&Xishan.view==='dongcun:street'),true);
    await page.evaluate(()=>{Xishan.focusTangli('court');Xishan.render();});
    assert.equal(await page.evaluate(()=>Xishan.getTangliStats().focused&&Xishan.view==='tangli:court'),true);
    assert.equal(await page.evaluate(()=>XSHydroData.stats.linearFeatures),initialWater.count);
    await page.goto(pathToFileURL(portal).href+'#major-sites');
    assert.equal(await page.locator('#majorSiteList article').count(),11);
    assert.equal(await page.locator('#majorSiteQueue li').count(),3);
    await page.close();

    const phone=await open({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true});
    await phone.goto(address+'#shigong/dock',{timeout:120000});
    await expectReady(phone);
    assert.equal(await phone.evaluate(()=>Xishan.view),'shigong:dock');
    assert.ok(await phone.locator('#majorViews').isVisible());
    assert.ok(await phone.locator('#majorViews button').last().isVisible());
    await phone.getByRole('button',{name:'山脊亭',exact:true}).tap();
    assert.equal(await phone.evaluate(()=>Xishan.view),'shigong:pavilion');
    await shot(phone,'mobile-shigong-pavilion');
    assert.deepEqual(errors,[]);
  }finally{
    await browser.close();
  }
}

try{
  const footprints=verifyData();
  verifyBrowser().then(()=>console.log('Passed: 11 scenes, '+footprints+' source footprints, offline navigation and mobile.'))
    .catch(error=>{console.error(error);process.exitCode=1;});
}catch(error){
  console.error(error);process.exitCode=1;
}
