"""Build the Dongcun streets and residential fabric in the Xishan world grid."""
from collections import Counter
from datetime import datetime, timezone
import base64
import hashlib
import json
import math
from pathlib import Path

import numpy as np
from osgeo import gdal, ogr, osr

from build_mingyuewan import area_overlap, b64, hash01, load, parts, point, rings, save
from mingyuewan_design import (
    STEP, at_index, classify, footprint_model, grade_foundations, nearest_entries,
    route_field, run_tiles, smooth_walkway, snap, terrain_lookup, wet_mask, xy,
)

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "西山岛_数据"
APP = ROOT / "西山岛_场景"
OUT = DATA / "derived/dongcun"
REFERENCES = ROOT / "西山岛_资料储备/2026-12-01_东村/sources.json"
CORE = (480, -5184, 1584, -4720)
WORK = (448, -5216, 1632, -4688)
CONTEXT = (240, -5464, 1864, -4456)
MAIN_LANE = "way/990856687"
HALL = "way/990856688"
GATE = "node/9155261978"
PLACE = "node/5939534012"
LANE_IDS = {
    MAIN_LANE, "way/990856689", "way/990856690", "way/990857230", "way/990859707",
    "way/990859708", "way/990859709", "way/990859710", "way/990860056", "way/990860057",
}
STREET_ROLES = ("timber", "lattice", "gable", "timber", "lattice")
GATE_WIDTH, GATE_DEPTH, GATE_POST = 2.15, 1.84, 3.3


def render_data(name, variable):
    path = APP / "data" / f"{name}.js"
    return json.loads(path.read_text(encoding="utf-8").removeprefix(f"window.{variable}=").strip().removesuffix(";"))


def make_raster(origin, srs):
    ox, oy = origin
    def raster(geometries, bounds, step, all_touched=False):
        min_x, min_z, max_x, max_z = bounds
        cols, rows = round((max_x-min_x)/step), round((max_z-min_z)/step)
        target = gdal.GetDriverByName("MEM").Create("", cols, rows, 1, gdal.GDT_Byte)
        target.SetGeoTransform([ox+min_x, step, 0, oy-min_z, 0, -step])
        target.SetProjection(srs.ExportToWkt())
        vector = ogr.GetDriverByName("Memory").CreateDataSource("")
        layer = vector.CreateLayer("mask", srs=srs)
        feature = ogr.Feature(layer.GetLayerDefn())
        for geometry in geometries:
            feature.SetGeometry(geometry)
            layer.CreateFeature(feature)
        if geometries:
            gdal.RasterizeLayer(target, [1], layer, burn_values=[1],
                                options=["ALL_TOUCHED=TRUE"] if all_touched else [])
        return target.ReadAsArray() > 0
    return raster


def scoped_features(package, layer_name, origin, bounds):
    ox, oy = origin
    layer = package.GetLayerByName(layer_name)
    layer.SetSpatialFilterRect(ox+bounds[0], oy-bounds[3], ox+bounds[2], oy-bounds[1])
    layer.ResetReading()
    for feature in layer:
        yield feature.GetField("source_id"), feature.GetGeometryRef().Clone(), json.loads(feature.GetField("properties_json"))


def local_point(geometry, origin):
    return xy(geometry.GetX()-origin[0], origin[1]-geometry.GetY())


def source_roads(package, geo, origin):
    roads, lanes = [], []
    widths = {road["id"]:road["width"] for road in geo["roads"]}
    boundary = ogr.CreateGeometryFromWkt(
        f"POLYGON (({origin[0]+CONTEXT[0]} {origin[1]-CONTEXT[1]},"
        f"{origin[0]+CONTEXT[2]} {origin[1]-CONTEXT[1]},"
        f"{origin[0]+CONTEXT[2]} {origin[1]-CONTEXT[3]},"
        f"{origin[0]+CONTEXT[0]} {origin[1]-CONTEXT[3]},"
        f"{origin[0]+CONTEXT[0]} {origin[1]-CONTEXT[1]}))"
    )
    for identity, geometry, properties in scoped_features(package, "osm_roads", origin, CONTEXT):
        if geometry.GetGeometryName() != "LINESTRING":
            continue
        kind = properties.get("highway")
        width = widths.get(identity, 2.0)
        if identity in LANE_IDS and not properties.get("width"):
            width = 2.2 if identity == MAIN_LANE else 1.8 if kind == "pedestrian" else 2.4
        for clipped in parts(geometry.Intersection(boundary),"LINESTRING"):
            if clipped.Length() > .8:
                roads.append((identity, clipped.Clone(), width, kind))
        if identity in LANE_IDS:
            coordinates = [xy(x-origin[0],origin[1]-y) for x,y,*_ in geometry.GetPoints()]
            lanes.append(({"id":identity,"sourceId":identity,"kind":kind,"points":coordinates,
                           "width":width,"walkway":True,"stone":True,
                           "surface":"granite" if identity==MAIN_LANE else "gray-brick"},geometry))
    if {lane["id"] for lane,_ in lanes} != LANE_IDS:
        raise ValueError("Dongcun's archived street coverage has changed")
    return roads, lanes


def build_footprints(package, origin, island, residential, hall, street, height):
    houses, rejected = [], []
    zone = residential.Buffer(48)
    for identity, geometry, attributes in scoped_features(package,"overture_buildings",origin,CORE):
        centroid = geometry.Centroid()
        x,z = local_point(centroid,origin)
        if not(CORE[0]<=x<CORE[2] and CORE[1]<=z<CORE[3]) or not zone.Intersects(centroid) or not island.Intersects(centroid):
            continue
        polygon = max(parts(geometry,"POLYGON"),key=lambda body:body.GetArea(),default=None)
        if polygon is None or polygon.GetArea()<12 or not polygon.IsValid():
            rejected.append({"id":identity,"reason":"empty, invalid or under 12m²"})
            continue
        outlines = rings(polygon,*origin)
        model = footprint_model(polygon,outlines,origin)
        if model["depth"]<1.5 or model["width"]<2.5:
            rejected.append({"id":identity,"reason":"below the physical footprint display size"})
            continue
        source_area = polygon.GetArea()
        if any(polygon.Intersects(house["_geom"]) and area_overlap(polygon,house["_geom"])/min(source_area,house["sourceArea"])>.86 for house in houses):
            rejected.append({"id":identity,"reason":"duplicate outline"})
            continue
        floors = attributes.get("num_floors")
        floor_design = 1 if source_area<43 or hash01(x,z,176)<.36 else 2
        base = snap(np.median([height(px,pz) for ring in outlines for px,pz in ring]))
        house = {"id":identity,"source":"Overture 2026-11-18.0","index":len(houses)+1,"rings":outlines,
                 "sourceArea":round(source_area,2),"base":base,"floors":max(1,min(2,int(floors or floor_design))),
                 "heightBasis":"source floor count" if floors else "one/two-storey design",
                 "_geom":polygon.Clone(),**model}
        if polygon.Intersects(hall) and area_overlap(polygon,hall)/source_area>.97 and source_area>900:
            house.update(landmark="xu-hall",_entranceDirection=(1,0))
        elif polygon.Distance(street)<33 and source_area>30:
            house.update(regionalStyle="dongcun-street",gableWall=house["index"]%4==0)
        houses.append(house)
    classify(houses,[],None,lambda x,z:point(x,z,*origin))
    landmarks = [house for house in houses if house.get("landmark")]
    if len(landmarks)!=1:
        raise ValueError("Expected one Overture footprint coincident with the mapped Xu ancestral hall")
    for house in houses:
        if house.get("landmark"):
            house.update(role="worship",facade="hall",rowCount=3,
                         roleBasis="OSM way/990856688 overlaps source footprint; courtyard form interpreted from published references")
        elif house.get("regionalStyle") and house["role"]=="home":
            house["facade"]=STREET_ROLES[house["index"]%len(STREET_ROLES)]
    return houses, rejected, landmarks[0]


def layout_access(houses, roads, lanes, island, raster, height, hydro, origin):
    land = raster([island], WORK, STEP)
    wet = wet_mask(hydro, WORK)
    natural = np.array([[snap(height(x,z)) for x in range(WORK[0]+1,WORK[2],STEP)]
                        for z in range(WORK[1]+1,WORK[3],STEP)])
    bodies = [house["_geom"] for house in houses]
    routing = route_field(raster,island,wet,natural,roads,lanes,bodies,WORK)
    routes = nearest_entries(houses,routing,natural,WORK)
    walk, profile = smooth_walkway(houses,routes,wet,land,natural,WORK)
    owners, graded, _ = grade_foundations(houses,bodies,wet,land,profile,np.zeros_like(wet),walk,raster,origin,WORK)
    changed = land&(wet==0)&((np.abs(graded-natural)>.01)|walk)
    encoded = np.where(changed,(np.round(graded*5).astype(np.uint16)+1)*4,0)
    paths = [{"id":"dongcun-access:"+identity,"kind":"access","width":.8,"points":line,"walkway":True,"access":True}
             for identity,line in routes.items()]
    return run_tiles(owners,WORK),run_tiles(encoded,WORK),paths,(wet,land,graded),int(np.count_nonzero(owners))


def furnishings(lanes, houses, terrain, origin, gate_link):
    wet, land, graded = terrain
    lamps, drains, yards = [], [], []
    entrances = [house["door"]["landing"] for house in houses if house.get("door")]
    gate = gate_link["points"][1]
    street = next(geometry for lane,geometry in lanes if lane["id"]==MAIN_LANE)
    def dry(x,z):
        return terrain_lookup(wet,land,graded,x,z,WORK) is not None
    def clear(x,z,space):
        candidate = point(x,z,*origin)
        return all(house["_geom"].Distance(candidate)>space for house in houses
                   if abs(house["x"]-x)<48 and abs(house["z"]-z)<48)
    for lane,geometry in lanes:
        interval = 23 if lane["id"]==MAIN_LANE else 28
        for distance in range(9,int(geometry.Length())-6,interval):
            center = local_point(geometry.Value(distance),origin)
            ahead = local_point(geometry.Value(distance+1),origin)
            dx,dz = ahead[0]-center[0],ahead[1]-center[1]
            length = math.hypot(dx,dz)
            if length < .14:
                continue
            offset = lane["width"]/2+.47
            for side in (1,-1):
                x,z = center[0]-side*offset*dz/length,center[1]+side*offset*dx/length
                if math.dist((x,z),gate)<5 or not dry(x,z) or not clear(x,z,.65) or any(math.dist((x,z),door)<1.5 for door in entrances):
                    continue
                if any(math.dist((x,z),(lamp["x"],lamp["z"]))<12.5 for lamp in lamps):
                    continue
                lamps.append({"x":round(x,2),"z":round(z,2),"style":"stone" if len(lamps)%4==0 else "lantern"})
                break
        if lane["id"]!=MAIN_LANE:
            continue
        points = lane["points"]
        for first,last in zip(points,points[1:]):
            length = math.dist(first,last)
            if length<4:
                continue
            dx,dz = (last[0]-first[0])/length,(last[1]-first[1])/length
            offset = lane["width"]/2+.29
            for distance in np.arange(2,length-2,3.2):
                x,z = first[0]+dx*distance+dz*offset,first[1]+dz*distance-dx*offset
                start,end = (x-dx*1.28,z-dz*1.28),(x+dx*1.28,z+dz*1.28)
                if (math.dist((x,z),gate_link["points"][0])>2.5
                        and all(dry(*p) and clear(*p,.22) for p in (start,(x,z),end))
                        and all(math.dist((x,z),door)>1.35 for door in entrances)):
                    drains.append({"from":xy(*start),"to":xy(*end),"sourceId":MAIN_LANE})
    for house in sorted(houses,key=lambda house:house["_geom"].Distance(street)):
        if len(yards)>=10:
            break
        entry = house.get("door")
        if not entry or house["role"]!="home" or house["sourceArea"]<70:
            continue
        nx,nz = entry["outward"]
        x,z = entry["point"][0]+nx*2.45,entry["point"][1]+nz*2.45
        width,depth = min(5.2,house["width"]*.46),2.8
        perimeter = [(x+nx*d-nz*w,z+nz*d+nx*w) for d in (-depth/2,depth/2) for w in (-width/2,width/2)]
        if (all(dry(*p) and clear(*p,.23) and street.Distance(point(*p,*origin))>1.32 for p in perimeter+[(x,z)])
                and all(math.dist((x,z),(yard["x"],yard["z"]))>14 for yard in yards)):
            yards.append({"x":round(x,2),"z":round(z,2),"angle":round(math.atan2(nx,-nz),6),"width":round(width,2),"depth":depth})
    return lamps, drains, yards


def cover_and_plants(package, island, residential, roads, raster, origin, srs):
    min_x,min_z,max_x,max_z = CONTEXT
    cols,rows = (max_x-min_x)//4,(max_z-min_z)//4
    ox,oy = origin
    labels = gdal.Warp("",str(DATA/"derived/cover_candidates_20m.tif"),format="MEM",dstSRS=srs.ExportToWkt(),
                       outputBounds=[ox+min_x,oy-max_z,ox+max_x,oy-min_z],width=cols,height=rows,
                       resampleAlg="near").ReadAsArray().astype(np.uint8)
    land = raster([island],CONTEXT,4)
    village = raster([residential],CONTEXT,4)
    road = raster([g.Buffer(width/2+1.05) for _,g,width,_ in roads],CONTEXT,4,True)
    occupied = raster([g.Buffer(2.2) for _,g,_ in scoped_features(package,"overture_buildings",origin,CONTEXT)],CONTEXT,4,True)
    wet = raster([g for _,g,_ in scoped_features(package,"hydro_areas",origin,CONTEXT)]+
                 [g.Buffer(3) for _,g,_ in scoped_features(package,"hydro_waterways",origin,CONTEXT)],CONTEXT,4,True)
    labels[village]=7
    labels[occupied|road]=5
    labels[wet|~land]=6
    trees, ground = [], []
    for z in range(min_z+5,max_z-5,9):
        for x in range(min_x+5,max_x-5,9):
            px = snap(x+(hash01(x,z,37)-.5)*5)
            pz = snap(z+(hash01(x,z,43)-.5)*5)
            row,col = at_index(px,pz,4,CONTEXT)
            if not land[row,col] or road[row,col] or occupied[row,col] or wet[row,col]:
                continue
            label = int(labels[row,col])
            density = {1:.70,2:.22,3:.04,7:.15}.get(label,0)
            if hash01(x,z,90)<density:
                kind = ["camphor","deciduous","evergreen","pine"][min(3,int(hash01(x,z,71)*4))] if label==1 else "loquat" if label==7 else "deciduous"
                trees.append({"x":px,"z":pz,"kind":kind,"scale":round(.72+hash01(x,z,19)*.65,2),"rotation":round(hash01(x,z,65)*math.tau,3)})
            elif label in (1,2,3,7) and hash01(x,z,302)<.20:
                ground.append({"x":px,"z":pz,"kind":"litter" if label==1 else "shrub" if label==7 else "grass",
                               "rotation":round(hash01(x,z,83)*math.tau,3)})
    cover = {"minX":min_x,"minZ":min_z,"cols":cols,"rows":rows,"step":4,"values":b64(labels,"uint8")}
    return cover,trees,ground


def main():
    gdal.UseExceptions()
    ogr.UseExceptions()
    OUT.mkdir(parents=True,exist_ok=True)
    geo = render_data("geography","XSGeography")
    hydro = render_data("hydrography","XSHydroData")
    origin = geo["originUTM"]
    srs = osr.SpatialReference()
    srs.ImportFromEPSG(32651)
    raster = make_raster(origin,srs)
    grid = geo["terrain"]
    heights = np.frombuffer(base64.b64decode(grid["heights"]),dtype="<i2").reshape(grid["rows"],grid["cols"])*grid["heightQuantum"]
    def height(x,z):
        tx,tz = (x-grid["minX"])/grid["step"]-.5,(z-grid["minZ"])/grid["step"]-.5
        col,row = math.floor(tx),math.floor(tz)
        tx,tz = tx-col,tz-row
        return max(.6,float((heights[row,col]*(1-tx)+heights[row,col+1]*tx)*(1-tz)+
                             (heights[row+1,col]*(1-tx)+heights[row+1,col+1]*tx)*tz))
    package = ogr.Open(str(DATA/"working/xishan_sources_utm51n.gpkg"),0)
    main_island = package.GetLayerByName("main_island").GetNextFeature()
    island = main_island.GetGeometryRef().Clone()
    residential = next(g for identity,g,_ in scoped_features(package,"osm_land_water",origin,CONTEXT) if identity=="way/813757010")
    hall_boundary = next(g for identity,g,_ in scoped_features(package,"osm_buildings",origin,CONTEXT) if identity==HALL)
    gate_position = next(local_point(g,origin) for identity,g,_ in scoped_features(package,"osm_named_places",origin,CORE) if identity==GATE)
    roads,lanes = source_roads(package,geo,origin)
    street = next(g for lane,g in lanes if lane["id"]==MAIN_LANE)
    houses,rejected,hall = build_footprints(package,origin,island,residential,hall_boundary,street,height)
    pads,grading,access,terrain,pad_cells=layout_access(houses,roads,lanes,island,raster,height,hydro,origin)
    [gate_x,gate_z]=gate_position
    gate_walk=[xy(gate_x,-4999.4),gate_position,xy(gate_x,gate_z+1.8),[955.48,-4993.45],[955.52,-4986.38]]
    gate_link={"id":"dongcun-gate-link","kind":"path","points":gate_walk,"width":1.35,
               "stone":True,"walkway":True,"surface":"gray-brick","basis":"scene approach between mapped footprints, from the source street through the named gate"}
    lamps,drains,yards=furnishings(lanes,houses,terrain,origin,gate_link)
    cover,trees,ground=cover_and_plants(package,island,residential,roads,raster,origin,srs)
    stats={"sourceFootprints":len(houses),"doors":sum("door" in house for house in houses),
           "connectedEntrances":sum(house["entranceStatus"]=="connected to mapped lane" for house in houses),
           "accessPaths":len(access),"trees":len(trees),"groundClumps":len(ground),"stoneLanes":len(lanes),
           "courts":len(yards),"padChunks":len(pads),"padCells":pad_cells,"lamps":len(lamps),"drains":len(drains),
           "coverageAreaSquareKm":(CONTEXT[2]-CONTEXT[0])*(CONTEXT[3]-CONTEXT[1])/1e6}
    records=[{key:value for key,value in house.items() if not key.startswith("_")} for house in houses]
    gate={"id":GATE,"name":"栖贤巷门","point":gate_position,"width":GATE_WIDTH,"depth":GATE_DEPTH,"postHeight":GATE_POST,
          "base":terrain_lookup(*terrain,*gate_position,WORK),"angle":0,"source":"OSM point; dimensions and visual form from published field account"}
    landmarks={"gate":gate,"hall":{"id":HALL,"name":"徐家祠堂","building":hall["id"],"point":[hall["x"],hall["z"]],
                                  "entry":hall["door"]["point"],"source":"OSM building polygon; Overture coincident footprint; published photos"}}
    cameras={
        "village":{"point":[929,-4950],"distance":470,"pitch":.55,"yaw":.39,"offset":10},
        "street":{"point":[942,-5001],"eye":[918,-5002.7],"eyeHeight":1.66,"pitch":.045},
        "gate":{"point":xy(gate_x,gate_z+.18),"eye":[965.4,gate_z-8.5],"eyeHeight":1.95,"pitch":.045},
        "hall":{"point":hall["door"]["point"],"eye":[741.16,-4967.72],"eyeHeight":2.65,"pitch":.045},
        "court":{"point":[hall["x"],hall["z"]-5],"distance":41,"pitch":.78,"yaw":-.65,"offset":2.2},
    }
    placed_lanes=[lane for lane,_ in lanes]
    result={"id":"dongcun","name":"东村古村","anchorId":PLACE,"version":"dongcun-1","bounds":CONTEXT,"core":CORE,
            "cover":cover,"buildings":records,"lanes":placed_lanes+[gate_link],"accessPaths":access,"pads":pads,
            "grading":grading,"trees":trees,"ground":ground,"courts":yards,"facilities":{"lamps":lamps,"rails":[]},
            "waterPlants":[],"drains":drains,"landmarks":landmarks,"cameras":cameras,"stats":stats}
    manifest={"site":"东村古村","generatedUTC":datetime.now(timezone.utc).isoformat(),"bounds":CONTEXT,"core":CORE,
              "originUTM":origin,"stats":stats,"landmarks":landmarks,"laneSources":[lane["sourceId"] for lane in placed_lanes],
              "roles":dict(Counter(house["role"] for house in houses)),"excluded":rejected,
              "modelBasis":{
                  "footprints":"Overture source outlines inside OSM residential way/813757010 and its 48m edge, clipped to the core window.",
                  "streets":"OSM centre lines. Widths without a source tag, gray brick pavements, drainage segments, small stone courtyards, and the gate approach are scene design.",
                  "terrain":"Local grades and entry approaches derived from the same two-metre foundation method as Mingyuewan.",
                  "landmarks":"Gate width, plan depth and post height follow the field account. Hall shell follows the mapped outline. Yard, divisions and ornament are photographic interpretation.",
                  "structures":"Individual elevations, entrances, planting and non-mapped uses are designed. Jingxiu Hall informs typology; the model does not assign it an unverified building.",
              }}
    inputs=[APP/"data/geography.js",APP/"data/hydrography.js",DATA/"osm/raw/roads.json",DATA/"osm/raw/places.json",
            DATA/"overture/buildings_bbox_2026-11-18.0.geojson.gz",DATA/"derived/cover_candidates_20m.tif",REFERENCES]
    manifest["sources"]=[{"path":path.relative_to(ROOT).as_posix(),"sha256":hashlib.sha256(path.read_bytes()).hexdigest()} for path in inputs]
    features=[{"type":"Feature","geometry":json.loads(house["_geom"].ExportToJson()),
               "properties":{key:value for key,value in public.items() if key not in ("rings","localRings")}}
              for house,public in zip(houses,records)]
    save(OUT/"manifest.json",manifest)
    save(OUT/"source_buildings_utm51n.geojson",{"type":"FeatureCollection","crs":{"type":"name","properties":{"name":"EPSG:32651"}},"features":features})
    (APP/"data/dongcun.js").write_text("window.XSDongcunData="+json.dumps(result,ensure_ascii=False,separators=(",",":"))+";\n",encoding="utf-8")
    catalog=load(DATA/"catalog.json")
    catalog["dongcun"]={"manifest":"derived/dongcun/manifest.json",**stats,"identity":"source-positioned streets and buildings with evidence-bounded heritage interpretation"}
    save(DATA/"catalog.json",catalog)
    (DATA/"catalog.js").write_text("window.XSCatalog="+json.dumps(catalog,ensure_ascii=False,separators=(",",":"))+";\n",encoding="utf-8")
    print(json.dumps({"passed":True,"stats":stats,"propBytes":(APP/"data/dongcun.js").stat().st_size},ensure_ascii=False),flush=True)


if __name__=="__main__":
    main()
