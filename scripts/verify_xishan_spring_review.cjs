'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.XISHAN_PLAYWRIGHT||(require('node:fs').existsSync(require('node:path').join(require('node:os').homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'))?require('node:path').join(require('node:os').homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'):'playwright'));
const app=path.resolve(__dirname,'../西山岛_场景'),dir=path.join(app,'qa/nearview/spring');
const file=(...p)=>pathToFileURL(path.join(...p)).href;
const review=file(dir,'index.html'),compare=file(dir,'..','体素对照.html');
async function run(){
  const browser=await chromium.launch({headless:true,executablePath:process.env.XISHAN_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',
    args:['--ignore-gpu-blocklist','--no-proxy-server']});
  const errors=[],result={};
  try{
    const p=await browser.newPage({viewport:{width:1440,height:1000},offline:true});
    p.on('pageerror',e=>errors.push(e.message));
    p.on('requestfailed',r=>{if(!r.failure().errorText.includes('ABORTED'))errors.push(r.url())});
    p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
    await p.goto(review);
    const pictures=async()=>p.evaluate(()=>Promise.all([...document.images].map(i=>i.decode())));
    const data=result.gallery=await p.evaluate(async()=>{
      let routes=0,tiles=0;
      const one=id=>document.getElementById(id);
      const inspect=async()=>{
        const a=one('old'),b=one('now');
        await Promise.all([a.decode(),b.decode()]);
        if(a.naturalWidth!==b.naturalWidth||a.naturalHeight!==b.naturalHeight||!one('match').href.includes('camera='))
          throw Error('Picture mismatch at '+location.hash);
      };
      const links=[];
      for(const s of one('samples').children){
        s.click();
        for(const r of one('paths').children){
          r.click();
          for(const b of one('frames').children){
            b.click();await inspect();routes++;
          }
        }
        links.push(one('match').href);
        one('grid').click();
        for(const b of one('map').children){b.click();await inspect();tiles++}
        one('walk').click();
      }
      return {routes,tiles,links};
    });
    assert.equal(data.routes,72);assert.equal(data.tiles,68);
    console.log('Gallery',data.routes,data.tiles);
    await p.goto(review+'#jiangdong/0/0');await pictures();
    await p.screenshot({path:path.join(dir,'review.jpg'),quality:93});
    await p.click('#grid');await pictures();
    await p.screenshot({path:path.join(dir,'grid.jpg'),quality:90});
    await p.setViewportSize({width:390,height:844});await p.click('summary');
    for(const mode of ['walk','grid']){
      await p.click('#'+mode);await pictures();
      assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'mobile '+mode);
    }
    await p.goto(compare);
    result.comparisons=await p.evaluate(async()=>{
      const select=document.getElementById('versions'),buttons=document.querySelector('nav'),stats={};
      for(const opt of select.options){
        select.value=opt.value;select.onchange();
        for(const b of buttons.children){
          b.click();
          try{await Promise.all([...document.images].map(i=>i.decode()))}
          catch(e){throw Error(opt.value+'/'+b.dataset.scene+' '+[...document.images].map(i=>i.getAttribute('src')).join(' '))}
          const [a,c]=document.images;
          if(a.naturalWidth!==c.naturalWidth||a.naturalHeight!==c.naturalHeight)throw Error('Size mismatch '+opt.value+'/'+b.dataset.scene);
          if(!document.getElementById('open').href.includes('nearview.html'))throw Error('Link');
          stats[opt.value]=(stats[opt.value]||0)+1;
        }
      }
      return stats;
    });
    console.log('Fixed',result.comparisons);
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const ready=async(url)=>{
      await p.goto(url);
      await p.waitForFunction(()=>window.XSNearview?.ready,null,{timeout:60000});
      return p.evaluate(()=>XSNearview.snapshot());
    };
    await p.setViewportSize({width:1440,height:1000});
    result.offline=[];
    for(const [i,name] of ['明月湾','蒋东村','西南岸'].entries()){
      const entry=await ready(file(app,'lab',name+'.html'));
      const id=data.links[i].split('#')[1];
      assert.equal(entry.sample,id);
      const route=await ready(data.links[i]);
      const cam=route.camera;
      assert.equal(route.sample,id);
      assert.equal([ ...cam.target,cam.distance,cam.bearing,cam.pitch ].join(','),new URL(data.links[i]).searchParams.get('camera'));
      const still=await ready(file(app,'lab','nearview.html')+'?view=stillView#'+id);
      assert.equal(await p.getAttribute('#stillView','aria-pressed'),'true');
      assert.equal(still.sample,id);
      assert((await p.getAttribute('#compare','href')).endsWith('#'+id+'-stillView'));
      await p.evaluate(()=>{const [x,,z]=XSNearview.snapshot().camera.target;
        for(let j=1;j<=10;j++)XSNearview.move(x+j*4,z-j*2,39)});
      await p.waitForFunction(()=>XSNearview.snapshot().waiting===0,null,{timeout:4000});
      result.offline.push(id);
      console.log('Back to scene',id);
    }
    await ready(file(app,'lab','nearview.html')+'?view=lifeView#mingyuewan');
    assert.equal(await p.textContent('#lifeView'),'巷口凉棚');
    assert.equal(await p.getAttribute('#lifeView','aria-pressed'),'true');
    await ready(file(app,'lab','nearview.html')+'?view=orchard#jiangdong');
    assert.equal(await p.getAttribute('#orchard','aria-pressed'),'true');
    assert.deepEqual(errors,[]);
    data.links=data.links.map(link=>'../../../lab/nearview.html?'+link.split('?')[1]);
    result.errors=errors;
    fs.writeFileSync(path.join(dir,'links.json'),JSON.stringify(result,null,2));
    console.log('Offline gallery OK');
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
