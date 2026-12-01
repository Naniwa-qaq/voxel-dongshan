"""Build the island's internal OSM hydrography without changing source snapshots.

The 2m raster is a display grid. Widths without OSM tags and water elevations
derived from the existing DSM are design values, retained separately from tags.
"""
from __future__ import annotations
import base64, collections, datetime as dt, hashlib, json, math, re, sys
from pathlib import Path
import xml.etree.ElementTree as ET
import numpy as np
from osgeo import gdal, ogr, osr

gdal.UseExceptions(); ogr.UseExceptions()
ROOT=Path(__file__).resolve().parents[1]; DATA=ROOT/'西山岛_数据'; APP=ROOT/'西山岛_场景'
STEP=2; CHUNK=256; N=CHUNK//STEP

def load(p): return json.loads(p.read_text(encoding='utf-8-sig'))
def save(p,v): p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def digest(p): return hashlib.sha256(p.read_bytes()).hexdigest()
def relative(p): return str(p.relative_to(ROOT)).replace('\\','/')
def quantize(v): return round(float(v)*5)/5
def hydro(t): return t.get('natural')=='water' or t.get('landuse') in ['reservoir','basin'] or t.get('waterway') in ['river','stream','canal','drain','ditch','riverbank'] or t.get('water') in ['pond','lake','reservoir','canal','basin']

def main():
    geo=json.loads((APP/'data/geography.js').read_text(encoding='utf-8').removeprefix('window.XSGeography=').rstrip().removesuffix(';'))
    ox,oy=geo['originUTM']; grid=geo['terrain']; heights=np.frombuffer(base64.b64decode(grid['heights']),dtype='<i2').reshape(grid['rows'],grid['cols']).astype('float32')*grid['heightQuantum']
    def height(x,z):
        fx=(np.asarray(x)-grid['minX'])/grid['step']-.5; fz=(np.asarray(z)-grid['minZ'])/grid['step']-.5
        ix=np.clip(np.floor(fx).astype('int32'),0,grid['cols']-2); iz=np.clip(np.floor(fz).astype('int32'),0,grid['rows']-2); tx=np.clip(fx-ix,0,1); tz=np.clip(fz-iz,0,1)
        return np.maximum(.6,(heights[iz,ix]*(1-tx)+heights[iz,ix+1]*tx)*(1-tz)+(heights[iz+1,ix]*(1-tx)+heights[iz+1,ix+1]*tx)*tz)
    wgs=osr.SpatialReference();wgs.ImportFromEPSG(4326);wgs.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
    utm=osr.SpatialReference();utm.ImportFromEPSG(32651);utm.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER); tx=osr.CoordinateTransformation(wgs,utm)
    source=ogr.Open(str(DATA/'working/xishan_sources_utm51n.gpkg'),0); f=source.GetLayerByName('main_island').GetNextFeature(); island=f.GetGeometryRef().Clone(); f=source.GetLayerByName('lake_context').GetNextFeature(); lake=f.GetGeometryRef().Clone(); source=None
    nodes={}; ways={}; relations={}; sources=[]
    for receipt in load(DATA/'osm/map-acquisition.json')['tiles']:
        p=DATA/'osm/raw'/receipt['file']; sources.append({'path':relative(p),'sha256':digest(p)})
        for e in ET.parse(p).getroot():
            if e.tag not in ['node','way','relation']: continue
            ident=int(e.attrib['id']); t={v.attrib['k']:v.attrib['v'] for v in e.findall('tag')}
            if e.tag=='node': nodes[ident]=(float(e.attrib['lon']),float(e.attrib['lat']))
            elif e.tag=='way': ways[ident]={'nodes':[int(n.attrib['ref']) for n in e.findall('nd')],'tags':t,'version':e.attrib.get('version')}
            else: relations[ident]={'members':[(m.attrib['type'],int(m.attrib['ref']),m.attrib.get('role','')) for m in e.findall('member')],'tags':t,'version':e.attrib.get('version')}
    def ring_parts(parts):
        pending=[list(p) for p in parts]; rings=[]
        while pending:
            current=pending.pop()
            while current[0]!=current[-1]:
                found=False
                for i,p in enumerate(pending):
                    if current[-1]==p[0]: current+=p[1:]
                    elif current[-1]==p[-1]: current+=list(reversed(p))[1:]
                    elif current[0]==p[-1]: current=p[:-1]+current
                    elif current[0]==p[0]: current=list(reversed(p))[:-1]+current
                    else: continue
                    pending.pop(i);found=True;break
                if not found: raise ValueError('unclosed member chain')
            if len(current)>=4:rings.append(current)
        return rings
    def to_utm(coords,polygon=False):
        obj={'type':'Polygon' if polygon else 'LineString','coordinates':[coords] if polygon else coords}; g=ogr.CreateGeometryFromJson(json.dumps(obj));g.Transform(tx);return g
    unresolved=[]; consumed=set(); assembled=[]
    for ident,r in relations.items():
        if ident==1126533 or not hydro(r['tags']) or r['tags'].get('type')!='multipolygon':continue
        try:
            outer=[];inner=[];members=[]
            for typ,ref,role in r['members']:
                if typ!='way':raise ValueError('nested or non-way member')
                if ref not in ways:raise ValueError('missing member way')
                ids=ways[ref]['nodes']
                if not all(n in nodes for n in ids):raise ValueError('missing member node')
                (inner if role=='inner' else outer).append(ids);members.append(ref)
            outers=ring_parts(outer);inners=ring_parts(inner);multi=ogr.Geometry(ogr.wkbMultiPolygon)
            polygons=[to_utm([nodes[n] for n in ring],True) for ring in outers]
            for ring in inners:
                hole=to_utm([nodes[n] for n in ring],True);pt=hole.PointOnSurface()
                containers=[p for p in polygons if p.Contains(pt)]
                if not containers:raise ValueError('unmatched inner ring')
                min(containers,key=lambda p:p.GetArea()).AddGeometry(hole.GetGeometryRef(0))
            for p in polygons:multi.AddGeometry(p)
            if multi.IsEmpty() or not multi.IsValid():raise ValueError('invalid assembled polygon')
            assembled.append((f'relation/{ident}',r['tags'],multi,[f'way/{v}' for v in members]));consumed.update(members)
        except (ValueError,RuntimeError) as exc:unresolved.append({'id':f'relation/{ident}','reason':str(exc)})
    candidates=assembled[:]
    for ident,r in ways.items():
        if ident in consumed or not hydro(r['tags']):continue
        ids=r['nodes']
        if len(ids)<2 or not all(n in nodes for n in ids):continue
        t=r['tags'];closed=ids[0]==ids[-1] and len(ids)>=4;area=closed and (t.get('natural')=='water' or t.get('water') or t.get('landuse') in ['reservoir','basin'] or t.get('waterway')=='riverbank') and t.get('area')!='no'
        candidates.append((f'way/{ident}',t,to_utm([nodes[n] for n in ids],area),[]))
    records=[]; excluded=[]
    for ident,t,g,members in candidates:
        if not g.IsValid():g=g.MakeValid()
        if not g.Intersects(island):continue
        is_area=ogr.GT_Flatten(g.GetGeometryType()) in [ogr.wkbPolygon,ogr.wkbMultiPolygon]
        clipped=g.Intersection(island)
        if clipped.IsEmpty() or (is_area and clipped.GetArea()<1) or (not is_area and clipped.Length()<1):continue
        if t.get('covered')=='yes' or t.get('tunnel') not in [None,'no']:
            excluded.append({'id':ident,'reason':'covered or tunnel waterway; no open surface','tags':t});continue
        kind=t.get('water') or ('reservoir' if t.get('landuse')=='reservoir' else 'basin' if t.get('landuse')=='basin' else 'water') if is_area else t.get('waterway','stream')
        width=None; width_basis=None
        if not is_area:
            text=str(t.get('width',''));match=re.fullmatch(r'\s*(\d+(?:\.\d+)?)\s*(m|ft)?\s*',text)
            width=float(match[1])*(.3048 if match[2]=='ft' else 1) if match else {'river':8,'canal':4,'stream':2.4,'drain':1.6,'ditch':1.2}.get(kind,2.4)
            width=max(.6,min(40,width));width_basis='OSM width tag' if match else 'typological design width'
        footprint=clipped.Clone() if is_area else clipped.Buffer(width/2).Intersection(island)
        en=footprint.GetEnvelope();x0=math.floor((en[0]-ox)/STEP)*STEP;z0=math.floor((oy-en[3])/STEP)*STEP;x1=math.ceil((en[1]-ox)/STEP)*STEP;z1=math.ceil((oy-en[2])/STEP)*STEP
        cols=(x1-x0)//STEP;rows=(z1-z0)//STEP
        if cols<1 or rows<1:continue
        raster=gdal.GetDriverByName('MEM').Create('',cols,rows,1,gdal.GDT_Byte);raster.SetGeoTransform([ox+x0,STEP,0,oy-z0,0,-STEP]);raster.SetProjection(utm.ExportToWkt())
        vector=ogr.GetDriverByName('Memory').CreateDataSource('');layer=vector.CreateLayer('water',srs=utm);f=ogr.Feature(layer.GetLayerDefn());f.SetGeometry(footprint);layer.CreateFeature(f);gdal.RasterizeLayer(raster,[1],layer,burn_values=[1],options=['ALL_TOUCHED=TRUE'] if not is_area else []);wet=raster.ReadAsArray()>0
        iz,ix=np.nonzero(wet)
        if not len(ix):excluded.append({'id':ident,'reason':'below 2m display sampling; source geometry retained','tags':t});continue
        sample=height(x0+(ix+.5)*STEP,z0+(iz+.5)*STEP);low,median=np.percentile(sample,[10,50]);connected=is_area and (g.Intersection(lake).GetArea()>1 or g.Distance(island.Boundary())<.1)
        level=.025 if connected else quantize(max(.2,low-.4)) if is_area else None
        center=clipped.PointOnSurface() if is_area else footprint.PointOnSurface()
        record={'id':ident,'name':t.get('name'),'kind':kind,'geometryType':'area' if is_area else 'line','members':members,'sourceTags':t,'sourceAreaSquareMetres':round(clipped.GetArea(),2) if is_area else None,'sourceLengthMetres':round(clipped.Length(),2) if not is_area else None,'widthMetres':width,'widthBasis':width_basis,'level':level,'levelBasis':'connected Taihu design level' if connected else '10th percentile of displayed source DSM minus 0.4m; design, not surveyed level' if is_area else 'local source DSM minus 0.4m, quantised to 0.2m; design stream profile','sampleDSM10':round(float(low),2),'sampleDSM50':round(float(median),2),'center':[round(center.GetX()-ox,2),round(oy-center.GetY(),2)],'bounds':[x0,z0,x1,z1],'displayAreaSquareMetres':int(wet.sum())*STEP*STEP,'_geometry':clipped,'_footprint':footprint,'_wet':wet,'_x0':x0,'_z0':z0}
        records.append(record)
    # Corridors first; actual water polygons own overlaps and their horizontal level.
    records.sort(key=lambda r:(r['geometryType']=='area',-(r['sourceAreaSquareMetres'] or 0),r['id']))
    chunks={}
    for fid,r in enumerate(records,1):
        r['index']=fid;iz,ix=np.nonzero(r['_wet']);gx=(r['_x0']//STEP+ix);gz=(r['_z0']//STEP+iz);cx=np.floor_divide(gx,N);cz=np.floor_divide(gz,N)
        for kx,kz in set(zip(cx.tolist(),cz.tolist())):
            key=(kx*CHUNK,kz*CHUNK)
            if key not in chunks:chunks[key]=np.zeros((N,N),dtype='uint16')
            pick=(cx==kx)&(cz==kz);chunks[key][gz[pick]%N,gx[pick]%N]=fid
    packed=[]
    for (x,z),array in sorted(chunks.items()):
        a=array.ravel();change=np.r_[True,a[1:]!=a[:-1]];starts=np.flatnonzero(change);ends=np.r_[starts[1:],len(a)];runs=[]
        for start,end in zip(starts,ends):
            if a[start]:runs.extend([int(start),int(end-start),int(a[start])])
        packed.append({'x':x,'z':z,'runs':base64.b64encode(np.array(runs,dtype='<u2').tobytes()).decode('ascii')})
    public=[{k:v for k,v in r.items() if not k.startswith('_')} for r in records]
    anchor_rules=[('reservoir','水库',lambda r:r['kind']=='reservoir'),('ponds','南部塘群',lambda r:r['geometryType']=='area' and r['center'][1]>3000),('canal','河渠',lambda r:r['geometryType']=='line' and r['kind']=='canal' and r['center'][1]>2000 and 300<(r['sourceLengthMetres'] or 0)<2000),('hillpond','山塘',lambda r:r['geometryType']=='area' and r['kind']!='reservoir' and r['level'] and r['level']>15)]
    anchors=[]
    for key,label,predicate in anchor_rules:
        matches=sorted([r for r in records if predicate(r)],key=lambda r:-(r['sourceAreaSquareMetres'] or r['sourceLengthMetres'] or 0))
        if matches:
            r=matches[0];anchors.append({'key':key,'label':label,'feature':r['id'],'point':r['center'],'level':r['level'],'bounds':r['bounds']})
    stats={'areaFeatures':sum(r['geometryType']=='area' for r in records),'linearFeatures':sum(r['geometryType']=='line' for r in records),'assembledRelations':sum(r['id'].startswith('relation/') for r in records),'chunks':len(chunks),'wetCells':sum(int(np.count_nonzero(v)) for v in chunks.values()),'wetAreaSquareMetres':sum(int(np.count_nonzero(v)) for v in chunks.values())*STEP*STEP,'sourceAreaSquareMetres':sum(r['sourceAreaSquareMetres'] or 0 for r in records),'sourceLineMetres':sum(r['sourceLengthMetres'] or 0 for r in records)}
    result={'version':'xishan-hydrography-1','step':STEP,'chunkSize':CHUNK,'originUTM':geo['originUTM'],'features':public,'chunks':packed,'anchors':anchors,'stats':stats,'displayPrecision':'2m shore grid / 0.2m height grid; source positions retained separately','waterLevelPolicy':'Designed from the existing displayed DSM, not contemporary measured water levels.'}
    (APP/'data/hydrography.js').write_text('window.XSHydroData='+json.dumps(result,ensure_ascii=False,separators=(',',':'))+';\n',encoding='utf-8')
    manifest={k:v for k,v in result.items() if k!='chunks'};manifest.update({'generatedUTC':dt.datetime.now(dt.timezone.utc).isoformat(),'sources':sources,'unassembledRelations':unresolved,'excluded':excluded,'overlapPolicy':'Water-area polygons override line corridors; members of successfully assembled multipolygons are not counted again.','rendering':'Terrain subdivides only around water boundaries; flat ponds/reservoirs and terraced stream beds have solid voxel banks.'})
    save(DATA/'derived/hydrography-manifest.json',manifest)
    save(DATA/'derived/hydrography_source_utm51n.geojson',{'type':'FeatureCollection','crs':{'type':'name','properties':{'name':'EPSG:32651'}},'features':[{'type':'Feature','geometry':json.loads(r['_geometry'].ExportToJson()),'properties':p} for r,p in zip(records,public)]})
    package=ogr.Open(str(DATA/'working/xishan_sources_utm51n.gpkg'),1)
    for name,predicate in [('hydro_areas',lambda r:r['geometryType']=='area'),('hydro_waterways',lambda r:r['geometryType']=='line')]:
        if package.GetLayerByName(name):package.DeleteLayer(name)
        layer=package.CreateLayer(name,srs=utm);layer.CreateField(ogr.FieldDefn('source_id',ogr.OFTString));layer.CreateField(ogr.FieldDefn('properties_json',ogr.OFTString));layer.StartTransaction()
        for r,p in zip(records,public):
            if not predicate(r):continue
            f=ogr.Feature(layer.GetLayerDefn());f.SetGeometry(r['_geometry']);f.SetField('source_id',r['id']);f.SetField('properties_json',json.dumps(p,ensure_ascii=False));layer.CreateFeature(f)
        layer.CommitTransaction()
    package=None
    catalog=load(DATA/'catalog.json');catalog['hydrography']={'manifest':'derived/hydrography-manifest.json',**stats,'displayStepMetres':STEP,'waterLevelsAreDesignValues':True};save(DATA/'catalog.json',catalog);(DATA/'catalog.js').write_text('window.XSCatalog='+json.dumps(catalog,ensure_ascii=False,separators=(',',':'))+';\n',encoding='utf-8')
    print(json.dumps({'passed':True,'stats':stats,'anchors':anchors,'unassembledRelations':len(unresolved),'runtimeBytes':(APP/'data/hydrography.js').stat().st_size},ensure_ascii=False),flush=True)

if __name__=='__main__':
    sys.stdout.reconfigure(encoding='utf-8');main()
