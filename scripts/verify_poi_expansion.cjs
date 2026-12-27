/* Exercise the delivered offline map, including all eight added places. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),vm=require('node:vm'),{pathToFileURL}=require('node:url');
const {chromium}=require((require('node:fs').existsSync(require('node:path').join(require('node:os').homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'))?require('node:path').join(require('node:os').homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'):'playwright'));
const root=path.resolve(__dirname,'..'),app=path.join(root,'东山镇_重制版'),out=path.join(app,'qa');
// Keep the disposable browser profile on the workspace drive.
const browserTemp=path.join(root,'东山镇_数据/_runtime/poi-qa-temp');fs.mkdirSync(browserTemp,{recursive:true});process.env.TEMP=browserTemp;process.env.TMP=browserTemp;
const read=f=>JSON.parse(fs.readFileSync(path.join(app,f),'utf8').replace(/^\uFEFF/,''));
const expansion=read('data/poi-expansion.json'),layout=read('data/poi-expansion-qa.json');
const old=read('qa/unified-integrity.json');
const sourceFiles=old.sourceFiles.map(s=>({file:s.file,unchanged:crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'东山镇_数据',s.file))).digest('hex')===s.expectedSha256}));
const errors=[],failed=[],requests=[],navigation=[],screenshots=[];
const checks=[];function check(name,passed,detail){checks.push({name,passed:!!passed,...(detail?{detail}:{})})}
const jsFiles=fs.readdirSync(path.join(app,'js')).filter(f=>f.endsWith('.js'));
for(const f of jsFiles)new vm.Script(fs.readFileSync(path.join(app,'js',f),'utf8'),{filename:f});
const localReferences=[];
for(const file of ['index.html','README.html'])for(const m of fs.readFileSync(path.join(app,file),'utf8').matchAll(/(?:src|href)="([^"]+)"/g)){const url=m[1].split('#')[0].split('?')[0];if(!url||/^(?:https?:|data:|mailto:)/.test(url))continue;localReferences.push({file,url,exists:fs.existsSync(path.resolve(app,decodeURI(url)))})}
check('all scene JavaScript parses',jsFiles.length>=18,{files:jsFiles.length});check('all local HTML resources exist',localReferences.every(r=>r.exists),{references:localReferences.length,missing:localReferences.filter(r=>!r.exists)});
(async()=>{
 const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu-sandbox','--allow-file-access-from-files']});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:1});
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/\bNaN\b/.test(m.text()))errors.push(m.text())});page.on('request',r=>requests.push(r.url()));page.on('requestfailed',r=>failed.push({url:r.url(),error:r.failure()}));
  await page.goto(pathToFileURL(path.join(app,'index.html')).href,{waitUntil:'load',timeout:60000});
  await page.waitForFunction(()=>window.DSRemake&&(DSRemake.ready||DSRemake.errors.length),null,{timeout:600000});
  const ready=await page.evaluate(()=>({ready:DSRemake.ready,errors:DSRemake.errors}));if(!ready.ready)throw new Error(JSON.stringify(ready));
  await page.waitForFunction(()=>document.getElementById('loading').style.display==='none',null,{timeout:20000});
  const snapshot=await page.evaluate(()=>({world:DSRemake.worldIdentity,ids:DSRemake.residentIds.join('|'),count:DSRemake.houseCount,generatedMs:DSRemake.generatedMs}));
  const requestCount=requests.length;
  console.log('Map ready: '+snapshot.count+' objects, '+snapshot.generatedMs+' ms');
  const geometry=await page.evaluate(()=>{
   const R=DSRemake,D=DSUnifiedMap,P=DSPOIExpansion;
   function contains(x,z,p){if(!p)return false;let w=0;for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length],v=(b[0]-a[0])*(z-a[1])-(x-a[0])*(b[1]-a[1]);if(a[1]<=z&&b[1]>z&&v>0)w++;else if(a[1]>z&&b[1]<=z&&v<0)w--}return w!==0}
   const hard=P.grounds.filter(g=>g.kind!=='garden'),poiAssets=R.assets.filter(a=>a.poiId),poiHouses=R.houses.filter(a=>a.poiId);
   const groundViolations=R.groundCoverSamples.filter(s=>hard.some(g=>contains(s.x,s.z,g.polygon)));
   const treeViolations=R.trees.filter(s=>hard.some(g=>contains(s.x,s.z,g.polygon)));
   const unsupported=P.houses.filter(h=>!DSPOIArchitecture.types.includes(h.type));
   const heights=poiHouses.map(h=>({id:h.id,baseY:h.baseY,groundAt:R.groundAt(h.x,h.z),skipTerrainPad:h.skipTerrainPad}));
   const finite=poiAssets.every(a=>Number.isFinite(a.height)&&a.height>0&&a.boxes>0&&Object.values(a.bounds||{}).every(Number.isFinite));
   const counts=P.pois.map(p=>({id:p.id,assets:poiAssets.filter(a=>a.poiId===p.id).length,objects:D.houses.filter(h=>h.poiId===p.id).length,sourceWgs84:p.sourceWgs84,placementStatus:p.placementStatus}));
   const retained=P.removeHouseIds||[],baselineIds=R.residentIds.filter(id=>!id.startsWith('POI-'));
   return {groundViolations:groundViolations.slice(0,10),treeViolations:treeViolations.slice(0,10),unsupported,finite,heights,counts,poiAssets,allPatchObjectsResident:P.houses.every(h=>R.residentIds.includes(h.id)),removedGenericIdsAbsent:retained.every(id=>!R.residentIds.includes(id)),existingZones:D.zones.map(z=>z.id),baselineCount:baselineIds.length,trees:R.treeCount,groundCover:R.groundCover.count,version:R.version};
  });
  check('eight places and all new constructed assets are resident',geometry.counts.length===8&&geometry.counts.every(p=>p.assets>0)&&geometry.allPatchObjectsResident);
  check('all new types use dedicated architecture',geometry.unsupported.length===0,geometry.unsupported);
  check('all new geometry bounds and heights are finite',geometry.finite);
  check('new hardscape excludes grass and trees',geometry.groundViolations.length===0&&geometry.treeViolations.length===0,{grass:geometry.groundViolations,trees:geometry.treeViolations});
  check('replaced generic houses removed',geometry.removedGenericIdsAbsent);
  check('three original content areas retained',geometry.existingZones.join('|')==='luxiang|dongshan-school|chunzailou-garden');
  check('layout collision audit',layout.passed&&layout.conflictCount===0,{conflictCount:layout.conflictCount});
  check('106 original source files unchanged',sourceFiles.length>=106&&sourceFiles.every(s=>s.unchanged));
  check('three unlocated places retain null geographic coordinates',geometry.counts.filter(p=>p.placementStatus==='literature-relative-schematic').length===3&&geometry.counts.filter(p=>p.placementStatus==='literature-relative-schematic').every(p=>p.sourceWgs84===null));
  const enabled=await page.locator('[data-poi-id]:enabled').count();check('all sixteen POI navigation controls enabled',enabled===16,{enabled});
  async function shot(name,bare=true){await page.evaluate(b=>{DSRemake.setBare(b);DSRemake.render()},bare);if(bare){const data=await page.evaluate(()=>DSRemake.capture());fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(data.split(',')[1],'base64'))}else await page.screenshot({path:path.join(out,name+'.png')});screenshots.push(name+'.png');console.log('Captured '+name)}
  await shot('poi-overview',false);
  for(const p of expansion.pois){
   await page.locator('#poiMenu > summary').click();
   await page.locator('#poiMenuPlaces [data-poi-id="'+p.id+'"]').click();
   // Resolve the requested camera immediately for reproducible image checks.
   await page.evaluate(id=>{DSRemake.goToPlace(id,true);DSRemake.render()},p.id);
   const s=await page.evaluate(()=>({place:DSRemake.currentPlace,view:DSRemake.view,world:DSRemake.worldIdentity,ids:DSRemake.residentIds.join('|'),camera:DSRemake.getCamera(),active:document.querySelector('#poiMenuPlaces [aria-current="location"]')?.dataset.poiId}));
   navigation.push({id:p.id,...s});check('navigate '+p.id,s.place===p.id&&s.view===p.id&&s.active===p.id&&s.world===snapshot.world&&s.ids===snapshot.ids);
   delete navigation[navigation.length-1].ids;
   await shot('poi-'+p.id);await page.evaluate(()=>DSRemake.setBare(false));
  }
  await page.locator('#poiMenu > summary').click();await page.locator('#poiEvidenceToggle').click();
  const evidence=await page.evaluate(()=>({open:document.getElementById('poiEvidence').open,items:document.querySelectorAll('.poi-evidence-place').length,text:document.getElementById('poiEvidencePlaces').textContent}));
  check('evidence dialog includes eight places and position cautions',evidence.open&&evidence.items===8&&/示意/.test(evidence.text)&&/待核/.test(evidence.text));await shot('poi-evidence-dialog',false);
  await page.locator('#closePoiEvidence').click();await page.locator('#geographicToggle').click();
  const audit=await page.evaluate(()=>({open:document.getElementById('geographicAudit').open,rows:document.getElementById('auditOmissions').children.length,summary:document.getElementById('auditSummary').textContent,text:document.getElementById('auditOmissions').textContent}));
  check('geographic audit reflects all eight added places',audit.open&&audit.rows===8&&!/尚未具名复原/.test(audit.text));await page.locator('#closeGeographicAudit').click();
  await page.setViewportSize({width:390,height:844});await page.locator('#poiMenu > summary').click();await shot('poi-mobile-menu',false);
  const mobile=await page.evaluate(()=>{const r=document.getElementById('poiMenuPlaces').getBoundingClientRect();return {left:r.left,right:r.right,width:innerWidth,bodyOverflow:document.documentElement.scrollWidth>innerWidth,items:document.querySelectorAll('#poiMenuPlaces button').length}});
  check('mobile menu stays within viewport',mobile.left>=0&&mobile.right<=mobile.width+1&&!mobile.bodyOverflow&&mobile.items===8,mobile);
  check('navigation creates no additional network requests',requests.length===requestCount,{initial:requestCount,final:requests.length});
  check('offline local resources only',requests.every(r=>r.startsWith('file:')||r.startsWith('data:')));
  const runtimeErrors=await page.evaluate(()=>DSRemake.errors);check('no runtime or resource errors',errors.length===0&&failed.length===0&&runtimeErrors.length===0,{errors,failed,runtimeErrors});
  const result={date:'2026-10-24',passed:checks.every(c=>c.passed),checks,snapshot,geometry,navigation,evidence:{open:evidence.open,items:evidence.items},audit,mobile,screenshots,sourceFiles};
  fs.writeFileSync(path.join(out,'poi-expansion-runtime.json'),JSON.stringify(result,null,2));
  console.log(JSON.stringify({passed:result.passed,checks:checks.length,failed:checks.filter(c=>!c.passed),newAssets:geometry.poiAssets.length,sourceFiles:sourceFiles.length},null,2));if(!result.passed)process.exitCode=1;
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
