"""Public, resumable Xishan acquisition. No keys or accounts; TLS stays enabled.

Writes only Xishan files. Original Dongshan data are read-only. Source COG windows
retain their native grid; reprojection and spectral classification are separate.
"""
from __future__ import annotations
import argparse, datetime as dt, hashlib, json, os, time, urllib.parse, urllib.request
from pathlib import Path
import numpy as np
from osgeo import gdal

gdal.UseExceptions()
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'西山岛_数据'
CONFIG=json.loads((ROOT/'西山岛_场景/project.json').read_text(encoding='utf-8'))
HEADERS={'User-Agent':'Xishan-Island-Study/1.0 (public geographic research)'}
IMAGERY_BOX=[120.18,31.05,120.37,31.18]

def write(p,data):
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()
def request(url):
    with urllib.request.urlopen(urllib.request.Request(url,headers=HEADERS),timeout=150) as r:
        return json.load(r)
def stamp(): return dt.datetime.now(dt.timezone.utc).isoformat()
def crop(url,path):
    if path.exists():
        try:
            ds=gdal.Open(str(path)); ds.GetRasterBand(1).Checksum(); return
        except Exception: path.unlink()
    path.parent.mkdir(parents=True,exist_ok=True)
    w,s,e,n=IMAGERY_BOX
    source='/vsicurl/'+url
    ds=gdal.Translate(str(path),source,projWin=[w,n,e,s],projWinSRS='EPSG:4326',
        creationOptions=['TILED=YES','COMPRESS=DEFLATE','PREDICTOR=2','BIGTIFF=IF_SAFER'])
    ds.FlushCache(); ds=None

def imagery():
    folder=OUT/'sentinel2'; folder.mkdir(parents=True,exist_ok=True)
    endpoint=CONFIG['imagery']['stac']+'/search'
    query={'collections':'sentinel-2-c1-l2a','bbox':','.join(map(str,IMAGERY_BOX)),
        'datetime':'2026-05-01T00:00:00Z/2026-06-30T23:59:59Z','limit':'100',
        'query':json.dumps({'eo:cloud_cover':{'lt':65},'proj:epsg':{'eq':32651}})}
    catalog_path=folder/'search.json'
    if not catalog_path.exists(): write(catalog_path,request(endpoint+'?'+urllib.parse.urlencode(query)))
    data=json.loads(catalog_path.read_text(encoding='utf-8'))
    candidates=[f for f in data.get('features',[]) if 'scl' in f.get('assets',{}) and 'nir' in f['assets']]
    # A C1 item is evaluated by cloud/shadow coverage in the island window,
    # rather than trusting only whole-tile eo:cloud_cover.
    candidates.sort(key=lambda f:f['properties'].get('eo:cloud_cover',100))
    scored=[]
    for item in candidates[:8]:
        sid=item['id']; dest=folder/'raw_windows'/sid/'scl.tif'
        try:
            crop(item['assets']['scl']['href'],dest)
            ds=gdal.Open(str(dest)); a=ds.ReadAsArray(); valid=np.isin(a,[4,5,6,7]); covered=a>0
            clear=float(valid.sum()/max(1,covered.sum()))
            score={'id':sid,'clearFractionWindow':clear,'coverageFractionWindow':float(covered.mean()),'tileCloudPercent':item['properties'].get('eo:cloud_cover')}
            scored.append((clear*float(covered.mean()),item,score)); print('SCL',sid,score,flush=True)
        except Exception as exc: print('SCL failed',sid,str(exc)[:250],flush=True)
    scored.sort(key=lambda a:a[0],reverse=True)
    if not scored: raise RuntimeError('No usable Sentinel-2 source window')
    selected=[]
    for _,item,score in scored[:2]:
        sid=item['id']; write(folder/'raw_windows'/sid/'item.json',item)
        records=[]
        for band in ['red','green','blue','nir','swir16','swir22','scl']:
            dest=folder/'raw_windows'/sid/(band+'.tif')
            crop(item['assets'][band]['href'],dest)
            ds=gdal.Open(str(dest)); rb=ds.GetRasterBand(1)
            records.append({'band':band,'path':str(dest.relative_to(OUT)).replace('\\','/'),'url':item['assets'][band]['href'],'sha256':sha(dest),'shape':[ds.RasterYSize,ds.RasterXSize],'pixelSize':list(ds.GetGeoTransform()[1::4]),'scale':rb.GetScale(),'offset':rb.GetOffset(),'stacBands':item['assets'][band].get('raster:bands')})
            print('BAND',sid,band,dest.stat().st_size,flush=True)
        selected.append({**score,'datetime':item['properties'].get('datetime'),'collection':item['collection'],'assets':records})
    write(folder/'manifest.json',{'acquiredUTC':stamp(),'bboxWGS84':IMAGERY_BOX,'identity':'native pixel windows from public C1 L2A COGs; no resampling in acquisition','catalog':'https://registry.opendata.aws/sentinel-2-l2a-cogs/','selected':selected,'candidates':[s for _,_,s in scored]})

def osm():
    w,s,e,n=CONFIG['collectionBBox'];box=f'({s},{w},{n},{e})'
    themes={'roads':['nwr[highway]'],
      'land_water':['nwr[landuse]','nwr[natural]','nwr[waterway]','nwr[water]'],
      'buildings':['nwr[building]','nwr["building:part"]'],
      'places':['nwr[place]','nwr[tourism]','nwr[historic]','nwr[amenity]','nwr[leisure]','nwr[man_made]','nwr[public_transport]']}
    failed=[]
    for theme,selectors in themes.items():
        dest=OUT/'osm'/'raw'/(theme+'.json')
        if dest.exists():
            saved=json.loads(dest.read_text(encoding='utf-8'))
            if 'elements' in saved and not saved.get('remark'):
                print('OSM cached',theme,len(saved['elements']),flush=True);continue
        q='[out:json][timeout:120];('+''.join(t+box+';' for t in selectors)+');out body geom;'
        errors=[]
        for endpoint in ['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter']:
            try:
                data=request(endpoint+'?'+urllib.parse.urlencode({'data':q}))
                if data.get('remark') or not isinstance(data.get('elements'),list): raise ValueError(data.get('remark','Invalid response'))
                write(dest,data);write(dest.with_suffix('.manifest.json'),{'acquiredUTC':stamp(),'query':q,'endpoint':endpoint,'bboxWGS84':CONFIG['collectionBBox'],'count':len(data['elements']),'sha256':sha(dest),'osm3s':data.get('osm3s'),'attribution':'© OpenStreetMap contributors / ODbL 1.0'})
                print('OSM',theme,len(data['elements']),flush=True);break
            except Exception as exc: errors.append(str(exc)[:250])
        else:
            print('OSM failed',theme,errors,flush=True);failed.append(theme)
            write(dest.with_suffix('.manifest.json'),{'status':'failed','acquiredUTC':stamp(),'query':q,'errors':errors})
        time.sleep(2)
    if failed:raise RuntimeError('OSM themes unavailable: '+', '.join(failed))

def worldcover():
    url='https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N30E120_Map.tif'
    dest=OUT/'landcover'/'worldcover2021_native.tif';crop(url,dest)
    write(dest.with_suffix('.manifest.json'),{'acquiredUTC':stamp(),'url':url,'sha256':sha(dest),'bboxWGS84':IMAGERY_BOX,'observationYear':2021,'role':'historical vegetation prior, not 2026 land-use truth','attribution':'© ESA WorldCover project 2021 / CC BY 4.0'})
    print('WorldCover',dest.stat().st_size,flush=True)

if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('--only',choices=['all','imagery','osm','worldcover'],default='all');args=ap.parse_args()
    # GDAL's libcurl follows the user's configured proxy; never print it.
    gdal.SetConfigOption('GDAL_HTTP_TIMEOUT','90');gdal.SetConfigOption('GDAL_HTTP_MAX_RETRY','2')
    gdal.SetConfigOption('GDAL_DISABLE_READDIR_ON_OPEN','EMPTY_DIR');gdal.SetConfigOption('CPL_VSIL_CURL_ALLOWED_EXTENSIONS','.tif,.TIF')
    failures=[]
    for name,fn in [('imagery',imagery),('osm',osm),('worldcover',worldcover)]:
        if args.only not in ['all',name]: continue
        try: fn()
        except Exception as exc: failures.append({'theme':name,'error':str(exc)});print('FAILED',name,str(exc)[:400],flush=True)
    missing_osm=[name for name in ['roads','land_water','buildings','places'] if not (OUT/'osm/raw'/(name+'.json')).exists()]
    write(OUT/'acquisition-status.json',{'atUTC':stamp(),'status':'partial' if failures or missing_osm else 'complete','failures':failures,'missingOSMThemes':missing_osm})
    if failures: raise SystemExit(1)
