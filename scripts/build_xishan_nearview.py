"""Build deterministic, offline near-view experiments from the existing Xishan GIS package."""
from __future__ import annotations

import argparse
from collections import Counter
import json
import math
from pathlib import Path
import re
from time import perf_counter

import numpy as np
from osgeo import gdal, ogr
from scipy.ndimage import distance_transform_edt, uniform_filter

from build_dongcun import local_point, make_raster, render_data, scoped_features
from build_mingyuewan import area_overlap, b64, hash01, load, parts, point, rings, sha
from build_xishan_pois import terrain_height
from mingyuewan_design import (
    DRY_ROADS, LAKE, STEP, classify, footprint_model, grade_foundations,
    nearest_entries, route_field, smooth_walkway, snap, wet_mask, xy,
)

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / '西山岛_场景'
DATA = ROOT / '西山岛_数据'
LAB = APP / 'lab'
PACKAGE = DATA / 'working/xishan_sources_utm51n.gpkg'
COVER = DATA / 'derived/cover_candidates_20m.tif'
WORLDCOVER = DATA / 'landcover/worldcover2021_native.tif'
LAND_COVER_METRES = 20
MATERIAL_CLASSES = 8
NO_WATER = -2147483648
WALKWAYS = {'footway', 'pedestrian', 'path', 'steps', 'track'}


def atomic_text(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + '.tmp')
    temporary.write_text(text, encoding='utf-8', newline='\n')
    temporary.replace(path)


def script(path, variable, data):
    atomic_text(path, f'window.{variable}=' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n')


def sample_source_cover(easting, northing, origin):
    dataset = gdal.Open(str(COVER))
    x0, dx, _, y0, _, dy = dataset.GetGeoTransform()
    cols = np.floor((easting - x0) / dx).astype(int)
    rows = np.floor((northing - y0) / dy).astype(int)
    if (cols.min() < 0 or cols.max() >= dataset.RasterXSize or
            rows.min() < 0 or rows.max() >= dataset.RasterYSize):
        raise ValueError('The sample extends beyond the local land-cover raster.')
    col0, row0 = int(cols.min()), int(rows.min())
    width, height = int(cols.max())-col0+1, int(rows.max())-row0+1
    native_cells = (rows-row0)*width + cols-col0
    native_grid = {'minX': x0+col0*dx-origin[0], 'minZ': origin[1]-(y0+row0*dy),
                   'cols': width, 'rows': height, 'step': dx}
    return dataset.ReadAsArray()[rows, cols], native_cells, native_grid


def bake_material_cover(labels, exposed, native_cells, native_grid):
    """Store the visible ground's class support in each original source pixel."""
    count = native_grid['cols'] * native_grid['rows']
    exposed_labels = labels[exposed]
    exposed_labels = np.where((exposed_labels >= 0) & (exposed_labels < MATERIAL_CLASSES), exposed_labels, 0)
    ids = native_cells[exposed] * MATERIAL_CLASSES + exposed_labels
    votes = np.bincount(ids, minlength=count * MATERIAL_CLASSES).reshape(count, MATERIAL_CLASSES)
    area = np.bincount(native_cells.ravel(), minlength=count)[:, None]
    support = np.rint(votes * 255 / np.maximum(1, area))
    return {**native_grid, 'weights': b64(support, 'u1')}


def repair_display_cover(source, dry, mapped_hard, hard, bounds, origin, crs):
    """Restore vegetation around mixed source pixels where fine geometry leaves ground exposed."""
    available = dry & ~hard
    candidates = available & (source == 5)
    display = source.copy()
    if not candidates.any():
        return display, candidates

    # Count support within one source pixel of each display cell. Exclude rivers,
    # roofs and paving from the denominator so they cannot vote on the ground type.
    size = 2 * (LAND_COVER_METRES // STEP) + 1
    exposed = uniform_filter(available.astype('float32'), size, mode='constant')
    weights = np.stack([uniform_filter((available & (source == code)).astype('float32'), size, mode='constant')
                        for code in (1, 2, 3)])
    green = weights.sum(axis=0)
    repair = np.zeros(source.shape, dtype=bool)
    if mapped_hard.any():
        distance = distance_transform_edt(~mapped_hard, sampling=STEP)
        within_pixel = distance <= LAND_COVER_METRES / math.sqrt(2)
        repair |= within_pixel & (green >= exposed * .6)
    if WORLDCOVER.exists():
        x0, z0, x1, z1 = bounds
        ox, oy = origin
        prior = gdal.Warp('', str(WORLDCOVER), format='MEM', dstSRS=crs,
                          outputBounds=(ox+x0, oy-z1, ox+x1, oy-z0),
                          width=source.shape[1], height=source.shape[0],
                          resampleAlg='near', dstNodata=0).ReadAsArray()
        # The older raster corroborates local vegetation and has no vote by itself.
        repair |= np.isin(prior, (10, 20, 30, 40)) & (green > exposed / 3)
    repair &= candidates
    display[repair] = weights.argmax(axis=0)[repair] + 1
    return display, repair


def bounds_polygon(bounds, origin):
    x0, z0, x1, z1 = bounds
    ring = ogr.Geometry(ogr.wkbLinearRing)
    for x, z in ((x0, z0), (x1, z0), (x1, z1), (x0, z1), (x0, z0)):
        ring.AddPoint_2D(origin[0] + x, origin[1] - z)
    polygon = ogr.Geometry(ogr.wkbPolygon)
    polygon.AddGeometry(ring)
    return polygon


def bounded_roads(package, bounds, origin, display_roads):
    region = bounds_polygon(bounds, origin)
    roads, lanes, display = [], [], []
    for identity, geometry, tags in sorted(scoped_features(package, 'osm_roads', origin, bounds), key=lambda row: row[0]):
        kind = tags.get('highway')
        if tags.get('tunnel') not in (None, 'no') or kind not in DRY_ROADS | WALKWAYS:
            continue
        width = display_roads.get(identity, {}).get('width', 1.6 if kind in WALKWAYS else 4.0)
        bridge = tags.get('bridge') not in (None, 'no')
        for index, line in enumerate(parts(geometry.Intersection(region), 'LINESTRING')):
            if line.Length() < .8:
                continue
            route = {'id': f'{identity}:{index}', 'sourceId': identity, 'kind': kind,
                     'width': width, 'walkway': kind in WALKWAYS, 'bridge': bridge,
                     'stone': kind in {'pedestrian', 'footway', 'steps'},
                     'points': [xy(x-origin[0], origin[1]-y) for x, y, *_ in line.GetPoints()]}
            display.append(route)
            if not bridge:
                roads.append((identity, line, width, kind))
                if route['walkway']:
                    lanes.append((route, line))
    return roads, lanes, display


def numeric(value):
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return float(value) if math.isfinite(value) and value > 0 else None
    match = re.fullmatch(r'\s*(\d+(?:\.\d+)?)\s*(?:m)?\s*', str(value))
    return float(match[1]) or None if match else None


def footprints(package, bounds, origin, height, island):
    houses, notes = [], Counter()
    sources = {}
    for layer in ('overture_buildings', 'osm_buildings'):
        candidates = []
        for identity, shape, attributes in scoped_features(package, layer, origin, bounds):
            for part, body in enumerate(parts(shape, 'POLYGON')):
                area = body.GetArea()
                if area < 12 or not body.IsValid():
                    notes['smallOrInvalidParts'] += 1
                    continue
                center = body.PointOnSurface()
                x, z = local_point(center, origin)
                if (bounds[0] + 1 <= x < bounds[2] - 1 and bounds[1] + 1 <= z < bounds[3] - 1
                        and island.Intersects(center)):
                    candidates.append((identity, part, body.Clone(), attributes))
        sources[layer] = sorted(candidates, key=lambda row: (row[0], row[1]))

    for layer, records in sources.items():
        for identity, part, body, attributes in records:
            area = body.GetArea()
            matches = []
            for house in houses:
                if body.Intersects(house['_geom']):
                    intersection = area_overlap(body, house['_geom'])
                    if intersection > 0:
                        matches.append((intersection, house))
            if matches:
                overlap, old = max(matches, key=lambda record: record[0])
                meta_match = (layer == 'osm_buildings' and old['source'] == 'Overture'
                              and overlap / max(area, old['sourceArea']) >= .70)
                if meta_match:
                    old['matchedOsmIds'].append(identity)
                    old['_osm'] = attributes
                    notes['osmAttributeMatches'] += 1
                    continue
                if any(common / max(area, other['sourceArea']) >= .86 for common, other in matches):
                    notes['duplicateParts'] += 1
                    continue
                if layer == 'osm_buildings' and sum(common for common, _ in matches) / area >= .70:
                    notes['osmCoveredParts'] += 1
                    continue
                if any(common > max(1, .2 * min(area, other['sourceArea'])) for common, other in matches):
                    notes['ambiguousOverlappingParts'] += 1
                    continue
            outlines = rings(body, *origin)
            model = footprint_model(body, outlines, origin)
            if model['width'] < 2.5 or model['depth'] < 1.6:
                notes['belowDisplaySize'] += 1
                continue
            sample_heights = [height(x, z) for outline in outlines for x, z in outline]
            houses.append({**model, 'id': f'{identity}:{part}', 'sourceId': identity,
                           'source': 'Overture' if layer == 'overture_buildings' else 'OSM',
                           'rings': outlines, 'sourceArea': round(area, 2), 'base': snap(np.median(sample_heights)),
                           'footing': snap(max(.8, np.ptp(sample_heights) + .8)),
                           'matchedOsmIds': [], 'index': len(houses) + 1,
                           '_attributes': attributes, '_geom': body})

    for house in houses:
        tags = house.pop('_attributes')
        osm = house.pop('_osm', tags if house['source'] == 'OSM' else {})
        metres = numeric(tags.get('height')) or numeric(osm.get('height'))
        storeys = numeric(tags.get('num_floors')) or numeric(osm.get('building:levels'))
        if metres and 2.2 <= metres <= 50:
            house.update(heightBasis='source height', totalHeight=metres)
        else:
            house['heightBasis'] = 'source floor count' if storeys else 'one/two-storey regional design'
        if osm.get('roof:shape'):
            house['sourceRoofShape'] = osm['roof:shape']
        house['floors'] = max(1, min(12, round(storeys or (metres / 3.2 if 'totalHeight' in house else
                              1 if house['sourceArea'] < 52 or hash01(house['x'], house['z'], 91) < .46 else 2))))
    classify(houses, [], None, lambda x, z: point(x, z, *origin))
    return houses, dict(notes)


def water_grid(hydro, bounds, island, base, linked_levels):
    ids = wet_mask(hydro, bounds)
    water = np.full(base.shape, np.nan)
    water[~island] = LAKE
    for index in np.unique(ids[island]):
        if index:
            cells = island & (ids == index)
            feature = hydro['features'][index-1]
            level = linked_levels.get(feature['id'], feature['level'])
            water[cells] = level if level is not None else np.round(np.maximum(.2, base[cells]-.4)*5)/5
    return water, ids


def grade_bank(base, distance, nearby_level, dry, protected, params):
    reach = params['reachMetres']
    target = nearby_level + .6 + np.maximum(0, distance-STEP) * params['risePerMetre']
    weight = np.clip((reach-distance) / (reach * .5), 0, 1)
    cut = np.minimum(params['maximumCutMetres'], np.maximum(0, base-target)) * weight
    grade = np.round(np.maximum(.6, base-cut)*5)/5
    return np.where(dry & ~protected, grade, base)


def apply_brushes(base, xs, zs, allowed, brushes):
    grade = base.copy()
    notes = []
    for brush in brushes:
        radius = brush['radiusMetres']
        x, z = brush['center']
        if radius <= 0 or not brush.get('purpose'):
            raise ValueError(f"Brush {brush['id']} needs a positive radius and a purpose.")
        distance = np.hypot(xs-x, zs-z)
        weight = np.maximum(0, 1-distance/radius)**2
        changed = np.round(np.maximum(.6, grade + brush['offsetMetres']*weight)*5)/5
        changed = np.where(allowed, changed, grade)
        notes.append({**brush, 'editedCells': int(np.count_nonzero(np.abs(changed-grade) > .01))})
        grade = changed
    return grade, notes


def line_geometry(route, origin):
    geometry = ogr.Geometry(ogr.wkbLineString)
    for x,z in route:
        geometry.AddPoint_2D(origin[0]+x, origin[1]-z)
    return geometry


def check_approach(route, bodies, dry, bounds, origin):
    if not route:
        return True
    geometry = line_geometry(route, origin)
    if any(geometry.Intersects(body) for body in bodies):
        return False
    for a,b in zip(route, route[1:]):
        n = max(1, math.ceil(math.dist(a,b)/.25))
        x = np.linspace(a[0], b[0], n+1)
        z = np.linspace(a[1], b[1], n+1)
        i = np.floor((z-bounds[1])/STEP).astype(int)
        j = np.floor((x-bounds[0])/STEP).astype(int)
        if not dry[i,j].all():
            return False
    return True


def shore_offsets(island, outline, bounds, origin):
    boundary = outline.Boundary()
    values = []
    for axis in (0, 1):
        for row, col in np.argwhere(np.diff(island.astype('i1'), axis=axis)):
            dx, dz = ((1, 2) if axis == 0 else (2, 1))
            values.append(boundary.Distance(point(bounds[0]+col*STEP+dx, bounds[1]+row*STEP+dz, *origin)))
    return {'edgeSamples': len(values), 'p95Metres': round(float(np.percentile(values, 95)), 3) if values else None,
            'maxMetres': round(max(values), 3) if values else None}


def build_sample(sample, config, package, geo, hydro, island, height, raster, linked_levels):
    origin = geo['originUTM']
    pad, tile = config['contextMetres'], config['tileMetres']
    bounds = sample['bounds']
    if len(bounds) != 4 or any(v % tile for v in bounds) or bounds[0] >= bounds[2] or bounds[1] >= bounds[3]:
        raise ValueError(f"{sample['id']} needs increasing sample bounds aligned to {tile} m tiles.")
    work = [bounds[0]-pad, bounds[1]-pad, bounds[2]+pad, bounds[3]+pad]
    xs = np.arange(work[0]+1, work[2], STEP)[None, :]
    zs = np.arange(work[1]+1, work[3], STEP)[:, None]
    crop = np.s_[pad//STEP:-pad//STEP, pad//STEP:-pad//STEP]
    base = np.round(height(xs, zs)*5)/5
    land = raster([island], work, STEP)
    water, wet = water_grid(hydro, work, land, base, linked_levels)
    dry = ~np.isfinite(water)
    water_distance = np.full(base.shape, 200.)
    nearby_level = np.zeros(base.shape)
    if not dry.all():
        water_distance, nearest = distance_transform_edt(dry, return_indices=True, sampling=STEP)
        nearby_level = water[tuple(nearest)]

    roads, lanes, display = bounded_roads(package, work, origin, {r['id']: r for r in geo['roads']})
    pavement_shapes = [line.Buffer(width/2) for _, line, width, _ in roads]
    paved = raster(pavement_shapes, work, STEP)
    # Even a small overlap with a 2 m terrain cell can support a .4 m road tread.
    # Protect the whole supporting cell from cuts, without widening the colour mask.
    roadbed = raster(pavement_shapes, work, STEP, all_touched=True) & dry
    houses, matches = footprints(package, work, origin, height, island)
    bodies = [house['_geom'] for house in houses]
    occupied = raster(bodies, work, STEP)
    bank = grade_bank(base, water_distance, nearby_level, dry, roadbed | occupied, config['shore'])
    bank, brushes = apply_brushes(bank, xs, zs, dry & ~roadbed & ~occupied, sample.get('brushes', []))
    access = {}
    if houses and roads:
        try:
            field = route_field(raster, island, wet, bank, roads, lanes, bodies, work,
                                cost_limit=config['approachCostLimit'])
        except ValueError as error:
            if 'no dry entrance targets' not in str(error):
                raise
        else:
            access = nearest_entries(houses, field, bank, work)
    road_buffers = [line.Buffer(max(.55, width/2)) for _, line, width, _ in roads]
    route_errors = Counter()
    for house in houses:
        if house.get('entranceStatus') != 'connected to mapped lane':
            continue
        route = access.get(house['id'])
        tip = point(*house['door']['networkTie'], *origin)
        if not any(shape.Distance(tip) <= .8 for shape in road_buffers):
            reason = 'tie outside mapped road'
        elif not check_approach(route, bodies, dry, work, origin):
            reason = 'candidate crosses protected geometry'
        else:
            continue
        house['entranceStatus'] = f'landing only; {reason}'
        house['door'].pop('networkTie', None)
        access.pop(house['id'], None)
        route_errors[reason] += 1
    walk, profile = smooth_walkway(houses, access, wet, land, bank, work)
    finished = np.where(roadbed, bank, profile)
    if houses:
        _, finished, _ = grade_foundations(houses, bodies, wet, land, finished, dry & (water_distance < 4),
                                           walk | roadbed, raster, origin, work)

    connected = 0
    core_houses = []
    for house in houses:
        shape = house.pop('_geom')
        x, z = local_point(shape.PointOnSurface(), origin)
        if not (bounds[0] <= x < bounds[2] and bounds[1] <= z < bounds[3]):
            continue
        house['tile'] = [math.floor(x/tile)*tile, math.floor(z/tile)*tile]
        route = access.get(house['id'])
        if house.get('entranceStatus') == 'connected to mapped lane':
            connected += 1
            if route:
                display.append({'id': house['id']+':approach', 'points': route,
                                'width': .85, 'access': True, 'walkway': True})
        core_houses.append(house)

    cover, native_cells, native_grid = sample_source_cover(xs+origin[0], origin[1]-zs, origin)
    hard = occupied | paved | walk
    display_cover, recovered = repair_display_cover(cover, dry, occupied | paved, hard, work, origin, geo['crs'])
    material_cover = bake_material_cover(display_cover, dry & ~hard, native_cells, native_grid)
    cut = np.rint((finished-base)*5).astype('i2')
    wet_codes = np.where(dry, NO_WATER, np.rint(np.nan_to_num(water)*1000)).astype('i4')
    delta = cut[crop]
    y_slope, x_slope = np.gradient(base, STEP)
    slope = np.minimum(90, np.round(np.degrees(np.arctan(np.hypot(x_slope, y_slope)))))
    stats = {'houses': len(core_houses), 'sourceCourtyardRings': sum(len(h['rings'])-1 for h in core_houses),
             'floorBasis': dict(Counter(h['heightBasis'] for h in core_houses)),
             'sourceRoadsWithContext': len({r['sourceId'] for r in display if 'sourceId' in r}),
             'connectedEntrances': connected, 'approachPaths': sum(bool(r.get('access')) for r in display),
             'unresolvedEntrances': len(core_houses)-connected, 'rejectedTiesWithContext': dict(route_errors),
             'pavedDisturbedCells': int(np.count_nonzero(delta[paved[crop]])),
             'roadbedDisturbedCells': int(np.count_nonzero(delta[roadbed[crop]])),
             'wetDisturbedCells': int(np.count_nonzero(delta[~dry[crop]])),
             'editedCells': int(np.count_nonzero(delta)), 'maxCutMetres': round(max(0, -int(delta.min())/5), 2),
             'maxFillMetres': round(max(0, int(delta.max())/5), 2),
             'shore': shore_offsets(land[crop], island, bounds, origin), 'footprintMatchesWithContext': matches,
             'appliedBrushes': brushes,
             'inlandWaterIds': [int(v) for v in np.unique(wet[crop]) if v],
             'connectedWaterLevels': {f['id']: linked_levels[f['id']] for f in hydro['features']
                                      if f['id'] in linked_levels and np.any(wet[crop] == f['index'])},
             'coverSourceCells': dict(sorted(Counter(int(v) for v in cover[crop][dry[crop]]).items())),
             'coverDisplayCells': dict(sorted(Counter(int(v) for v in display_cover[crop][dry[crop]]).items())),
             'coverRecoveredVegetationCells': int(np.count_nonzero(recovered[crop]))}
    edge = island.Boundary().Intersection(bounds_polygon(bounds, origin))
    shorelines = [[xy(x-origin[0], origin[1]-y) for x, y, *_ in line.GetPoints()]
                  for line in parts(edge, 'LINESTRING') if not line.IsEmpty()]
    boundary = bounds_polygon(bounds, origin)
    source_lines = [[xy(x-origin[0], origin[1]-y) for x, y, *_ in line.GetPoints()]
                    for route in display if route.get('sourceId')
                    for line in parts(line_geometry(route['points'], origin).Intersection(boundary), 'LINESTRING')
                    if not line.IsEmpty()]
    return {**sample, 'tileMetres': tile, 'step': STEP, 'rows': delta.shape[0], 'cols': delta.shape[1],
            'base': b64(np.rint(base[crop]*5), '<i2'), 'delta': b64(delta, '<i2'),
            'water': b64(wet_codes[crop], '<i4'), 'cover': b64(cover[crop], 'u1'),
            'displayCover': b64(display_cover[crop], 'u1'),
            'materialCover': material_cover,
            'wetDistance': b64(np.minimum(200, np.round(water_distance[crop])), 'u1'),
            'slope': b64(slope[crop], 'u1'), 'paved': b64(paved[crop] | walk[crop], 'u1'),
            'occupied': b64(occupied[crop], 'u1'), 'houses': core_houses, 'roads': display,
            'shorelines': shorelines, 'sourceRoadLines': source_lines, 'audit': stats}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--config', type=Path, default=LAB/'nearview-project.json')
    parser.add_argument('--output', type=Path, default=LAB/'data')
    args = parser.parse_args()
    config = load(args.config)
    if config['contextMetres'] < STEP or config['contextMetres'] % STEP or config['tileMetres'] % 4:
        raise ValueError('Context must be an even number of metres and tile size divisible by 4 m.')
    ids = [s['id'] for s in config['samples']]
    if len(ids) != len(set(ids)) or any(not re.fullmatch('[a-z0-9-]+', key) for key in ids):
        raise ValueError('Each sample needs a unique lowercase filename identifier.')

    geo = render_data('geography', 'XSGeography')
    hydro = render_data('hydrography', 'XSHydroData')
    # The main scene already reconciles connected line and polygon reaches.
    # Apply only the reviewed source IDs. Other streams retain their longitudinal profiles.
    linked_levels = render_data('mingyuewan', 'XSMingyuewanData')['waterLevels']
    package = ogr.Open(str(PACKAGE), 0)
    layer = package.GetLayerByName('main_island')
    srs = layer.GetSpatialRef()
    feature = layer.GetNextFeature()
    island = feature.GetGeometryRef().Clone()
    raster = make_raster(geo['originUTM'], srs)
    height = terrain_height(geo['terrain'])
    locked_inputs = [PACKAGE, COVER, APP/'data/geography.js', APP/'data/hydrography.js', APP/'data/mingyuewan.js',
                     DATA/'catalog.json', DATA/'derived/cover-method.json']
    if WORLDCOVER.exists():
        locked_inputs.append(WORLDCOVER)
    metadata = {'schema': 1, 'crs': geo['crs'], 'originUTM': geo['originUTM'], 'heightUnitMetres': .2,
                'verticalReference': geo['verticalReference'], 'sourceTerrainApproxMetres': 30,
                'baseStepMetres': geo['terrain']['step'], 'landCoverMetres': LAND_COVER_METRES,
                'tileMetres': config['tileMetres'], 'contextMetres': config['contextMetres'],
                'lakeDisplayHeightMetres': LAKE, 'configSha256': sha(args.config),
                'sources': [{'path': p.relative_to(ROOT).as_posix(), 'sha256': sha(p)} for p in locked_inputs],
                'samples': []}
    for sample in config['samples']:
        started = perf_counter()
        pack = build_sample(sample, config, package, geo, hydro, island, height, raster, linked_levels)
        output = args.output/f"{sample['id']}.js"
        script(output, 'XSNearviewSample', pack)
        metadata['samples'].append({**sample, **pack['audit'], 'bytes': output.stat().st_size, 'sha256': sha(output)})
        print(f"{sample['id']}: {pack['audit']['houses']} buildings, {pack['audit']['connectedEntrances']} road ties, "
              f"{pack['audit']['editedCells']} graded cells, {perf_counter()-started:.2f} s", flush=True)
    script(args.output/'samples.js', 'XSNearviewManifest', metadata)
    atomic_text(args.output/'manifest.json', json.dumps(metadata, ensure_ascii=False, indent=2)+'\n')


if __name__ == '__main__':
    main()
