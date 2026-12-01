"""Archive two published village references for internal form review."""
from pathlib import Path
from html.parser import HTMLParser
from io import BytesIO
import datetime as dt, hashlib, json, sys, urllib.parse, urllib.request
from PIL import Image
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'西山岛_资料储备/2026-12-01_明月湾';OUT.mkdir(exist_ok=True);(OUT/'images').mkdir(exist_ok=True)
PAGES=[{'id':'mingyuewan-history','title':'说古道今｜明月湾古村','publisher':'苏州市地方志工作办公室','date':'2024-09-14','url':'https://dfzb.suzhou.gov.cn/dfzb/szdq/202409/5089e3ed21ec48a28afcfe828d1202a2.shtml'},{'id':'mingyuewan-visit','title':'千年古村明月湾','publisher':'上海市民政局网站 / 上海老年报','date':'2022-10-25','url':'https://mzj.sh.gov.cn/lnb-lyxx/20221025/a6519a19469e4662a0b1ac6c422945b0.html'}]
class Parser(HTMLParser):
    def __init__(self):super().__init__();self.images=[]
    def handle_starttag(self,tag,attrs):
        if tag=='img':self.images.append(dict(attrs))
def read(url,limit):
    with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Xishan-Local-Modelling-Study/1.0'}),timeout=45) as response:
        data=response.read(limit+1)
        if len(data)>limit:raise RuntimeError('Response limit exceeded')
        return data
def sha(data):return hashlib.sha256(data).hexdigest()
records=[];errors=[]
for p in PAGES:
    dest=OUT/(p['id']+'.html');blob=dest.read_bytes() if dest.exists() else read(p['url'],4_000_000);dest.write_bytes(blob);parser=Parser();parser.feed(blob.decode('utf-8',errors='replace'));images=[]
    for c in parser.images:
        src=c.get('src') or c.get('data-src')
        if not src:continue
        url=urllib.parse.urljoin(p['url'],src)
        if not url.startswith('https://') or any(k in url.lower() for k in ['logo','icon','qrcode','banner','button','dcs.gif','gh.png']):continue
        try:
            raw=read(url,6_000_000);im=Image.open(BytesIO(raw))
            if im.width<500 or im.height<200:continue
            ext='.png' if im.format=='PNG' else '.jpg' if im.format=='JPEG' else None
            if not ext:continue
            name='images/'+p['id']+'-'+str(len(images)+1).zfill(2)+ext;(OUT/name).write_bytes(raw);images.append({'path':name,'url':url,'size':[im.width,im.height],'sha256':sha(raw),'usage':'internal form reference; no runtime textures','captureDate':None,'cameraDirection':None});print(name,im.size,flush=True)
        except Exception as exc:errors.append({'url':url,'error':str(exc)})
    records.append({**p,'archive':dest.name,'sha256':sha(blob),'images':images})
manifest={'acquiredUTC':dt.datetime.now(dt.timezone.utc).isoformat(),'sources':records,'errors':errors,'rights':'Original rights retained. The history article states that its pictures came from the internet. Internal reference only; no runtime image use.'};(OUT/'sources.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'sources':len(records),'images':sum(len(s['images']) for s in records),'errors':len(errors)}),flush=True)
