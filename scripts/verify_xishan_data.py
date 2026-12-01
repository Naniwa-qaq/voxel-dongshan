"""Independent integrity checks for the real geography and candidate cover."""
from pathlib import Path
import hashlib,json,gzip,datetime as dt
import numpy as np
from osgeo import gdal,ogr
gdal.UseExceptions()
ROOT=Path(__file__).resolve().parents[1];DATA=ROOT/'西山岛_数据';APP=ROOT/'西山岛_场景';checks=[]
def load(p):return json.loads(p.read_text(encoding='utf-8'))
def check(name,passed,detail=None):
    item={'name':name,'passed':bool(passed)}
    if detail is not None:item['detail']=detail
    checks.append(item)
    if not passed:print('FAILED',name,detail,flush=True)
c=load(DATA/'catalog.json')
check('complete western and eastern main-island bounds survive the old crop',c['mainBounds']['minX']< -7000 and c['mainBounds']['maxX']>7000 and c['mainIslandSourceAreaSquareKm']>80)
for source in c['sources']:
    check('source checksum: '+source['path'],hashlib.sha256((ROOT/source['path']).read_bytes()).hexdigest()==source['sha256'])
for theme in ['roads','land_water','buildings','places']:
    m=load(DATA/'osm/raw'/(theme+'.manifest.json'));d=load(DATA/'osm/raw'/(theme+'.json'))
    check('complete API-map source theme: '+theme,m['status']=='acquired' and len(m['tiles'])==4 and m['missingWayNodes']==0 and len(d['elements'])==m['count'],{'elements':len(d['elements']),'missingNodes':m['missingWayNodes']})
for receipt in load(DATA/'osm/map-acquisition.json')['tiles']:
    check('raw OSM XML checksum: '+receipt['file'],hashlib.sha256((DATA/'osm/raw'/receipt['file']).read_bytes()).hexdigest()==receipt['sha256'])
manifest=load(DATA/'sentinel2/manifest.json')
check('seasonal imagery has two fixed source dates',len(manifest['selected'])==2 and all('2026-' in s['datetime'] for s in manifest['selected']))
for scene in manifest['selected']:
    for a in scene['assets']:
        p=DATA/a['path'];ds=gdal.Open(str(p));pixel=abs(ds.GetGeoTransform()[1]);expected=10 if a['band'] in ['red','green','blue','nir'] else 20
        check('native sampling and checksum: '+scene['id']+'/'+a['band'],abs(pixel-expected)<.01 and hashlib.sha256(p.read_bytes()).hexdigest()==a['sha256'])
classes=gdal.Open(str(DATA/'derived/cover_candidates_20m.tif'));labels=classes.ReadAsArray();dates=gdal.Open(str(DATA/'derived/imagery_source_index_20m.tif')).ReadAsArray()
check('categorical labels preserve pending pixels without invented classes',set(np.unique(labels)).issubset(set(range(7))) and int((labels==0).sum())>0)
check('unobserved vegetation is not silently filled as forest',not np.any((dates==0)&np.isin(labels,[1,2,3])))
check('candidate raster and per-pixel source index share a grid',labels.shape==dates.shape and set(np.unique(dates)).issubset({0,1,2}))
check('cloud-filtered island coverage exceeds 95 percent',c['coverMethod']['mainIslandClearFraction']>.95,c['coverMethod']['mainIslandClearFraction'])
check('historical WorldCover remains labelled as an auxiliary prior',c['coverMethod']['worldcoverPriorAvailable'] and c['coverMethod']['individualOrchardAndTeaSpecies']=='not inferred')
check('display and source precision remain distinct',c['terrainShape'][0]>700 and c['coverage']['displayResolutionIsSurveyAccuracy'] is False and c['verticalReference']['source']=='EGM2008')
package=ogr.Open(str(DATA/'working/xishan_sources_utm51n.gpkg'));layers=[package.GetLayerByIndex(i).GetName() for i in range(package.GetLayerCount())]
check('standard GIS package retains separate source layers',all(n in layers for n in ['main_island','lake_context','osm_roads','osm_buildings','osm_land_water','osm_named_places']),layers)
om=DATA/'overture/provenance/manifest.json'
if om.exists():
    m=load(om);check('new all-island Overture snapshot is pinned and retained',m['release']=='2026-11-18.0' and m['features']>10000 and 'overture_buildings' in layers,{'features':m['features'],'missingHeight':m['missingHeight'],'missingFloors':m['missingFloors']})
    for record in m['files']:check('Overture checksum: '+record['path'],hashlib.sha256((DATA/'overture'/record['path']).read_bytes()).hexdigest()==record['sha256'])
report={'atUTC':dt.datetime.now(dt.timezone.utc).isoformat(),'passed':all(c['passed'] for c in checks),'checks':checks,'interpretation':'These checks validate integrity, coverage and provenance. They do not establish land-cover classification accuracy or surveyed architecture.'}
(APP/'qa').mkdir(exist_ok=True);(APP/'qa/data-integrity.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');print(json.dumps({'passed':report['passed'],'checks':len(checks),'failed':[c for c in checks if not c['passed']]},ensure_ascii=False),flush=True)
if not report['passed']:raise SystemExit(1)
