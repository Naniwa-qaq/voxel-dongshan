'use strict';
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('C:/Users/YHJ/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const out=path.resolve(__dirname,'../西山岛_场景/qa');
(async()=>{const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--no-proxy-server','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu-sandbox']});try{
 const page=await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:1});page.on('pageerror',e=>console.error(e.message));await page.goto('http://127.0.0.1:8877/',{waitUntil:'load'});await page.waitForFunction(()=>window.Xishan?.ready,null,{timeout:120000});
 await page.evaluate(async()=>{Xishan.setEnvironment({animationPaused:true,timeRunning:false});await Xishan.setMode('island');Xishan.setBare(true);Xishan.render()});
 const info=await page.evaluate(()=>Xishan.inspectRendering([[600,610],[865,345],[480,430],[1060,600]]));console.log(JSON.stringify(info,null,2));
 const shots={normal:{},'no-water':{water:false},'no-fog-shadow':{fog:false,shadows:false},'double-sided':{water:false,fog:false,shadows:false,doubleSide:true}};
 for(const [name,options] of Object.entries(shots)){const png=await page.evaluate(options=>Xishan.captureLayers(options),options);fs.writeFileSync(path.join(out,'diagnostic-'+name+'.png'),Buffer.from(png.split(',')[1],'base64'));}
 fs.writeFileSync(path.join(out,'render-diagnostics.json'),JSON.stringify(info,null,2)+'\n');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
