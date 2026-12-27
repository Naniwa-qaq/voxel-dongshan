(() => {
'use strict';
const $=id=>document.getElementById(id), report=window.XSSpringReview;
const labels=['中景一','中景二','平视一','平视二','平视三','平视四','平视五','回望'];
const notes={
  mingyuewan:[
    ['瓦脊之间有大小不同的树冠。低矮的篱墙在巷口让开，保留沿街看过去的长线。','看两侧窗扇、白墙根的深浅和石板外缝。巷中间仍留净空，避免每户门前各放一组器具。','长直段的石板相对规整，靠近墙根后变化更明显。'],
    ['林冠遮住一部分院落，树与树之间留出通道。凉棚的蓝布顶依旧能帮助辨认巷口。','架下只留座位，走过凉棚，视线转到草地、疏篱和零星花枝。保留日照落在石板上的几段亮面。','旧摊位的价签、悬秤和成筐果实已撤去。'],
    ['转角的灰瓦和树隙交替出现。屋面接近的几户仍然保持相近的明度。','沿低墙观察石缝草、窗下绿叶与深浅不同的墙脚。回望时让巷中空处连续。','高树下有一段视野偏低，走到墙角才重新打开。']
  ],
  jiangdong:[
    ['低茶行在果树之间断续延伸，行尾留出缺口。远处也能分清竹架、深绿树冠与浅色茶梢。','沿田边靠近，竹架上只有短藤，能透过架子看到后面的树。回望保留大块空地。','已经打断部分较齐的行尾，大片茶行仍有规则的种植方向。'],
    ['瓦面、浅绿新梢和深色树丛相接，疏林里穿插短茶行。','从两屋之间看向草地，经过树干、低茶丛和林缘。草地保留原状，未推测新的入户道路。','原来起步正对近墙，两版都从墙外同一点重拍了前两张平视图。'],
    ['单幢宅屋之间仍有大片开敞地，屋前与林边的绿量不同。','经过低墙和树荫，留意窗扇、墙根、门侧的雨靴与零散草丛。经过门口后回望空地。','这一带已绘道路不完整。开敞地只表现局部使用痕迹。']
  ],
  'southwest-shore':[
    ['树梢外保留连片湖面。从反方向看，坡脚与岸边的绿带连在一起。','从浓荫走向水边，晒网架逐渐露出，系缆和篓子留在落脚处。回望以林下高差为主。','泊船附近仍是活动最集中的一处，沿岸其余空隙留给水面。'],
    ['林冠层次延伸到水面，临湖一侧露出一段天际线。','草地由阴处的深绿过渡到岸边疏草。小片蕨叶、浅色花与树影穿插，不沿途增设渔具。','中景下方有树冠遮挡，平视更容易找到望向湖面的空隙。'],
    ['转身后仍以树冠为主，间杂浅色幼树。没有沿林间空地补造道路。','靠近可见草高、林下零星蕨丛和树根处的色差。保留连续的树影。','这一段最安静。深林中相邻树形仍有重复，近看比中景容易辨认变化。']
  ]
};
const extras={
  mingyuewan:[['巷口凉棚','lifeView'],['庭院','yard'],['茶桌','stillView']],
  jiangdong:[['青枇杷','orchard'],['春日菜畦','lifeView'],['棋桌','stillView']],
  'southwest-shore':[['水岸','walk'],['晒网','stillView'],['泊船','lifeView']]
};
const colors={'常规':'#4a8053','查重复':'#bf602d','查遮挡':'#b49b37','看地表':'#885d8a','留白':'#427caf'};
const inspect={'常规':'比较两侧的植被和地表，也看房屋与院落的边缘。','查重复':'旧版补充静物相对集中，重点检查成套器具和同类物件的重复。','查遮挡':'树冠较密，鸟瞰有遮挡。可进入三维，降低视角看林下。','看地表':'这里没有这轮记录的院边或林下点位，重点看茶行、草丛与土色的过渡。','留白':'这一格以水面为主，保留视野和倒影。'};
const all=Object.values(report.samples),lab='../../../lab/nearview.html';
let sample,route=0,index=0,mapMode=false;
function button(name,fn,down){
  const b=document.createElement('button');
  b.type='button';b.textContent=name;b.onclick=fn;b.setAttribute('aria-pressed',String(down));return b;
}
function link(name,href){
  const a=document.createElement('a');a.textContent=name+' ↗';a.href=href;return a;
}
function info(label,detail){
  const p=document.createElement('p'),strong=document.createElement('strong');
  strong.textContent=label;p.append(strong,detail);return p;
}
function press(id,chosen){
  Array.from($(id).children).forEach((el,i)=>el.setAttribute('aria-pressed',String(i===chosen)));
}
function current(){
  const tile=sample.tiles[index],range=sample.ranges[route];
  const name=mapMode?tile.name:range.name+'-'+index;
  const [cam,folder]=sample.frames[name];
  $('old').src=folder+'/'+name+'.jpg';$('now').src='after/'+name+'.jpg';
  $('match').href=lab+'?camera='+cam+'#'+sample.id;
  $('stage').classList.toggle('square',mapMode);
  $('frames').hidden=mapMode;$('paths').hidden=mapMode;$('atlas').hidden=!mapMode;
  $('grid').setAttribute('aria-pressed',String(mapMode));$('walk').setAttribute('aria-pressed',String(!mapMode));
  const total=mapMode?sample.tiles.length:8;
  $('pos').textContent=(index+1)+' / '+total;
  if(mapMode){
    press('map',index);
    $('caption').textContent=sample.title+' · '+tile.key+' / '+tile.flag;
    $('title').textContent=tile.type+' · 陆地 '+tile.land+'%';
    const text=Object.entries(tile.counts).map(([k,v])=>k+' '+v).join('、');
    $('explain').replaceChildren(info('观察',inspect[tile.flag]),
      info('分布',text||'未登记门前、院边或林下新增点位。'),
      info('补充静物',tile.oldN+' → '+tile.now+' 组，仅含两档之间增减的物件组。'));
  }else{
    press('paths',route);press('frames',index);
    $('caption').textContent=sample.title+' · '+labels[index]+(range.held?' / 独立复查':'');
    $('title').textContent=range.title;
    const notesHere=notes[sample.id][route];
    $('explain').replaceChildren(...notesHere.map((t,i)=>info(['中景','平视','复看'][i],t)));
  }
  const alt=sample.title+' '+(mapMode?tile.key+' '+tile.type:range.title+' '+labels[index]);
  $('old').alt=alt+' 调整前';$('now').alt=alt+' 谷雨后';
  const hash=sample.id+'/'+(mapMode?'g':route)+'/'+index;
  if(location.hash!=='#'+hash)history.replaceState(null,'','#'+hash);
}
function choose(i){index=i;current()}
function path(j,i=0){
  route=j;mapMode=false;
  $('frames').replaceChildren(...labels.map((text,k)=>{
    const b=button('',()=>choose(k),i===k);
    const img=new Image(),s=document.createElement('span');
    img.src='after/'+sample.ranges[j].name+'-'+k+'.jpg';
    img.alt='';s.textContent=text;b.append(img,s);return b;
  }));
  choose(i);
}
function atlas(i=0){
  mapMode=true;
  $('atlasTitle').textContent='每格 64 米 · 上北下南';
  $('map').style.gridTemplateColumns='repeat('+sample.cols+',1fr)';
  $('map').replaceChildren(...sample.tiles.map((t,k)=>{
    const b=button('',()=>choose(k),i===k),img=new Image(),key=document.createElement('strong'),dot=document.createElement('span');
    key.textContent=t.key;img.src='after/'+t.name+'.jpg';img.alt='';
    b.style.setProperty('--color',colors[t.flag]);
    b.title=t.key+' '+t.type+' · '+t.flag;
    b.setAttribute('aria-label',b.title);b.append(img,key,dot);return b;
  }));
  choose(i);
}
function visit(s,j=0,i=0){
  sample=s;press('samples',all.indexOf(s));
  $('go').textContent='走进'+s.title+' ↗';$('go').href=lab+'#'+s.id;
  $('extra').replaceChildren(...extras[s.id].map(([name,v])=>link(name,lab+'?view='+v+'#'+s.id)));
  $('paths').replaceChildren(...s.ranges.map((r,k)=>{
    const b=button('',()=>path(k),j===k),num=document.createElement('i'),status=document.createElement('small');
    num.textContent='0'+(all.indexOf(s)*3+k+1);status.textContent=['沿途','过渡','复查'][k];
    b.append(num,r.title,status);return b;
  }));
  if(j==='g')atlas(i);else path(j,i);
}
function go(d){const n=mapMode?sample.tiles.length:8;choose((index+d+n)%n)}
$('next').onclick=()=>go(1);$('prev').onclick=()=>go(-1);
$('grid').onclick=()=>{if(!mapMode)atlas()};
$('walk').onclick=()=>{if(mapMode)path(route)};
$('cut').oninput=()=>{
  const x=Number($('cut').value);$('stage').style.setProperty('--cut',x+'%');
  const tags=document.querySelectorAll('.tag');tags[0].hidden=x<14;tags[1].hidden=x>86;
};
$('samples').replaceChildren(...all.map(s=>button(s.title,()=>visit(s,mapMode?'g':0),false)));
$('legend').replaceChildren(...Object.entries(colors).map(([k,v])=>{
  const el=document.createElement('span');el.style.setProperty('--color',v);el.textContent=k;return el;
}));
$('result').textContent='制作与检查记录　'+report.passed+' / '+report.tests+' 项通过';
$('counts').textContent=all.map(s=>s.title+' '+s.covered+' / '+s.land+' 格').join('，')+'。分母为含陆地的格子，分子只统计出现过门前磨痕、院边菜畦与石沟、藤架、矮篱、苔石或林下蕨丛的格子。茶行、林冠、门窗和静物单独观察。';
for(const s of all){
  const tr=document.createElement('tr'),m=report.measure[s.id];
  for(const k of ['title','readyMs','median','p95','max','calls','peakMiB']){
    const td=document.createElement('td');
    td.textContent=k==='title'?s.title:[m.before,m.after].map(v=>k==='readyMs'?(v[k]/1000).toFixed(2):v[k]).join(' → ');
    tr.append(td);
  }
  $('measure').append(tr);
}
function readHash(){
  const [key,j,i]=location.hash.slice(1).split('/'),s=all.find(s=>s.id===key)||all[0];
  visit(s,j==='g'?'g':/^[0-2]$/.test(j)?Number(j):0,Number.isInteger(+i)&&+i>=0&&+i<(j==='g'?s.tiles.length:8)?+i:0);
}
addEventListener('hashchange',readHash);
addEventListener('keydown',e=>{
  if(e.target.tagName==='INPUT'||e.altKey||e.ctrlKey||e.metaKey)return;
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();go(e.key==='ArrowLeft'?-1:1)}
});
readHash();
})();
