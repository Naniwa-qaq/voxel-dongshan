"""Build eight documented POIs as a reversible, independently audited C-plane patch.

Run with ArcGIS Pro Python (GDAL / NumPy only; no ArcPy). Source data and the
existing unified-map / town-context files are read-only. No invented WGS84.
"""
from pathlib import Path
import json, math, hashlib, re, copy
from collections import Counter
import numpy as np
from osgeo import ogr, osr

ogr.UseExceptions(); osr.UseExceptions()
ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / '东山镇_重制版'
ARCHIVE = ROOT / '东山镇_资料储备/2026-10-23_待建场所'
VERSION = '2026-10-24-eight-poi-1'
SOURCE_IDS={'moli-middle-school':'way/1101928343','moli-primary-school':'way/1327190550','dongshan-bus-terminal':'way/1327188516','fahai-temple':'node/13800863490','moli-viewing-pavilion':'node/13800809431'}
DESCRIPTIONS={
 'moli-middle-school':'白墙灰瓦的三层教学楼围合庭院，校门面向南侧街道，东侧保留开敞的综合活动场。',
 'moli-primary-school':'紫金路校区以低层教学楼、带校名墙的入口和篮球场组织校园，教学庭院与活动草场相连。',
 'dongshan-bus-terminal':'小型站房、长条候车棚与三辆公交车围合停靠场，入口接入东山镇现有道路。',
 'fahai-temple':'灰瓦殿宇、红褐门柱与小前院组成山间寺庙形制，山门和围墙沿轴线收拢。',
 'moli-viewing-pavilion':'八角亭立于近山顶的小台坪，开敞柱间朝向湖面，短步道穿过周边山林。',
 'huihetang':'三路五进的白墙灰瓦宅院坐北面南，天井逐进串联，西路静观楼形成高低层次。',
 'zishi-street':'紫灰石板街沿村落南北展开，解元、会元、探花三座石牌坊分别跨在街上。',
 'hanshan-port':'北部窄港穿过村落西侧，两岸石驳岸、沿水步道与下水石阶组成临水空间。'}

def load(p): return json.loads(p.read_text(encoding='utf-8-sig'))
def rnd(v): return round(float(v), 2)
def compact(v): return json.dumps(v, ensure_ascii=False, separators=(',', ':'))
def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()
D = load(OUT / 'data/unified-map.json')
tc = re.search(r'const P=(.*?);\nconst D=', (OUT/'js/town-context.js').read_text(encoding='utf8'), re.S)
TOWN = json.loads(tc.group(1)); D['houses'] += TOWN['houses']
RECORDS = {r['id']:r for r in load(ARCHIVE/'poi-reserve.json')['records']}
TX = D['geographic']['designTransform']; OX, OY = D['geographic']['originUTM51N']
W=osr.SpatialReference(); W.ImportFromEPSG(4326)
U=osr.SpatialReference(); U.ImportFromEPSG(32651)
for sr in [W,U]: sr.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
TO_U=osr.CoordinateTransformation(W,U)

def shape(points):
    r=ogr.Geometry(ogr.wkbLinearRing)
    for x,z in points+[points[0]]: r.AddPoint_2D(x,z)
    p=ogr.Geometry(ogr.wkbPolygon); p.AddGeometry(r); return p
def line(points):
    p=ogr.Geometry(ogr.wkbLineString)
    for x,z in points:p.AddPoint_2D(x,z)
    return p
def rect(x,z,w,d,a=0):
    c,s=math.cos(a),math.sin(a)
    return [[rnd(x+c*u+s*v),rnd(z-s*u+c*v)] for u,v in [(-w/2,-d/2),(w/2,-d/2),(w/2,d/2),(-w/2,d/2)]]
def building_shape(b, margin=0):return shape(rect(b['x'],b['z'],b['width']+margin*2,b['depth']+margin*2,b.get('rotation',0)))
def pt(x,z):
    p=ogr.Geometry(ogr.wkbPoint);p.AddPoint_2D(x,z);return p
def envelope(points):
    return dict(minX=rnd(min(p[0] for p in points)),maxX=rnd(max(p[0] for p in points)),minZ=rnd(min(p[1] for p in points)),maxZ=rnd(max(p[1] for p in points)))
def source_map(wgs):
    u,v,*_=TO_U.TransformPoint(*wgs);gx,gz=u-OX,OY-v
    base=np.array([np.interp(gx,TX['sourceX'],TX['designX']),np.interp(gz,TX['sourceZ'],TX['designZ'])]);best=None
    for zone in D['zones'][1:]:
        sx,sz=zone['sourceOriginLocal'];cx,cz=zone['center'];b=zone['bounds'];dx,dz=gx-sx,gz-sz
        dist=math.hypot(max(b['minX']-cx-dx,0,dx-(b['maxX']-cx)),max(b['minZ']-cz-dz,0,dz-(b['maxZ']-cz)))
        if dist>=220:continue
        t=1-dist/220;weight=t*t*(3-2*t)
        if best is None or weight>best[0]:best=(weight,np.array([cx+dx,cz+dz]),zone['id'])
    mapped=base if best is None else base*(1-best[0])+best[1]*best[0]
    return dict(sourceLocal=[rnd(gx),rnd(gz)],baseMappedAnchor=[rnd(p) for p in base],mappedSourceAnchor=[rnd(p) for p in mapped],sharedCollarZone=best[2] if best else None)
def grid_height(x,z):
    g=D['terrain']['grid'];ix=max(0,min(g['cols']-2,int((x-g['minX'])/g['step'])));iz=max(0,min(g['rows']-2,int((z-g['minZ'])/g['step'])))
    tx=max(0,min(1,(x-g['minX'])/g['step']-ix));tz=max(0,min(1,(z-g['minZ'])/g['step']-iz));v=g['values'];n=g['cols']
    h=v[iz*n+ix]*(1-tx)*(1-tz)+v[iz*n+ix+1]*tx*(1-tz)+v[(iz+1)*n+ix]*(1-tx)*tz+v[(iz+1)*n+ix+1]*tx*tz
    return round(h*5)/5

P=dict(version=VERSION,pois=[],houses=[],grounds=[],walls=[],roads=[],trees=[],sharedTerraces=[],roadOverrides=[],canalOverrides=[],removeHouseIds=[],removeRoadIds=[],removeCompoundIds=[],removeCourtyardWallIds=[],removeTreeIds=[],policy={
 'coordinatePolicy':'WGS84 only for five archived source anchors. Unlocated heritage objects retain sourceWgs84:null; display geometry is explicitly literature-relative-schematic.',
 'componentPolicy':'C-plane anchors may be displaced for readable full-size buildings. Every model is built in metres with componentScale=1; no nonuniform scaling.',
 'layoutPolicy':'Representative campus buildings and compact non-standard school activity grounds; full source parcel area is not forced into the compressed C map.',
 'heritagePolicy':'Three routes and five courtyard sequences at Huihetang; three distinct stone archways on a source-backed N-S street; northern existing source canal gets an explicitly schematic Hanshan identity.',
 'sourceArchive':'../东山镇_资料储备/2026-10-23_待建场所/index.html'})

def poi(sid,center,w,d,status,label,note,scale,**extra):
    r=RECORDS[sid];level=grid_height(*center);wgs=r['location']['wgs84']
    result=dict(id=sid,name=r['name'],center=[rnd(v) for v in center],bounds=envelope(rect(*center,w,d)),heightLevel=level,description=DESCRIPTIONS[sid],sourceWgs84=wgs,sourceId=SOURCE_IDS.get(sid),sourceIds=[SOURCE_IDS[sid]] if sid in SOURCE_IDS else [],placementStatus=status,placementLabel=label,locationNote=note,scaleNote=scale,referenceIds=[s['id'] for s in r['sources']],sourceUrl=r['sources'][0]['url'],archiveUrl='../东山镇_资料储备/2026-10-23_待建场所/index.html#'+sid,camera=dict(target=[center[0],level+3,center[1]],yaw=.65,pitch=.8,distance=max(w,d)*1.65),componentScale=1,**extra)
    if wgs:
        result.update(source_map(wgs));anchor=result['mappedSourceAnchor'];result['displayDisplacement']=[rnd(center[0]-anchor[0]),rnd(center[1]-anchor[1])];result['displayDisplacementMetres']=rnd(math.dist(center,anchor))
    P['pois'].append(result);return result
def house(p,sid,typ,x,z,w,d,rotation=0,floors=1,**extra):
    b=dict(id='POI-'+sid,type=typ,poiId=p['id'],zoneId=p['id'],districtId=p['id'],x=rnd(x),z=rnd(z),width=w,depth=d,rotation=rotation,floors=floors,seed=int(hashlib.sha256(sid.encode()).hexdigest()[:8],16),sourceIds=p['sourceIds'],referenceIds=p['referenceIds'],componentScale=1,scaleBasis=p['scaleNote'],identity='资料支持类型及相对关系；单体尺寸和细部为体素建模设计',**extra)
    P['houses'].append(b);return b
def ground(p,sid,kind,x,z,w,d,rotation=0,**extra):
    g=dict(id='POI-'+sid,poiId=p['id'],zoneId=p['id'],kind=kind,x=rnd(x),z=rnd(z),width=w,depth=d,rotation=rotation,polygon=rect(x,z,w,d,rotation),**extra);P['grounds'].append(g);return g
def road(p,sid,points,width=2,kind='garden-path',**extra):
    r=dict(id='POI-'+sid,poiId=p['id'],zoneId=p['id'],points=[[rnd(x),rnd(z)] for x,z in points],width=width,kind=kind,surface='weathered-stone',edgeStyle='broken-soft',pavingJoints=True,sourceIds=[],identity='连接展示单体的设计步道；非测绘线形',**extra);P['roads'].append(r);return r
def terrace(p,polygon,blend=8,level=None):
    P['sharedTerraces'].append(dict(id='POI-'+p['id']+'-grading',poiId=p['id'],zoneId=p['id'],mode='constant',polygon=polygon,level=p['heightLevel'] if level is None else level,blendWidth=blend,edgeQuantum=.2,basis='代表场地连续设计整地，标高取原展示DEM；非新增地形测量'))
def wall(p,sid,points,height=2,width=.4,kind='gardenWall'):
    P['walls'].append(dict(id='POI-'+sid,poiId=p['id'],zoneId=p['id'],points=points,height=height,width=width,kind=kind))

# The two new campuses retain building size, but select representative wings.
p=poi('moli-middle-school',(1075,-491),126,94,'source-parcel-representative','源校园锚点 · 代表楼群','使用档案校园质心与既有设施共同的C坐标变换；代表楼群向北避开人民街展示道路，校园边界并非源地块原比例。','教学楼42×12m、每层3.2m，三层；运动区36×58m为综合活动场，非标准400m跑道。')
house(p,'moli-middle-teaching-1','moliSchoolBlock',1044,-519,42,12,floors=3,name='莫厘中学教学楼')
house(p,'moli-middle-teaching-2','moliSchoolBlock',1044,-493,42,12,floors=3,name='莫厘中学庭院教学楼')
house(p,'moli-middle-gate','moliSchoolGate',1066,-453,14,3,name='莫厘中学校门')
ground(p,'moli-middle-activity','sportsField',1110,-496,36,58,lanes=3,trackColor='#ad7c66',fieldColor='#829364',geometryStatus='小型综合活动场；非标准跑道测绘')
ground(p,'moli-middle-court','court',1044,-470,44,19)
road(p,'moli-middle-axis',[[1066,-451],[1066,-469],[1074,-469],[1074,-522]],2)
road(p,'moli-middle-access',[[1066,-451],[1066,-435],[1074.86,-416.88]],2.2)
terrace(p,[[1013,-445],[1013,-529],[1022,-529],[1035,-539],[1137,-539],[1137,-445]],3)
wall(p,'moli-middle-north-west',[[1015,-444],[1015,-527],[1023,-527],[1035,-536],[1137,-536],[1137,-445]],1.5,.4,'schoolFence')

p=poi('moli-primary-school',(1330,-239),102,101,'source-parcel-representative','源校园锚点 · 紫金路校区','采用紫金路校区源地块质心；只取本部校门、两栋代表楼与球场，未混入杨湾幼山校区外观。','两层教学楼36×10m，层高3.2m；校门20×5.6m；28×15m篮球场与小型活动草场。')
house(p,'moli-primary-block-1','primarySchoolBlock',1316,-268,36,10,floors=2,name='紫金路校区教学楼')
house(p,'moli-primary-block-2','primarySchoolBlock',1316,-247,36,10,floors=2,name='紫金路校区综合楼')
house(p,'moli-primary-gate','primarySchoolGate',1306,-203,20,5.6,name='莫厘实验小学校门')
ground(p,'moli-primary-ball','basketball',1357,-258,28,15,rotation=math.pi/2)
ground(p,'moli-primary-activity','garden',1350,-222,40,30)
ground(p,'moli-primary-court','court',1315,-224,37,20)
road(p,'moli-primary-axis',[[1319,-203],[1319,-224],[1340,-224],[1340,-277]],2)
road(p,'moli-primary-access',[[1319,-200],[1284,-200],[1277,-227],[1257.94,-247.16]],3)
terrace(p,rect(1330,-239,100,100),9)
wall(p,'moli-primary-wall',[[1281,-193],[1281,-289],[1379,-289],[1379,-193],[1320,-193]],1.4,.35,'schoolFence')

p=poi('dongshan-bus-terminal',(1294,-509),51,43,'source-parcel-representative','源公交场站锚点 · 类型综合','场站面质心进入C域后与既有道路转弯相挤；展示场地向东偏置以保留完整车辆与站房。站房立面尚无可靠照片，为现代公交类型综合。','站房22×7.2m、车辆11.6×2.4m/高3.2m、候车棚16×2.8m，与两层民居同米制。')
ground(p,'bus-yard','court',1294,-509,48,40,surfaceColor='#949b91',role='小型公交停靠场地类型综合，不复原源场站车位总量')
house(p,'bus-station','busStationHall',1295,-523,22,7.2,name='东山首末站站房')
house(p,'bus-shelter','busShelter',1313,-503,16,2.8,rotation=math.pi/2,name='候车棚')
for i,z in enumerate([-509,-502,-495]):house(p,'bus-'+str(i+1),'parkedBus',1289,z,11.6,2.4,name='公交车',colorVariant=i)
road(p,'bus-access',[[1263,-492],[1273,-484],[1301,-484],[1301,-494]],4,kind='service')
terrace(p,rect(1294,-509,50,42),8)

p=poi('fahai-temple',(958,-862),43,47,'candidate-location-conflict','候选点 · 寺址待核','按档案OSM候选节点进入C域；二手“西坡”记述与该点在峰顶东南的关系冲突，显示为候选寺庙形制，未把点位核定为文保本体。','仅建20×12m单殿、12×3m山门与小前院；檐柱尺度参考当地一至两层传统建筑，未复原未经证实的大型寺院。')
house(p,'fahai-hall','templeHall',958,-873,20,12,name='法海寺候选殿宇')
house(p,'fahai-gate','templeGate',958,-850,12,3,name='法海寺候选山门')
ground(p,'fahai-court','court',958,-857.7,27,17)
road(p,'fahai-axis',[[958,-847],[958,-864]],2)
terrace(p,rect(958,-862,38,43),9)
wall(p,'fahai-enclosure',[[940,-844],[940,-883],[976,-883],[976,-844],[965,-844]],2,.4)

p=poi('moli-viewing-pavilion',(866.68,-921.16),25,25,'candidate-identity','候选观景点 · 八角亭类型','保留档案OSM观景点锚点；八角亭类型有报道与林相项目文字支持，但没有证实该节点与报道八角亭同一，也没有完整亭体实景。','八角亭7.2×7.2m、高约6m，11×11m台坪；亭柱和人体通行尺度保持米制。')
house(p,'moli-pavilion','viewingPavilion',866.68,-921.16,7.2,7.2,name='莫厘峰八角观景亭（类型）')
ground(p,'moli-pavilion-platform','court',866.68,-921.16,12,12)
road(p,'moli-pavilion-entry',[[866.68,-914],[866.68,-906],[878,-896]],1.8)
terrace(p,rect(866.68,-921.16,15,15),7)

# Relative-location heritage objects: no numerical source coordinate is invented.
p=poi('huihetang',(233,21),62,84,'literature-relative-schematic','文献关系示意 · 坐标待核','依据文献置于紫石街东侧、文宁巷附近并坐北面南；展示框选址用于容纳三路五进。未配准无CRS分布图，sourceWgs84保持null。','三路五进占地示意约60×80m；厅堂14–16×7–8m、一至两层，与现有8.6–15.6m民居同构件尺度。5000㎡为文字资料，非展示图块测量。')
p['heightLevel']=3.0;p['camera'].update(target=[233,6,21],distance=125,yaw=.72)
for col,x in enumerate([213,233,253]):
    for row,z in enumerate([-10,4,18,32,46]):
        floors=2 if (col==0 and row==2) or (col==1 and row<2) else 1
        name='静观楼' if col==0 and row==2 else ('中路厅堂' if col==1 else '西路花厅' if col==0 else '东路附房')
        house(p,f'huihe-{col+1}-{row+1}','huihetangHall',x,z,16 if col==1 else 14,7.2 if row!=0 else 8,floors=floors,name=name,routeIndex=col+1,courtyardSequence=5-row,library=col==0 and row==2)
        if row<4:ground(p,f'huihe-court-{col}-{row}','court',x,z+7,16 if col==1 else 14,5.6)
house(p,'huihe-gate','huihetangGate',233,59,12,2.4,name='惠和堂南门')
ground(p,'huihe-forecourt','court',233,54,20,7)
road(p,'huihe-west-lane',[[222.5,-17],[222.5,55],[227,55]],1.8)
road(p,'huihe-east-lane',[[243.5,-17],[243.5,55],[239,55]],1.8)
road(p,'huihe-wenning-access',[[233,61],[233,68],[191,68]],2)
terrace(p,rect(233,21,60,82),4,3.0)
wall(p,'huihe-enclosure',[[227,62],[203,62],[203,-20],[263,-20],[263,62],[239,62]],2.8,.5)

p=poi('zishi-street',(187,38),37,161,'literature-relative-schematic','街巷关系示意 · 三坊坐标待核','在既有源路网北南街段作紫石街示意对应。保留源路折线，不把源路ID等同于已核定街名；三坊具体次序、位置和间距为设计。','街宽显示2.8m；三座石坊各4.4m宽、1.2m深、高约6.6m，保持至少2.8m净通道，与一至两层民居对照。')
zishi=next(r for r in D['roads'] if r['id']=='way/1003014761:0')
P['roadOverrides'].append(dict(id=zishi['id'],name='紫石街 · 文献关系示意',surface='purple-stone',width=2.8,pavingJoints=True,poiId=p['id'],identity='源道路几何保留；文献相对关系的示意命名，非核定地名全线'))
zs=zishi['points'][1:4]
def along(points,distance):
    for a,b in zip(points,points[1:]):
        ll=math.dist(a,b)
        if distance<=ll:
            t=distance/ll;return a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,math.atan2(b[0]-a[0],b[1]-a[1])
        distance-=ll
    return *points[-1],0
for i,(name,chain) in enumerate([('解元',16),('会元',54),('探花',93)]):
    x,z,a=along(zs,chain);house(p,'zishi-arch-'+str(i+1),'stoneArchway',x,z,4.4,1.2,a,name=name,clearanceHeight=3.4,clearanceWidth=2.8,openPassage=True,skipTerrainPad=True)

p=poi('hanshan-port',(13,-53),34,59,'literature-relative-schematic','北港道示意 · 全线与地名待核','依据论文北部港道与紫石街、湖岸的相对关系，复用既有源港way/1104698619的中段表现寒山港；这条源渠的地名及全线尚未核定，未新增伪造的水道坐标或改动入湖接口。','保留既有2.4m显示水道；新增两侧18m石驳岸、4m临水台阶和2m步道，采用与现有水岸相同米制。')
P['canalOverrides'].append(dict(id='way/1104698619',name='寒山港 · 北港道示意对应',poiId=p['id'],identity='源水线保留；文学与历史地图相对关系示意命名，不代表源渠地名和法定全线已核定'))
ca=[15.41,-65.65];cb=[10.92,-32.47];dx,dz=cb[0]-ca[0],cb[1]-ca[1];a=-math.atan2(dz,dx);n=math.hypot(dx,dz);nx,nz=-dz/n,dx/n;mx,mz=(ca[0]+cb[0])/2,(ca[1]+cb[1])/2
for side in [-1,1]:
    house(p,'hanshan-quay-'+str(side),'stoneQuay',mx+nx*side*2.0,mz+nz*side*2.0,18,1.0,a,name='寒山港示意石驳岸',waterfront=True,skipTerrainPad=True,baseOffset=-.8)
    points=[[ca[0]+nx*side*4.2,ca[1]+nz*side*4.2],[cb[0]+nx*side*4.2,cb[1]+nz*side*4.2]]
    road(p,'hanshan-walk-'+str(side),points,1.8)
house(p,'hanshan-steps','quayStairs',20,-48.5,4,3,rotation=-math.pi/2,name='港边石阶',waterfront=True,skipTerrainPad=True,baseOffset=-.4)

# Resolve only generic massing that the new documented sites replace. Existing
# Dongshan School and Chunzailou assets, grounds and ponds are protected.
protected=[(h,building_shape(h,1.2)) for h in D['houses'] if h.get('zoneId') in ['dongshan-school','chunzailou-garden']]
site_ids=['moli-middle-school','moli-primary-school','dongshan-bus-terminal','fahai-temple','huihetang']
clear_shapes=[(s['poiId'],shape(s['polygon'])) for s in P['sharedTerraces'] if s['poiId'] in site_ids]
clear_shapes += [(h['poiId'],building_shape(h,2)) for h in P['houses'] if h['poiId'] in ['zishi-street','hanshan-port']]
clear_shapes += [(r['poiId'],line(r['points']).Buffer(r['width']/2+1.5)) for r in P['roads']]
removed_reasons=[]
for h in D['houses']:
    if h.get('zoneId') in ['dongshan-school','chunzailou-garden']:continue
    hs=building_shape(h,1.2)
    reason=next((sid for sid,g in clear_shapes if g.Intersects(hs)),None)
    if reason:P['removeHouseIds'].append(h['id']);removed_reasons.append(dict(id=h['id'],replacedBy=reason,type=h['type']))
removed=set(P['removeHouseIds'])
for c in D.get('compounds',[]):
    if c.get('houseId') in removed or c.get('id','').replace('compound-','') in removed:P['removeCompoundIds'].append(c['id'])
for w in D.get('courtyardWalls',[]):
    if w.get('compoundId') in P['removeCompoundIds']:P['removeCourtyardWallIds'].append(w['id'])
for r in D['roads']:
    if r['id'].startswith('lane-') and r['id'][5:] in removed:P['removeRoadIds'].append(r['id'])
for t in D.get('trees',[]):
    if any(g.Intersects(pt(t['x'],t['z']).Buffer(2.5)) for sid,g in clear_shapes):P['removeTreeIds'].append(t['id'])

# Conservative layout audit uses 1.2m roof / steps envelope around ordinary
# buildings. Open gates/archways are tested as piers rather than solid rooms.
old_roads=[(r,line(r['points']).Buffer(r['width']/2+.4)) for r in D['roads'] if r['id'] not in P['removeRoadIds']]
new_roads=[(r,line(r['points']).Buffer(r['width']/2+.3)) for r in P['roads']]
new_buildings=[(h,building_shape(h,1.2 if h['type'] not in ['parkedBus','stoneQuay','quayStairs','stoneArchway'] else .2)) for h in P['houses']]
solid_types={'moliSchoolBlock','primarySchoolBlock','busStationHall','busShelter','parkedBus','templeHall','viewingPavilion','huihetangHall'}
conflicts=[]
def clash(kind,a,b,geom):
    if geom.Area()>.02:conflicts.append(dict(kind=kind,a=a,b=b,overlapArea=rnd(geom.Area())))
for h,hs in new_buildings:
    if h['type'] in solid_types:
        for r,rs in old_roads+new_roads:
            if hs.Intersects(rs):clash('building-road',h['id'],r['id'],hs.Intersection(rs))
    for old,os in protected:
        if hs.Intersects(os):clash('building-protected-building',h['id'],old['id'],hs.Intersection(os))
    for old in D['grounds']:
        if old.get('zoneId') in ['dongshan-school','chunzailou-garden'] and hs.Intersects(shape(old['polygon'])):clash('building-protected-ground',h['id'],old['id'],hs.Intersection(shape(old['polygon'])))
for i,(a,ag) in enumerate(new_buildings):
    for b,bg in new_buildings[i+1:]:
        if ag.Intersects(bg):clash('building-building',a['id'],b['id'],ag.Intersection(bg))
for a,ag in new_buildings:
    for b in D['houses']:
        if b['id'] in removed or b.get('zoneId') in ['dongshan-school','chunzailou-garden']:continue
        bg=building_shape(b,1.2)
        if ag.Intersects(bg):clash('building-retained-generic',a['id'],b['id'],ag.Intersection(bg))
for r,rs in new_roads:
    for b in D['houses']:
        if b['id'] in removed:continue
        bg=building_shape(b,1.2)
        if rs.Intersects(bg):clash('new-road-retained-building',r['id'],b['id'],rs.Intersection(bg))
for t in P['sharedTerraces']:
    ts=shape(t['polygon'])
    for old in D['sharedTerraces']:
        if old.get('zoneId') in ['dongshan-school','chunzailou-garden']:
            os=shape(old['polygon'])
            if ts.Intersects(os):clash('terrace-protected-parcel',t['id'],old['id'],ts.Intersection(os))
for w in P['walls']:
    ws=line(w['points']).Buffer(w['width']/2+.2)
    for old in D.get('walls',[]):
        if old.get('zoneId') in ['dongshan-school','chunzailou-garden']:
            os=line(old['points']).Buffer(old.get('width',.4)/2+.2)
            if ws.Intersects(os):clash('wall-protected-wall',w['id'],old['id'],ws.Intersection(os))
for g in P['grounds']:
    gs=shape(g['polygon'])
    for r,rs in old_roads:
        if gs.Intersects(rs):clash('ground-existing-road',g['id'],r['id'],gs.Intersection(rs))

for p in P['pois']:
    p['buildingIds']=[h['id'] for h in P['houses'] if h['poiId']==p['id']]
    p['groundIds']=[g['id'] for g in P['grounds'] if g['poiId']==p['id']]
    p['geometryCount']=len(p['buildingIds'])+len(p['groundIds'])+len([r for r in P['roads'] if r['poiId']==p['id']])
    p['camera']['target']=[p['center'][0],p['heightLevel']+3,p['center'][1]]
    if p['id']=='fahai-temple':
        # The default southeast camera sits behind the nearby east ridge.
        # Sampled LOS with yaw .65 crosses ground by 1.31m; south-west avoids it.
        p['camera']=dict(target=[958,94.2,-866],yaw=-.6,pitch=.64,distance=72)
    elif p['id']=='zishi-street':
        # A street-level approach makes three human-scale stone gates legible.
        p['heightLevel']=3.0
        p['camera']=dict(target=[184.5,6.2,22],yaw=.12,pitch=.45,distance=100)
QA=dict(version=VERSION,passed=not conflicts,counts={k:len(P[k]) for k in ['pois','houses','grounds','walls','roads','sharedTerraces','removeHouseIds','removeRoadIds','removeCompoundIds','removeCourtyardWallIds','removeTreeIds']},conflicts=conflicts,conflictCount=len(conflicts),placements=[{k:p.get(k) for k in ['id','sourceWgs84','mappedSourceAnchor','center','displayDisplacement','displayDisplacementMetres','placementStatus','heightLevel','geometryCount']} for p in P['pois']],removedGenericHouses=removed_reasons,
 auditPolicy='OGR polygon intersections in C metric domain. Initial design envelopes: ordinary buildings +1.2m, buses/quays/archways +0.2m; these are preliminary layout buffers, not guaranteed complete asset bounds. Exact generated and rotated solid envelopes are independently checked by 东山镇_重制版/scripts/qa-poi-layout-exact.cjs with results in work/poi-layout-exact-audit.json; that audit is the final building-intersection basis. Open entrance assets and archways intentionally span paths and are excluded from solid-building/road checks. Existing school and garden buildings/grounds are protected.',
 exactGeometryAudit=dict(script='东山镇_重制版/scripts/qa-poi-layout-exact.cjs',report='work/poi-layout-exact-audit.json',scope='Actual DSPOIArchitecture and retained DSContent.varied model envelopes after C-plane rotation; rerun when model geometry changes'),
 sourceHashes={str(p.relative_to(ROOT)):sha(p) for p in [OUT/'data/unified-map.json',OUT/'js/town-context.js',ARCHIVE/'poi-reserve.json']},
 checks=dict(allEightHaveGeometry=all(p['geometryCount']>0 for p in P['pois']),unlocatedWgsRemainsNull=all(p['sourceWgs84'] is None for p in P['pois'] if p['id'] in ['huihetang','zishi-street','hanshan-port']),allComponentScaleOne=all(h['componentScale']==1 for h in P['houses']),protectedFacilitiesNotRemoved=not any(h['id'] in removed for h,hs in protected)))
P['qaSummary']=dict(passed=QA['passed'],conflictCount=len(conflicts),counts=QA['counts'],qaFile='data/poi-expansion-qa.json')
(OUT/'data/poi-expansion.json').write_text(json.dumps(P,ensure_ascii=False,indent=2),encoding='utf8')
(OUT/'data/poi-expansion-qa.json').write_text(json.dumps(QA,ensure_ascii=False,indent=2),encoding='utf8')
JS='''/* Generated eight-place expansion; source files remain read-only. */
(function(g){'use strict';
const P=PAYLOAD;
P.apply=function(D){
 if(!D)throw new Error('poi-expansion requires DSUnifiedMap');
 if(D.poiExpansionVersion===P.version)return D;
 for(const [field,remove] of [['houses','removeHouseIds'],['roads','removeRoadIds'],['compounds','removeCompoundIds'],['courtyardWalls','removeCourtyardWallIds'],['trees','removeTreeIds']]){const ids=new Set(P[remove]);D[field]=(D[field]||[]).filter(x=>!ids.has(x.id))}
 for(const field of ['houses','grounds','walls','roads','trees','sharedTerraces']){D[field]=D[field]||[];const ids=new Set(D[field].map(x=>x.id));for(const item of P[field])if(!ids.has(item.id)){D[field].push(item);ids.add(item.id)}}
 for(const patch of P.roadOverrides){const item=D.roads.find(x=>x.id===patch.id);if(item)Object.assign(item,patch)}
 for(const patch of P.canalOverrides){const item=(D.water.canals||[]).find(x=>x.id===patch.id);if(item)Object.assign(item,patch)}
 D.pois=P.pois;D.poiExpansionVersion=P.version;D.provenance=D.provenance||{};D.provenance.poiExpansion={version:P.version,archive:P.policy.sourceArchive,qa:'data/poi-expansion-qa.json',coordinatePolicy:P.policy.coordinatePolicy};return D;
};g.DSPOIExpansion=P;P.apply(g.DSUnifiedMap);
})(window);
'''.replace('PAYLOAD',compact(P))
(OUT/'js/poi-expansion.js').write_text(JS,encoding='utf8')
print(json.dumps(dict(counts=QA['counts'],conflicts=conflicts,placements=QA['placements']),ensure_ascii=False,indent=2))
