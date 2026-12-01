"""Read four bounded public OSM API map extracts when Overpass is unavailable.

Retain the exact XML response and complete returned way geometry. Relations are
stored, not claimed to be recursively complete. No OSM data are edited/uploaded.
"""
from pathlib import Path
import datetime as dt,gzip,hashlib,json,time,urllib.request,xml.etree.ElementTree as ET
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'西山岛_数据/osm';RAW=OUT/'raw';RAW.mkdir(parents=True,exist_ok=True)
boxes=[[120.16,31.03,120.30,31.145],[120.30,31.03,120.44,31.145],[120.16,31.145,120.30,31.26],[120.30,31.145,120.44,31.26]]
def write(p,data):p.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
nodes={};ways={};relations={};receipts=[];failures=[]
for i,box in enumerate(boxes):
    dest=RAW/f'map_{i}.osm';url='https://api.openstreetmap.org/api/0.6/map?bbox='+','.join(map(str,box))
    try:
        if dest.exists():tree=ET.fromstring(dest.read_bytes())
        else:
            req=urllib.request.Request(url,headers={'User-Agent':'Xishan-Island-Study/1.0 (one-time bounded public map research)','Accept-Encoding':'gzip'})
            with urllib.request.urlopen(req,timeout=100) as response:
                data=response.read(60_000_001)
                if len(data)>60_000_000:raise RuntimeError('Bounded map response exceeded size limit')
                if response.headers.get('Content-Encoding')=='gzip':data=gzip.decompress(data)
            tree=ET.fromstring(data)
            if tree.tag!='osm':raise ValueError('Response is not an OSM map')
            dest.write_bytes(data)
        receipts.append({'bbox':box,'url':url,'file':dest.name,'sha256':hashlib.sha256(dest.read_bytes()).hexdigest(),'bytes':dest.stat().st_size})
        for e in tree:
            if e.tag not in ['node','way','relation']:continue
            identity=int(e.attrib['id']);tags={t.attrib['k']:t.attrib['v'] for t in e.findall('tag')};item={'type':e.tag,'id':identity,'tags':tags,'version':int(e.attrib.get('version',0)),'timestamp':e.attrib.get('timestamp')}
            if e.tag=='node':item.update(lon=float(e.attrib['lon']),lat=float(e.attrib['lat']));nodes[identity]=item
            elif e.tag=='way':item['nodes']=[int(n.attrib['ref']) for n in e.findall('nd')];ways[identity]=item
            else:item['members']=[{'type':m.attrib['type'],'ref':int(m.attrib['ref']),'role':m.attrib.get('role','')} for m in e.findall('member')];relations[identity]=item
        print('OSM API tile',i,'bytes',dest.stat().st_size,'nodes',len(nodes),'ways',len(ways),flush=True)
    except Exception as exc:
        failures.append({'tile':i,'bbox':box,'error':str(exc)});print('OSM API tile failed',i,str(exc)[:250],flush=True)
    time.sleep(1)
for way in ways.values():
    way['geometry']=[{'lon':nodes[n]['lon'],'lat':nodes[n]['lat']} for n in way['nodes'] if n in nodes]
    way['_missing_nodes']=len(way['nodes'])-len(way['geometry'])
allitems=[*nodes.values(),*ways.values(),*relations.values()]
selectors={'roads':lambda t:'highway'in t,'land_water':lambda t:any(k in t for k in ['landuse','natural','water','waterway']),'buildings':lambda t:'building'in t or 'building:part'in t,'places':lambda t:any(k in t for k in ['place','amenity','tourism','historic','leisure','man_made','public_transport'])}
if receipts:
    for theme,predicate in selectors.items():
        items=[e for e in allitems if predicate(e['tags'])]
        write(RAW/(theme+'.json'),{'version':.6,'generator':'OSM API map extracts / lossless tag and returned-way assembly','osm3s':{'timestamp_osm_base':None,'scope':'four separately acquired bounded API maps; acquisition UTC in manifest'},'elements':items})
        write(RAW/(theme+'.manifest.json'),{'acquiredUTC':dt.datetime.now(dt.timezone.utc).isoformat(),'source':'https://api.openstreetmap.org/api/0.6/map','status':'partial' if failures else 'acquired','count':len(items),'tiles':receipts,'failedTiles':failures,'missingWayNodes':sum(e.get('_missing_nodes',0) for e in items),'relations':'referenced relations returned by API; no recursive completeness claim','attribution':'© OpenStreetMap contributors / ODbL 1.0'})
        print('Theme',theme,len(items),flush=True)
write(OUT/'map-acquisition.json',{'acquiredUTC':dt.datetime.now(dt.timezone.utc).isoformat(),'status':'partial' if failures else 'acquired','tiles':receipts,'failures':failures})
statusfile=ROOT/'西山岛_数据/acquisition-status.json'
write(statusfile,{'atUTC':dt.datetime.now(dt.timezone.utc).isoformat(),'status':'partial' if failures or not receipts else 'complete for first baseline acquisition','missingOSMThemes':[t for t in selectors if not (RAW/(t+'.json')).exists()],'failures':failures,'note':'Overpass was unavailable; bounded OSM API snapshots are retained independently.'})
if not receipts:raise SystemExit(1)
