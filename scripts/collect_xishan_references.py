"""Archive official local references for internal modelling research.

Pictures remain reference material with their original URLs and publication
context; they are not runtime textures and no open redistribution is asserted.
"""
from pathlib import Path
from html.parser import HTMLParser
from io import BytesIO
import datetime as dt,hashlib,json,urllib.parse,urllib.request
from PIL import Image
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'西山岛_资料储备/2026-11-30_首批参考';OUT.mkdir(parents=True,exist_ok=True);(OUT/'images').mkdir(exist_ok=True)
pages=[{'id':'jinting-local-history','title':'金庭镇：太湖之心的人文生态瑰宝','url':'https://dfzb.suzhou.gov.cn/dfzb/szdq/202605/13a0ef4489e1446ba7276160b81e7fa0.shtml','publisher':'苏州市地方志工作办公室','publicationDate':'2026-05-13'}, {'id':'xishan-scenic-plan','title':'西山景区详细规划公示','url':'https://www.taihufengjing.com/Scenic/ScenicPlan?Id=920d7b03-49ad-4265-9d8b-2aaa210b103b','publisher':'太湖风景名胜区','publicationDate':'2020-04-15'}]
class Images(HTMLParser):
    def __init__(self):super().__init__();self.items=[]
    def handle_starttag(self,tag,attrs):
        if tag=='img':self.items.append(dict(attrs))
def read(url,limit=8_000_000):
    req=urllib.request.Request(url,headers={'User-Agent':'Xishan-Island-Study/1.0 (local reference research)'})
    with urllib.request.urlopen(req,timeout=45) as response:
        data=response.read(limit+1)
        if len(data)>limit:raise RuntimeError('Reference response exceeds size limit')
        return data
records=[];errors=[]
for page in pages:
    try:
        dest=OUT/(page['id']+'.html');data=dest.read_bytes() if dest.exists() else read(page['url']);dest.write_bytes(data);parser=Images();parser.feed(data.decode('utf-8',errors='replace'));images=[]
        for candidate in parser.items:
            source=candidate.get('src') or candidate.get('data-src')
            if not source:continue
            url=urllib.parse.urljoin(page['url'],source)
            if not url.startswith('https://'):continue
            if any(k in url.lower() for k in ['logo','icon','qrcode','wechat','weixin','weibo']):continue
            try:
                blob=read(url,6_000_000);im=Image.open(BytesIO(blob))
                if im.width<640 or im.height<320:continue
                ext='.png' if im.format=='PNG' else '.jpg' if im.format=='JPEG' else None
                if not ext:continue
                name=page['id']+'-'+str(len(images)+1).zfill(2)+ext;(OUT/'images'/name).write_bytes(blob)
                images.append({'file':'images/'+name,'url':url,'width':im.width,'height':im.height,'sha256':hashlib.sha256(blob).hexdigest(),'alt':candidate.get('alt',''),'captureDate':None,'cameraDirection':None,'identity':'official article illustration; subject, date and camera direction require visual review','usage':'internal modelling reference; not a runtime texture'})
                print('Reference image',name,im.size,flush=True)
                if len(images)>=8:break
            except Exception as exc:errors.append({'url':url,'error':str(exc)[:180]})
        records.append({**page,'archive':dest.name,'sha256':hashlib.sha256(data).hexdigest(),'images':images})
    except Exception as exc:errors.append({'url':page['url'],'error':str(exc)[:200]})
manifest={'acquiredUTC':dt.datetime.now(dt.timezone.utc).isoformat(),'sources':records,'errors':errors,'rights':'Original publishers retain their rights. Archived for internal reference; review before redistribution.'}
(OUT/'sources.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');print('Reference sources',len(records),'images',sum(len(p['images']) for p in records),flush=True)
