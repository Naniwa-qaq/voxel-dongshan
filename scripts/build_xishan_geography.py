"""Rebuild Xishan source-geographic terrain and evidence-bounded cover candidates.

Uses GDAL/NumPy/SciPy; never imports ArcPy or modifies Dongshan sources. Raw DSM
heights and spectral windows are retained; all display adjustments are recorded.
"""
from __future__ import annotations
import base64, datetime as dt, gzip, hashlib, json, math, time
from pathlib import Path
import numpy as np
from osgeo import gdal, ogr, osr
from scipy.ndimage import binary_erosion, median_filter

gdal.UseExceptions();ogr.UseExceptions()
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'西山岛_数据';APP=ROOT/'西山岛_场景'
CONFIG=json.loads((APP/'project.json').read_text(encoding='utf-8'))
OUT.mkdir(parents=True,exist_ok=True);(OUT/'derived').mkdir(exist_ok=True)
def load(p): return json.loads(p.read_text(encoding='utf-8-sig'))
def atomic_text(p,text):
    p.parent.mkdir(parents=True,exist_ok=True);temporary=p.with_name(p.name+'.building');temporary.write_text(text,encoding='utf-8')
    for attempt in range(5):
        try:temporary.replace(p);return
        except OSError:
            if attempt==4:raise
            time.sleep(.2)
def write(p,d):atomic_text(p,json.dumps(d,ensure_ascii=False,indent=2)+'\n')
def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()
def relative(p): return str(p.relative_to(ROOT)).replace('\\','/')
wgs=osr.SpatialReference();wgs.ImportFromEPSG(4326);wgs.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
utm=osr.SpatialReference();utm.ImportFromEPSG(32651);utm.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
transform=osr.CoordinateTransformation(wgs,utm)
old_geo=ROOT/'东山镇_数据/osm/selected_features_full_geometry.geojson'
original=load(old_geo)['features']
island=next(f for f in original if f['properties'].get('_osm_id')==406187586 and f['properties'].get('_osm_type')=='way')
lake=next(f for f in original if f['properties'].get('_osm_id')==1126533 and f['properties'].get('_osm_type')=='relation')
def geom_utm(geo):
    g=ogr.CreateGeometryFromJson(json.dumps(geo));g.Transform(transform);return g
island_geom=geom_utm(island['geometry']);lake_geom=geom_utm(lake['geometry'])
ex=island_geom.GetEnvelope();OX=round((ex[0]+ex[1])/2/256)*256;OY=round((ex[2]+ex[3])/2/256)*256
def world(lon,lat):
    x,y,_=transform.TransformPoint(float(lon),float(lat));return [round(x-OX,2),round(OY-y,2)]
def rasterize(geometries,bounds,step,dtype=gdal.GDT_Byte,burns=None):
    x0,y0,x1,y1=bounds;cols=round((x1-x0)/step);rows=round((y1-y0)/step)
    raster=gdal.GetDriverByName('MEM').Create('',cols,rows,1,dtype);raster.SetGeoTransform([x0,step,0,y1,0,-step]);raster.SetProjection(utm.ExportToWkt());raster.GetRasterBand(1).Fill(0)
    vector=ogr.GetDriverByName('Memory').CreateDataSource('');layer=vector.CreateLayer('features',srs=utm);layer.CreateField(ogr.FieldDefn('burn',ogr.OFTInteger))
    for i,g in enumerate(geometries):
        if not g or g.IsEmpty(): continue
        f=ogr.Feature(layer.GetLayerDefn());f.SetGeometry(g);f.SetField('burn',int(burns[i] if burns is not None else 1));layer.CreateFeature(f)
    gdal.RasterizeLayer(raster,[1],layer,options=['ATTRIBUTE=burn']);return raster
def write_raster(path,array,bounds,step,dtype=gdal.GDT_Byte,nodata=None):
    x0,y0,x1,y1=bounds;ds=gdal.GetDriverByName('GTiff').Create(str(path),array.shape[1],array.shape[0],1,dtype,options=['TILED=YES','COMPRESS=DEFLATE']);ds.SetGeoTransform([x0,step,0,y1,0,-step]);ds.SetProjection(utm.ExportToWkt());ds.GetRasterBand(1).WriteArray(array)
    if nodata is not None: ds.GetRasterBand(1).SetNoDataValue(nodata)
    ds.FlushCache();ds=None
def encoded(a,dtype):return base64.b64encode(np.asarray(a,dtype=dtype).tobytes()).decode('ascii')

w,s,e,n=CONFIG['collectionBBox'];corners=[transform.TransformPoint(x,y) for x in [w,e] for y in [s,n]]
bounds=[math.floor(min(p[0] for p in corners)/256)*256,math.floor(min(p[1] for p in corners)/256)*256,math.ceil(max(p[0] for p in corners)/256)*256,math.ceil(max(p[1] for p in corners)/256)*256]
step=32
source_dem=ROOT/'东山镇_数据/terrain/raw/Copernicus_DSM_COG_10_N31_00_E120_00_DEM/Copernicus_DSM_COG_10_N31_00_E120_00_DEM.tif'
dem_path=OUT/'derived/xishan_context_dsm_utm51n_32m.tif'
gdal.Warp(str(dem_path),str(source_dem),dstSRS='EPSG:32651',outputBounds=bounds,xRes=step,yRes=step,resampleAlg='bilinear',dstNodata=-9999,creationOptions=['TILED=YES','COMPRESS=DEFLATE']).FlushCache()
dem=gdal.Open(str(dem_path));raw=dem.ReadAsArray().astype('float32');main=rasterize([island_geom],bounds,step).ReadAsArray()>0;water=rasterize([lake_geom],bounds,step).ReadAsArray()>0
valid=raw>-9000;water_sample=raw[water&valid&(raw>-2)&(raw<15)]
water_level=float(np.median(water_sample)) if water_sample.size else 0.
display=median_filter(raw,size=3)-water_level;display[water]=-1;display[~valid]=-1
land=np.where(water,0,2).astype('uint8');land[main]=1;land[~valid]=0
adjusted=int(((display<.6)&(land>0)).sum());display=np.where(land>0,np.maximum(display,.6),-1)
write_raster(OUT/'derived/xishan_land_mask_32m.tif',land,bounds,step)
print('Terrain',raw.shape,'source water median',water_level,'main cells',int(main.sum()),'shore safety cells',adjusted,flush=True)

# Assemble available full OSM ways and points. Relations retain explicit scope
# notes; unassembled relations are not misrepresented as surveyed site parcels.
fresh=[];fresh_names=[];snapshot_dates=[]
for p in sorted((OUT/'osm/raw').glob('*.json')):
    if p.name.endswith('.manifest.json'):continue
    data=load(p)
    if data.get('remark') or 'elements' not in data:continue
    fresh.extend(data['elements']);fresh_names.append(p.name);snapshot_dates.append(data.get('osm3s',{}).get('timestamp_osm_base'))
fresh_complete=all((OUT/'osm/raw'/(name+'.json')).exists() for name in ['roads','land_water','buildings','places'])
features={}
for f in original:
    p=f['properties']
    if not fresh_complete or p.get('_osm_id') in [406187586,1126533]:features[f"{p.get('_osm_type')}/{p.get('_osm_id')}"]=f
for item in fresh:
    tags=item.get('tags',{});geo=None
    if item['type']=='node' and 'lon' in item:geo={'type':'Point','coordinates':[item['lon'],item['lat']]}
    elif item['type']=='way' and item.get('geometry'):
        points=[[p['lon'],p['lat']] for p in item['geometry'] if 'lon' in p and 'lat' in p]
        if len(points)<2:continue
        area=points[0]==points[-1] and len(points)>=4 and (any(k in tags for k in ['building','landuse','amenity','tourism','leisure','historic','natural','water']) or tags.get('area')=='yes')
        geo={'type':'Polygon','coordinates':[points]} if area and tags.get('area')!='no' else {'type':'LineString','coordinates':points}
    if geo:
        identity=f"{item['type']}/{item['id']}";features[identity]={'type':'Feature','geometry':geo,'properties':{**tags,'_osm_type':item['type'],'_osm_id':item['id'],'_source_version':item.get('version'),'_source_edited_utc':item.get('timestamp'),'_snapshot':'2026-11-30 acquisition / see manifest'}}

roads=[];sites=[];anchors=[];building_geoms=[];road_geoms=[];large_geoms=[];poi_features=[]
widths={'motorway':12,'trunk':10,'primary':8,'secondary':7,'tertiary':6,'residential':4.5,'unclassified':4.5,'service':3.5,'track':2.5,'footway':1.6,'path':1.3,'steps':1.5}
for identity,f in features.items():
    p=f['properties'];geometry=f['geometry']
    try:g=geom_utm(geometry)
    except Exception:continue
    en=g.GetEnvelope()
    if en[1]<bounds[0] or en[0]>bounds[2] or en[3]<bounds[1] or en[2]>bounds[3]:continue
    if p.get('highway') and geometry['type']=='LineString':
        try:width=float(str(p.get('width','')).split()[0])
        except (ValueError,IndexError):width=widths.get(p['highway'],3)
        width=max(1,min(18,width));points=[world(*v) for v in geometry['coordinates']]
        roads.append({'id':identity,'name':p.get('name'),'kind':p['highway'],'width':width,'widthBasis':'OSM width' if p.get('width') else 'typological design width','bridge':p.get('bridge') not in [None,'no'],'points':points,'sourceGeometryPreserved':True})
        if p['highway'] not in ['footway','path','steps','track']:road_geoms.append(g.Buffer(width*.5))
    if p.get('building') and geometry['type']=='Polygon':building_geoms.append(g)
    if p.get('name') and (any(k in p for k in ['tourism','historic','amenity','place','leisure','man_made']) or p.get('natural') in ['peak','cave_entrance','spring','tree']):
        center=g.Centroid();x,y=center.GetX(),center.GetY();point=ogr.Geometry(ogr.wkbPoint);point.AddPoint_2D(x,y)
        if not island_geom.Intersects(point):continue
        poi_features.append(f)
        if any(word in p['name'] for word in ['缥缈峰','明月湾','林屋洞','石公山','东村','金庭镇']):anchors.append({'id':identity,'name':p['name'],'x':round(x-OX,2),'z':round(OY-y,2),'source':'OSM '+identity,'identity':'source feature centroid / point, not a building reconstruction'})
        if geometry['type']=='Polygon' and g.GetArea()>1200 and (p.get('historic') or p.get('tourism') or p.get('amenity') in ['school','ferry_terminal','place_of_worship','parking'] or p.get('leisure')=='park'):
            sites.append({'id':identity,'name':p['name'],'source':'OSM '+identity,'areaSquareMetres':round(g.GetArea(),1),'rings':[[world(*v) for v in ring] for ring in geometry['coordinates']],'identity':'OSM site outline; internal layout pending local references'})
            large_geoms.append(g)
write(OUT/'derived/places_source.geojson',{'type':'FeatureCollection','features':poi_features})
osm_building_count=len(building_geoms);overture_count=0
overture_manifest_path=OUT/'overture/provenance/manifest.json'
overture_manifest=load(overture_manifest_path) if overture_manifest_path.exists() else {}
overture_filename=next((f['path'] for f in overture_manifest.get('files',[]) if f['path'].endswith('.geojson.gz')),'not-acquired.geojson.gz')
overture_path=OUT/'overture'/overture_filename
if overture_path.exists():
    with gzip.open(overture_path,'rt',encoding='utf-8') as stream:overture=json.load(stream)
    for feature in overture['features']:
        g=geom_utm(feature['geometry'])
        if g.Intersects(island_geom):building_geoms.append(g);overture_count+=1

# A standard GIS work package keeps candidate sources inspectable outside the
# browser. Each source stays separate; manual revisions belong in another file.
working=OUT/'working';working.mkdir(exist_ok=True);gpkg_path=working/'xishan_sources_utm51n.gpkg'
driver=ogr.GetDriverByName('GPKG')
if gpkg_path.exists():driver.DeleteDataSource(str(gpkg_path))
package=driver.CreateDataSource(str(gpkg_path))
def add_layer(name,records,geometry_type=ogr.wkbUnknown):
    layer=package.CreateLayer(name,srs=utm,geom_type=geometry_type)
    for field in ['source_id','name','source','properties_json']:layer.CreateField(ogr.FieldDefn(field,ogr.OFTString))
    layer.StartTransaction()
    for identity,g,p,source in records:
        feature=ogr.Feature(layer.GetLayerDefn());feature.SetGeometry(g);feature.SetField('source_id',str(identity));feature.SetField('name',str(p.get('name','')));feature.SetField('source',source);feature.SetField('properties_json',json.dumps(p,ensure_ascii=False,default=str));layer.CreateFeature(feature)
    layer.CommitTransaction()
add_layer('main_island',[('way/406187586',island_geom,island['properties'],'OSM full geometry / 2026-10-19')],ogr.wkbPolygon)
add_layer('lake_context',[('relation/1126533',lake_geom, lake['properties'],'OSM full geometry / 2026-10-19')],ogr.wkbPolygon)
for layer_name,predicate in [('osm_roads',lambda p:'highway' in p),('osm_buildings',lambda p:'building' in p),('osm_land_water',lambda p:any(k in p for k in ['landuse','natural','waterway','water'])),('osm_named_places',lambda p:p.get('name') and (any(k in p for k in ['place','amenity','tourism','historic','leisure','man_made']) or p.get('natural') in ['peak','cave_entrance','spring','tree']))]:
    records=[]
    for identity,f in features.items():
        p=f['properties']
        if not predicate(p):continue
        try:g=geom_utm(f['geometry'])
        except Exception:continue
        en=g.GetEnvelope()
        if en[1]<bounds[0] or en[0]>bounds[2] or en[3]<bounds[1] or en[2]>bounds[3]:continue
        records.append((identity,g,p,'OSM API maps / see raw manifests' if fresh_complete else 'OSM / mixed snapshots, see catalog'))
    add_layer(layer_name,records)
if overture_path.exists():
    add_layer('overture_buildings',[(f.get('id',''),geom_utm(f['geometry']),f['properties'],'Overture '+str(overture_manifest.get('release'))) for f in overture['features']])
package=None
print('GIS work package',gpkg_path.stat().st_size,'bytes',flush=True)

cover=np.zeros(raw.shape,dtype='uint8');cover[water]=6
imagery_available=False;cover_metadata={'status':'not acquired','method':'no invented contemporary coverage'}
manifest_path=OUT/'sentinel2/manifest.json'
if manifest_path.exists():
    manifest=load(manifest_path);image_bounds=[math.floor((ex[0]-1000)/20)*20,math.floor((ex[2]-1000)/20)*20,math.ceil((ex[1]+1000)/20)*20,math.ceil((ex[3]+1000)/20)*20];image_step=20
    rows=round((image_bounds[3]-image_bounds[1])/20);cols=round((image_bounds[2]-image_bounds[0])/20);composite={k:np.full((rows,cols),np.nan,dtype='float32') for k in ['red','green','blue','nir','swir16','swir22']};dates=np.zeros((rows,cols),dtype='uint8')
    def regrid(path,resample='bilinear'):
        return gdal.Warp('',str(path),format='MEM',dstSRS='EPSG:32651',outputBounds=image_bounds,xRes=20,yRes=20,resampleAlg=resample,srcNodata=0,dstNodata=0,outputType=gdal.GDT_Float32).ReadAsArray()
    for i,scene in enumerate(manifest['selected'],1):
        assets={a['band']:a for a in scene['assets']};scl=regrid(OUT/assets['scl']['path'],'near');valid_scl=binary_erosion(np.isin(scl,[4,5,6,7]),iterations=2,border_value=0);fill=valid_scl&(dates==0)
        for name in composite:
            a=assets[name];values=regrid(OUT/a['path']).astype('float32');band=(a.get('stacBands') or [{}])[0];scale=a.get('scale') if a.get('scale') is not None else band.get('scale',.0001);offset=a.get('offset') if a.get('offset') is not None else band.get('offset',0)
            values=values*scale+offset;composite[name][fill]=values[fill]
        dates[fill]=i
    red,green,blue,nir,swir=[composite[k] for k in ['red','green','blue','nir','swir16']]
    def ratio(a,b):return np.divide(a-b,a+b,out=np.zeros_like(a),where=np.abs(a+b)>.0001)
    ndvi=ratio(nir,red);mndwi=ratio(green,swir);ndbi=ratio(swir,nir);brightness=(red+green+blue)/3
    labels=np.zeros((rows,cols),dtype='uint8');valid_image=dates>0;labels[valid_image]=4
    water_image=(mndwi>.12)&(ndvi<.28)&valid_image;labels[water_image]=6
    labels[(ndvi>.28)&valid_image]=2;labels[(ndvi>.53)&valid_image]=1
    wcpath=OUT/'landcover/worldcover2021_native.tif'
    if wcpath.exists():
        wc=regrid(wcpath,'near');labels[(wc==10)&(ndvi>.32)&valid_image]=1;labels[(wc==40)&(ndvi>.25)&valid_image]=3;labels[(wc==50)&(ndvi<.32)&valid_image&~water_image]=5
    labels[(ndbi>.07)&(ndvi<.22)&(brightness>.10)&valid_image&~water_image]=5
    buildings_image=rasterize(building_geoms,image_bounds,20).ReadAsArray()>0 if building_geoms else np.zeros((rows,cols),bool)
    roads_image=rasterize(road_geoms,image_bounds,20).ReadAsArray()>0 if road_geoms else np.zeros((rows,cols),bool)
    labels[buildings_image|roads_image]=5
    classification_path=OUT/'derived/cover_candidates_20m.tif';write_raster(classification_path,labels,image_bounds,20)
    write_raster(OUT/'derived/imagery_source_index_20m.tif',dates,image_bounds,20)
    cover=gdal.Warp('',str(classification_path),format='MEM',dstSRS='EPSG:32651',outputBounds=bounds,xRes=step,yRes=step,resampleAlg='near',srcNodata=0,dstNodata=0).ReadAsArray();cover[water]=6
    main_image=rasterize([island_geom],image_bounds,20).ReadAsArray()>0
    clear_main=float((valid_image&main_image).sum()/max(1,main_image.sum()))
    cover_metadata={'status':'spectral candidates requiring manual map review','method':'SCL cloud/shadow exclusion with 40m edge erosion; first clear source pixel; NDVI/MNDWI/NDBI candidates; 2021 WorldCover vegetation prior when available; separate OSM surface constraints','nativeSpectralResolutionMetres':{'RGBNIR':10,'SWIR_SCL':20},'analysisGridMetres':20,'mainIslandClearFraction':clear_main,'sourceIndex':{str(i):{'id':s['id'],'datetime':s['datetime']} for i,s in enumerate(manifest['selected'],1)},'classCounts':{str(v):int((labels[main_image]==v).sum()) for v in range(7)},'scalePolicy':'GDAL scale/offset if present, otherwise STAC raster:bands; applied exactly once','worldcoverPriorAvailable':wcpath.exists(),'individualOrchardAndTeaSpecies':'not inferred','labels':{'0':'待核/缺有效影像','1':'林木覆盖候选','2':'开阔植被候选','3':'农地候选','4':'裸地候选','5':'不透水/建设地表候选','6':'水体候选'}}
    imagery_available=True
    try:
        from PIL import Image
        rgb=np.stack([red,green,blue],axis=-1);rgb=np.clip(np.nan_to_num(rgb)*3.3,0,1)**.83;rgb=(rgb*255).astype('uint8');rgb[~valid_image]=[211,211,199]
        preview=Image.fromarray(rgb);preview.thumbnail((1200,1200));preview.save(OUT/'derived/sentinel2_reference.png')
        palette=np.array([[180,181,165],[77,115,69],[161,174,101],[133,164,84],[176,151,116],[150,164,161],[73,136,149]],dtype='uint8');image=Image.fromarray(palette[labels]);image.thumbnail((1200,1200));image.save(OUT/'derived/cover_candidates.png')
    except ImportError:pass
    print('Sentinel-2 main island clear fraction',clear_main,'class counts',cover_metadata['classCounts'],flush=True)
write_raster(OUT/'derived/display_cover_32m.tif',cover,bounds,step)
write(OUT/'derived/cover-method.json',cover_metadata)
peak_index=np.argmax(np.where(main,raw,-9999));pz,px=np.unravel_index(peak_index,raw.shape);peak={'x':round(bounds[0]+(px+.5)*step-OX,2),'z':round(OY-bounds[3]+(pz+.5)*step,2),'h':round(float(display[pz,px]),1),'sourceHeightEGM2008':round(float(raw[pz,px]),1),'identity':'maximum sampled source DSM cell; not a surveyed summit marker'}
bridge_roads=[r for r in roads if r.get('name')=='太湖大桥' and r['bridge']]
bridge_anchor=None
if bridge_roads:
    points=[p for r in bridge_roads for p in r['points']];bridge_anchor={'x':round(float(np.mean([p[0] for p in points])),2),'z':round(float(np.mean([p[1] for p in points])),2),'identity':'mean source bridge geometry; for camera navigation only'}
source_info=[{'path':relative(source_dem),'sha256':sha(source_dem),'role':'Copernicus GLO-30 raw DSM; EGM2008; original about 30m sampling'},{'path':relative(old_geo),'sha256':sha(old_geo),'role':'full source island and Taihu geometry; OSM 2026-10-19'}]
if overture_path.exists():source_info.append({'path':relative(overture_path),'sha256':sha(overture_path),'role':'Overture '+overture_manifest.get('release','')+'; source footprints and attributes, union occupancy only'})
for manifest,role in [(OUT/'sentinel2/manifest.json','fixed image scenes, acquisition windows, band sampling and checksums'),(OUT/'landcover/worldcover2021_native.manifest.json','historical 2021 vegetation prior'),(OUT/'osm/map-acquisition.json','four complete OSM API source maps and acquisition receipts')]:
    if manifest.exists():source_info.append({'path':relative(manifest),'sha256':sha(manifest),'role':role})
coverage={'imageryAvailable':imagery_available,'imageryClearMainIsland':cover_metadata.get('mainIslandClearFraction'),'osmFreshThemes':fresh_names,'osmSnapshotDates':snapshot_dates,'osmFallback':'only original complete island/lake geometry retained' if fresh_complete else 'existing 2026-10-19 full geometries where fresh themes are absent','overtureAvailable':overture_path.exists(),'overtureIslandFootprints':overture_count,'siteStatus':'source outlines and anchors; custom architectural reconstruction remains staged','displayResolutionIsSurveyAccuracy':False}
result={'version':'xishan-geography-1','originUTM':[OX,OY],'crs':'EPSG:32651','bounds':{'minX':bounds[0]-OX,'maxX':bounds[2]-OX,'minZ':OY-bounds[3],'maxZ':OY-bounds[1]},'mainBounds':{'minX':round(ex[0]-OX,2),'maxX':round(ex[1]-OX,2),'minZ':round(OY-ex[3],2),'maxZ':round(OY-ex[2],2)},'coastline':[[world(*p) for p in ring] for ring in island['geometry']['coordinates']],'terrain':{'minX':bounds[0]-OX,'minZ':OY-bounds[3],'step':step,'cols':raw.shape[1],'rows':raw.shape[0],'heightQuantum':.2,'heights':encoded(np.rint(display*5),'<i2'),'land':encoded(land,'uint8'),'cover':encoded(cover,'uint8')},'roads':roads,'sites':sites,'anchors':list({a['name']:a for a in anchors}.values())[:16],'peak':peak,'bridgeAnchor':bridge_anchor,'sources':source_info,'coverage':coverage,'verticalReference':{'source':'EGM2008','designLakeHeightEGM2008':water_level,'method':'median of valid source DSM pixels inside full Taihu polygon, restricted to [-2,15]m; a design reference, not a contemporary gauged lake level','lowLandDisplaySafetyAdjustedCells':adjusted},'disclaimers':['Source DSM includes vegetation and buildings. Display interpolation does not add measurements.','Land-cover labels are spectral candidates. Orchard type, tea parcels and species need local references.','Road widths without source width tags and a 5.6m bridge clearance are design values.','Unassembled OSM relations are not counted as complete site boundaries.']}
(APP/'data').mkdir(exist_ok=True);atomic_text(APP/'data/geography.js','window.XSGeography='+json.dumps(result,ensure_ascii=False,separators=(',',':'))+';\n')
audit={k:v for k,v in result.items() if k not in ['terrain','roads','sites','coastline']};audit.update({'generatedUTC':dt.datetime.now(dt.timezone.utc).isoformat(),'roadCount':len(roads),'siteCount':len(sites),'buildingFootprints':{'osm':osm_building_count,'overtureMainIsland':overture_count,'combination':'union occupancy only, not a unique-building count'},'terrainShape':list(raw.shape),'mainIslandSourceAreaSquareKm':island_geom.GetArea()/1e6,'sourceRangeMetres':[float(raw[valid].min()),float(raw[valid].max())],'mainIslandSourceRangeMetres':[float(raw[main].min()),float(raw[main].max())],'coverMethod':cover_metadata})
write(OUT/'catalog.json',audit)
atomic_text(OUT/'catalog.js','window.XSCatalog='+json.dumps(audit,ensure_ascii=False,separators=(',',':'))+';\n')
write(OUT/'derived/island_outline_wgs84.geojson',{'type':'FeatureCollection','features':[island]})
print('Wrote geography:',len(roads),'roads,',len(sites),'sites,',len(anchors),'anchors; source peak',peak,flush=True)

# Internal water keeps its own source geometries and sparse display mask.
import runpy
runpy.run_path(str(ROOT/'scripts/build_xishan_hydrography.py'),run_name='__main__')
if (ROOT/'西山岛_资料储备/2026-12-01_明月湾/sources.json').exists():
    runpy.run_path(str(ROOT/'scripts/build_mingyuewan.py'),run_name='__main__')
if (ROOT/'西山岛_资料储备/2026-12-01_东村/sources.json').exists():
    runpy.run_path(str(ROOT/'scripts/build_dongcun.py'),run_name='__main__')
if (ROOT/'西山岛_资料储备/2026-12-01_堂里/sources.json').exists():
    runpy.run_path(str(ROOT/'scripts/build_tangli.py'),run_name='__main__')
