"""Build Tangli on the Xishan island grid from the archived map and photo references."""

from collections import Counter
from datetime import datetime, timezone
import base64
import hashlib
import json
import math

import numpy as np
from osgeo import gdal, ogr, osr

from build_dongcun import APP, DATA, ROOT, local_point, make_raster, render_data, scoped_features
from build_mingyuewan import area_overlap, b64, hash01, load, parts, point, rings, save
from mingyuewan_design import (
    STEP, at_index, classify, footprint_model, grade_foundations, nearest_entries,
    route_field, run_tiles, smooth_walkway, snap, terrain_lookup, wet_mask, xy,
)

OUT = DATA / "derived/tangli"
REFERENCES = ROOT / "西山岛_资料储备/2026-12-01_堂里/sources.json"
CORE = (-3696, -2152, -3040, -1080)
WORK = (-3728, -2184, -3008, -1048)
CONTEXT = (-3864, -2264, -2864, -976)
VILLAGE = "node/5939534013"
RESIDENTIAL = "way/813539421"
MUSEUM = "way/991720078"
SCHOOL = "node/2071132845"
STREAM = "way/983131001"
APPROACH = "way/991720077"
LANE_FINISH = {
    APPROACH: (2.5, "granite"),
    "way/160098948": (3.2, "granite"),
    "way/991720079": (1.8, "gray-brick"),
    "way/160098949": (1.8, "gray-brick"),
    "way/804356020": (1.6, "gray-brick"),
    "way/804356021": (1.6, "gray-brick"),
}
COURTYARD_ORIGIN = (-3505, -1520)
COURTYARD_ANGLE = -.675
GATE = (18.0, 3.8)
FRONT = (24.0, -10.0, 44.8, 28.0)
MIDDLE = (23.5, -32.75, 44.0, 11.7)
REAR = (22.0, -49.2, 41.0, 12.0)


def rectangle(x, z, width, depth, origin, place=xy):
    ox, oy = origin
    ring = ogr.Geometry(ogr.wkbLinearRing)
    for side_x, side_z in [(-1, -1), (1, -1), (1, 1), (-1, 1), (-1, -1)]:
        u, v = place(x + side_x * width / 2, z + side_z * depth / 2)
        ring.AddPoint_2D(ox + u, oy - v)
    polygon = ogr.Geometry(ogr.wkbPolygon)
    polygon.AddGeometry(ring)
    return polygon


def museum_point(u, v):
    x, z = COURTYARD_ORIGIN
    cs, sn = math.cos(COURTYARD_ANGLE), math.sin(COURTYARD_ANGLE)
    return xy(x + u * cs - v * sn, z + u * sn + v * cs)


def source_roads(package, geography, origin):
    roads, lanes = [], []
    widths = {road["id"]: road["width"] for road in geography["roads"]}
    x0, z0, x1, z1 = CONTEXT
    bounds = rectangle((x0+x1)/2, (z0+z1)/2, x1-x0, z1-z0, origin)
    for identity, geom, tags in scoped_features(package, "osm_roads", origin, CONTEXT):
        if geom.GetGeometryName() != "LINESTRING":
            continue
        kind = tags["highway"]
        width = widths.get(identity, 2.0)
        if identity in LANE_FINISH:
            fallback, finish = LANE_FINISH[identity]
            width = width if tags.get("width") else fallback
            lane = {"id": identity, "sourceId": identity, "kind": kind, "width": width,
                    "walkway": True, "stone": True, "surface": finish,
                    "points": [xy(x-origin[0], origin[1]-y) for x, y, *_ in geom.GetPoints()]}
            lanes.append(lane)
        for segment in parts(geom.Intersection(bounds), "LINESTRING"):
            if segment.Length() > .8:
                roads.append((identity, segment.Clone(), width, kind))
    if {lane["sourceId"] for lane in lanes} != LANE_FINISH.keys():
        raise ValueError("Tangli's archived approach and lane coverage has changed")
    designed_lanes = [(lane, geom) for lane in lanes for identity, geom, _, _ in roads if lane["id"] == identity]
    return roads, sorted(lanes, key=lambda lane: lane["id"]), designed_lanes


def buildings(package, origin, island, village, museum, school, street, height):
    houses, excluded = [], []
    landmark = None
    extent = village.Buffer(38)
    for identity, geometry, attributes in scoped_features(package, "overture_buildings", origin, CORE):
        centroid = geometry.Centroid()
        x, z = local_point(centroid, origin)
        if not (CORE[0] <= x < CORE[2] and CORE[1] <= z < CORE[3] and island.Intersects(centroid)):
            continue
        if not extent.Intersects(centroid) and not museum.Intersects(centroid):
            continue
        body = max(parts(geometry, "POLYGON"), key=lambda item: item.GetArea(), default=None)
        if body is None or not body.IsValid() or body.GetArea() < 12:
            excluded.append({"id": identity, "reason": "invalid, empty or below 12 square metres"})
            continue
        world_rings = rings(body, *origin)
        model = footprint_model(body, world_rings, origin)
        if model["depth"] < 1.5 or model["width"] < 2.5:
            excluded.append({"id": identity, "reason": "below the footprint display size"})
            continue
        area = body.GetArea()
        house = {"id": identity, "source": "Overture 2026-11-18.0", "rings": world_rings,
                 "sourceArea": round(area, 2), "base": snap(height(x, z)), "_geom": body.Clone(), **model}
        if area > 5000 and area_overlap(body, museum) / max(area, museum.GetArea()) > .98:
            if landmark:
                raise ValueError("More than one source record matches the museum perimeter")
            landmark = house
            continue
        if any(body.Intersects(other["_geom"]) and
               area_overlap(body, other["_geom"]) / min(area, other["sourceArea"]) > .86 for other in houses):
            excluded.append({"id": identity, "reason": "duplicate outline"})
            continue
        floors = attributes.get("num_floors")
        design = 1 if area < 42 or hash01(x, z, 176) < .34 else 2
        house.update(index=len(houses)+1, floors=max(1, min(3, int(floors or design))),
                     heightBasis="source floor count" if floors else "one/two-storey design")
        if body.Distance(street) < 42 and area > 30:
            house.update(regionalStyle="tangli-street", gableWall=hash01(x, z, 44) < .38)
        houses.append(house)
    if landmark is None:
        raise ValueError("The museum perimeter no longer matches an archived Overture outline")
    classify(houses, [], None, lambda x, z: point(x, z, *origin))
    for house in houses:
        if house.get("regionalStyle") and house["role"] == "home":
            house["facade"] = ["lattice", "gable", "timber", "asymmetric", "shutter"][house["index"] % 5]
    matches = sorted((house["_geom"].Distance(school), house["index"], house) for house in houses)
    if len(matches) > 1 and matches[0][0] < 9 and matches[1][0] - matches[0][0] > 6:
        matches[0][2].update(role="school", facade="school", floors=2,
                             roleBasis=f"approximate match to OSM school point {SCHOOL}; building elevations designed")
    return houses, landmark, excluded


def museum_layout(height, street, perimeter, origin):
    entry = museum_point(*GATE)
    vertices = np.array([(x-origin[0], origin[1]-y) for x, y, *_ in street.GetPoints()])
    starts, spans = vertices[:-1], np.diff(vertices, axis=0)
    fractions = np.clip(np.sum((entry-starts)*spans, axis=1)/np.maximum(.001, np.sum(spans**2, axis=1)), 0, 1)
    candidates = starts+fractions[:,None]*spans
    source_tie = xy(*candidates[np.argmin(np.sum((entry-candidates)**2, axis=1))])
    front_base = snap(height(*source_tie))
    terraces = [(FRONT, front_base), ((39.3, -14.5, 15.6, 21.6), front_base),
                ((16.8, -24.0, 25.5, 4.5), front_base),
                (MIDDLE, front_base+1.0), (REAR, front_base+2.4),
                ((36.1, -44.0, 13.0, 12.6), front_base+2.4)]
    rooms = [
        (16.8, -16.8, 24.0, 9.0, "entry", front_base),
        (16.8, -33.0, 24.0, 10.0, "hall", front_base+1.0),
        (16.8, -49.0, 24.0, 10.4, "gallery", front_base+2.4),
        (36.1, -44.0, 11.4, 11.0, "wing", front_base+2.4),
    ]
    uphill = [(-16.4, -36.4, 14.0, 9.0), (-27.8, -53.2, 23.8, 11.6),
              (-26.6, -70.2, 27.8, 11.0), (-23.0, -87.0, 29.4, 11.6),
              (-23.8, -105.0, 32.6, 13.0), (1.1, -94.8, 10.4, 21.2)]
    for index, (u, v, w, d) in enumerate(uphill):
        base = snap(height(*museum_point(u, v)))
        rooms.append((u, v, w, d, "gallery" if index in (2, 4) else "wing", base))
        terraces.append(((u, v, w+2.4, d+3.6), base))
    for u, v, w, d, _, _ in rooms:
        if not perimeter.Buffer(.2).Contains(rectangle(u, v, w+.7, d+.7, origin, museum_point)):
            raise ValueError(f"A designed museum building at {u}, {v} crosses the mapped property outline")
    pool = {"base": round(front_base+.045, 3), "rows": [
        [36, 44, -8, -6], [34.4, 45.6, -11.2, -8], [32.8, 46.4, -17.6, -11.2],
        [34.4, 45.6, -21.6, -17.6], [36, 44, -24, -21.6],
    ]}
    court = {"x": 16.8, "z": -25.25, "width": 24.4, "depth": 6.5}
    layout = {"anchorId": MUSEUM, "name": "西山雕花楼 · 仁本堂", "origin": COURTYARD_ORIGIN,
              "angle": COURTYARD_ANGLE, "entry": entry, "gate": GATE, "streetTie": source_tie,
              "base": front_base, "rooms": [dict(zip(("u", "v", "w", "d", "form", "base"), data)) for data in rooms],
              "pool": pool, "court": court}
    return layout, terraces


def terrain_and_routes(houses, roads, lanes, island, museum, layout, terraces, raster, height, hydro, origin):
    land = raster([island], WORK, STEP)
    wet = wet_mask(hydro, WORK)
    bodies = [house["_geom"] for house in houses]
    stream_id = next(feature["index"] for feature in hydro["features"] if feature["id"] == STREAM)
    overlaps = raster([body.Buffer(.25) for body in bodies], WORK, STEP, True)
    restored = overlaps & land & (wet == stream_id)
    wet[restored] = 0
    natural = np.array([[snap(height(x, z)) for x in range(WORK[0]+1, WORK[2], STEP)]
                        for z in range(WORK[1]+1, WORK[3], STEP)])
    grade = natural.copy()
    for shape, base in terraces:
        zone = rectangle(*shape, origin, museum_point).Intersection(museum)
        margin = raster([zone.Buffer(2.2)], WORK, STEP)
        grade = np.where(margin & land & (wet == 0), np.round((grade*.40+base*.60)*5)/5, grade)
        level = raster([zone], WORK, STEP)
        grade[level & land & (wet == 0)] = snap(base)
    apron = rectangle(18.0, 6.9, 25.0, 7.2, origin, museum_point)
    approach = raster([apron], WORK, STEP) & ~overlaps & land & (wet == 0)
    grade[approach] = layout["base"]
    pool = layout["pool"]
    bottom = [rectangle((a+b)/2, (c+d)/2, b-a, d-c, origin, museum_point) for a, b, c, d in pool["rows"]]
    grade[raster(bottom, WORK, STEP) & land & (wet == 0)] = snap(pool["base"]-.6)
    routing = route_field(raster, island, wet, grade, roads, lanes, bodies+[museum], WORK, cost_limit=224)
    routes = nearest_entries(houses, routing, grade, WORK)
    walk, profile = smooth_walkway(houses, routes, wet, land, grade, WORK)
    finish = np.where(restored, 2, 0).astype(np.uint16)
    owners, graded, bank = grade_foundations(houses, bodies, wet, land, profile, finish, walk, raster, origin, WORK)
    inside = raster([museum], WORK, STEP)
    graded[inside & land & (wet == 0)] = grade[inside & land & (wet == 0)]
    changed = land & (wet == 0) & ((np.abs(graded-natural) > .01) | walk | inside | restored)
    encoded = np.where(changed, (np.round(graded*5).astype(np.uint16)+1)*4+bank, 0)
    access = [{"id": "tangli-access:"+identity, "kind": "access", "width": .8,
               "points": line, "walkway": True, "access": True} for identity, line in routes.items()]
    bank_tiles = run_tiles(np.where(restored, stream_id, 0), WORK)
    return run_tiles(owners, WORK), run_tiles(encoded, WORK), bank_tiles, int(np.count_nonzero(restored)), access, (wet, land, graded)


def river_plants(hydro, terrain):
    wet, land, grade = terrain
    index = next(feature["index"] for feature in hydro["features"] if feature["id"] == STREAM)
    patch = []
    for row, col in zip(*np.nonzero(wet == index)):
        x, z = WORK[0]+col*STEP+1, WORK[1]+row*STEP+1
        if not -2095 < z < -1872 or not col or not land[row, col-1] or wet[row, col-1]:
            continue
        if hash01(x, z, 71) < .34 and all(math.dist((x,z), p) > 7 for p in patch):
            patch.append(xy(x,z))
    return [{"id": "lower-stream", "sourceId": STREAM, "kind": "reeds", "points": patch,
             "target": [-3207, -1958]}] if patch else []


def public_space(lanes, houses, museum, terrain, origin):
    bodies = [house["_geom"] for house in houses]
    lamps, courts = [], []
    landings = [house["door"]["landing"] for house in houses if house.get("door")]

    def open_space(x, z, clearance):
        if terrain_lookup(*terrain, x, z, WORK) is None:
            return False
        geometry = point(x, z, *origin)
        return museum.Distance(geometry) > clearance and all(body.Distance(geometry) > clearance for body in bodies)

    for lane, geom in sorted(lanes, key=lambda item: item[0]["id"] != APPROACH):
        for distance in range(11, int(geom.Length())-5, 22 if lane["id"] == APPROACH else 34):
            x, z = local_point(geom.Value(distance), origin)
            xx, zz = local_point(geom.Value(distance+1), origin)
            length = math.hypot(xx-x, zz-z)
            if length < .2:
                continue
            offset = lane["width"]/2+.63
            for side in (1, -1):
                px, pz = x-side*(zz-z)*offset/length, z+side*(xx-x)*offset/length
                if not open_space(px, pz, .58) or any(math.dist((px,pz), entry) < 1.55 for entry in landings):
                    continue
                if any(math.dist((px,pz), (lamp["x"],lamp["z"])) < 15 for lamp in lamps):
                    continue
                lamps.append({"x": round(px, 2), "z": round(pz, 2), "style": "stone" if len(lamps) % 4 == 0 else "lantern"})
                break
    lane_geometry = [geometry for _, geometry in lanes]
    main_lane = next(geometry for lane,geometry in lanes if lane["id"] == APPROACH)
    for house in sorted(houses, key=lambda record: record["_geom"].Distance(main_lane)):
        door = house.get("door")
        if len(courts) >= 12 or not door or house["role"] not in {"home", "school"} or house["sourceArea"] < 75:
            continue
        nx, nz = door["outward"]
        x, z = door["point"][0]+nx*2.6, door["point"][1]+nz*2.6
        w, d = min(5.6, house["width"]*.43), 2.6
        perimeter = [(x+nx*u-nz*v,z+nz*u+nx*v) for u in (-d/2,d/2) for v in (-w/2,w/2)]
        if (all(open_space(*p, .25) and all(geometry.Distance(point(*p,*origin)) > 1.5 for geometry in lane_geometry)
                for p in perimeter+[(x,z)]) and all(math.dist((x,z), (item["x"],item["z"])) > 17 for item in courts)):
            courts.append({"x": round(x,2), "z": round(z,2), "width": round(w,2), "depth": d,
                           "angle": round(math.atan2(nx,-nz), 6)})
    return lamps, courts


def cover_and_plants(package, island, village, roads, access, raster, origin, srs):
    min_x, min_z, max_x, max_z = CONTEXT
    cols, rows = (max_x-min_x)//4, (max_z-min_z)//4
    ox, oy = origin
    labels = gdal.Warp("", str(DATA/"derived/cover_candidates_20m.tif"), format="MEM", dstSRS=srs.ExportToWkt(),
                       outputBounds=[ox+min_x, oy-max_z, ox+max_x, oy-min_z], width=cols, height=rows,
                       resampleAlg="near").ReadAsArray().astype(np.uint8)
    land = raster([island], CONTEXT, 4)
    settlement = raster([village], CONTEXT, 4)
    occupied = raster([g.Buffer(1.35) for _,g,_ in scoped_features(package, "overture_buildings", origin, CONTEXT)], CONTEXT, 4, True)
    route_buffers = [g.Buffer(width/2+.9) for _,g,width,_ in roads]
    for route in access:
        line = ogr.Geometry(ogr.wkbLineString)
        for x, z in route["points"]:
            line.AddPoint_2D(ox+x, oy-z)
        route_buffers.append(line.Buffer(.72))
    paths = raster(route_buffers, CONTEXT, 4, True)
    wet = raster([g for _,g,_ in scoped_features(package, "hydro_areas", origin, CONTEXT)]+
                 [g.Buffer(4.1) for _,g,_ in scoped_features(package, "hydro_waterways", origin, CONTEXT)], CONTEXT, 4, True)
    labels[settlement & (labels == 4)] = 7
    labels[occupied | paths] = 5
    labels[wet | ~land] = 6
    trees, ground = [], []
    for z in range(min_z+5, max_z-5, 9):
        for x in range(min_x+5, max_x-5, 9):
            px = snap(x+(hash01(x,z,37)-.5)*5)
            pz = snap(z+(hash01(x,z,43)-.5)*5)
            row, col = at_index(px, pz, 4, CONTEXT)
            if not land[row,col] or occupied[row,col] or paths[row,col] or wet[row,col]:
                continue
            label = int(labels[row,col])
            in_village = settlement[row,col]
            density = .16 if in_village else {1: .65, 2: .24, 3: .05, 7: .12}.get(label, 0)
            if hash01(x,z,98) < density:
                species = ("camphor", "deciduous", "evergreen", "pine") if label == 1 and not in_village else ("loquat", "camphor", "deciduous")
                kind = species[int(hash01(x,z,71)*len(species))]
                trees.append({"x": px, "z": pz, "kind": kind, "scale": round(.65+hash01(x,z,19)*.65, 2),
                              "rotation": round(hash01(x,z,65)*math.tau, 3)})
            elif label in (1,2,3,7) and hash01(x,z,216) < .15:
                ground.append({"x": px, "z": pz, "kind": "litter" if label == 1 else "shrub" if in_village else "grass",
                               "rotation": round(hash01(x,z,65)*math.tau, 3)})
    return {"minX": min_x, "minZ": min_z, "cols": cols, "rows": rows, "step": 4, "values": b64(labels,"uint8")}, trees, ground


def main():
    gdal.UseExceptions()
    ogr.UseExceptions()
    geography = render_data("geography", "XSGeography")
    hydro = render_data("hydrography", "XSHydroData")
    origin = geography["originUTM"]
    srs = osr.SpatialReference()
    srs.ImportFromEPSG(32651)
    raster = make_raster(origin,srs)
    grid = geography["terrain"]
    heights = np.frombuffer(base64.b64decode(grid["heights"]), dtype="<i2").reshape(grid["rows"],grid["cols"])*grid["heightQuantum"]

    def height(x, z):
        tx, tz = (x-grid["minX"])/grid["step"]-.5, (z-grid["minZ"])/grid["step"]-.5
        col, row = math.floor(tx), math.floor(tz)
        tx, tz = tx-col, tz-row
        return max(.6, float((heights[row,col]*(1-tx)+heights[row,col+1]*tx)*(1-tz)+
                              (heights[row+1,col]*(1-tx)+heights[row+1,col+1]*tx)*tz))

    package = ogr.Open(str(DATA/"working/xishan_sources_utm51n.gpkg"), 0)
    main_island = package.GetLayerByName("main_island").GetNextFeature()
    island = main_island.GetGeometryRef().Clone()
    village = next(g for identity,g,_ in scoped_features(package,"osm_land_water",origin,CONTEXT) if identity == RESIDENTIAL)
    museum = next(g for identity,g,_ in scoped_features(package,"osm_buildings",origin,CONTEXT) if identity == MUSEUM)
    places = {identity: g for identity,g,_ in scoped_features(package,"osm_named_places",origin,CONTEXT) if identity in (VILLAGE,SCHOOL)}
    roads, lanes, styled = source_roads(package, geography, origin)
    street = next(geometry for identity,geometry,_,_ in roads if identity == APPROACH)
    houses, landmark, excluded = buildings(package, origin, island, village, museum, places[SCHOOL], street, height)
    layout, terraces = museum_layout(height, street, museum, origin)
    pads, grading, bank_tiles, bank_cells, access, terrain = terrain_and_routes(
        houses, roads, styled, island, museum, layout, terraces, raster, height, hydro, origin)
    lamps, courts = public_space(styled, houses, museum, terrain, origin)
    cover, trees, ground = cover_and_plants(package, island, village, roads, access, raster, origin, srs)
    water_plants = river_plants(hydro, terrain)
    village_anchor = local_point(places[VILLAGE], origin)
    landmark.update(landmark="renbentang", base=layout["base"], index=len(houses)+1,
                    role="museum", floors=2, heightBasis="published descriptions and courtyard interpretation",
                    roleBasis=f"OSM {MUSEUM}; coincident Overture and OSM perimeter",
                    entranceStatus="designed approach to mapped lane", museum=layout)
    houses.append(landmark)
    cameras = {
        "village": {"point": [-3365,-1644], "offset": 7, "distance": 824, "yaw": 1.06, "pitch": .68},
        "street": {"point": [-3443.1,-1544.0], "eye": [-3415.2,-1547.9], "eyeHeight": 1.95, "pitch": .045},
        "gate": {"point": museum_point(*GATE), "eye": museum_point(16.0,17.2), "eyeHeight": 2.7, "pitch": .045},
        "court": {"point": museum_point(16,-25.3), "offset": 2.9, "distance": 31, "yaw": 1.29, "pitch": .66},
        "garden": {"point": museum_point(39.8,-19.8), "eye": museum_point(33.8,.2), "eyeHeight": 4.95, "pitch": .16},
        "stream": {"point": [-3206,-1942], "offset": .7, "distance": 72, "yaw": .72, "pitch": .55},
    }
    stats = {"sourceFootprints": len(houses), "houseDoors": sum("door" in house for house in houses),
             "connectedEntrances": sum(house["entranceStatus"] == "connected to mapped lane" for house in houses),
             "accessPaths": len(access), "stoneLanes": len(lanes), "courts": len(courts), "lamps": len(lamps),
             "trees": len(trees), "groundClumps": len(ground), "museumVolumes": len(layout["rooms"]),
             "streamPlants": sum(len(patch["points"]) for patch in water_plants), "streamBankCells": bank_cells,
             "coverageAreaSquareKm": (CONTEXT[2]-CONTEXT[0])*(CONTEXT[3]-CONTEXT[1])/1e6}
    records = [{key: value for key,value in house.items() if not key.startswith("_")} for house in houses]
    result = {"id": "tangli", "name": "堂里古村", "anchorId": VILLAGE, "anchorPoint": village_anchor,
              "bounds": CONTEXT, "core": CORE, "buildings": records, "pads": pads, "grading": grading,
              "restoredBanks": bank_tiles,
              "cover": cover, "lanes": lanes, "accessPaths": access, "trees": trees, "ground": ground,
              "courts": courts, "facilities": {"lamps": lamps, "rails": []}, "waterPlants": water_plants,
              "museum": {"id": MUSEUM, "name": layout["name"], "building": landmark["id"], "point": layout["entry"]},
              "cameras": cameras, "stats": stats}
    manifest = {"site": "堂里古村", "generatedUTC": datetime.now(timezone.utc).isoformat(), "originUTM": origin,
                "bounds": CONTEXT, "core": CORE, "stats": stats, "roles": dict(Counter(house["role"] for house in houses)),
                "modelBasis": {
                    "buildings": f"Archived Overture outlines near OSM residential {RESIDENTIAL}. Elevations and inferred dwelling types are design values.",
                    "museum": "The Overture outline coincides with the OSM museum perimeter. Model hall divisions, gate positions, pond, grades and carvings are interpretive.",
                    "paths": "OSM centre lines retained; pavement finishes, untagged widths and short dry approaches are design values.",
                    "water": f"The north-side creek is OSM {STREAM}. Remove only wet display cells that overlap or touch an archived building plus 0.25 m clearance. The source centre line is retained. The museum has a documented pond with an interpreted display shape.",
                }, "museum": {**result["museum"], "design": layout}, "laneSources": [lane["id"] for lane in lanes],
                "excluded": excluded}
    inputs = [APP/"data/geography.js", APP/"data/hydrography.js", DATA/"osm/raw/roads.json", DATA/"osm/raw/places.json",
              DATA/"overture/buildings_bbox_2026-11-18.0.geojson.gz", DATA/"derived/cover_candidates_20m.tif", REFERENCES]
    manifest["sources"] = [{"path": path.relative_to(ROOT).as_posix(), "sha256": hashlib.sha256(path.read_bytes()).hexdigest()} for path in inputs]
    features = [{"type": "Feature", "geometry": json.loads(house["_geom"].ExportToJson()),
                 "properties": {key: value for key,value in record.items() if key not in ("rings","localRings","museum")}}
                for house,record in zip(houses,records)]
    OUT.mkdir(parents=True, exist_ok=True)
    save(OUT/"manifest.json", manifest)
    save(OUT/"source_buildings_utm51n.geojson", {"type": "FeatureCollection", "crs": {"type": "name", "properties": {"name": "EPSG:32651"}}, "features": features})
    (APP/"data/tangli.js").write_text("window.XSTangliData="+json.dumps(result,ensure_ascii=False,separators=(",",":"))+";\n", encoding="utf-8")
    catalog = load(DATA/"catalog.json")
    catalog["tangli"] = {"manifest": "derived/tangli/manifest.json", **stats,
                         "identity": "source-positioned Tangli settlement and interpreted Renbentang compound"}
    save(DATA/"catalog.json", catalog)
    (DATA/"catalog.js").write_text("window.XSCatalog="+json.dumps(catalog,ensure_ascii=False,separators=(",",":"))+";\n", encoding="utf-8")
    print(json.dumps({"stats": stats, "bytes": (APP/"data/tangli.js").stat().st_size},ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
