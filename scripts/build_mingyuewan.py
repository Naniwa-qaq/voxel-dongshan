"""Map a bounded Mingyuewan study area to source footprints and cover evidence.

Coordinates/footprints remain source-derived. Storeys, facade types, graded pads,
plant positions/species and missing pier width/elevation are explicit design.
"""
from __future__ import annotations
import base64, datetime as dt, hashlib, json, math, subprocess, sys
from pathlib import Path
import numpy as np
from osgeo import gdal, ogr, osr
from mingyuewan_design import design_site

ROOT=Path(__file__).resolve().parents[1]; DATA=ROOT/'西山岛_数据'; APP=ROOT/'西山岛_场景'; OUT=DATA/'derived/mingyuewan'; OUT.mkdir(exist_ok=True)
CONTEXT=[-1252,3780,1000,5280]; CORE=[-680,4480,240,5060]; SHORE=[-768,4352,512,5120]; STEP=2
gdal.UseExceptions();ogr.UseExceptions()
def load(p):return json.loads(p.read_text(encoding='utf-8-sig'))
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def save(p,v):p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def q(v):return round(float(v)*5)/5
def b64(a,dtype):return base64.b64encode(np.asarray(a,dtype=dtype).tobytes()).decode('ascii')
def rings(g,ox,oy):
    if g.GetGeometryName()=='POLYGON':return [[[round(p[0]-ox,2),round(oy-p[1],2)] for p in g.GetGeometryRef(i).GetPoints()] for i in range(g.GetGeometryCount())]
    return rings(max((g.GetGeometryRef(i) for i in range(g.GetGeometryCount())),key=lambda p:p.GetArea()),ox,oy)
def hash01(x,z,seed=0):
    v=((int(x)*374761393)^(int(z)*668265263)^seed)&0xffffffff;v=((v^(v>>13))*1274126177)&0xffffffff;return ((v^(v>>16))&0xffffffff)/4294967296

def point(x,z,ox,oy):
    p=ogr.Geometry(ogr.wkbPoint);p.AddPoint_2D(float(ox+x),float(oy-z));return p

def parts(geometry,kind):
    if geometry.GetGeometryName()==kind:
        yield geometry
    elif geometry.GetGeometryName().startswith('MULTI') or geometry.GetGeometryName()=='GEOMETRYCOLLECTION':
        for i in range(geometry.GetGeometryCount()):yield from parts(geometry.GetGeometryRef(i),kind)

def area_overlap(a,b):
    return sum(part.GetArea() for part in parts(a.Intersection(b),'POLYGON'))

def main():
    geo=json.loads((APP/'data/geography.js').read_text(encoding='utf-8').removeprefix('window.XSGeography=').strip().removesuffix(';'));ox,oy=geo['originUTM'];t=geo['terrain'];heights=np.frombuffer(base64.b64decode(t['heights']),dtype='<i2').reshape(t['rows'],t['cols'])*.2
    hydro=json.loads((APP/'data/hydrography.js').read_text(encoding='utf-8').removeprefix('window.XSHydroData=').strip().removesuffix(';'))
    def height(x,z):
        fx=(x-t['minX'])/32-.5;fz=(z-t['minZ'])/32-.5;ix=math.floor(fx);iz=math.floor(fz);u=fx-ix;v=fz-iz
        return max(.6,float((heights[iz,ix]*(1-u)+heights[iz,ix+1]*u)*(1-v)+(heights[iz+1,ix]*(1-u)+heights[iz+1,ix+1]*u)*v))
    utm=osr.SpatialReference();utm.ImportFromEPSG(32651);utm.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
    def raster(geoms,bounds,step,all_touched=False):
        x0,z0,x1,z1=bounds;cols=round((x1-x0)/step);rows=round((z1-z0)/step);r=gdal.GetDriverByName('MEM').Create('',cols,rows,1,gdal.GDT_Byte);r.SetGeoTransform([ox+x0,step,0,oy-z0,0,-step]);r.SetProjection(utm.ExportToWkt());v=ogr.GetDriverByName('Memory').CreateDataSource('');l=v.CreateLayer('f',srs=utm)
        for g in geoms:
            f=ogr.Feature(l.GetLayerDefn());f.SetGeometry(g);l.CreateFeature(f)
        if geoms:gdal.RasterizeLayer(r,[1],l,burn_values=[1],options=['ALL_TOUCHED=TRUE'] if all_touched else [])
        return r.ReadAsArray()>0
    package=ogr.Open(str(DATA/'working/xishan_sources_utm51n.gpkg'),0);f=package.GetLayerByName('main_island').GetNextFeature();island=f.GetGeometryRef().Clone()
    roads=[];paths=[];road_geoms=[];wood=[];residential=[];water_geoms=[];religious=None
    for f in package.GetLayerByName('osm_land_water'):
        p=json.loads(f.GetField('properties_json'));g=f.GetGeometryRef()
        if p.get('natural')=='wood' or p.get('landuse')=='forest':wood.append(g.Clone())
        if p.get('landuse')=='residential':residential.append(g.Clone())
        if f.GetField('source_id')=='way/1151370383':religious=g.Clone()
    for f in package.GetLayerByName('hydro_areas'):water_geoms.append(f.GetGeometryRef().Clone())
    for f in package.GetLayerByName('hydro_waterways'):
        p=json.loads(f.GetField('properties_json'));water_geoms.append(f.GetGeometryRef().Buffer(p['widthMetres']/2))
    village_zone=next(g for g in residential if g.Contains(point(-184,4730,ox,oy))).Buffer(24)
    widths={r['id']:r['width'] for r in geo['roads']}
    for f in package.GetLayerByName('osm_roads'):
        g=f.GetGeometryRef();en=g.GetEnvelope()
        if en[1]<ox+CONTEXT[0] or en[0]>ox+CONTEXT[2] or en[3]<oy-CONTEXT[3] or en[2]>oy-CONTEXT[1]:continue
        p=json.loads(f.GetField('properties_json'));kind=p.get('highway');identity=f.GetField('source_id');width=widths.get(identity,1.6);roads.append((identity,g.Clone(),width,kind));road_geoms.append(g.Buffer(width/2+1.6))
        if kind not in ['footway','path','steps'] or not g.Intersects(village_zone):continue
        for i,line in enumerate(parts(g.Intersection(village_zone),'LINESTRING')):
            if line.Length()<1:continue
            points=[[round(p[0]-ox,2),round(oy-p[1],2)] for p in line.GetPoints()]
            bridge=p.get('bridge') not in [None,'no']
            paths.append({'id':f'{identity}:mingyuewan:{i}','sourceId':identity,'kind':kind,'points':points,'width':width,'stone':True,'walkway':True,'bridge':bridge,'deckHeight':q(max(height(x,z) for x,z in [points[0],points[-1]])+.4) if bridge else None})
    l=package.GetLayerByName('overture_buildings');l.SetSpatialFilterRect(ox+CORE[0],oy-CORE[3],ox+CORE[2],oy-CORE[1]);buildings=[];source_features=[];seen=[];rejected=[]
    for f in l:
        g=f.GetGeometryRef().Clone();c=g.Centroid();cx=c.GetX()-ox;cz=oy-c.GetY();identity=f.GetField('source_id');p=json.loads(f.GetField('properties_json'))
        if not(CORE[0]<=cx<CORE[2] and CORE[1]<=cz<CORE[3]) or g.GetArea()<12 or not g.IsValid():continue
        if any(g.Intersects(old) and area_overlap(g,old)/min(g.GetArea(),old.GetArea())>.86 for old in seen):rejected.append({'id':identity,'reason':'duplicate footprint'});continue
        seen.append(g.Clone());rr=rings(g,ox,oy);hull=g.ConvexHull();points=np.array([[p[0]-ox,oy-p[1]] for p in hull.GetGeometryRef(0).GetPoints()[:-1]])
        choices=[]
        for i in range(len(points)):
            d=points[(i+1)%len(points)]-points[i];a=math.atan2(d[1],d[0]);cs=math.cos(a);sn=math.sin(a);u=points[:,0]*cs+points[:,1]*sn;v=-points[:,0]*sn+points[:,1]*cs;w=float(u.max()-u.min());dep=float(v.max()-v.min());choices.append((w*dep,a,float((u.max()+u.min())/2),float((v.max()+v.min())/2),w,dep))
        area,a,u,v,w,dep=min(choices,key=lambda r:r[0])
        if dep>w:a+=math.pi/2;cs=math.cos(a);sn=math.sin(a);u2=points[:,0]*cs+points[:,1]*sn;v2=-points[:,0]*sn+points[:,1]*cs;u=float((u2.max()+u2.min())/2);v=float((v2.max()+v2.min())/2);w,dep=dep,w
        cs=math.cos(a);sn=math.sin(a);x=u*cs-v*sn;z=u*sn+v*cs;local=[[[q((px-x)*cs+(pz-z)*sn),q(-(px-x)*sn+(pz-z)*cs)] for px,pz in ring] for ring in rr]
        samples=[height(px,pz) for ring in rr for px,pz in ring];base=q(float(np.median(samples)))
        floors=int(p.get('num_floors') or (1 if hash01(round(x),round(z),91)<.54 else 2));floors=max(1,min(2,floors))
        nearest=min(roads,key=lambda r:g.Distance(r[1]));line=nearest[1];lp=min(line.GetPoints(),key=lambda p:(p[0]-ox-x)**2+(oy-p[1]-z)**2);to_road_v=-(lp[0]-ox-x)*sn+(oy-lp[1]-z)*cs;front=1 if to_road_v>=0 else -1
        b={'id':identity,'source':'Overture 2026-11-18.0','rings':rr,'localRings':local,'x':round(x,2),'z':round(z,2),'angle':round(a,7),'width':round(w,2),'depth':round(dep,2),'sourceArea':round(g.GetArea(),2),'rectangularity':round(g.GetArea()/area,4),'base':base,'floors':floors,'heightBasis':'source floor count' if p.get('num_floors') else 'one/two-storey regional design; source height and floors missing','front':front,'nearestRoad':nearest[0],'index':len(buildings)+1,'_geom':g}
        buildings.append(b);source_features.append({'type':'Feature','geometry':json.loads(g.ExportToJson()),'properties':{k:v for k,v in b.items() if not k.startswith('_') and k not in ['rings','localRings']}})
    osm_places=load(DATA/'osm/raw/places.json')['elements']
    wgs=osr.SpatialReference();wgs.ImportFromEPSG(4326);wgs.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER);tx=osr.CoordinateTransformation(wgs,utm)
    poi=[]
    for entry in osm_places:
        kind=entry.get('tags',{}).get('amenity')
        if entry['type']!='node' or kind not in ['cafe','restaurant']:continue
        x,y,_=tx.TransformPoint(entry['lon'],entry['lat']);x,z=x-ox,oy-y
        if CORE[0]<=x<CORE[2] and CORE[1]<=z<CORE[3]:
            poi.append({'id':f"node/{entry['id']}",'role':'food','kind':kind,'point':[x,z]})
    design=design_site(buildings,roads,paths,island,raster,height,hydro,religious,poi,lambda x,z:point(x,z,ox,oy),(ox,oy))
    body_geoms=[b['_geom'] for b in buildings]
    # Independent 4m cover display: exact exclusions precede vegetation candidates.
    bounds=CONTEXT;cols=round((bounds[2]-bounds[0])/4);rows=round((bounds[3]-bounds[1])/4)
    cover=gdal.Warp('',str(DATA/'derived/cover_candidates_20m.tif'),format='MEM',dstSRS='EPSG:32651',outputBounds=[ox+bounds[0],oy-bounds[3],ox+bounds[2],oy-bounds[1]],width=cols,height=rows,resampleAlg='near').ReadAsArray().astype('uint8')
    land=raster([island],bounds,4);wood_mask=raster(wood,bounds,4);res_mask=raster(residential,bounds,4);wet_mask=raster(water_geoms,bounds,4,True);roads_mask=raster(road_geoms,bounds,4,True)
    l.SetSpatialFilterRect(ox+bounds[0],oy-bounds[3],ox+bounds[2],oy-bounds[1]);l.ResetReading()
    building_mask=raster([f.GetGeometryRef().Buffer(3.2) for f in l],bounds,4,True)
    constraints=np.where(res_mask,7,cover).astype('uint8');constraints[wood_mask&np.isin(cover,[1,2])&~res_mask]=1;constraints[roads_mask]=5;constraints[wet_mask|~land]=6
    shore=raster([island],SHORE,STEP)
    def at(a,x,z):
        ix=int((x-bounds[0])//4);iz=int((z-bounds[1])//4);return a[iz,ix] if 0<=ix<cols and 0<=iz<rows else 0
    trees=[];ground=[]
    for iz,z in enumerate(range(bounds[1]+8,bounds[3]-8,12)):
        for ix,x in enumerate(range(bounds[0]+8,bounds[2]-8,12)):
            px=q(x+(hash01(ix,iz,27)-.5)*9);pz=q(z+(hash01(ix,iz,31)-.5)*9);kind=int(at(constraints,px,pz));r=hash01(ix,iz,97);edge=min(px-bounds[0],bounds[2]-px,pz-bounds[1],bounds[3]-pz);density=min(1,edge/110)*{1:.84,2:.13,3:.035,7:.36}.get(kind,0)
            if r>density or at(building_mask,px,pz) or at(roads_mask,px,pz) or at(wet_mask,px,pz) or not at(land,px,pz):continue
            species=('loquat' if hash01(ix,iz,19)<.6 else 'deciduous') if kind==7 else ['evergreen','camphor','pine','deciduous'][min(3,int(hash01(ix,iz,73)*4))]
            trees.append({'x':px,'z':pz,'kind':species,'scale':round(.8+hash01(ix,iz,301)*.5,2),'rotation':round(hash01(ix,iz,501)*math.pi*2,3)})
    for iz,z in enumerate(range(bounds[1]+3,bounds[3]-3,9)):
        for ix,x in enumerate(range(bounds[0]+3,bounds[2]-3,9)):
            if hash01(ix,iz,713)>.20:continue
            px=q(x+(hash01(ix,iz,63)-.5)*6);pz=q(z+(hash01(ix,iz,71)-.5)*6);kind=int(at(constraints,px,pz))
            if kind not in [1,2,3,7] or at(building_mask,px,pz) or at(roads_mask,px,pz) or at(wet_mask,px,pz) or not at(land,px,pz):continue
            ground.append({'x':px,'z':pz,'kind':'litter' if kind==1 else 'grass' if hash01(ix,iz,433)<.85 else 'shrub','rotation':round(hash01(ix,iz,41)*math.pi*2,3)})
    # OSM supplies the jetty centreline. Its width and deck height remain design values.
    pier=None
    for e in osm_places:
        if e['type']=='way' and e['id']==805387775:
            points=[]
            for p in e['geometry']:
                x,y,_=tx.TransformPoint(p['lon'],p['lat']);points.append([round(x-ox,2),round(oy-y,2)])
            end=np.array(points[-1]);direction=end-np.array(points[-2]);direction/=np.linalg.norm(direction);approach=None
            for distance in np.arange(1,23):
                p=end+direction*distance
                if island.Contains(point(*p,ox,oy)) and island.Boundary().Distance(point(*p,ox,oy))>2.5:approach=[points[-1],[round(float(v),2) for v in p]];break
            pier={'id':'way/805387775','kind':'pier','points':points,'approach':approach,'width':3.2,'bridge':True,'pier':True,'stone':True,'deckHeight':1.2,'identity':'OSM jetty centreline with designed width, deck and shore connection'}
    # A few open gaps framed by parallel source buildings can support a small stone court.
    courts=[]
    for a in sorted(buildings,key=lambda b:math.hypot(b['x']+245,b['z']-4750)):
        if len(courts)>=3:break
        if not(a.get('door') and a['sourceArea']>40):continue
        cs,sn=math.cos(a['angle']),math.sin(a['angle'])
        for b in buildings:
            if b is a or not b.get('door') or b['sourceArea']<40 or abs(a['base']-b['base'])>.8:continue
            if abs(math.sin(a['angle']-b['angle']))>.16:continue
            dx,dz=b['x']-a['x'],b['z']-a['z'];u=dx*cs+dz*sn;v=-dx*sn+dz*cs;gap=abs(v)-(a['depth']+b['depth'])/2
            if abs(u)>2.4 or not 3.8<gap<9.5:continue
            center=[a['x']+cs*u/2-sn*v/2,a['z']+sn*u/2+cs*v/2];width=q(min(a['width'],b['width'])*.55);depth=q((gap-1.4)*.72)
            corners=[[ox+center[0]+cs*x-sn*z,oy-(center[1]+sn*x+cs*z)] for x,z in [(-width/2,-depth/2),(width/2,-depth/2),(width/2,depth/2),(-width/2,depth/2)]];corners.append(corners[0]);g=ogr.CreateGeometryFromJson(json.dumps({'type':'Polygon','coordinates':[corners]}))
            if any(math.hypot(c['x']-center[0],c['z']-center[1])<15 for c in courts) or any(g.Distance(other)<.35 for other in body_geoms+road_geoms+water_geoms):continue
            courts.append({'x':round(center[0],2),'z':round(center[1],2),'angle':a['angle'],'width':width,'depth':depth,'near':[a['id'],b['id']],'identity':'designed stone court between source footprints'});break
    public=[{k:v for k,v in b.items() if not k.startswith('_')} for b in buildings]
    stats={'sourceFootprints':len(public),'doors':sum('door' in b for b in buildings),'connectedEntrances':design['entranceSummary'].get('connected to mapped lane',0),'accessPaths':len(design['accessPaths']),'trees':len(trees),'groundClumps':len(ground),'stoneLanes':len(set(r['sourceId'] for r in paths)),'courts':len(courts),'padChunks':len(design['pads']),'padCells':design['padCells'],'lamps':len(design['facilities']['lamps']),'railSpans':len(design['facilities']['rails']),'plantPatches':len(design['waterPlants']),'coverageAreaSquareKm':(CONTEXT[2]-CONTEXT[0])*(CONTEXT[3]-CONTEXT[1])/1e6}
    result={'version':'mingyuewan-2','bounds':CONTEXT,'core':CORE,'buildings':public,'cover':{'minX':bounds[0],'minZ':bounds[1],'cols':cols,'rows':rows,'step':4,'values':b64(constraints,'uint8')},'shore':{'minX':SHORE[0],'minZ':SHORE[1],'cols':shore.shape[1],'rows':shore.shape[0],'step':STEP,'values':b64(shore,'uint8')},'trees':trees,'ground':ground,'lanes':paths,'pier':pier,'courts':courts,'stats':stats,'anchors':{'village':[-240,4765],'street':[-270,4760],'shore':[-365,4878],'forest':[70,4430]},**design}
    refs=ROOT/'西山岛_资料储备/2026-12-01_明月湾/sources.json'
    inputs=[DATA/'overture/buildings_bbox_2026-11-18.0.geojson.gz',DATA/'osm/raw/roads.json',DATA/'osm/raw/land_water.json',DATA/'osm/raw/places.json',DATA/'derived/cover_candidates_20m.tif',APP/'data/geography.js',APP/'data/hydrography.js',refs]
    manifest={'generatedUTC':dt.datetime.now(dt.timezone.utc).isoformat(),'scope':'Mingyuewan core source footprints and a bounded vegetation and cover study area','stats':stats,'bounds':CONTEXT,'core':CORE,'shoreBounds':SHORE,'sources':[{'path':str(p.relative_to(ROOT)).replace('\\','/'),'sha256':sha(p)} for p in inputs],'designPolicies':{'buildings':'Source footprints, positions and principal axes. One or two storeys and regional facade types are used where source attributes are absent.','pads':'2m terrain cells follow the median DSM height at each footprint with a 0.6m apron.','vegetation':'Regional tree types are placed inside cover candidates after applying water, road and footprint exclusions.','cover':'4m display sampling of 20m optical candidates with OSM wood, residential, road and water constraints. Crop identification requires parcel evidence.','courtyards':'Paired source footprints frame designed stone courts.','shore':'Existing island polygon sampled at 2m around the village and pier.','pier':pier['identity'] if pier else None},'coverCandidateCells':{str(i):int(np.count_nonzero(constraints==i)) for i in range(8)},'courts':courts,'lanes':paths,'pier':pier,'excluded':rejected,'referenceReview':[{'path':'images/mingyuewan-history-01.png','observations':['clustered roofs','continuous wooded hills','shore road and jetty']},{'path':'images/mingyuewan-history-06.png','observations':['granite paving','white walls','stone footings','fruit-tree enclosure']},{'path':'images/mingyuewan-history-07.png','observations':['narrow shaded lane','garden fruit trees','stone paving']}],'nextEvidence':'Individual heritage facades, measured heights, ancient-tree position and form, and named crop parcels.'}
    manifest.update(entranceSummary=design['entranceSummary'],roleSummary=design['roleSummary'],bankFacts=design['bankFacts'],waterLevels=design['waterLevels'],waterPlants=design['waterPlants'],facilities=design['facilities'])
    manifest['designPolicies'].update(
        buildings='Source footprints and axes. OSM food POIs associated to a nearby unambiguous footprint; the religious precinct informs typological hall treatment. Residence and ancillary styles are design where use is unknown.',
        pads='Dry cells under source volumes follow floors set near door landings. An adjacent band blends floor heights back into natural terrain and locally grades the lake and channel margins.',
        entry='Each clear facade landing is routed around source footprints and wet cells to a mapped road or lane. Small stone or earth paths are designed links; shared walls and unresolved access are explicitly recorded.',
        banks='Connected source-defined canal and water polygon share the model lake level; their source masks remain unchanged. Nearby dry cells receive graded shelves and short path-facing stone sections.',
        waterfront='Plant patches, lamps and rails are selectively placed; photographs inform typology rather than individual positions. One plant form per patch.')
    manifest['referenceReview'].extend([
        {'path':'images/mingyuewan-history-03.png','observations':['stone-faced water edge','timber lattice window','open walking edge with occasional rails']},
        {'url':'https://dfzb.suzhou.gov.cn/dfzb/fzxh/201001/bcdd235ed7c84dcfa413c2c2d239fffc.shtml','observations':['brick entrance gates','different hall entrances','granite jetty']},
        {'url':'https://www.suzhou.gov.cn/szsrmzf/zfwj/202303/7b4338c3980e406a8e6bcc9d3123acba.shtml','observations':['traditional building groups include halls and an ancestral shrine; individual outlines are not identified by this list']}])
    save(OUT/'detail-specs.json',[{k:b.get(k) for k in ['id','facade','role','roleBasis','width','depth','floors','base','door','entranceStatus']} for b in public])
    subprocess.run(['node','scripts/build_xishan_assets.cjs','--mingyuewan'],cwd=ROOT,check=True)
    for feature,house in zip(source_features,public):
        feature['properties'].update({k:v for k,v in house.items() if k not in ['rings','localRings']})
    (APP/'data/mingyuewan.js').write_text('window.XSMingyuewanData='+json.dumps(result,ensure_ascii=False,separators=(',',':'))+';\n',encoding='utf-8')
    save(OUT/'manifest.json',manifest);save(OUT/'source_buildings_utm51n.geojson',{'type':'FeatureCollection','crs':{'type':'name','properties':{'name':'EPSG:32651'}},'features':source_features})
    package=None;catalog=load(DATA/'catalog.json');catalog['mingyuewan']={'manifest':'derived/mingyuewan/manifest.json',**stats,'identity':'source-positioned village massing and representative typological houses'};save(DATA/'catalog.json',catalog);(DATA/'catalog.js').write_text('window.XSCatalog='+json.dumps(catalog,ensure_ascii=False,separators=(',',':'))+';\n',encoding='utf-8')
    print(json.dumps({'passed':True,'stats':stats,'bytes':(APP/'data/mingyuewan.js').stat().st_size},ensure_ascii=False),flush=True)

if __name__=='__main__':sys.stdout.reconfigure(encoding='utf-8');main()
