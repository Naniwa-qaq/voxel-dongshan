"""Restore source roads cut by the old Luxiang display frame (source read only)."""
import copy, hashlib, json, math
from pathlib import Path
from osgeo import ogr
ogr.UseExceptions()
ROOT=Path(__file__).resolve().parents[1];APP=ROOT/'东山镇_重制版'
D=json.loads((APP/'data/unified-map.json').read_text('utf-8'))
M=D['geographic']['designTransform'];OX,OY=D['geographic']['originUTM51N']
SOURCE=ROOT/'东山镇_数据/working/dongshan_sources_utm51n.gpkg'
def interp(v,a,b):
 i=next((i for i in range(1,len(a)) if v<=a[i]),len(a)-1)
 return b[i-1]+(b[i]-b[i-1])*(v-a[i-1])/(a[i]-a[i-1])
def mapped(x,y):return [round(interp(x-OX,M['sourceX'],M['designX']),2),round(interp(OY-y,M['sourceZ'],M['designZ']),2)]
def dense_mapped(raw):
 result=[]
 for a,b in zip(raw,raw[1:]):
  ts={0.,1.};dx=b[0]-a[0];dy=b[1]-a[1]
  if dx:
   for v in M['sourceX']:
    t=(OX+v-a[0])/dx
    if 0<t<1:ts.add(t)
  if dy:
   for v in M['sourceZ']:
    t=(OY-v-a[1])/dy
    if 0<t<1:ts.add(t)
  # Mapping breaks are required: a straight source line can acquire a kink
  # exactly at the old 600m frame edge in the piecewise G/C warp.
  for t in sorted(ts):
   p=mapped(a[0]+t*dx,a[1]+t*dy)
   if not result or result[-1]!=p:result.append(p)
 return result
def line(points):
 g=ogr.Geometry(ogr.wkbLineString)
 for p in points:g.AddPoint_2D(*p)
 return g
def rect(b):
 r=ogr.Geometry(ogr.wkbLinearRing)
 for p in [(b['minX'],b['minZ']),(b['maxX'],b['minZ']),(b['maxX'],b['maxZ']),(b['minX'],b['maxZ']),(b['minX'],b['minZ'])]:r.AddPoint_2D(*p)
 p=ogr.Geometry(ogr.wkbPolygon);p.AddGeometry(r);return p
def parts(g):
 if g.IsEmpty():return
 if g.GetGeometryName()=='LINESTRING':yield g
 else:
  for i in range(g.GetGeometryCount()):yield from parts(g.GetGeometryRef(i))
def within(p):return D['bounds']['minX']<=p[0]<=D['bounds']['maxX'] and D['bounds']['minZ']<=p[1]<=D['bounds']['maxZ']
world=rect(D['bounds']);lux=rect(D['zones'][0]['bounds']);ds=ogr.Open(str(SOURCE));layer=ds.GetLayerByName('osm_roads');ways={}
for f in layer:
 g=f.GetGeometryRef();p=json.loads(f.ExportToJson())['properties']
 if g.GetGeometryName()!='LINESTRING':continue
 raw=[(round(g.GetX(i),3),round(g.GetY(i),3)) for i in range(g.GetPointCount())]
 ways[p['id']]=dict(props=p,raw=raw,nodePoints=[mapped(*v) for v in raw],points=dense_mapped(raw))
# Follow the coastal arterial in both directions, stopping at the world edge.
# Neighbours outside the world are not used to select a disconnected re-entry.
nodeways={}
for sid,w in ways.items():
 if w['props'].get('highway')!='primary' or not line(w['points']).Intersects(world):continue
 for raw,p in zip(w['raw'],w['nodePoints']):
  if within(p):nodeways.setdefault(raw,set()).add(sid)
selected=set();queue=['way/1104698620']
while queue:
 sid=queue.pop()
 if sid in selected:continue
 selected.add(sid)
 for raw,p in zip(ways[sid]['raw'],ways[sid]['nodePoints']):
  if within(p):queue.extend(nodeways.get(raw,set())-selected)
selected.update(['way/1098579387','way/1100869380','way/1096745068','way/1096745067'])
existing=D['roads'];new=[]
for sid in sorted(selected):
 w=ways[sid];p=w['props'];pts=copy.deepcopy(w['points'])
 if sid=='way/1096745067':
  # Only the connective span from the new path to the real arterial junction.
  junction=ways['way/1096745068']['raw'][0];idx=w['raw'].index(junction);pts=dense_mapped(w['raw'][:idx+1])
 geom=line(pts).Intersection(world).Difference(lux)
 for r in existing:
  if sid in r.get('sourceIds',[]):geom=geom.Difference(line(r['points']).Buffer(.06))
 for index,g in enumerate(parts(geom)):
  if g.Length()<.35:continue
  points=[[round(g.GetX(i),2),round(g.GetY(i),2)] for i in range(g.GetPointCount())]
  kind=p.get('highway');paired=p.get('oneway') in ['yes','1'] and kind=='primary';width=3.2 if paired else 6.8 if kind=='primary' else 2.8 if kind=='residential' else 1.2
  true_end=sid=='way/1100869380' and math.dist(points[-1],w['points'][-1])<.1
  new.append(dict(id=f'road-completion::{sid}:{index}',points=points,width=width,kind=kind,sourceKind=kind,sourceIds=[sid],name='东山大道' if kind=='primary' else '',bridge=p.get('bridge')=='yes',surface='aged-grey-road' if kind=='primary' else 'woodland-earth' if kind in ['path','track'] else 'mixed-old-stone',pavingJoints=kind=='residential',edgeStyle='continuous' if kind=='primary' else 'soft',renderPriority=1 if kind=='primary' else 3,taperEnd=true_end,taperStart=False,sourceGeometryRole='完整本地OSM源线，经原G/C映射补回旧陆巷图框外缺段；不新造连接线',widthBasis='分级显示宽度，单向分离主路3.2m；非实测路宽',terminalStatus='source-path-end-wet-forest-taper' if true_end else 'source-network-or-frame-exit'))
old_cuts=[]
for sid in ['way/1098579387','way/1100869380','way/1104698620']:
 old=next(r for r in existing if r['id']==sid+':0')
 for point in [old['points'][0],old['points'][-1]]:
  if abs(point[0]-390)<.01 or abs(point[1]+270)<.01:old_cuts.append(dict(sourceId=sid,point=point))
for r in new:
 for a in old_cuts:
  if a['sourceId'] not in r['sourceIds']:continue
  for index in [0,len(r['points'])-1]:
   if math.dist(r['points'][index],a['point'])<.2:
    r.setdefault('sourceMappedPoints',copy.deepcopy(r['points']))
    r.setdefault('displayAnchors',[]).append(dict(index=index,oldDisplayPoint=a['point'],mappedPoint=r['points'][index],reason='与原显示端点对齐，消除源段去重容差造成的厘米级接缝'))
    r['points'][index]=copy.deepcopy(a['point'])
terminals=[dict(sourceId='way/1100869380',point=ways['way/1100869380']['points'][-1],status='完整源线真实终点，未找到相邻源道；以8m自然收窄处理，不虚构连接')]
data=dict(version='2026-10-25-road-completion-1',roads=new,terminals=terminals,sourceIds=sorted(selected),sourceSha256=hashlib.sha256(SOURCE.read_bytes()).hexdigest(),policy='补回3处旧图框伪断头；沿真实源邻接补全南北主路与西村支路。原始GIS文件只读，未重新编造交通联系。')
(APP/'data/road-completion.json').write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding='utf-8')
payload=json.dumps(data,ensure_ascii=False,separators=(',',':'))
js='''/* Complete audited source roads outside the old Luxiang frame. */
(function(g){'use strict';const data=PAYLOAD;
function configure(D){if(!D||D.roadCompletion?.version===data.version)return D;const ids=new Set((D.roads||[]).map(r=>r.id));for(const r of data.roads)if(!ids.has(r.id))D.roads.push({...r,points:r.points.map(p=>[...p])});D.roadCompletion={version:data.version,addedRoads:data.roads.length,sourceIds:data.sourceIds,terminals:data.terminals,policy:data.policy};return D}
g.DSRoadCompletion={...data,configure};})(window);
'''.replace('PAYLOAD',payload)
(APP/'js/road-completion.js').write_text(js,encoding='utf-8')
print(json.dumps(dict(addedRoads=len(new),sourceIds=sorted(selected),length=sum(line(r['points']).Length() for r in new),terminals=terminals),ensure_ascii=False,indent=2))
