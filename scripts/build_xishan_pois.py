"""Build close-up scenes for the next Xishan sites on the existing island grid."""

import argparse
import base64
from collections import Counter, defaultdict
import hashlib
import heapq
import json
import math

import numpy as np
from osgeo import gdal, ogr, osr
from scipy.ndimage import binary_dilation

from build_dongcun import APP, DATA, ROOT, local_point, make_raster, render_data, scoped_features
from build_mingyuewan import area_overlap, b64, hash01, parts, point, rings
from mingyuewan_design import (
    DRY_ROADS, STEP, at_index, classify, footprint_model, grade_foundations,
    nearest_entries, route_field, run_tiles, smooth_walkway, snap, terrain_lookup, wet_mask, xy,
)


PLAN = DATA / "major-sites.json"
OUT = DATA / "derived/major-sites.json"
WORKING = DATA / "working/xishan_sources_utm51n.gpkg"
COVER = DATA / "derived/cover_candidates_20m.tif"
RECORD_PREFIX = "window.XSMajorSites.register("


def rectangle(bounds, origin):
    x0, z0, x1, z1 = bounds
    ring = ogr.Geometry(ogr.wkbLinearRing)
    for x, z in ((x0, z0), (x1, z0), (x1, z1), (x0, z1), (x0, z0)):
        ring.AddPoint_2D(origin[0]+x, origin[1]-z)
    box = ogr.Geometry(ogr.wkbPolygon)
    box.AddGeometry(ring)
    return box


def line(points, origin):
    geometry = ogr.Geometry(ogr.wkbLineString)
    for x, z in points:
        geometry.AddPoint_2D(origin[0]+x, origin[1]-z)
    return geometry


def contains(bounds, x, z):
    return bounds[0] <= x < bounds[2] and bounds[1] <= z < bounds[3]


def extent(bounds, margin=0):
    return [min(b[0] for b in bounds)-margin, min(b[1] for b in bounds)-margin,
            max(b[2] for b in bounds)+margin, max(b[3] for b in bounds)+margin]


def terrain_height(grid):
    heights = np.frombuffer(base64.b64decode(grid["heights"]), dtype="<i2")
    heights = heights.reshape(grid["rows"], grid["cols"]) * grid["heightQuantum"]

    def height(x, z):
        tx, tz = (np.asarray(x)-grid["minX"])/grid["step"]-.5, (np.asarray(z)-grid["minZ"])/grid["step"]-.5
        col, row = np.floor(tx).astype(int), np.floor(tz).astype(int)
        tx, tz = tx-col, tz-row
        at_north = heights[row, col]*(1-tx)+heights[row, col+1]*tx
        at_south = heights[row+1, col]*(1-tx)+heights[row+1, col+1]*tx
        return np.maximum(.6, at_north*(1-tz)+at_south*tz)

    return height


def route_excerpt(points, target, length):
    vertices = np.asarray(points)
    spans = np.diff(vertices, axis=0)
    sizes = np.linalg.norm(spans, axis=1)
    fractions = np.clip(np.sum((target-vertices[:-1])*spans, axis=1)/np.maximum(.001, sizes**2), 0, 1)
    offsets = np.r_[0, sizes.cumsum()]
    nearest = vertices[:-1]+fractions[:, None]*spans
    index = np.argmin(np.linalg.norm(nearest-target, axis=1))
    middle = offsets[index]+fractions[index]*sizes[index]
    start, end = max(0, middle-length/2), min(offsets[-1], middle+length/2)
    stations = np.r_[start, offsets[(offsets > start) & (offsets < end)], end]
    return [xy(x, z) for x, z in zip(*(np.interp(stations, offsets, axis) for axis in vertices.T))]


def walk_search(start, goal, open_cells):
    """Find a dry centreline without cutting through corner cells."""
    if start == goal:
        return [start]
    height, width = open_cells.shape
    queue = [(math.dist(start, goal), 0, start)]
    costs = {start: 0}
    previous = {}
    while queue:
        _, cost, cell = heapq.heappop(queue)
        if cost > costs[cell]:
            continue
        if cell == goal:
            route = [cell]
            while route[-1] != start:
                route.append(previous[route[-1]])
            return route[::-1]
        row, col = cell
        for dz, dx in ((0, 1), (1, 0), (0, -1), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            r, c = row+dz, col+dx
            if not (0 <= r < height and 0 <= c < width and open_cells[r, c]):
                continue
            if dz and dx and not (open_cells[r, col] and open_cells[row, c]):
                continue
            neighbor = (r, c)
            distance = cost+math.hypot(dz, dx)
            if distance < costs.get(neighbor, math.inf):
                costs[neighbor] = distance
                previous[neighbor] = cell
                heapq.heappush(queue, (distance+math.dist(neighbor, goal), distance, neighbor))
    return []


def route_walk(walk, houses, island, raster, origin, hydro):
    xs, zs = zip(*walk["points"])
    bounds = (math.floor(min(xs)/2)*2-30, math.floor(min(zs)/2)*2-30,
              math.ceil(max(xs)/2)*2+30, math.ceil(max(zs)/2)*2+30)
    dry = ~(wet_mask(hydro, bounds).repeat(2, axis=0).repeat(2, axis=1) > 0)
    dry &= raster([island], bounds, 1)
    vicinity = rectangle(bounds, origin)
    buildings = [house["_geom"] for house in houses if house["_geom"].Intersects(vicinity)]
    # The lane can narrow between buildings, so the centreline is solved at both widths.
    for width in dict.fromkeys([walk.get("width", 1.8), 1.2]):
        open_cells = dry & ~raster([shape.Buffer(width/2+.22) for shape in buildings], bounds, 1)
        passable = np.argwhere(open_cells)
        if not len(passable):
            continue
        anchors = []
        for x, z in walk["points"]:
            aim = np.array([z-bounds[1]-.5, x-bounds[0]-.5])
            index = np.argmin(np.sum((passable-aim)**2, axis=1))
            anchors.append(tuple(map(int, passable[index])))
        parts_found = [walk_search(start, end, open_cells) for start,end in zip(anchors, anchors[1:])]
        if not parts_found or not all(parts_found):
            continue
        cells = parts_found[0]+[cell for section in parts_found[1:] for cell in section[1:]]
        points = [[bounds[0]+col+.5, bounds[1]+row+.5] for row,col in cells]
        if len(points) < 2:
            continue
        retained = line(points, origin).Simplify(.20)
        if any(retained.Intersects(shape) and retained.Intersection(shape).Length() > .10 for shape in buildings):
            continue
        return {**walk, "width": width, "points": [xy(x-origin[0],origin[1]-z) for x,z,*_ in retained.GetPoints()]}
    raise ValueError(f"No dry walk through the reference points: {walk['points']}")


def position_prop(prop, houses, island, origin, wet_at):
    if "point" not in prop:
        return prop
    x, z = prop["point"]
    w, d = prop["size"][:2] if "size" in prop else (prop.get("width",4), prop.get("depth",4))
    if prop["type"] == "gate":
        w += 2.2
    cs, sn = math.cos(prop.get("angle",0)), math.sin(prop.get("angle",0))
    center = point(x,z,*origin)
    nearby = [house["_geom"] for house in houses if house["_geom"].Distance(center) < 28]
    offsets = sorted(((math.hypot(dx,dz),dx,dz) for dx in range(-14,15,2) for dz in range(-14,15,2)),
                     key=lambda offset: offset[0])
    for _,dx,dz in offsets:
        px,pz=x+dx,z+dz
        corners = [(px+u*cs-v*sn, pz+u*sn+v*cs) for u,v in ((-w/2,-d/2),(w/2,-d/2),(w/2,d/2),(-w/2,d/2))]
        if any(wet_at(*corner) for corner in corners) or wet_at(px,pz):
            continue
        ring = ogr.Geometry(ogr.wkbLinearRing)
        for u,v in corners+[corners[0]]:
            ring.AddPoint_2D(origin[0]+u,origin[1]-v)
        pad = ogr.Geometry(ogr.wkbPolygon)
        pad.AddGeometry(ring)
        if island.Contains(pad) and all(not shape.Intersects(pad) for shape in nearby):
            return {**prop, "point":[px,pz]}
    return prop


def road_styles(spec, package, geography, origin):
    bounds = spec["bounds"]
    boundary = rectangle(bounds, origin)
    source = {road["id"]: road for road in geography["roads"]}
    explicit = spec.get("stone", {})
    missing = set(explicit) - source.keys()
    if missing:
        raise ValueError(f"{spec['id']} missing mapped paths: {sorted(missing)}")
    roads, styles, routes = [], [], []
    for identity, shape, tags in scoped_features(package, "osm_roads", origin, bounds):
        if identity not in source or shape.GetGeometryName() != "LINESTRING":
            continue
        road = source[identity]
        width, kind = road["width"], road["kind"]
        automatic = (kind in {"residential", "living_street", "unclassified", "service", "footway", "steps"}
                     and spec.get("streetSurface") and not road["bridge"]
                     and any(all(contains(area, *p) for p in road["points"]) for area in spec.get("buildings", [])))
        lane = None
        if automatic or identity in explicit:
            style = explicit.get(identity, spec.get("streetSurface"))
            lane = {**road, "id": f"{spec['id']}:lane:{identity}", "sourceId": identity,
                    "walkway": True, "stone": True, "surface": style}
            styles.append(lane)
        for segment in parts(shape.Intersection(boundary), "LINESTRING"):
            if segment.Length() < .8:
                continue
            roads.append((identity, segment.Clone(), width, kind))
            if lane or kind in {"path", "footway", "steps"}:
                routes.append((lane or road, segment.Clone()))

    for index, walk in enumerate(spec.get("walks", [])):
        identity = f"{spec['id']}:walk:{index+1}"
        width = walk.get("width", 1.8)
        geometry = line(walk["points"], origin)
        lane = {"id": identity, "kind": "footway", "points": walk["points"], "width": width,
                "walkway": True, "stone": True, "surface": walk.get("surface", "granite")}
        roads.append((identity, geometry, width, "footway"))
        routes.append((lane, geometry))
        styles.append(lane)
    return roads, styles, routes


def footprints(spec, package, origin, island, height, previous):
    areas = spec.get("buildings", [])
    if not areas:
        return []
    zones = {}
    for identity, shape, _ in scoped_features(package, "osm_land_water", origin, spec["bounds"]):
        if identity in spec.get("religious", []):
            zones[identity] = shape
    for identity, shape, _ in scoped_features(package, "osm_named_places", origin, spec["bounds"]):
        if identity in spec.get("religious", []) and shape.GetGeometryName() == "POLYGON":
            zones[identity] = shape
    if set(spec.get("religious", [])) != zones.keys():
        raise ValueError(f"Could not resolve the religious boundaries for {spec['id']}")

    houses = []
    for identity, geometry, attributes in scoped_features(package, "overture_buildings", origin, extent(areas)):
        center = geometry.Centroid()
        x, z = local_point(center, origin)
        if (identity in previous or not any(contains(area, x, z) for area in areas)
                or not island.Intersects(center)):
            continue
        body = max(parts(geometry, "POLYGON"), key=lambda item: item.GetArea(), default=None)
        if body is None or not body.IsValid() or body.GetArea() < 12:
            continue
        area = body.GetArea()
        world_rings = rings(body, *origin)
        model = footprint_model(body, world_rings, origin)
        if model["depth"] < 1.5 or model["width"] < 2.5:
            continue
        if any(body.Intersects(other["_geom"]) and
               area_overlap(body, other["_geom"])/min(area, other["sourceArea"]) > .86 for other in houses):
            continue
        floors = attributes.get("num_floors")
        design = 1 if area < 44 or hash01(x, z, 176) < .30 else 2
        houses.append({"id": identity, "source": "Overture 2026-11-18.0", "rings": world_rings,
                       "sourceArea": round(area, 2), "base": snap(height(x, z)), "_geom": body.Clone(),
                       "index": len(houses)+1, "floors": max(1, min(3, int(floors or design))),
                       "heightBasis": "source floor count" if floors else "one/two-storey design", **model})
    classify(houses, [], None, lambda x, z: point(x, z, *origin))
    halls = {record["id"]: record for record in spec.get("halls", [])}
    for house in houses:
        center = house["_geom"].Centroid()
        for identity, zone in zones.items():
            if zone.Contains(center) and house["sourceArea"] > 45:
                house.update(role="worship", facade="hall", floors=1,
                             roleBasis=f"{identity} temple precinct; hall elevation interpreted")
                break
        if house["role"] == "home" and house["sourceArea"] >= 48:
            house["gableWall"] = hash01(house["x"], house["z"], 44) < .37
        if house["id"] in halls:
            design = halls[house["id"]]
            house.update(landmark=design["name"], hallHeight=design["height"], hallTurn=design.get("turn", 0),
                         role="worship", facade="hall", floors=1, roleBasis=design["basis"])
    if not halls.keys() <= {house["id"] for house in houses}:
        raise ValueError(f"{spec['id']} has a hall without a matching source footprint")
    return houses


def channel_cells(channels, houses, bounds, island, raster, origin):
    if not channels:
        return None
    occupied = raster([house["_geom"].Buffer(.65) for house in houses], bounds, STEP, True)
    land = raster([island], bounds, STEP)
    labels = np.zeros(land.shape, dtype=np.uint16)
    for index, channel in enumerate(channels, 1):
        bed = raster([line(channel["points"], origin).Buffer(channel["width"]/2)], bounds, STEP)
        labels[bed & land & ~occupied] = index
    return labels


def village_terrain(houses, roads, routes, work, island, raster, height, hydro, origin, channels):
    empty = ([], [], {}, None)
    if not houses:
        return empty
    land = raster([island], work, STEP)
    wet = wet_mask(hydro, work)
    additional = channel_cells(channels, houses, work, island, raster, origin)
    finish = np.zeros_like(wet)
    if additional is not None:
        wet[(wet == 0) & (additional != 0)] = 65535
        finish[binary_dilation(additional != 0) & land & (wet == 0)] = 2
    xs = np.arange(work[0]+1, work[2], STEP)
    zs = np.arange(work[1]+1, work[3], STEP)
    natural = np.round(height(xs[None, :], zs[:, None])*5)/5
    bodies = [house["_geom"] for house in houses]
    passable = any(kind in DRY_ROADS for _, _, _, kind in roads)
    if not passable:
        raise ValueError("A built precinct has no road geometry for its entry routes")
    routing = route_field(raster, island, wet, natural, roads, routes, bodies, work, cost_limit=190)
    access = nearest_entries(houses, routing, natural, work)
    walk, profile = smooth_walkway(houses, access, wet, land, natural, work)
    owners, graded, bank = grade_foundations(houses, bodies, wet, land, profile, finish, walk, raster, origin, work)
    changed = land & (wet == 0) & ((np.abs(graded-natural) > .01) | walk | (bank != 0))
    encoded = np.where(changed, (np.round(graded*5).astype(np.uint16)+1)*4+bank, 0)
    return run_tiles(owners, work), run_tiles(encoded, work), access, (wet, land, graded)


def public_space(spec, houses, paths, routes, work, terrain, origin, island, wet_at):
    bodies = [house["_geom"] for house in houses]
    lamps, courts = [], []

    def open_space(x, z, clearance):
        position = point(x, z, *origin)
        dry = terrain_lookup(*terrain, x, z, work) is not None if terrain and contains(work, x, z) else (
            island.Intersects(position) and not wet_at(x, z))
        return dry and all(body.Distance(position) > clearance for body in bodies)

    for lane, geom in routes:
        if not lane.get("stone") or lane.get("bridge"):
            continue
        for distance in range(12, int(geom.Length())-6, 25):
            px, pz = local_point(geom.Value(distance), origin)
            nx, nz = local_point(geom.Value(distance+1), origin)
            length = math.hypot(nx-px, nz-pz)
            if length < .2:
                continue
            offset = lane["width"]/2+.65
            for side in (-1, 1):
                x, z = xy(px+side*(pz-nz)*offset/length, pz+side*(nx-px)*offset/length)
                if not contains(spec["bounds"], x, z) or not open_space(x, z, .75):
                    continue
                if any(math.dist((x, z), (lamp["x"], lamp["z"])) < 19 for lamp in lamps):
                    break
                if any(math.dist((x, z), p) < 1.25 for route in paths for p in route["points"]):
                    continue
                lamps.append({"x": x, "z": z, "style": "lantern" if len(lamps) % 4 else "stone"})
                break
    for house in houses:
        door = house.get("door")
        if len(courts) >= 7 or not door or house["sourceArea"] < 65:
            continue
        ox, oz = door["outward"]
        x, z = xy(door["point"][0]+ox*2.8, door["point"][1]+oz*2.8)
        w, d = min(4.6, house["width"]*.43), 2.4
        perimeter = [(x+ox*u-oz*v, z+oz*u+ox*v) for u in (-d/2, d/2) for v in (-w/2, w/2)]
        if all(open_space(*p, .40) for p in perimeter+[(x, z)]) and all(
                math.dist((x, z), (court["x"], court["z"])) > 20 for court in courts):
            courts.append({"x": x, "z": z, "width": round(w, 2), "depth": d,
                           "angle": round(math.atan2(ox, -oz), 6)})
    return lamps, courts


def landscape(spec, package, island, roads, paths, raster, origin, srs):
    bounds = spec["bounds"]
    x0, z0, x1, z1 = bounds
    step = 4 if max(x1-x0, z1-z0) <= 1350 else 8
    cols, rows = (x1-x0)//step, (z1-z0)//step
    ox, oy = origin
    labels = gdal.Warp("", str(COVER), format="MEM", dstSRS=srs.ExportToWkt(),
                       outputBounds=[ox+x0, oy-z1, ox+x1, oy-z0], width=cols, height=rows,
                       resampleAlg="near").ReadAsArray().astype(np.uint8)
    land = raster([island], bounds, step)
    roof_geometries = [g.Buffer(1.1) for _, g, _ in scoped_features(package, "overture_buildings", origin, bounds)]
    roof = raster(roof_geometries, bounds, step, True)
    access = [g.Buffer(w/2+.8) for _, g, w, _ in roads]
    access.extend(line(path["points"], origin).Buffer(.9) for path in paths)
    for item in spec["objects"]:
        if "point" in item:
            radius = max(item.get("width", 4), *(item.get("size", [0]))) / 2 + 4
            access.append(point(*item["point"], *origin).Buffer(radius))
        if "points" in item:
            access.append(line(item["points"], origin).Buffer(item.get("width", 2)/2+2))
        if "bounds" in item:
            access.append(rectangle(item["bounds"], origin))
    surface = raster(access, bounds, step, True)
    water_areas = [g for _, g, _ in scoped_features(package, "hydro_areas", origin, bounds)]
    water_areas += [g.Buffer(3.2) for _, g, _ in scoped_features(package, "hydro_waterways", origin, bounds)]
    water_areas += [line(channel["points"], origin).Buffer(channel["width"]/2) for channel in spec.get("channels", [])]
    water = raster(water_areas, bounds, step, True)
    labels[roof | surface] = 5
    labels[water | ~land] = 6

    vegetation = spec.get("vegetation", [])
    trees, ground = [], []
    tick = spec.get("plantSpacing", 12)
    for z in range(z0+10, z1-10, tick):
        for x in range(x0+10, x1-10, tick):
            px, pz = xy(snap(x+(hash01(x, z, 37)-.5)*5), snap(z+(hash01(x, z, 43)-.5)*5))
            row, col = at_index(px, pz, step, bounds)
            label = int(labels[row, col])
            if label in (0, 5, 6):
                continue
            zone = next((item for item in vegetation if contains(item["bounds"], px, pz)), None)
            density = zone["density"] if zone else {1: .59, 2: .18, 3: .06, 4: .028, 7: .13}.get(label, 0)
            if hash01(x, z, 98) < density:
                species = zone["species"] if zone else (
                    ("camphor", "evergreen", "deciduous", "pine") if label == 1 else ("loquat", "camphor", "deciduous"))
                kind = species[int(hash01(x, z, 71)*len(species))]
                scale = (.40 if zone and zone.get("small") else .63)+hash01(x, z, 19)*.52
                trees.append({"x": px, "z": pz, "kind": kind, "scale": round(scale, 2),
                              "rotation": round(hash01(x, z, 65)*math.tau, 3)})
            elif label in (1, 2, 3) and hash01(x, z, 216) < .23:
                ground.append({"x": px, "z": pz, "kind": "litter" if label == 1 else "grass",
                               "rotation": round(hash01(x, z, 65)*math.tau, 3)})
    return {"minX": x0, "minZ": z0, "cols": cols, "rows": rows, "step": step, "values": b64(labels, "uint8")}, trees, ground


def make_site(spec, package, geography, hydro, island, raster, height, srs, previous):
    origin, bounds = geography["originUTM"], spec["bounds"]
    if any(value % 8 for value in bounds):
        raise ValueError(f"{spec['id']} needs bounds aligned to the eight-metre grid")
    if any(a[0] < bounds[0] or a[1] < bounds[1] or a[2] > bounds[2] or a[3] > bounds[3]
           for a in spec.get("buildings", [])):
        raise ValueError(f"{spec['id']} has a building area outside its scene")
    if any(not contains(bounds, *camera[1]) for camera in spec["views"].values()):
        raise ValueError(f"{spec['id']} has a camera outside its scene")
    linked_views = spec.get("linkedViews", {})
    if linked_views.keys() & spec["views"].keys():
        raise ValueError(f"{spec['id']} has a duplicate camera name")
    work = extent(spec.get("buildings", [bounds]), 24)
    houses = footprints(spec, package, origin, island, height, previous)
    routed = [route_walk(walk, houses, island, raster, origin, hydro) for walk in spec.get("walks", [])]
    roads, lanes, routes = road_styles({**spec, "walks": routed}, package, geography, origin)
    channels = spec.get("channels", [])
    pads, grading, access, terrain = village_terrain(houses, roads, routes, work, island, raster, height, hydro, origin, channels)
    paths = [{"id": spec["id"]+":access:"+identity, "kind": "access", "width": .8,
              "points": points, "walkway": True, "access": True} for identity, points in access.items()]
    wet = wet_mask(hydro, bounds)
    additional = channel_cells(channels, houses, bounds, island, raster, origin)
    if additional is not None:
        additional[wet != 0] = 0
        wet[additional != 0] = 65535

    def wet_at(x, z):
        if not contains(bounds, x, z):
            return False
        row, col = at_index(x, z, bounds=bounds)
        return wet[row, col] != 0

    lamps, courts = public_space(spec, houses, paths, routes, work, terrain, origin, island, wet_at)
    roads_by_id = {road["id"]: road for road in geography["roads"]}
    props = []
    for item in spec["objects"]:
        prop = position_prop(item, houses, island, origin, wet_at).copy()
        if item.get("roads"):
            map_roads = [roads_by_id[identity] for identity in item["roads"]]
            if "near" in item:
                prop["points"] = route_excerpt(map_roads[0]["points"], item["near"], item["length"])
            else:
                prop["routes"] = [{**road, "deckHeight": snap(max(5.6, *(height(x, z)+.6 for x,z in road["points"])))}
                                  for road in map_roads]
        props.append(prop)
    cover, trees, ground = landscape({**spec, "objects":props}, package, island, roads, paths, raster, origin, srs)
    plants = []
    water_ids = {feature["index"]: feature["id"] for feature in hydro["features"]}
    for patch in spec.get("waterPlants", []):
        candidates = defaultdict(list)
        for x, z in patch["points"]:
            offsets = [(dx, dz) for dx in (0, -2, 2, -4, 4, -6, 6) for dz in (0, -2, 2, -4, 4)]
            nearest = min(((x+dx, z+dz) for dx, dz in offsets if wet_at(x+dx, z+dz)),
                          key=lambda p: math.dist((x, z), p), default=None)
            if nearest:
                row, col = at_index(*nearest, bounds=bounds)
                identity = water_ids.get(wet[row,col])
                if identity and all(math.dist(nearest, other) >= 3 for other in candidates[identity]):
                    candidates[identity].append(nearest)
        for identity, points in candidates.items():
            plants.append({**patch, "id": patch["id"]+":"+identity, "sourceId": identity,
                           "target": xy(*np.mean(points, axis=0)), "points": points})
    cameras = {key: {"label": label, "point": target, "offset": offset, "yaw": yaw, "pitch": pitch, "distance": distance}
               for key, (label, target, offset, yaw, pitch, distance) in (spec["views"] | linked_views).items()}
    for key in linked_views:
        cameras[key]["linked"] = True
    stats = {"sourceFootprints": len(houses), "houseDoors": sum("door" in house for house in houses),
             "connectedEntrances": sum(house["entranceStatus"] == "connected to mapped lane" for house in houses),
             "accessPaths": len(paths), "stoneLanes": len(lanes), "courts": len(courts),
             "lamps": len(lamps), "trees": len(trees), "groundClumps": len(ground), "designedObjects": len(props),
             "designedWaterCells": int(np.count_nonzero(additional)) if additional is not None else 0,
             "waterPlants": sum(len(patch["points"]) for patch in plants)}
    records = [{key: value for key, value in house.items() if key != "_geom"} for house in houses]
    previous.update(house["id"] for house in houses)
    return {"id": spec["id"], "name": spec["name"], "category": spec["category"], "caption": spec["caption"],
            "precision": spec["precision"], "anchorId": spec.get("anchorId", spec["id"]),
            "aliases": spec.get("aliases", []), "bounds": bounds,
            "core": extent(spec.get("buildings", [bounds])), "cover": cover, "pins": spec.get("pins", []),
            "buildings": records, "pads": pads, "grading": grading, "accessPaths": paths, "lanes": lanes,
            "trees": trees, "ground": ground, "courts": courts, "waterPlants": plants,
            "waterChannels": {"features": [
                {"id": spec["id"]+":"+channel["id"], "kind": "design-channel", "level": channel["level"]}
                for channel in channels], "tiles": run_tiles(additional, bounds)} if channels else None,
            "facilities": {"lamps": lamps, "rails": []}, "cameras": cameras, "objects": props, "stats": stats}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--site", action="append", help="rebuild only the named site; defaults to every major site")
    args = parser.parse_args()
    gdal.UseExceptions()
    ogr.UseExceptions()
    plan_bytes = PLAN.read_bytes()
    plan = json.loads(plan_bytes.decode("utf-8-sig"))
    definitions = plan["sites"]
    known = {site["id"] for site in definitions}
    if len(known) != len(definitions):
        raise ValueError("The site catalogue has a duplicate id")
    selected = set(args.site or known)
    if not selected <= known:
        parser.error(f"Unknown sites: {', '.join(sorted(selected-known))}")
    geography = render_data("geography", "XSGeography")
    hydro = render_data("hydrography", "XSHydroData")
    height = terrain_height(geography["terrain"])
    srs = osr.SpatialReference()
    srs.ImportFromEPSG(32651)
    raster = make_raster(geography["originUTM"], srs)
    package = ogr.Open(str(WORKING), 0)
    island_feature = package.GetLayerByName("main_island").GetNextFeature()
    island = island_feature.GetGeometryRef().Clone()
    old_sites = [render_data(name, global_name) for name, global_name in [
        ("mingyuewan", "XSMingyuewanData"), ("dongcun", "XSDongcunData"), ("tangli", "XSTangliData")]]
    used = {house["id"] for site in old_sites for house in site["buildings"]}
    bundle = APP/"data/major"
    bundle.mkdir(exist_ok=True)
    previous = {}
    for spec in definitions:
        identity = spec["id"]
        file = bundle/f"{identity}.js"
        if file.is_file() and identity not in selected:
            encoded = file.read_bytes()
            previous[identity] = (json.loads(encoded.decode("utf-8").strip().removeprefix(RECORD_PREFIX).removesuffix(");")), encoded)
            used.update(house["id"] for house in previous[identity][0]["buildings"])
    manifest = []
    writes = {}
    for spec in definitions:
        identity = spec["id"]
        file = bundle/f"{identity}.js"
        if identity in selected:
            site = make_site(spec, package, geography, hydro, island, raster, height, srs, used)
            encoded = (RECORD_PREFIX+json.dumps(site, ensure_ascii=False, separators=(",", ":"))+");\n").encode()
            writes[file] = encoded
        elif identity in previous:
            site, encoded = previous[identity]
        else:
            continue
        summary = {key: site[key] for key in ("id", "name", "category", "caption", "precision", "anchorId", "aliases", "bounds")}
        summary.update(cameras=site["cameras"], pins=site["pins"], file=f"data/major/{identity}.js", stats=site["stats"])
        manifest.append({**summary, "sources": spec["sources"], "pending": spec.get("pending", []),
                         "designedChannels": spec.get("channels", []), "designedHalls": spec.get("halls", []),
                         "objects": [{key: item[key] for key in ("type","name","basis","point","points","bounds") if key in item}
                                     for item in site["objects"]],
                         "footprintRoles": dict(Counter(house["role"] for house in site["buildings"])),
                         "laneSources": [lane["sourceId"] for lane in site["lanes"] if lane.get("sourceId")],
                         "sha256": hashlib.sha256(encoded).hexdigest(), "bytes": len(encoded)})
        print(identity, site["stats"], len(encoded), flush=True)
    public = {"originUTM": geography["originUTM"], "referenceDate": plan["referenceDate"],
              "sites": manifest, "reserve": plan["reserve"],
              "inputs": [{"path": path.relative_to(ROOT).as_posix(), "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}
                         for path in (PLAN, WORKING, COVER, APP/"data/geography.js", APP/"data/hydrography.js")]}
    entries = [{key: item[key] for key in (
        "id", "name", "category", "caption", "precision", "anchorId", "aliases", "bounds", "cameras", "pins", "file")}
               for item in manifest]
    writes[OUT] = (json.dumps(public, ensure_ascii=False, indent=2)+"\n").encode()
    writes[DATA/"major-sites.js"] = ("window.XSMajorCatalog="+json.dumps(public, ensure_ascii=False, separators=(",", ":"))+";\n").encode()
    writes[APP/"data/major-sites.js"] = ("window.XSMajorSites.setIndex("+json.dumps(entries, ensure_ascii=False, separators=(",", ":"))+");\n").encode()
    if PLAN.read_bytes() != plan_bytes:
        raise RuntimeError("The site catalogue changed during the build. Rerun against the new version.")
    for file, encoded in writes.items():
        if file.is_file() and file.read_bytes() == encoded:
            continue
        temporary = file.with_suffix(file.suffix+".tmp")
        temporary.write_bytes(encoded)
        temporary.replace(file)


if __name__ == "__main__":
    main()
