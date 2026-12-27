/* Reproducible, offline review of spring scenes. Capture the old data first.
   No route is an input to the renderer. The last route of each sample is held out. */
'use strict';
const fs=require('node:fs'), path=require('node:path'), {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.XISHAN_PLAYWRIGHT||(require('node:fs').existsSync(require('node:path').join(require('node:os').homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'))?require('node:path').join(require('node:os').homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'):'playwright'));
const app=path.resolve(__dirname,'../西山岛_场景'), lab=path.join(app,'lab');
const out=path.join(app,'qa/nearview/spring');
const repair=process.argv.includes('--repair');
const archive=path.resolve(app,'../_回滚归档/西山岛_暮春调整前/lab');
const old=process.argv.includes('--before'), stage=old?'before':'after', trial=process.argv.includes('--trial');
const dir=path.join(out,repair?'replay':trial?'trial':stage), data=path.join(out,stage+'.json');
const tracks={
  mingyuewan:[['背街石板路',-187,4717.6,-225,4718.4],['巷口到河埠',-277.3,4751,-275,4784],['村东支巷',-163.8,4764,-168,4730]],
  jiangdong:[['瓜棚外的田埂',6210,-2292,6208,-2255],['屋后到林边',6198,-2436,6165,-2432],['宅间空地',6245,-2318,6252,-2350]],
  'southwest-shore':[['缓坡与湾口',-3002,4205,-3029,4223],['林间望湖',-3084,4157,-3118,4151],['北侧林地',-2992,4168,-3019,4138]]
};
function itinerary(g,trees) {
  const {id,bounds:[x0,z0,x1,z1]}=g.pack, result=[], ranges=[], land=(x,z)=>g.landAt(g.at(x,z));
  const dist=(x,z,a,b)=>Math.hypot(x-a,z-b);
  function frame(name,x,z,y,distance,bearing,pitch,width=864){
    result.push({name,cam:{target:[x,y,z],distance,bearing,pitch},width});
  }
  for(const [j,[title,x,z,tx,tz]] of tracks[id].entries()){
    const name=id+'-'+j, dx=tx-x,dz=tz-z,angle=Math.atan2(-dx,-dz);
    const midX=x+dx/2,midZ=z+dz/2,my=g.ground(midX,midZ,true)+1;
    frame(name+'-0',midX,midZ,my,33,angle+.82,.52);
    frame(name+'-1',midX,midZ,my,38,angle-1.92,.56);
    const stops=[];
    for(let i=0;i<6;i++) {
      const t=Math.min(1,i/4), ax=x+dx*t,az=z+dz*t;
      let best=-Infinity,ex,ez;
      for(let a=-12;a<=12;a++) for(let b=-12;b<=12;b++){
        const px=ax+a*.5,pz=az+b*.5,r=Math.hypot(a,b)/2,k=g.at(px,pz);
        if(!land(px,pz)||g.occupied[k]||-r<best)continue;
        let score=-r;
        for(const [u,v] of [[1,0],[0,1],[-1,0],[0,-1]])if(g.occupied[g.at(px+u,pz+v)]) score-=4;
        if(trees.some(q=>dist(px,pz,q.x,q.z)<1.55*q.width))score-=8;
        if(score>best){ex=px;ez=pz;best=score}
      }
      if(!Number.isFinite(ex))throw Error('Land observation unavailable: '+title+i);
      // In the old camera series the starting ray hit the side of a utility building.
      if(id==='jiangdong'&&j===1&&i<2){ex=i?6188.75:6198;ez=i?-2435:-2438;}
      stops.push([ex,ez]);
    }
    for(let i=0;i<6;i++){
      const [ex,ez]=stops[i], [nx,nz]=stops[i===5?3:Math.min(i+1,4)];
      const a=id==='jiangdong'&&j===1&&i===0?Math.PI/2:i===4?angle:Math.atan2(ex-nx,ez-nz), eye=g.ground(ex,ez,true)+1.85;
      const bx=ex-10*Math.sin(a),bz=ez-10*Math.cos(a);
      const h=Math.min(.57,Math.max(-2,g.ground(bx,bz,true)+.95-eye));
      frame(name+'-'+(i+2),bx,bz,eye+h,Math.hypot(10,h),a,Math.atan2(-h,10));
    }
    ranges.push({name,title,stops,held:j===2});
  }
  const tiles=[];
  for(let z=z0;z<z1;z+=64)for(let x=x0;x<x1;x+=64){
    const within=q=>q.x>=x&&q.x<x+64&&q.z>=z&&q.z<z+64;
    let landArea=0,wet=0,roof=0,road=0;
    for(let v=z+1;v<z+64;v+=2)for(let u=x+1;u<x+64;u+=2){
      const k=g.at(u,v);landArea+=+land(u,v);wet+=+(g.wetDistance[k]<6&&land(u,v));roof+=+!!g.occupied[k];road+=+!!g.paved[k];
    }
    const name=id+'-g'+tiles.length, plants=trees.filter(within);
    tiles.push({name,x,z,land:Math.round(100*landArea/1024),roof,road,wet,trees:plants.length,
      orchard:plants.filter(q=>['fruit','loquat','loquatB'].includes(q.kind)).length});
    frame(name,x+32,z+32,g.ground(x+32,z+32,true),96,0,1.43,480);
  }
  return {id,result,ranges,tiles,cols:(x1-x0)/64};
}
async function run(){
  if(old&&fs.existsSync(data))throw Error('Archived cameras and baseline exist. Keep them intact.');
  if(trial&&old)throw Error('Trial captures use baseline cameras.');
  fs.mkdirSync(dir,{recursive:true});
  const browser=await chromium.launch({headless:true,args:['--no-proxy-server','--ignore-gpu-blocklist'],executablePath:process.env.XISHAN_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  const report={},errors=[],reference=old?null:JSON.parse(fs.readFileSync(path.join(out,'before.json'),'utf8'));
  try{
    for(const id of Object.keys(tracks)){
      if((trial||repair)&&id!=='jiangdong')continue;
      const page=await browser.newPage({offline:true,viewport:{width:1440,height:1000},deviceScaleFactor:1});
      page.on('pageerror',e=>errors.push(String(e)));
      await page.goto(pathToFileURL(path.join(repair?archive:lab,'nearview.html')).href+'#'+id);
      await page.waitForFunction(()=>window.XSNearview?.ready||window.XSNearview?.error,null,{timeout:60000});
      const pack=await page.evaluate(()=>({id:XSNearview.snapshot().sample}));
      const {loadSample}=require('./xishan_spring_audit.cjs'), {grid,trees,log,stats,sites}=loadSample(id);
      const route=itinerary(grid,trees);
      if(reference){
        const revised=route.result.filter(f=>/^jiangdong-1-[23]$/.test(f.name));
        const stops=route.ranges[1].stops;
        route.result=reference[id].result;
        route.ranges=reference[id].ranges;
        for(const f of revised){
          const corrected=route.result.find(t=>t.name===f.name);
          Object.assign(corrected,f,{baseline:'replay'});
          route.ranges[1].stops[Number(f.name.at(-1))-2]=stops[Number(f.name.at(-1))-2];
        }
        if(id==='southwest-shore')route.ranges[2].title='北侧林地';
        if(id==='mingyuewan')route.ranges[1].title='巷口到林荫路';
      }
      if(pack.id!==id)throw Error('sample changed');
      for(const tile of route.tiles)tile.props=log.filter(q=>q.x>=tile.x&&q.x<tile.x+64&&q.z>=tile.z&&q.z<tile.z+64).length;
      const record=report[id]={...route,log,stats,sites,perf:[]};
      for(const {name,cam,width} of route.result){
        if(trial&&!name.startsWith(id+'-0-')||repair&&!/^jiangdong-1-[23]$/.test(name))continue;
        const shot=await page.evaluate(({cam,width})=>{
          XSNearview.setCamera(cam);XSNearview.draw();
          const c=document.createElement('canvas'),v=document.getElementById('view');
          c.width=width;c.height=width===480?480:Math.round(v.height*width/v.width);
          const ctx=c.getContext('2d'),src=width===480?v.height:v.width;
          ctx.drawImage(v,(v.width-src)/2,0,src,v.height,0,0,c.width,c.height);
          const state=XSNearview.snapshot();
          return {url:c.toDataURL('image/jpeg',.91).split(',')[1],triangles:state.triangles,ms:state.sampleMs};
        },{cam,width});
        fs.writeFileSync(path.join(dir,name+'.jpg'),Buffer.from(shot.url,'base64'));
        record.perf.push([name,shot.triangles]);
      }
      console.log(id,route.ranges.map(r=>r.stops[0]),record.perf.length);
      await page.close();
    }
  }finally{await browser.close()}
  if(errors.length)throw Error(errors.join('\n'));
  if(repair)fs.writeFileSync(path.join(dir,'cameras.json'),JSON.stringify(report.jiangdong.result.filter(f=>f.baseline)));
  else if(!trial)fs.writeFileSync(data,JSON.stringify(report));
}
run().catch(e=>{console.error(e);process.exitCode=1});
