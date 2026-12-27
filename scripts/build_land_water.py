"""Restore omitted source waterways and a mainland context, without touching sources.

Run with the local GDAL Python. All geometry uses the existing G/C transform.
Widths, shallow bank sections and water elevations are display design, not survey.
"""
import copy, json, math, sys
from pathlib import Path
from osgeo import ogr, gdal, osr
import numpy as np
from scipy.ndimage import gaussian_filter, median_filter

ogr.UseExceptions(); gdal.UseExceptions(); osr.UseExceptions()
ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / '东山镇_重制版'
D = json.loads((OUT/'data/unified-map.json').read_text(encoding='utf-8'))
P = json.loads((OUT/'data/poi-expansion.json').read_text(encoding='utf-8'))
M = D['geographic']['designTransform']; OX, OY = D['geographic']['originUTM51N']

def interp(v, a, b):
    i = next((i for i in range(1,len(a)) if v <= a[i]),len(a)-1)
    return b[i-1]+(b[i]-b[i-1])*(v-a[i-1])/(a[i]-a[i-1])
def mapped(x,y): return [round(interp(x-OX,M['sourceX'],M['designX']),2),round(interp(OY-y,M['sourceZ'],M['designZ']),2)]
def poly(points):
    r=ogr.Geometry(ogr.wkbLinearRing)
    for x,z in points+[points[0]]:r.AddPoint_2D(x,z)
    p=ogr.Geometry(ogr.wkbPolygon);p.AddGeometry(r);return p
def rect(b,pad=0):return poly([[b['minX']-pad,b['minZ']-pad],[b['maxX']+pad,b['minZ']-pad],[b['maxX']+pad,b['maxZ']+pad],[b['minX']-pad,b['maxZ']+pad]])
def lines(g):
    if g.IsEmpty(): return
    if g.GetGeometryName()=='LINESTRING':yield g
    else:
        for i in range(g.GetGeometryCount()):yield from lines(g.GetGeometryRef(i))

def route_rectangle(points, envelope):
    """Preserve both source sides and route only the displayed crossing round a parcel."""
    x0,x1,z0,z1=envelope;w=x1-x0;h=z1-z0;per=2*(w+h)
    def projected(p):
        x,z=p
        if not x0<x<x1 or not z0<z<z1:return [x,z]
        choices=[(x-x0,[x0,z]),(x1-x,[x1,z]),(z-z0,[x,z0]),(z1-z,[x,z1])]
        return min(choices,key=lambda v:v[0])[1]
    def perimeter(p):
        x,z=p
        choices=[(abs(z-z0),x-x0),(abs(x-x1),w+z-z0),(abs(z-z1),w+h+x1-x),(abs(x-x0),2*w+h+z1-z)]
        return min(choices,key=lambda v:v[0])[1]
    def point(s):
        s%=per
        if s<w:return [x0+s,z0]
        if s<w+h:return [x1,z0+s-w]
        if s<2*w+h:return [x1-(s-w-h),z1]
        return [x0,z1-(s-2*w-h)]
    def clipped(a,b):
        lo,hi=0.,1.;dx=b[0]-a[0];dz=b[1]-a[1]
        for p,q in [(-dx,a[0]-x0),(dx,x1-a[0]),(-dz,a[1]-z0),(dz,z1-a[1])]:
            if abs(p)<1e-10:
                if q<0:return None
                continue
            r=q/p
            if p<0:lo=max(lo,r)
            else:hi=min(hi,r)
            if lo>hi:return None
        return lo,hi
    pts=[projected(p) for p in points];out=[pts[0]]
    for a,b in zip(pts,pts[1:]):
        clip=clipped(a,b)
        if clip and clip[1]-clip[0]>1e-8:
            lo,hi=clip;mid=[a[0]+(b[0]-a[0])*(lo+hi)/2,a[1]+(b[1]-a[1])*(lo+hi)/2]
            if x0+1e-6<mid[0]<x1-1e-6 and z0+1e-6<mid[1]<z1-1e-6:
                entry=[a[0]+(b[0]-a[0])*lo,a[1]+(b[1]-a[1])*lo];exit=[a[0]+(b[0]-a[0])*hi,a[1]+(b[1]-a[1])*hi]
                se,sx=perimeter(entry),perimeter(exit);forward=(sx-se)%per
                if forward<=per/2:
                    offsets=sorted(((corner-se)%per,corner) for corner in [0,w,w+h,2*w+h])
                    out.append(entry);out += [point(corner) for d,corner in offsets if 1e-6<d<forward-1e-6];out.append(exit)
                else:
                    backward=(se-sx)%per;offsets=sorted(((se-corner)%per,corner) for corner in [0,w,w+h,2*w+h])
                    out.append(entry);out += [point(corner) for d,corner in offsets if 1e-6<d<backward-1e-6];out.append(exit)
        out.append(b)
    unique=[]
    for p in out:
        p=[round(p[0],2),round(p[1],2)]
        if not unique or math.dist(unique[-1],p)>.01:unique.append(p)
    return unique

ds=ogr.Open(str(ROOT/'东山镇_数据/working/dongshan_sources_utm51n.gpkg'))
world=rect(D['bounds']);existing={c['id'] for c in D['water']['canals']}
avoid=[(p['id'],rect(p['bounds'],5)) for p in D['zones'] if p['id']!='luxiang']
avoid +=[(p['id'],rect(p['bounds'],4)) for p in P['pois'] if p['id'] in ['moli-middle-school','moli-primary-school','dongshan-bus-terminal']]
added=[];omitted=[]
layer=ds.GetLayerByName('osm_waterways')
for f in layer:
    props=json.loads(f.ExportToJson())['properties'];sid=props['id'];kind=props.get('waterway')
    geom=f.GetGeometryRef()
    if sid in existing or kind not in ['canal','stream','river','ditch','drain'] or geom.GetGeometryName()!='LINESTRING':continue
    points=[mapped(geom.GetX(i),geom.GetY(i)) for i in range(geom.GetPointCount())]
    line=ogr.Geometry(ogr.wkbLineString)
    for x,z in points:line.AddPoint_2D(x,z)
    line=line.Intersection(world)
    parts=list(lines(line))
    if not parts:continue
    for j,g in enumerate(parts):
        if g.Length()<3:continue
        pts=[[round(g.GetX(i),2),round(g.GetY(i),2)] for i in range(g.GetPointCount())]
        # Facilities retain true-sized components while the macro map is compressed.
        # Route a colliding displayed canal around the nearest rectangle side.
        shifted=[];source_points=copy.deepcopy(pts)
        for aid,a in avoid:
            if not g.Intersects(a):continue
            env=a.GetEnvelope();x0,x1,z0,z1=env
            pts=route_rectangle(pts,env);g=ogr.Geometry(ogr.wkbLineString)
            for x,z in pts:g.AddPoint_2D(x,z)
            shifted.append(aid+' (display routed round parcel; both source sides retained)')
        width=1.8 if kind in ['stream','ditch','drain'] else 3.6
        added.append(dict(id=f'water-network::{sid}:{j}',sourceIds=[sid],points=pts,width=width,kind=kind,
            sourceGeometryRole='本地完整 OSM 源河网，经现有 G/C 单调映射；非实测河宽',
            locationStatus='source-centerline-cartographic-display',displayAvoidance=shifted,
            widthBasis='按沟渠层级设计 1.8–3.6 m 显示宽度，未据此宣称实测宽度',bankStyle='vegetated-shallow-bank',
            sourceDisplayPoints=source_points,label=props.get('name') or '源河网沟渠'))

# Complete Taihu source polygon supplies the water/land division outside the frame.
context=dict(minX=-2600,maxX=3600,minZ=-2800,maxZ=2100,step=20)
waterlayer=ds.GetLayerByName('osm_water_polygons');waterlayer.SetAttributeFilter("id='relation/1126533'")
lake=waterlayer.GetNextFeature().GetGeometryRef().Clone() if False else None
feature=waterlayer.GetNextFeature() if False else None
waterlayer.ResetReading();feature=waterlayer.GetNextFeature();lake=feature.GetGeometryRef().Clone()
dem=gdal.Open(str(ROOT/'东山镇_数据/terrain/derived/dongshan_envelope_glo30_2021_utm51n_30m.tif'))
gt=dem.GetGeoTransform();arr=gaussian_filter(median_filter(dem.ReadAsArray().astype(float),size=3),.65)
context['cols']=math.ceil((context['maxX']-context['minX'])/context['step'])+1
context['rows']=math.ceil((context['maxZ']-context['minZ'])/context['step'])+1
heights=[];mask=[]
for iz in range(context['rows']):
    z=context['minZ']+iz*context['step'];gz=interp(z,M['designZ'],M['sourceZ'])
    for ix in range(context['cols']):
        x=context['minX']+ix*context['step'];gx=interp(x,M['designX'],M['sourceX'])
        p=ogr.Geometry(ogr.wkbPoint);p.AddPoint_2D(OX+gx,OY-gz)
        islake=lake.Contains(p);mask.append(int(islake))
        fx=(OX+gx-gt[0])/gt[1]-.5;fz=(OY-gz-gt[3])/gt[5]-.5
        sx=max(0,min(arr.shape[1]-1,int(round(fx))));sz=max(0,min(arr.shape[0]-1,int(round(fz))))
        h=float(arr[sz,sx])-.5
        if not 0<=fx<arr.shape[1] or not 0<=fz<arr.shape[0]:h=6+8*(math.sin(x*.0021)*math.cos(z*.0017)+1)
        heights.append(round(max(.8,h),1))
context['heights']=heights
def rle(values):
    out=[];last=values[0];n=0
    for v in values:
        if v!=last:out.extend([n,last]);n=0;last=v
        n+=1
    out.extend([n,last]);return out
context['lakeRuns']=rle(mask)
context['basis']='完整太湖 OSM 多边形判别图框外湖陆；展示 DSM 范围内沿同一 G/C 反算采样，范围外低丘为美术延续。边缘衔接不代表新增地理调查。'
data=dict(version='2026-10-24-land-water-v1',canals=added,context=context,
    policy=dict(source='东山镇_数据/working/dongshan_sources_utm51n.gpkg: osm_waterways / osm_water_polygons',
    sourceWaterbody='relation/1126533',displayDesign='河宽、水位、浅床、草坡为显示设计；上下游未调查处不补造事实支流。源线与设施冲突的显示避让写入 displayAvoidance。',
    sourceCanalCount=len(existing),restoredCanalCount=len(added),unverifiedNames='源河网未给出名称的段不强认寒山港。'))
(OUT/'data/land-water-design.json').write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
(OUT/'js/land-water-data.js').write_text('window.DSLandWaterData='+json.dumps(data,ensure_ascii=False,separators=(',',':'))+';\n',encoding='utf-8')
print(json.dumps(dict(restoredCanals=len(added),avoided=[dict(id=c['id'],avoid=c['displayAvoidance']) for c in added if c['displayAvoidance']],contextCols=context['cols'],contextRows=context['rows']),ensure_ascii=False,indent=2))
