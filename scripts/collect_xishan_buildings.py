"""Pinned Overture spatial extraction, adapted from the existing collector.

Use the current interpreter's Arrow and GDAL; old binary dependency caches are
not imported. No source heights or floors are filled when the source is null.
"""
from pathlib import Path
import collections,datetime as dt,gzip,hashlib,json,os,urllib.request
import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.dataset as ds
import pyarrow.fs as afs
import pyarrow.parquet as pq
from osgeo import ogr
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'西山岛_数据/overture'
BOX=[120.18,31.05,120.37,31.18];RELEASE='2026-11-18.0'
PROV=OUT/'provenance';PROV.mkdir(parents=True,exist_ok=True);(OUT/'raw').mkdir(exist_ok=True)
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,d):p.write_text(json.dumps(d,ensure_ascii=False,indent=2,default=str)+'\n',encoding='utf-8')
index=PROV/f'collections_{RELEASE}.parquet'
if not index.exists():
    url=f'https://stac.overturemaps.org/{RELEASE}/collections.parquet'
    with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Xishan-Island-Study/1.0'}),timeout=90) as response:index.write_bytes(response.read())
    write(PROV/'release-selection.json',{'release':RELEASE,'indexURL':url,'selectionDate':'2026-11-30','selectionSource':'https://docs.overturemaps.org/release-calendar/','reason':'September source release has left the public two-month retention window. November release is pinned for this acquisition.'})
table=pq.read_table(index)
f=(pc.field('collection')=='building')&(pc.field('type')=='Feature')&(pc.field('bbox','xmin')<BOX[2])&(pc.field('bbox','xmax')>BOX[0])&(pc.field('bbox','ymin')<BOX[3])&(pc.field('bbox','ymax')>BOX[1])
hits=table.filter(f).to_pylist();assets=[h['assets']['aws']['alternate']['s3']['href'] for h in hits]
write(PROV/'selected_assets.json',{'release':RELEASE,'bbox':BOX,'indexSha256':sha(index),'assets':assets})
print('Overture spatial assets',len(assets),flush=True)
kwargs={'anonymous':True,'region':'us-west-2','connect_timeout':20,'request_timeout':180}
proxy=os.environ.get('HTTPS_PROXY') or os.environ.get('https_proxy')
if proxy:kwargs['proxy_options']=proxy
filesystem=afs.S3FileSystem(**kwargs)
raw=OUT/'raw'/f'buildings_bbox_{RELEASE}.parquet'
if raw.exists():table=pq.read_table(raw)
else:
    dataset=ds.dataset([a.removeprefix('s3://') for a in assets],filesystem=filesystem,format='parquet')
    mask=(pc.field('bbox','xmin')<BOX[2])&(pc.field('bbox','xmax')>BOX[0])&(pc.field('bbox','ymin')<BOX[3])&(pc.field('bbox','ymax')>BOX[1])
    batches=[]
    for batch in dataset.to_batches(filter=mask,batch_size=8192,use_threads=False,batch_readahead=1,fragment_readahead=1):
        if batch.num_rows:batches.append(batch);print('Building rows',sum(b.num_rows for b in batches),flush=True)
    table=pa.Table.from_batches(batches) if batches else pa.Table.from_batches([],schema=dataset.schema)
    md=dict(table.schema.metadata or {})
    if b'geo'in md:
        geo=json.loads(md[b'geo'])
        for col in geo.get('columns',{}).values():col.pop('bbox',None)
        md[b'geo']=json.dumps(geo).encode()
    table=table.replace_schema_metadata(md);pq.write_table(table,raw,compression='zstd')
ring=ogr.Geometry(ogr.wkbLinearRing)
for x,y in [(BOX[0],BOX[1]),(BOX[2],BOX[1]),(BOX[2],BOX[3]),(BOX[0],BOX[3]),(BOX[0],BOX[1])]:ring.AddPoint_2D(x,y)
roi=ogr.Geometry(ogr.wkbPolygon);roi.AddGeometry(ring)
features=[];sources=collections.Counter();missing_height=0;missing_floors=0
for row in table.to_pylist():
    g=ogr.CreateGeometryFromWkb(bytes(row.pop('geometry')))
    if not g.Intersects(roi):continue
    for source in row.get('sources') or []:sources[str(source.get('dataset'))]+=1
    missing_height+=row.get('height') is None;missing_floors+=row.get('num_floors') is None
    row['_collection_release']=RELEASE
    features.append({'type':'Feature','id':row.get('id'),'geometry':json.loads(g.ExportToJson()),'properties':row})
target=OUT/f'buildings_bbox_{RELEASE}.geojson.gz'
with gzip.open(target,'wt',encoding='utf-8',compresslevel=7) as stream:json.dump({'type':'FeatureCollection','features':features},stream,ensure_ascii=False,separators=(',',':'),default=str)
write(PROV/'manifest.json',{'status':'acquired','acquiredUTC':dt.datetime.now(dt.timezone.utc).isoformat(),'release':RELEASE,'bboxWGS84':BOX,'rawFeatureRows':table.num_rows,'features':len(features),'missingHeight':missing_height,'missingFloors':missing_floors,'sourceDatasetMentions':dict(sources),'files':[{'path':str(p.relative_to(OUT)).replace('\\','/'),'bytes':p.stat().st_size,'sha256':sha(p)} for p in [raw,target]],'attribution':'Overture Maps Foundation / buildings theme / ODbL 1.0; retain upstream per-feature sources','licenseURL':'https://docs.overturemaps.org/attribution/','relationshipToOSM':'Do not sum with OSM as unique buildings. Surface masks use union occupancy.'})
print('Overture acquired',len(features),'raw Parquet bytes',raw.stat().st_size,'compressed GeoJSON bytes',target.stat().st_size,flush=True)
