"""Derive bounded display edits and door approaches without changing source layers."""
from __future__ import annotations

import base64
import json
import math
from collections import Counter
import numpy as np
from osgeo import ogr
from scipy.ndimage import distance_transform_edt
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import dijkstra

WORK = (-704, 4448, 272, 5088)
STEP = 2
WALK = .8
LAKE = .025
CHANNEL = "way/805401062"
UPSTREAM = "way/805401063"
DRY_ROADS = {"footway", "path", "steps", "residential", "service", "living_street",
             "pedestrian", "primary", "secondary", "tertiary", "unclassified",
             "primary_link", "secondary_link", "tertiary_link", "cycleway"}
SPECIAL_FACADES = {"food": "shopfront", "worship": "hall", "utility": "service"}


def snap(value):
    return round(float(value) * 5) / 5


def xy(x, z):
    return [round(float(x), 2), round(float(z), 2)]


def wet_mask(data, bounds):
    x0, z0, x1, z1 = bounds
    result = np.zeros(((z1-z0)//STEP, (x1-x0)//STEP), dtype=np.uint16)
    for tile in data["chunks"]:
        tx, tz = tile["x"], tile["z"]
        if tx >= x1 or tz >= z1 or tx + 256 <= x0 or tz + 256 <= z0:
            continue
        values = np.zeros(128**2, dtype=np.uint16)
        for start, length, index in np.frombuffer(base64.b64decode(tile["runs"]), dtype="<u2").reshape(-1, 3):
            values[int(start):int(start)+int(length)] = index
        x, z, right, bottom = max(tx,x0), max(tz,z0), min(tx+256,x1), min(tz+256,z1)
        result[(z-z0)//2:(bottom-z0)//2, (x-x0)//2:(right-x0)//2] = values.reshape(128,128)[(z-tz)//2:(bottom-tz)//2, (x-tx)//2:(right-tx)//2]
    return result


def run_tiles(values, bounds=WORK):
    tiles = []
    x0,z0,x1,z1 = bounds
    for tz in range(z0//256*256,z1,256):
        for tx in range(x0//256*256,x1,256):
            x,z,right,bottom = max(x0,tx),max(z0,tz),min(x1,tx+256),min(z1,tz+256)
            tile = np.zeros((128,128),dtype=np.uint16)
            tile[(z-tz)//2:(bottom-tz)//2,(x-tx)//2:(right-tx)//2] = values[(z-z0)//2:(bottom-z0)//2,(x-x0)//2:(right-x0)//2]
            flat = tile.ravel()
            starts = np.flatnonzero(np.r_[True,flat[1:]!=flat[:-1]])
            ends = np.r_[starts[1:],len(flat)]
            keep = flat[starts] > 0
            runs = np.column_stack([starts[keep],ends[keep]-starts[keep],flat[starts[keep]]]).astype("<u2")
            if runs.size:
                tiles.append({"x":tx,"z":tz,"runs":base64.b64encode(runs.tobytes()).decode("ascii")})
    return tiles


def at_index(x,z,cell=STEP,bounds=WORK):
    return int(math.floor((z-bounds[1])/cell)),int(math.floor((x-bounds[0])/cell))


def bank_grade(wet, land, natural, channel_ids, lane_mask):
    channel = np.isin(wet,channel_ids)
    distance = distance_transform_edt(~channel)*STEP
    coast = distance_transform_edt(land | (wet>0))*STEP
    z,x = np.ogrid[WORK[1]+1:WORK[3]:2,WORK[0]+1:WORK[2]:2]
    formal = (distance<=2.1)&(z>=4762)&(z<4818)&(x>-341)&(x<-291)&lane_mask
    river_edge = np.where(formal,1.4,.8)
    channel_grade = river_edge + np.maximum(0,distance-2)*.32
    coast_focus = (x>-470)&(x<-165)&(z>4840)
    shore_grade = .6 + np.maximum(0,coast-2)*.22
    surface = np.minimum(natural,np.where(distance<=20,channel_grade,natural))
    surface = np.minimum(surface,np.where(coast_focus&(coast<=12),shore_grade,natural))
    surface = np.maximum(.6,np.round(surface*5)/5)
    finish = np.where(land&(wet==0)&(distance<=2.1),np.where(formal,2,1),0).astype(np.uint16)
    return surface, finish


def route_field(raster, island, wet, graded, roads, paths, bodies, bounds=WORK, *, cost_limit=120):
    nbrs = ((0,1),(1,0),(1,1),(1,-1))
    passable = raster([island],bounds,WALK)&~raster([body.Buffer(.30) for body in bodies],bounds,WALK)
    rows,cols = passable.shape
    sz = np.floor((np.arange(rows)+.5)*WALK/STEP).astype(int)
    sx = np.floor((np.arange(cols)+.5)*WALK/STEP).astype(int)
    passable &= wet[np.ix_(sz,sx)]==0
    elevations = graded[np.ix_(sz,sx)]
    corridors = [geom.Buffer(max(.55,width/2-.15)) for _,geom,width,kind in roads if kind in DRY_ROADS and kind not in {"path","footway","steps"}]
    corridors.extend(geom.Buffer(max(.48,lane["width"]/2-.1)) for lane,geom in paths)
    seeds = np.flatnonzero(passable & raster(corridors,bounds,WALK))
    valid = np.arange(rows*cols,dtype=np.int32).reshape(rows,cols)
    src,dst,cost = [],[],[]
    for dz,dx in nbrs:
        z0,z1 = max(0,-dz),min(rows,rows-dz)
        x0,x1 = max(0,-dx),min(cols,cols-dx)
        a,b = (slice(z0,z1),slice(x0,x1)),(slice(z0+dz,z1+dz),slice(x0+dx,x1+dx))
        walk = passable[a]&passable[b]
        if dz and dx:
            walk &= passable[z0+dz:z1+dz,x0:x1] & passable[z0:z1,x0+dx:x1+dx]
        rise = np.abs(elevations[a]-elevations[b])
        walk &= rise<=.81
        src.append(valid[a][walk]); dst.append(valid[b][walk]); cost.append(WALK*math.hypot(dx,dz)+rise[walk]*1.65)
    if not len(seeds):
        raise ValueError("The village road raster has no dry entrance targets")
    graph = csr_matrix((np.concatenate(cost),(np.concatenate(src),np.concatenate(dst))),shape=(rows*cols,rows*cols))
    scores,previous,_ = dijkstra(graph,directed=False,indices=seeds,min_only=True,return_predecessors=True,limit=cost_limit)
    return passable,scores.reshape(rows,cols),previous


def footprint_edges(house):
    size=.8
    rings=house["localRings"]
    xs,zs=zip(*rings[0]);low_x,high_x,low_z,high_z=min(xs),max(xs),min(zs),max(zs)
    x0,z0=math.floor(low_x/size)*size,math.floor(low_z/size)*size
    cols,rows=math.ceil((high_x-x0)/size),math.ceil((high_z-z0)/size)
    mask=np.zeros((rows,cols),dtype=bool)
    def contains(x,z,ring):
        crossings=sum((az>z)!=(bz>z) and x<(bx-ax)*(z-az)/(bz-az)+ax for (ax,az),(bx,bz) in zip(ring,ring[-1:]+ring[:-1]))
        return crossings%2==1
    for iz in range(rows):
        for ix in range(cols):
            x,z=x0+(ix+.5)*size,z0+(iz+.5)*size
            mask[iz,ix]=contains(x,z,rings[0]) and not any(contains(x,z,ring) for ring in rings[1:])
    for axis in (0,1):
        cells=mask.T if axis==0 else mask
        fixed_start,along_start=(x0,z0) if axis==0 else (z0,x0)
        for sign in (-1,1):
            for fixed in range(len(cells)):
                edge=cells[fixed].copy()
                if 0<=fixed+sign<len(cells):
                    edge&=~cells[fixed+sign]
                if not np.any(edge):
                    continue
                breaks=np.flatnonzero(np.diff(np.r_[False,edge,False]))
                for start,end in zip(breaks[::2],breaks[1::2]):
                    if end-start>=2:
                        yield axis,sign,snap(fixed_start+(fixed+(sign>0))*size),snap(along_start+start*size),snap(along_start+end*size)


def footprint_model(geometry, rings, origin):
    ox,oy=origin
    hull_geom=geometry.ConvexHull()
    hull=np.asarray([(x-ox,oy-y) for x,y,*_ in hull_geom.GetGeometryRef(0).GetPoints()[:-1]])
    edges=np.roll(hull,-1,axis=0)-hull
    angles=np.arctan2(edges[:,1],edges[:,0])
    def orient(angle):
        rotation=np.array([[math.cos(angle),-math.sin(angle)],[math.sin(angle),math.cos(angle)]])
        local=hull@rotation
        bounds=local.min(axis=0),local.max(axis=0)
        return rotation, bounds, bounds[1]-bounds[0]
    angle=float(min(angles,key=lambda candidate:np.prod(orient(candidate)[2])))
    rotation,bounds,(width,depth)=orient(angle)
    if depth>width:
        angle+=math.pi/2
        rotation,bounds,(width,depth)=orient(angle)
    center=(bounds[0]+bounds[1])/2
    x,z=center@rotation.T
    local=[[[snap(u),snap(v)] for u,v in (np.array(ring)@rotation-center)] for ring in rings]
    return {"x":round(float(x),2),"z":round(float(z),2),"angle":round(angle,7),
            "width":round(float(width),2),"depth":round(float(depth),2),"localRings":local}


def door_form(house):
    if house["role"]=="worship": return 2.2
    if house["role"] in {"food", "school"}: return 1.8
    if house["role"]=="utility": return 1.0
    return [1.0,1.2,1.4,1.6][house["index"]%4]


def nearest_entries(houses,routing,grade,bounds=WORK):
    passable,scores,previous = routing
    rows,cols=scores.shape
    routes={}
    for house in houses:
        cs,sn=math.cos(house["angle"]),math.sin(house["angle"])
        def world(x,z):
            return house["x"]+x*cs-z*sn,house["z"]+x*sn+z*cs
        best=None; fallback=None
        for axis,sign,edge,lo,hi in footprint_edges(house):
            width=min(door_form(house),snap(hi-lo-.4))
            if width<.8:
                continue
            offsets=(0,-.6,.6,-1.2,1.2)
            if house.get("_entranceDirection"):
                offsets=tuple(step*1.2 for step in range(-math.floor((hi-lo)/2.4),math.floor((hi-lo)/2.4)+1))
            for offset in offsets:
                along=snap((lo+hi)/2+offset)
                if along-width/2<lo+.19 or along+width/2>hi-.19:
                    continue
                x,z=world(edge,along) if axis==0 else world(along,edge)
                normal=(cs*sign,sn*sign) if axis==0 else (-sn*sign,cs*sign)
                if house.get("_entranceDirection") and sum(a*b for a,b in zip(normal,house["_entranceDirection"]))<.8:
                    continue
                nz,nx=normal[1],normal[0]
                test_x,test_z=x+.68*nx,z+.68*nz
                first_r,first_c=at_index(test_x,test_z,WALK,bounds)
                if not (0<=first_r<rows and 0<=first_c<cols and passable[first_r,first_c]):
                    continue
                bank_r,bank_c=at_index(test_x,test_z,bounds=bounds)
                cost=float(scores[first_r,first_c])
                score=cost+(1.5 if axis==0 else 0)+.7*abs(offset)-.08*(hi-lo)
                candidate=(score,axis,sign,edge,along,width,x,z,test_x,test_z,nx,nz,first_r,first_c,bank_r,bank_c)
                if fallback is None or hi-lo>fallback[0]:
                    fallback=(hi-lo,candidate)
                if math.isfinite(cost) and (best is None or score<best[0]):
                    best=candidate
        choice=best if best is not None else fallback[1] if fallback else None
        if choice is None:
            house["entranceStatus"]="shared footprint or no clear landing"
            continue
        _,axis,sign,edge,along,width,x,z,tx,tz,nx,nz,row,col,br,bc=choice
        natural=grade[br,bc]
        house["base"]=snap(natural+max(-.4,min(.4,(house["base"]-natural)*.25)))
        entry={"axis":axis,"sign":sign,"edge":edge,"along":along,"width":width,"point":xy(x,z),
               "landing":xy(tx,tz),"outward":xy(nx,nz)}
        house["door"]=entry
        house["entranceStatus"]="connected to mapped lane" if best is not None else "landing only; no clear route to mapped lane"
        if best is None:
            continue
        indices=[]
        node=row*cols+col
        while node>=0:
            cell_row,cell_col=divmod(int(node),cols)
            indices.append((cell_row,cell_col))
            node=previous[node]
        if len(indices)>1:
            line=[entry["landing"]]
            for index,(rr,cc) in enumerate(indices):
                if index and index<len(indices)-1:
                    dr=rr-indices[index-1][0];dc=cc-indices[index-1][1]
                    if indices[index+1]==(rr+dr,cc+dc) and index%12!=0:
                        continue
                line.append(xy(bounds[0]+(cc+.5)*WALK,bounds[1]+(rr+.5)*WALK))
            line=[p for index,p in enumerate(line) if not index or math.dist(p,line[index-1])>=.12]
            if len(line)>=2:
                routes[house["id"]]=line
                entry["networkTie"]=line[-1]
        if "networkTie" not in entry:
            entry["networkTie"]=entry["landing"]
    return routes


def smooth_walkway(houses,routes,wet,land,bank,bounds=WORK):
    walk=np.zeros(bank.shape,dtype=bool)
    for house in houses:
        entry=house.get("door")
        if not entry:continue
        lines=routes.get(house["id"],[entry["landing"]])
        walk[at_index(*entry["landing"],bounds=bounds)]=True
        for a,b in zip(lines,lines[1:]):
            samples=max(1,math.ceil(math.dist(a,b)/.25))
            for point in range(samples+1):
                t=point/samples;walk[at_index(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,bounds=bounds)]=True
    walk&=land&(wet==0)
    elevation=np.where(walk,bank,np.inf)
    for _ in range(28):
        profile=elevation.copy()
        for dz,dx in ((0,1),(0,-1),(1,0),(-1,0),(-1,-1),(-1,1),(1,-1),(1,1)):
            moved=np.roll(elevation,(dz,dx),(0,1))
            if dz>0:moved[:dz,:]=np.inf
            if dz<0:moved[dz:,:]=np.inf
            if dx>0:moved[:,:dx]=np.inf
            if dx<0:moved[:,dx:]=np.inf
            profile=np.minimum(profile,moved+.4)
        profile=np.where(walk,np.round(profile*5)/5,np.inf)
        if np.array_equal(profile,elevation):break
        elevation=profile
    for house in houses:
        if house.get("door"):
            index=at_index(*house["door"]["landing"],bounds=bounds)
            if walk[index]:
                house["base"]=float(elevation[index])
    return walk,np.where(walk,elevation,bank)


def grade_foundations(houses,bodies,wet,land,current,finish,paths,raster,origin,bounds=WORK):
    ox,oy=origin
    owners=np.zeros(current.shape,dtype=np.uint16)
    priority=np.full(current.shape,np.inf)
    for house,geometry in zip(houses,bodies):
        minx,maxx,miny,maxy=geometry.GetEnvelope()
        x0=max(bounds[0],math.floor((minx-ox-1)/2)*2);x1=min(bounds[2],math.ceil((maxx-ox+1)/2)*2)
        z0=max(bounds[1],math.floor((oy-maxy-1)/2)*2);z1=min(bounds[3],math.ceil((oy-miny+1)/2)*2)
        if x0>=x1 or z0>=z1:continue
        top,left=at_index(x0,z0,bounds=bounds);bottom,right=at_index(x1,z1,bounds=bounds);area=np.s_[top:bottom,left:right]
        center=raster([geometry],(x0,z0,x1,z1),STEP)
        samples=raster([geometry],(x0,z0,x1,z1),1).reshape(bottom-top,2,right-left,2).sum(axis=(1,3))
        shape=center|(samples>=2)
        rank=(np.arange(z0+1,z1,STEP)[:,None]-house["z"])**2+(np.arange(x0+1,x1,STEP)[None,:]-house["x"])**2
        take=shape&(rank<priority[area])&land[area]&(wet[area]==0)
        owners[area][take]=house["index"];priority[area][take]=rank[take]
    owners[paths]=0
    dist,indices=distance_transform_edt(owners==0,return_indices=True)
    bases=np.array([0]+[house["base"] for house in houses])
    target=bases[owners[tuple(indices)]]
    delta=np.abs(target-current)
    fade=np.clip(1-(dist*STEP-1.2)/np.clip(3.6+delta*1.1,4.2,8.4),0,1)
    graded=np.round((current+(target-current)*fade)*5)/5
    graded=np.where(land&(wet==0),graded,current)
    graded=np.where(owners>0,bases[owners],graded)
    graded=np.where((finish>0)&(owners==0),np.minimum(graded,current+.2),graded)
    graded=np.where(paths,current,graded)
    for house in houses:
        x,z=house["x"],house["z"]
        row,col=at_index(x,z,bounds=bounds)
        vicinity=np.s_[max(0,row-6):row+7,max(0,col-6):col+7]
        skirt=graded[vicinity][(owners[vicinity]!=house["index"]) & land[vicinity] & (wet[vicinity]==0)]
        house["footing"]=snap(max(.6,min(6.0,house["base"]-float(np.min(skirt,initial=house["base"]))+.8)))
        if house.get("door"):
            x,z=house["door"]["landing"]; rr,cc=at_index(x,z,bounds=bounds)
            house["door"]["landingGrade"]=float(graded[rr,cc])
    return owners,graded,np.where(finish>0,finish,0).astype(np.uint16)


def classify(houses, points, religious, to_point):
    for house in houses:
        shape=house["_geom"]
        house["role"]="utility" if house["sourceArea"]<32 or house["depth"]<3.9 else "home"
        house["roleBasis"]="scale-based ancillary style" if house["role"]=="utility" else "residential style; individual use unverified"
        if religious and religious.Contains(shape.Centroid()) and house["sourceArea"]>50:
            house.update(role="worship",roleBasis="OSM way/1151370383 religious precinct; typological facade")
        if house["role"]=="utility" and house["heightBasis"].startswith("one/two"):
            house["floors"]=1
    for poi in points:
        if poi["role"]!="food":
            continue
        position=to_point(*poi["point"])
        winners=sorted((house["_geom"].Distance(position),house["index"],house) for house in houses if house["role"] not in {"utility","worship"})
        if not winners or winners[0][0]>5 or len(winners)>1 and winners[0][0]>0 and winners[1][0]-winners[0][0]<1.8:
            continue
        house=winners[0][2]
        house["role"]="food";house["roleBasis"]=poi["id"]+" "+poi["kind"]+"; approximate footprint match"
    for house in houses:
        if house["role"] in SPECIAL_FACADES:
            house["facade"]=SPECIAL_FACADES[house["role"]]
        else:
            house["facade"]=["timber","shutter","asymmetric","lattice","gable"][house["index"]%5]


def terrain_lookup(wet,land,grade,x,z,bounds=WORK):
    row,col=at_index(x,z,bounds=bounds)
    if not(0<=row<wet.shape[0] and 0<=col<wet.shape[1]) or wet[row,col] or not land[row,col]:
        return None
    return float(grade[row,col])


def additions(houses, lanes, wet, land, grade, finish, to_point, origin):
    lamp_points=[]
    bridge_rails=[]
    lamp_routes={"way/747038798","way/805401067","way/805406767","way/805387778","way/805387779",
                 "way/805406765","way/805387776","way/805406769"}
    for lane,line in lanes:
        if lane["bridge"]:
            ends=[]
            for source,other in [(lane["points"][0],lane["points"][1]),(lane["points"][-1],lane["points"][-2])]:
                vector=np.array(source)-other
                direction=vector/(np.linalg.norm(vector) or 1)
                for length in (0,.8,1.6,2.4,3.2,4,5.2):
                    level=terrain_lookup(wet,land,grade,*(np.array(source)+direction*length))
                    if level is not None:
                        ends.append(level); break
            lane["deckHeight"]=snap(min(2.8,max(ends,default=1.4)+.2))
            bridge_rails.append({"id":lane["id"],"points":lane["points"],"offset":round(lane["width"]/2-.12,2),"deckHeight":lane["deckHeight"],"kind":"bridge"})
        if lane["sourceId"] not in lamp_routes or lane["bridge"]:continue
        distance=3.5 if lane["sourceId"]=="way/805406767" else 6.5
        while distance<line.Length()-1.5:
            position=line.Value(distance)
            ahead=line.Value(min(line.Length(),distance+.8))
            dx,dz=ahead.GetX()-position.GetX(),position.GetY()-ahead.GetY()
            length=math.hypot(dx,dz) or 1
            ox,oy=origin
            px,pz=position.GetX()-ox,oy-position.GetY()
            for sign in (1,-1):
                side=sign*(lane["width"]/2+.62)
                x,z=px-dz*side/length,pz+dx*side/length
                level=terrain_lookup(wet,land,grade,x,z)
                point=to_point(x,z)
                if level is None or any(math.dist((x,z),(l["x"],l["z"]))<12 for l in lamp_points):
                    continue
                if any(h["_geom"].Distance(point)<.52 or h.get("door") and math.dist((x,z),h["door"]["landing"])<1.5 for h in houses if abs(x-h["x"])<30 and abs(z-h["z"])<30):
                    continue
                if any(other.Distance(point)<.58 for l,other in lanes if l is not lane):
                    continue
                lamp_points.append({"x":round(x,2),"z":round(z,2),"style":"stone" if len(lamp_points)%4==0 else "lantern","sourceId":lane["sourceId"]})
                break
            distance+=17.5
    banks=[]
    edge_indices=np.argwhere(finish==2)
    for row,col in edge_indices:
        r,c=int(row),int(col)
        x,z=WORK[0]+c*STEP+1,WORK[1]+r*STEP+1
        if any(math.hypot(x-lamp["x"],z-lamp["z"])<1.5 for lamp in lamp_points):
            continue
        if not (-324<x<-296 and 4794<z<4815) or any(h["_geom"].Distance(to_point(x,z))<1.4 for h in houses if abs(x-h["x"])<30 and abs(z-h["z"])<30):
            continue
        for dr,dc in [(0,1),(0,-1),(1,0),(-1,0)]:
            if not wet[r+dr,c+dc]:continue
            a=xy(x+.63*dc-.68*dr,z+.63*dr+.68*dc);b=xy(x+.63*dc+.68*dr,z+.63*dr-.68*dc)
            banks.append({"id":"mw-bank-"+str(len(banks)+1),"points":[a,b],"kind":"bank"})
            break
        if len(banks)>=8:break
    return {"lamps":lamp_points,"rails":bridge_rails+banks}


def water_plants(data,island,raster,lanes,to_point):
    bounds=(-1112,4020,384,5060)
    wet=wet_mask(data,bounds)
    land=raster([island],bounds,STEP)
    features={f["id"]:f for f in data["features"]}
    zones=[
        ("mouth","reeds",CHANNEL,(-317,4852),19,10,2.4,3.2,"lower village waterway margin"),
        ("lake","reeds",None,(-364,4869),14,8,2.6,4.3,"sheltered shore outside the landing"),
        ("west","lotus","way/805424861",(-788,4230),12,14,1.5,13.0,"separate west pond, emergent lotus"),
        ("far-west","lily","way/805424858",(-894,4522),13,13,1.35,15.0,"separate southwest pond, floating water lilies"),
    ]
    plants=[]
    for key,kind,source,target,radius,count,spacing,max_depth,context in zones:
        feature=features.get(source)
        water=wet==feature["index"] if feature else (~land)&(wet==0)
        distance=distance_transform_edt(water)*STEP
        best=[]
        rr,cc=np.nonzero(water&(distance<=max_depth)&(distance>0))
        for iz,ix in zip(rr,cc):
            x,z=bounds[0]+ix*STEP+1,bounds[1]+iz*STEP+1
            if source is None and abs(z-4881)<12 and -402<x<-334:continue
            dist=math.hypot(x-target[0],z-target[1])
            if dist>radius+42:continue
            point=to_point(x,z)
            if any(line.Distance(point)<lane["width"]/2+1.45 for lane,line in lanes):
                continue
            best.append((dist,int(iz),int(ix)))
        if not best:continue
        _,anchor_row,anchor_col=min(best)
        center=(bounds[0]+anchor_col*STEP+1,bounds[1]+anchor_row*STEP+1)
        cells=[]
        for _,iz,ix in sorted(best,key=lambda value:((value[1]*15485863 ^ value[2]*32452843 ^ len(key)*92837111)&1023,value[0])):
            jitter=((iz*17+ix*5)%13-6)*.083
            x,z=bounds[0]+ix*STEP+1+jitter,bounds[1]+iz*STEP+1-jitter*.71
            if math.dist((x,z),center)>radius or any(math.dist((x,z),p)<spacing for p in cells):continue
            cells.append(xy(x,z))
            if len(cells)>=count:break
        if cells:
            plants.append({"id":key,"kind":kind,"sourceId":source,"points":cells,"target":xy(*center),"context":context})
    return plants


def design_site(houses, roads, paths, island, raster, height, hydro, religious, points, to_point, origin):
    x0,z0,x1,z1=WORK
    land=raster([island],WORK,STEP)
    wet=wet_mask(hydro,WORK)
    near_river=[f for f in hydro["features"] if f["id"] in {CHANNEL,UPSTREAM}]
    channel_ids=[f["index"] for f in near_river]
    if len(channel_ids)!=2:
        raise ValueError("Expected both source reaches for the lakeside Mingyuewan waterway")
    natural=np.array([[snap(height(x,z)) for x in range(x0+1,x1,2)] for z in range(z0+1,z1,2)])
    lanes=[(lane,ogr.CreateGeometryFromJson(json.dumps({"type":"LineString","coordinates":[[origin[0]+x,origin[1]-z] for x,z in lane["points"]]}))) for lane in paths]
    near_lanes=raster([line.Buffer(4.5) for lane,line in lanes],WORK,STEP)
    bank,finish=bank_grade(wet,land,natural,channel_ids,near_lanes)
    classify(houses,points,religious,to_point)
    bodies=[house["_geom"] for house in houses]
    routing=route_field(raster,island,wet,bank,roads,lanes,bodies)
    routes=nearest_entries(houses,routing,bank)
    walkway,profile=smooth_walkway(houses,routes,wet,land,bank)
    owners,graded,finish=grade_foundations(houses,bodies,wet,land,profile,finish,walkway,raster,origin)
    changed=land&(wet==0)&((np.abs(graded-natural)>.01)|(finish>0)|walkway)
    packed=np.where(changed,(np.round(graded*5).astype(np.uint16)+1)*4+finish,0)
    paths_out=[{"id":"mw-access:"+key,"kind":"access","width":.8,"points":line,"walkway":True,"access":True} for key,line in routes.items()]
    features=additions(houses,lanes,wet,land,graded,finish,to_point,origin)
    return {"pads":run_tiles(owners),"grading":run_tiles(packed),"accessPaths":paths_out,
            "facilities":features,"waterPlants":water_plants(hydro,island,raster,lanes,to_point),
            "waterLevels":{f["id"]:LAKE for f in near_river},"bankFacts":{"channelIds":channel_ids,
            "gradedCells":int(np.count_nonzero(changed)),
            "bankCells":int(np.count_nonzero(finish)),
            "maxBankFaceMetres":round(float(np.max(graded[finish>0]-LAKE,initial=0)),2)},
            "entranceSummary":dict(Counter(house["entranceStatus"] for house in houses)),
            "roleSummary":dict(Counter(house["role"] for house in houses)),
            "padCells":int(np.count_nonzero(owners)),"walkwayGradeCells":int(np.count_nonzero(walkway))}
