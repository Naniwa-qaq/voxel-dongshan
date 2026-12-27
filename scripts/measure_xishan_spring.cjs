'use strict';
// Alternate otherwise identical offline visits to the preserved and spring labs.
const fs=require('node:fs'), path=require('node:path'), {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.XISHAN_PLAYWRIGHT||(require('node:fs').existsSync(require('node:path').join(require('node:os').homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'))?require('node:path').join(require('node:os').homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'):'playwright'));
const {sampleTrail,view}=require('./verify_xishan_nearview.cjs');
const app=path.resolve(__dirname,'../西山岛_场景');
const sources={before:path.resolve(app,'../_回滚归档/西山岛_暮春调整前'),after:app};
const out=path.join(app,'qa/nearview/spring/benchmark.json');
const samples=JSON.parse(fs.readFileSync(path.join(app,'lab/data/manifest.json'))).samples;
const round=x=>Math.round(x*100)/100;
async function run(){
  const b=await chromium.launch({executablePath:process.env.XISHAN_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless:true,args:['--no-proxy-server','--ignore-gpu-blocklist']});
  const runs=[],summary={},errors=[];
  try{
    for(let i=0;i<3;i++)for(const sample of samples){
      const id=sample.id;
      for(const version of i%2?['after','before']:['before','after']){
        const p=await b.newPage({offline:true,viewport:view,deviceScaleFactor:1});
        p.on('pageerror',e=>errors.push(String(e)));
        const url=pathToFileURL(path.join(sources[version],'lab','nearview.html')).href;
        const start=performance.now();
        await p.goto(url+'#'+id);
        await p.waitForFunction(()=>window.XSNearview?.ready||window.XSNearview?.error,null,{timeout:60000});
        const ready=performance.now()-start;
        const shot=await p.evaluate(()=>XSNearview.error||XSNearview.snapshot());
        if(shot.sample!==id||shot.options.light!=='sun'||shot.options.mesh!=='merged')throw Error(JSON.stringify(shot.options||shot));
        const comparison=runs.find(r=>r.id===id);
        if(comparison && (comparison.renderer!==shot.renderer||JSON.stringify(comparison.camera)!==JSON.stringify(shot.camera)))
          throw Error('Renderer or starting camera changed in '+id);
        const trail=await sampleTrail(p,sample);
        runs.push({id,version,run:i+1,renderer:shot.renderer,camera:shot.camera,trail,
          readyMs:round(ready),buildMs:round(shot.sampleMs),calls:shot.calls,triangles:shot.triangles,
          median:trail.frameMs.median,p95:trail.frameMs.p95,max:trail.frameMs.max,peakMiB:round(trail.peakMeshBytes/1048576)});
        await p.close();
        console.log(i+1,id,version,Math.round(ready),trail.frameMs.median,trail.frameMs.p95);
      }
    }
    for(const {id} of samples){
      summary[id]={};
      for(const v of ['before','after']){
        const group=runs.filter(r=>r.id===id&&r.version===v);
        const stats=summary[id][v]={};
        for(const k of ['readyMs','buildMs','median','p95','max','calls','triangles','peakMiB'])
          stats[k]=group.map(r=>r[k]).sort((a,b)=>a-b)[1];
      }
    }
    if(errors.length)throw Error(errors.join('\n'));
    fs.writeFileSync(out,JSON.stringify({chrome:b.version(),view,runs,summary},null,2));
  }finally{await b.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
