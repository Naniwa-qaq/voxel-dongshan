/* Standalone geometry/scale audit. Run from the repository root with Node. */
'use strict';
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const scene = path.resolve(__dirname, '..');
const context = vm.createContext({ console, performance }); context.window = context;
for (const f of ['poi-architecture.js', 'meshing.js']) vm.runInContext(fs.readFileSync(path.join(scene, 'js', f), 'utf8'), context, { filename: f });
const API = context.DSPOIArchitecture;
const cases = API.types.map(type => ({ type }));
cases.push({ type: 'moliSchoolBlock', width: 40, depth: 12, floors: 3 }, { type: 'primarySchoolBlock', width: 25.6, depth: 9.6, floors: 3 }, { type: 'huihetangHall', width: 16.4, depth: 8.8, floors: 2 }, { type: 'stoneArchway', width: 3.6, depth: 1.2 }, { type: 'viewingPavilion', width: 8, depth: 8 }, { type: 'parkedBus', width: 12, depth: 2.4 });
const reports = [], failures = [];
const assert = (ok, name) => { if (!ok) failures.push(name); };
assert(API.build({ box() { throw Error('Unknown type emitted geometry'); } }, { type: 'house' }) === null, 'unknown type returns null');
for (const s of cases) {
  const boxes = [], a = API.build({ box(x, y, z, w, h, d, color) { boxes.push({ x, y, z, w, h, d, color }); } }, s);
  let error = 0, good = true;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const b of boxes) for (let k = 0; k < 3; k++) {
    const c = [b.x, b.y, b.z][k], size = [b.w, b.h, b.d][k];
    good &&= Number.isFinite(c) && Number.isFinite(size) && size > 0;
    for (const x of [c - size / 2, c + size / 2]) error = Math.max(error, Math.abs(x / .2 - Math.round(x / .2)) * .2);
    min[k] = Math.min(min[k], c - size / 2); max[k] = Math.max(max[k], c + size / 2);
  }
  assert(good && error < 1e-7, s.type + ': all finite positive boxes on 0.2 m boundary grid');
  const expected = [a.bounds.minX, a.bounds.minY, a.bounds.minZ, a.bounds.maxX, a.bounds.maxY, a.bounds.maxZ];
  assert([...min, ...max].every((v, i) => Math.abs(v - expected[i]) < 1e-7), s.type + ': metadata bounds exact');
  assert(Math.abs(a.height - max[1] + min[1]) < 1e-7 && a.boxCount === boxes.length, s.type + ': exact height and box count');
  assert(a.source && a.grid === .2 && a.componentScale === 1 && a.tags.length > 1, s.type + ': source/scale/tag metadata');
  assert(boxes.length < 1800, s.type + ': economical box count');
  const mesh = context.DSMeshing.build(boxes, { quantum: .2 });
  assert(mesh.stats.quads > 0 && mesh.stats.maxInputGridErrorMetres < 1e-7, s.type + ': exact surface union');
  if (['moliSchoolGate', 'primarySchoolGate', 'templeGate', 'huihetangGate', 'stoneArchway'].includes(s.type)) {
    const intersectsPassage = boxes.some(b => Math.abs(b.x) < b.w / 2 - 1e-7 && b.y - b.h / 2 < 2.2 - 1e-7 && b.y + b.h / 2 > .6 + 1e-7);
    assert(!intersectsPassage && a.clearOpening.width >= 2 && a.clearOpening.height >= 2.2, s.type + ': real clear human-scale central passage');
  }
  if (s.type.includes('SchoolBlock')) assert(a.floorHeight === 3.2 && a.height / a.floors > 3.2 && a.door.height >= 2.2, s.type + ': school storeys and door kept at real scale');
  if (['templeHall', 'huihetangHall'].includes(s.type)) {
    const corridorBlocked = boxes.some(b => Math.abs(b.x) < b.w / 2 - 1e-7 && b.y - b.h / 2 < 2.0 - 1e-7 && b.y + b.h / 2 > 1.0 + 1e-7 && b.z + b.d / 2 > a.door.z - 1e-7);
    assert(!corridorBlocked, s.type + ': central front doorway continues through open veranda');
  }
  if (s.type === 'parkedBus') assert(a.width >= 9.6 && a.width <= 12.8 && a.depth >= 2.4 && a.height === 3.2, s.type + ': 11 m class city-bus envelope');
  reports.push({ ...s, width: a.width, depth: a.depth, height: a.height, actualWidth: a.actualWidth, actualDepth: a.actualDepth, boxCount: boxes.length, quads: mesh.stats.quads, triangles: mesh.stats.triangles, maxGridError: error, bounds: a.bounds });
}
const report = { version: API.version, caseCount: cases.length, passed: failures.length === 0, failures, assets: reports };
const target = process.argv[2]; if (target) fs.writeFileSync(path.resolve(target), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2)); process.exitCode = failures.length ? 1 : 0;
