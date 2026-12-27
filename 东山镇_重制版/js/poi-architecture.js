/* Research-backed additions for the eight reserved Dongshan places.
   Metres, opaque axis-aligned boxes, 0.2 m boundary grid. The photographs
   inform form/material only: no image is copied into a texture and no asset
   claims surveyed dimensions. Source and unresolved identities remain in
   each asset's metadata, independently from its placement record. */
(function (global) {
  'use strict';
  const Q = .2, q = n => Math.round(n / Q) * Q;
  const extent = n => Math.round(n / .4) * .4;
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const P = Object.freeze({
    white: 0xe1dfd2, whiteShade: 0xd0d1c5, pale: 0xeae6d9,
    plinth: 0x858e86, stone: 0xa2a598, darkStone: 0x69746e,
    tile: 0x46565a, tileLight: 0x58676a, tileDark: 0x35464c,
    wood: 0x67513c, woodLight: 0x876b4b, woodDark: 0x443e33,
    redWood: 0x865645, glass: 0x66807d, frame: 0x99aaa4,
    recess: 0x2c3a36, metal: 0x526561, busTeal: 0x4d8c83,
    busWhite: 0xdedfd3, rubber: 0x303c38, lamp: 0xdfd6a0,
    relief: 0x958e76, plaque: 0x3b4540
  });
  function emitter(builder) {
    const bounds = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity };
    let count = 0; const windowOpenings=[];
    function box(x0, y0, z0, x1, y1, z1, color) {
      const a = [x0, y0, z0, x1, y1, z1].map(q);
      if (a[3] - a[0] < .19 || a[4] - a[1] < .19 || a[5] - a[2] < .19) return;
      builder.box((a[0] + a[3]) / 2, (a[1] + a[4]) / 2, (a[2] + a[5]) / 2, a[3] - a[0], a[4] - a[1], a[5] - a[2], color);
      bounds.minX = Math.min(bounds.minX, a[0]); bounds.maxX = Math.max(bounds.maxX, a[3]);
      bounds.minY = Math.min(bounds.minY, a[1]); bounds.maxY = Math.max(bounds.maxY, a[4]);
      bounds.minZ = Math.min(bounds.minZ, a[2]); bounds.maxZ = Math.max(bounds.maxZ, a[5]); count++;
    }
    box.opening=o=>windowOpenings.push(o);
    return { box, bounds, windowOpenings, count: () => count };
  }
  function dimensions(s, defaults, limits) {
    const lim = limits || [4, 64, 2, 24];
    return [extent(clamp(Number(s.width) || defaults[0], lim[0], lim[1])), extent(clamp(Number(s.depth) || defaults[1], lim[2], lim[3]))];
  }
  function result(s, w, d, tags, extra) {
    return Object.assign({ type: s.type, width: w, depth: d, grid: Q, tags, componentScale: 1, scaleBasis: 'metres; 3.2 m school storeys, human-scale openings; typological dimensions unless placement states a source' }, extra || {});
  }
  function shift(B, x, y, z) { const fn=(x0, y0, z0, x1, y1, z1, c) => B(x + x0, y + y0, z + z0, x + x1, y + y1, z + z1, c);if(B.opening)fn.opening=o=>B.opening({...o,x:o.x+x,y:o.y+y,z:o.z+z});return fn; }
  // The wall is split around every opening; there is no solid wall behind it.
  function facade(B, length, face, axis, sign, y0, y1, openings, wall, timber) {
    const half = length / 2;
    const put = (u0, b, v0, u1, t, v1, c) => axis === 'z'
      ? B(u0, b, sign > 0 ? face + v0 : -face - v1, u1, t, sign > 0 ? face + v1 : -face - v0, c)
      : B(sign > 0 ? face + v0 : -face - v1, b, u0, sign > 0 ? face + v1 : -face - v0, t, u1, c);
    const good = openings.map(o => ({ ...o, x: q(o.x), y: q(o.y), w: q(o.w), h: q(o.h) }))
      .filter(o => o.x - o.w / 2 >= -half + .19 && o.x + o.w / 2 <= half - .19 && o.y >= y0 - .01 && o.y + o.h <= y1 + .01);
    const ys = [...new Set([y0, y1, ...good.flatMap(o => [o.y, q(o.y + o.h)])].map(q))].sort((a, b) => a - b);
    for (let i = 0; i < ys.length - 1; i++) {
      const b = ys[i], t = ys[i + 1]; if (b < y0 || t > y1) continue;
      let cursor = -half;
      for (const o of good.filter(o => o.y < t - .01 && o.y + o.h > b + .01).sort((a, b) => a.x - b.x)) {
        const l = q(o.x - o.w / 2), r = q(o.x + o.w / 2);
        if (l > cursor + .01) put(cursor, b, -.4, l, t, 0, wall);
        cursor = Math.max(cursor, r);
      }
      if (cursor < half - .01) put(cursor, b, -.4, half, t, 0, wall);
    }
    for (const o of good) {
      const l = q(o.x - o.w / 2), r = q(o.x + o.w / 2), b = o.y, t = q(o.y + o.h), frame = timber ? P.wood : P.frame;
      if(!o.door&&!o.open&&B.opening)B.opening({x:axis==='z'?o.x:sign*(face-.3),y:q(b+o.h/2),z:axis==='z'?sign*(face-.3):o.x,w:q(o.w-.4),h:q(o.h-.4),axis,sign,kind:timber?'timber-screen':'glazed'});
      if (!o.open) put(l, b, -.4, r, t, -.2, o.door ? P.woodDark : timber ? P.recess : P.glass);
      put(l, b, -.2, l + .2, t, 0, frame); put(r - .2, b, -.2, r, t, 0, frame);
      put(l, t - .2, -.2, r, t, 0, frame);
      if (!o.door) {
        put(l, b, -.2, r, b + .2, 0, frame);
        for (let x = l + .6; x < r - .2; x += timber ? .6 : 1.0) put(q(x), b + .2, -.2, q(x) + .2, t - .2, 0, frame);
        put(l + .2, q(b + o.h / 2), -.2, r - .2, q(b + o.h / 2) + .2, 0, frame);
      } else if (!o.open) put(q(o.x) - .1, b, -.2, q(o.x) + .1, t - .2, 0, P.wood);
      if (!o.door) put(l - .2, b - .2, 0, r + .2, b, .2, timber ? P.stone : P.whiteShade);
    }
  }
  // Thin courses form a hollow roof shell. Ridge/eave detail is constructed
  // geometry, while the long strips keep each wing economical to remesh.
  function tileRoof(B, w, d, y, options) {
    const o = options || {}, hw = q(w / 2 + .6), hd = q(d / 2 + .6);
    const rise = q(o.rise || clamp(d * .22, 1.4, 2.4)), n = Math.round(rise / Q);
    const hip = o.hip ? q(Math.min(1.8, d * .16)) : 0;
    B(-hw, y - .2, -hd, hw, y, -hd + .4, P.woodDark); B(-hw, y - .2, hd - .4, hw, y, hd, P.woodDark);
    for (let i = 0; i < n; i++) {
      const outer = q(hd * (1 - i / n)), inner = Math.max(0, q(hd * (1 - (i + 1) / n))), xh = q(hw - hip * i / n), yy = q(y + i * Q);
      for (const sign of [-1, 1]) {
        B(-xh, yy, sign > 0 ? Math.max(0, inner - .2) : -outer, xh, yy + .2, sign > 0 ? outer : -Math.max(0, inner - .2), i % 3 ? P.tile : P.tileLight);
        for (let x = -xh + .2; x < xh - .2; x += 1.2) B(q(x), yy + .2, sign > 0 ? Math.max(0, outer - .4) : -outer, q(x) + .2, yy + .4, sign > 0 ? outer : -Math.max(0, outer - .4), P.tileLight);
      }
      if (!o.openGable) {
        const zz = Math.min(d / 2, inner);
        B(-w / 2, yy, -zz, -w / 2 + .4, yy + .2, zz, P.whiteShade); B(w / 2 - .4, yy, -zz, w / 2, yy + .2, zz, P.white);
      }
      if (hip && i < n - 1) {
        const xNext = q(hw - hip * (i + 1) / n);
        if (xh > xNext) {
          B(-xh, yy, -outer, -xNext + .2, yy + .2, outer, P.tile); B(xNext - .2, yy, -outer, xh, yy + .2, outer, P.tile);
        }
      }
    }
    const rx = q(hw - hip), top = q(y + rise);
    B(-rx, top, -.2, rx, top + .4, .2, P.darkStone);
    if (o.raisedEnds) for (const sign of [-1, 1]) {
      const x = sign * (rx - .4); B(x - .2, top + .2, -.4, x + .4, top + .6, .4, P.tileLight);
      for (let k = 0; k < 3; k++) {
        const xx = sign > 0 ? hw - .8 + k * .2 : -hw + .2 - k * .2;
        for (const zs of [-1, 1]) B(xx, y + k * .2, zs > 0 ? hd - .4 : -hd, xx + .4, y + k * .2 + .2, zs > 0 ? hd : -hd + .4, P.tileDark);
      }
    }
    return top + (o.raisedEnds ? .6 : .4);
  }
  function step(B, w, front, base) {
    const n = Math.max(1, Math.round(base / Q));
    for (let i = 0; i < n; i++) B(-w / 2, 0, front, w / 2, (i + 1) * Q, front + (n - i) * .4, i % 2 ? P.plinth : P.stone);
  }
  function school(B, s, primary) {
    const [w, d] = dimensions(s, primary ? [28.8, 10.4] : [35.2, 11.2], [16, 64, 7.2, 20]);
    const floors = clamp(Math.round(s.floors || (primary ? 2 : 3)), 1, 4), base = .4, fh = 3.2, H = q(base + floors * fh);
    B(-w / 2, 0, -d / 2, w / 2, base, d / 2, P.plinth);
    let bays = Math.max(3, Math.round((w - 2.4) / 3.6)); if (bays % 2 === 0) bays++;
    for (const sign of [-1, 1]) {
      const openings = [];
      for (let f = 0; f < floors; f++) for (let i = 0; i < bays; i++) {
        const x = q(-w / 2 + 1.2 + (i + .5) * (w - 2.4) / bays);
        if (f === 0 && sign === 1 && i === Math.floor(bays / 2)) openings.push({ x, y: base, w: 2.0, h: 2.4, door: true });
        else openings.push({ x, y: q(base + f * fh + 1.0), w: 2.4, h: 1.6 });
      }
      facade(B, w, d / 2, 'z', sign, base, H, openings, sign > 0 ? P.pale : P.whiteShade, false);
      // Broad white floor bands, rather than the existing Dongshan school's
      // flat parapet and exposed circulation-gallery silhouette.
      for (let f = 1; f < floors; f++) B(-w / 2, q(base + f * fh - .2), sign > 0 ? d / 2 : -d / 2 - .2, w / 2, q(base + f * fh), sign > 0 ? d / 2 + .2 : -d / 2, P.whiteShade);
    }
    for (const sign of [-1, 1]) {
      const openings = []; for (let f = 0; f < floors; f++) for (const z of [-d / 4, d / 4]) openings.push({ x: q(z), y: q(base + f * fh + 1.2), w: 1.6, h: 1.4 });
      facade(B, d, w / 2, 'x', sign, base, H, openings, P.white, false);
      // Deep end-wall sill bands and small downpipes give the broad side
      // elevation a scale without borrowing another school's facade.
      B(sign>0?w/2:-w/2-.2,.4,-d/2,sign>0?w/2+.2:-w/2,1.0,d/2,P.plinth);
      for(let f=1;f<floors;f++)B(sign>0?w/2:-w/2-.2,q(base+f*fh-.2),-d/2,sign>0?w/2+.2:-w/2,q(base+f*fh),d/2,P.whiteShade);
      B(sign>0?w/2-.2:-w/2,.6,-d/2-.2,sign>0?w/2:-w/2+.2,H,-d/2,P.darkStone);
    }
    for (let f = 1; f <= floors; f++) B(-w / 2 + .4, base + f * fh - .2, -d / 2 + .4, w / 2 - .4, base + f * fh, d / 2 - .4, P.whiteShade);
    // Recessed entrance bay, a shallow canopy and pier feet establish the
    // ground-floor human scale, rather than another flat white rectangle.
    const doorX=q(-w/2+1.2+(Math.floor(bays/2)+.5)*(w-2.4)/bays);
    B(doorX-2.0,2.8,d/2-.2,doorX+2.0,3.0,d/2+1.0,P.darkStone);
    B(doorX-1.8,3.0,d/2,doorX+1.8,3.2,d/2+.8,P.whiteShade);
    for(const x of[doorX-1.8,doorX+1.8]){B(x-.2,.2,d/2+.6,x+.2,.6,d/2+1.0,P.plinth);B(x-.2,.6,d/2+.6,x+.2,2.8,d/2+1.0,P.white);}
    for(const sign of[-1,1])for(const span of[[-w/2,doorX-1.4],[doorX+1.4,w/2]])if(span[1]>span[0])B(span[0],.4,sign>0?d/2:-d/2-.2,span[1],.8,sign>0?d/2+.2:-d/2,P.plinth);
    step(B, 3.6, d / 2, base);
    tileRoof(B, w, d, H, { rise: primary ? 1.8 : 2.0 });
    return result(s, w, d, ['classroom-wing', 'enclosed-white-facades', 'pitched-grey-tile', primary ? 'zijin-campus-typological-wing' : 'moli-official-campus-form'], {
      floors, floorHeight: fh, eaveHeight: H, door: { x: q(-w / 2 + 1.2 + (Math.floor(bays / 2) + .5) * (w - 2.4) / bays), y: base, z: d / 2, width: 2.0, height: 2.4, facing: [0, 0, 1] },
      source: primary ? 'Zijin Road gate photograph shows white multi-storey buildings behind trees; wing details are typological, not copied from Youshan campus.' : 'Moli Middle School official home photographs 1 and 3: white three-storey walls, regular windows, grey pitched roofs; dimensions inferred.'
    });
  }
  function schoolGate(B, s) {
    const [w, d] = dimensions(s, [13.6, 2.8], [8.8, 22, 2, 5.6]), H = 4.2;
    const inner = q(w * .24), outer = q(w / 2 - .6);
    for (const x of [-outer, -inner, inner, outer]) {
      B(x - .4, 0, -d / 2, x + .4, .4, d / 2, P.plinth);
      B(x - .4, .4, -d / 2 + .2, x + .4, H, d / 2 - .2, P.white);
      B(x - .6, 2.6, -d / 2 + .2, x + .6, 2.8, d / 2 - .2, P.whiteShade);
    }
    B(-w / 2, 3.0, -d / 2 + .2, w / 2, H, d / 2 - .2, P.white);
    B(-inner + .4, 3.2, d / 2 - .2, inner - .4, 3.8, d / 2, P.plaque);
    // A sparse geometric name panel, with no invented raster lettering.
    for (let x = -inner + .8; x < inner - .6; x += .8) B(q(x), 3.4, d / 2, q(x) + .4, 3.6, d / 2 + .2, P.woodLight);
    tileRoof(B, w, d, H, { rise: 1.4, raisedEnds: true });
    return result(s, w, d, ['school-entry', 'open-passage', 'four-grey-white-piers', 'official-gate-silhouette'], { floors: 1, eaveHeight: H, clearOpening: { width: inner * 2 - .8, height: 3.0 }, source: 'Moli Middle School official gate photograph 2; pier count, white screen wall and black plaque inform the silhouette. Dimensions inferred.' });
  }
  function primaryGate(B, s) {
    const [w, d] = dimensions(s, [21.6, 6.4], [16, 30, 4.8, 10.4]);
    const guardW = extent(w * .30), rightW = extent(w * .30), leftX = q(-w / 2 + guardW / 2), rightX = q(w / 2 - rightW / 2), gateH = 3.0;
    const G = shift(B, leftX, 0, 0), half = guardW / 2;
    G(-half, 0, -d / 2, half, .4, d / 2, P.plinth);
    facade(G, guardW, d / 2, 'z', 1, .4, gateH, [{ x: 0, y: 1.2, w: q(guardW - 1.6), h: 1.2 }], P.white, false);
    facade(G, guardW, d / 2, 'z', -1, .4, gateH, [{ x: 0, y: .4, w: 1.2, h: 2.2, door: true }], P.whiteShade, false);
    for (const sign of [-1, 1]) facade(G, d, half, 'x', sign, .4, gateH, [{ x: 0, y: 1.2, w: 2.4, h: 1.2 }], P.white, false);
    for (const sign of [-1, 1]) G(-half, .4, sign > 0 ? d / 2 - .4 : -d / 2, half, 1.2, sign > 0 ? d / 2 : -d / 2 + .4, P.darkStone);
    tileRoof(G, guardW, d, gateH, { rise: 1.6 });
    // Distinctive diamond-pattern name wall is made from staggered masonry
    // joints, avoiding a texture of the copyrighted official photograph.
    const z = q(d / 2 - .6), l = q(rightX - rightW / 2), r = q(rightX + rightW / 2);
    B(l, 0, z - .8, r, .4, z + .6, P.plinth); B(l, .4, z - .4, r, 2.6, z + .4, P.white);
    B(l - .2, 2.6, z - .6, r + .2, 3.0, z + .6, P.darkStone);
    for (const x of [l, r]) B(x - .2, .4, z - .4, x + .2, 3.2, z + .4, P.darkStone);
    for (let row = 0; row < 4; row++) for (let x = l + .4 + (row % 2) * .4; x < r - .4; x += .8) B(q(x), .6 + row * .4, z + .4, q(x) + .2, .8 + row * .4, z + .6, row === 2 ? P.plaque : P.whiteShade);
    const openingL = q(leftX + guardW / 2 + .4), openingR = q(l - .4);
    for (const x of [openingL, openingR]) B(x - .2, 0, z - .4, x + .2, 2.2, z + .2, P.plinth);
    return result(s, w, d, ['primary-school-entry', 'open-passage', 'left-guardhouse', 'right-name-wall', 'zijin-campus-only'], { floors: 1, clearOpening: { width: openingR - openingL - .4, height: 3.2, openAbove: true }, source: 'Official Zijin Road campus photograph: white gable guardhouse at left, low dark base and diamond-pattern name wall at right; school at 45 Zijin Road. Youshan image excluded.' });
  }
  function busHall(B, s) {
    const [w, d] = dimensions(s, [22.4, 7.2], [10.4, 40, 4.8, 14.4]), base = .2, H = 3.6;
    B(-w / 2, 0, -d / 2, w / 2, base, d / 2, P.plinth);
    const bays = Math.max(3, Math.round(w / 3.2));
    for (const sign of [-1, 1]) {
      const openings = [];
      for (let i = 0; i < bays; i++) openings.push({ x: q(-w / 2 + (i + .5) * w / bays), y: i === Math.floor(bays / 2) && sign === 1 ? base : 1.0, w: i === Math.floor(bays / 2) && sign === 1 ? 2.4 : 2.0, h: i === Math.floor(bays / 2) && sign === 1 ? 2.6 : 1.6, door: i === Math.floor(bays / 2) && sign === 1 });
      facade(B, w, d / 2, 'z', sign, base, H, openings, sign > 0 ? P.white : P.whiteShade, false);
    }
    for (const sign of [-1, 1]) facade(B,d,w/2,'x',sign,base,H,[{x:0,y:1.2,w:2.0,h:1.4}],P.whiteShade,false);
    B(-w / 2 - .4, H, -d / 2 - .4, w / 2 + .4, H + .2, d / 2 + .4, P.darkStone);
    B(-w / 2, H + .2, -d / 2, w / 2, H + .6, -d / 2 + .4, P.white);
    B(-w / 2 - .2, 3.0, d / 2, w / 2 + .2, 3.2, d / 2 + 1.4, P.metal);
    for (const x of [-w / 2 + .4, w / 2 - .4]) B(x - .2, .2, d / 2 + 1.0, x + .2, 3.0, d / 2 + 1.4, P.metal);
    return result(s, w, d, ['bus-station-hall', 'single-storey', 'waiting-canopy', 'typological-service-building'], { floors: 1, eaveHeight: H, source: 'Bus terminal parcel and transport function are documented; no verified station photograph. Low modern station hall is a labelled typological interpretation.' });
  }
  function busShelter(B, s) {
    const [w, d] = dimensions(s, [12.0, 3.2], [5.6, 24, 2.4, 5.6]), H = 3.0;
    B(-w / 2, 0, -d / 2, w / 2, .2, d / 2, P.stone);
    const n = Math.max(2, Math.round(w / 4));
    for (let i = 0; i <= n; i++) {
      const x = q(-w / 2 + .4 + (w - .8) * i / n);
      B(x - .2, .2, -d / 2 + .2, x + .2, H, -d / 2 + .6, P.metal);
    }
    B(-w / 2 - .2, H, -d / 2 - .2, w / 2 + .2, H + .2, d / 2 + .2, P.darkStone);
    B(-w / 2, H + .2, -d / 2, w / 2, H + .4, -d / 2 + .4, P.metal);
    // Separate opaque information panels, with air between them and the seats.
    for (let i = 0; i < n; i++) {
      const x = q(-w / 2 + (i + .5) * w / n), seatW = q(Math.min(2.8, w / n - 1.0));
      B(x - seatW / 2, .6, -d / 2 + .6, x + seatW / 2, .8, -d / 2 + 1.2, P.wood);
      for (const xx of [x - seatW / 2 + .4, x + seatW / 2 - .4]) B(xx - .1, .2, -d / 2 + .8, xx + .1, .6, -d / 2 + 1.0, P.metal);
      if (i === 0) { B(x - .8, 1.2, -d / 2 + .2, x + .8, 2.4, -d / 2 + .4, P.whiteShade); B(x - .6, 1.4, -d / 2 + .4, x + .6, 2.2, -d / 2 + .6, P.busTeal); }
    }
    return result(s, w, d, ['bus-shelter', 'open-passage', 'human-scale-seats', 'typological-platform-canopy'], { floors: 1, eaveHeight: H, source: 'Functional interpretation of the documented bus terminal; platform arrangement and shelter appearance await photographs.' });
  }
  function bus(B, s) {
    const [w, d] = dimensions(s, [11.6, 2.4], [9.6, 12.8, 2.4, 2.8]), H = 3.2;
    // Long axis x. Stepped box wheels and inset hubs retain the voxel system.
    B(-w / 2 + .2, .6, -d / 2, w / 2 - .2, 1.4, d / 2, P.busTeal);
    B(-w / 2 + .2, 1.4, -d / 2 + .2, w / 2 - .2, 2.8, d / 2 - .2, P.busWhite);
    B(-w / 2 + .4, 2.8, -d / 2, w / 2 - .4, 3.0, d / 2, P.busWhite);
    B(-w / 2 + 1.6, 3.0, -.8, w / 2 - 1.6, H, .8, P.whiteShade);
    B(-w / 2, .6, -d / 2, -w / 2 + .2, 1.6, d / 2, P.busWhite); B(w / 2 - .2, .6, -d / 2, w / 2, 1.6, d / 2, P.busWhite);
    const axles = [q(-w / 2 + 2.0), q(w / 2 - 2.4)];
    for (const x of axles) for (const sign of [-1, 1]) {
      const z = sign * (d / 2 - .1);
      B(x - .4, 0, z - .1, x + .4, 1.2, z + .1, P.rubber); B(x - .6, .2, z - .1, x + .6, 1.0, z + .1, P.rubber);
      B(x - .2, .4, sign > 0 ? d / 2 : -d / 2 - .2, x + .2, .8, sign > 0 ? d / 2 + .2 : -d / 2, P.frame);
    }
    for (const sign of [-1, 1]) {
      const frontDoor = q(w / 2 - 1.4), midDoor = q(-w * .04);
      // Window panels sit outside the narrow inner body, in real reveals.
      for (let x = -w / 2 + .6; x < w / 2 - .8; x += 1.4) {
        if (sign > 0 && (Math.abs(x - frontDoor) < 1.2 || Math.abs(x - midDoor) < 1.2)) continue;
        B(q(x), 1.6, sign > 0 ? d / 2 - .2 : -d / 2, Math.min(w / 2 - .4, q(x + 1.2)), 2.6, sign > 0 ? d / 2 : -d / 2 + .2, P.glass);
      }
      B(-w / 2 + .4, 2.6, sign > 0 ? d / 2 - .2 : -d / 2, w / 2 - .4, 2.8, sign > 0 ? d / 2 : -d / 2 + .2, P.metal);
      if (sign > 0) for (const x of [frontDoor, midDoor]) {
        B(x - .6, .8, d / 2 - .2, x + .6, 2.6, d / 2, P.glass); B(x - .1, .8, d / 2, x + .1, 2.6, d / 2 + .2, P.metal);
        B(x - .6, .6, d / 2 - .2, x + .6, .8, d / 2 + .2, P.darkStone);
      }
    }
    for (const sign of [-1, 1]) {
      B(sign > 0 ? w / 2 - .2 : -w / 2, 1.6, -d / 2 + .2, sign > 0 ? w / 2 : -w / 2 + .2, 2.6, d / 2 - .2, P.glass);
      for (const z of [-d / 2 + .4, d / 2 - .6]) B(sign > 0 ? w / 2 : -w / 2 - .2, .8, z, sign > 0 ? w / 2 + .2 : -w / 2, 1.0, z + .2, sign > 0 ? P.lamp : P.redWood);
    }
    B(w / 2 - .2, 2.6, -.8, w / 2, 2.8, .8, P.plaque);
    return result(s, w, d, ['parked-city-bus', 'vehicle', 'long-axis-x', '11m-class', 'functional-scale-reference'], { floors: 0, nominalHeight: H, source: 'Generic 11–12 m city bus proportions, not a claim about a specific current Dongshan fleet livery or vehicle model.' });
  }
  function traditionalHall(B, s, temple) {
    const [w, d] = dimensions(s, temple ? [15.2, 10.4] : [16.0, 8.8], [7.2, 32, 5.6, 18.4]);
    const floors = temple ? 1 : clamp(Math.round(s.floors || 1), 1, 2), base = temple ? .6 : .4;
    const H = q(base + (temple ? 4.2 : floors * 3.2 + .4)), front = q(d / 2 - 1.4), bodyD = q(d - 1.4), cz = -.7, R = shift(B, 0, 0, cz);
    B(-w / 2, 0, -d / 2, w / 2, base, d / 2, P.plinth);
    for (const sign of [-1, 1]) {
      const openings = [];
      for (let f = 0; f < floors; f++) {
        if (sign === 1) {
          let count = Math.max(3, Math.round(w / 3.6)); if (count % 2 === 0) count++;
          for (let i = 0; i < count; i++) {
            const x = q(-w / 2 + (i + .5) * w / count), middle = i === Math.floor(count / 2), ww = extent(Math.min(2.8, w / count - .8));
            openings.push(middle && f === 0 ? { x, y: base, w: Math.max(2.0, ww), h: temple ? 3.0 : 2.6, door: true, open: true } : { x, y: q(base + f * 3.2 + .8), w: ww, h: temple ? 2.4 : 1.8 });
          }
        } else for (const x of [-w / 4, w / 4]) openings.push({ x: q(x), y: q(base + f * 3.2 + 1.0), w: 1.6, h: 1.4 });
      }
      facade(R, w, bodyD / 2, 'z', sign, base, H, openings, sign > 0 ? P.white : P.whiteShade, true);
    }
    for (const sign of [-1, 1]) {
      const sideWindows=[];for(let f=0;f<floors;f++)sideWindows.push({x:q(-bodyD*.16),y:q(base+f*3.2+1.2),w:1.0,h:1.2});
      facade(R,bodyD,w/2,'x',sign,base,H,sideWindows,P.whiteShade,true);
      R(sign>0?w/2:-w/2-.2,base,-bodyD/2,sign>0?w/2+.2:-w/2,base+.4,bodyD/2,P.plinth);
      if(floors===2)R(sign>0?w/2:-w/2-.2,3.4,-bodyD/2,sign>0?w/2+.2:-w/2,3.6,bodyD/2,P.woodDark);
    }
    let n = Math.max(3, Math.round((w - 1.6) / 3.6)); if (n % 2 === 0) n++;
    const timber = temple ? P.redWood : P.woodDark;
    for (let i = 0; i <= n; i++) {
      const x = q(-w / 2 + .6 + (w - 1.2) * i / n);
      B(x - .2, base, d / 2 - .6, x + .2, H, d / 2 - .2, timber);
      B(x - .4, H - .6, d / 2 - .8, x + .4, H - .4, d / 2, P.wood);
      B(x - .6, H - .4, d / 2 - .8, x + .6, H - .2, d / 2, P.woodLight);
    }
    B(-w / 2, H - .2, front, w / 2, H, d / 2, timber);
    for (let x = -w / 2 + .4; x < w / 2; x += 1.0) B(q(x), H - .4, front, q(x) + .2, H - .2, d / 2 + .4, P.wood);
    if (floors === 2) {
      B(-w / 2 + .4, base + 3.0, -d / 2 + .4, w / 2 - .4, base + 3.2, front, P.woodDark);
      B(-w / 2, base + 3.2, front, w / 2, base + 3.4, d / 2, P.wood);
      B(-w / 2, base + 4.2, d / 2 - .4, w / 2, base + 4.4, d / 2 - .2, P.wood);
      for (let x = -w / 2 + .6; x < w / 2 - .4; x += .8) B(q(x), base + 3.4, d / 2 - .4, q(x) + .2, base + 4.2, d / 2 - .2, P.woodLight);
    }
    step(B, temple ? 4.8 : 3.2, d / 2, base);
    tileRoof(B, w, d, H, { rise: temple ? 2.4 : 2.0, hip: temple, raisedEnds: temple });
    return result(s, w, d, [temple ? 'temple-main-hall' : 'huihetang-courtyard-hall', 'timber-veranda', 'human-scale-open-door', 'grey-tile-roof', floors === 2 ? 'two-storey-library-or-residence' : 'single-storey-hall'], {
      floors, eaveHeight: H, door: { x: 0, y: base, z: front, width: 2.4, height: temple ? 3.0 : 2.6, facing: [0, 0, 1] },
      source: temple ? 'Dongshan Fahai Temple candidate photograph: grey tile roof, red-brown front columns and front steps. Low-resolution appearance and disputed location do not establish a measured temple plan.' : 'Wu Culture Museum Huihetang overview, courtyard and Shulou references: white gable walls, timber fronts and successive open courtyards; dimensions typological.',
      interpretation: temple ? 'candidate-temple-form; site identity and axial layout unresolved' : 'documented multi-courtyard typology; individual hall dimensions inferred'
    });
  }
  function traditionalGate(B, s, temple) {
    const [w, d] = dimensions(s, temple ? [10.4, 3.2] : [8.8, 3.2], [5.6, 18.4, 2.4, 7.2]), H = temple ? 3.6 : 3.4, opening = q(clamp(w * .36, 2.4, 4.8));
    B(-w / 2, 0, -d / 2, -opening / 2, .4, d / 2, P.plinth); B(opening / 2, 0, -d / 2, w / 2, .4, d / 2, P.plinth);
    for (const sign of [-1, 1]) B(sign > 0 ? opening / 2 : -w / 2, .4, -d / 2, sign > 0 ? w / 2 : -opening / 2, H, d / 2, P.white);
    B(-opening / 2, 2.8, -d / 2, opening / 2, H, d / 2, P.white);
    for (const x of [-opening / 2, opening / 2]) B(x - .2, .4, d / 2 - .2, x + .2, 2.8, d / 2 + .2, temple ? P.redWood : P.woodDark);
    B(-opening / 2 + .4, 3.0, d / 2, opening / 2 - .4, 3.4, d / 2 + .2, P.plaque);
    tileRoof(B, w, d, H, { rise: 1.4, raisedEnds: temple });
    return result(s, w, d, [temple ? 'temple-entry' : 'huihetang-entry', 'open-passage', 'white-wall-tile-cap', 'typological-unmeasured-gate'], { floors: 1, eaveHeight: H, clearOpening: { width: opening, height: 2.8 }, source: temple ? 'Modest Jiangnan mountain-temple gate interpretation; no verified Fahai gate photograph.' : 'Modest white-wall entrance interpretation within the documented south-facing Huihetang courtyard compound; no claim of measured entrance reconstruction.' });
  }
  // A voxel octagon is the union of horizontal strips, never a rotated box.
  function octagon(B, hw, hd, y0, y1, c, ring) {
    const cut = q(Math.min(hw, hd) * .30), innerHW = ring ? Math.max(0, q(hw - ring)) : 0, innerHD = ring ? Math.max(0, q(hd - ring)) : 0;
    for (let z = -hd; z < hd - .01; z += .4) {
      const z0 = q(z), z1 = Math.min(hd, q(z + .4)), edge = Math.max(Math.abs(z0), Math.abs(z1)), x = q(hw - Math.max(0, edge - (hd - cut)));
      if (ring && edge < innerHD - .01) {
        const innerCut = q(Math.min(innerHW, innerHD) * .30), ix = Math.max(0, q(innerHW - Math.max(0, edge - (innerHD - innerCut))));
        B(-x, y0, z0, -ix, y1, z1, c); B(ix, y0, z0, x, y1, z1, c);
      } else B(-x, y0, z0, x, y1, z1, c);
    }
  }
  function pavilion(B, s) {
    const [w, d] = dimensions(s, [7.2, 7.2], [5.6, 12, 5.6, 12]), hw = w / 2, hd = d / 2, base = .6, H = 3.8;
    octagon(B, hw, hd, 0, .2, P.plinth); octagon(B, hw - .2, hd - .2, .2, base, P.stone);
    const a = q(hw - .8), b = q(hd - .8), xx = q(a * .52), zz = q(b * .52);
    const columns = [[-a, -zz], [-xx, -b], [xx, -b], [a, -zz], [a, zz], [xx, b], [-xx, b], [-a, zz]];
    for (const [x, z] of columns) { B(x - .4, base, z - .4, x + .4, base + .2, z + .4, P.plinth); B(x - .2, base + .2, z - .2, x + .2, H, z + .2, P.woodDark); B(x - .4, H - .4, z - .4, x + .4, H - .2, z + .4, P.wood); }
    octagon(B, hw - .4, hd - .4, H - .2, H, P.wood, .4);
    // Rails on rear and side bays; the south/front bay stays open.
    B(-xx, base + .8, -b - .2, xx, base + 1.0, -b + .2, P.wood); B(-xx, base + .4, -b - .2, xx, base + .6, -b + .2, P.wood);
    for (const sign of [-1, 1]) { B(sign * a - .2, base + .8, -zz, sign * a + .2, base + 1.0, zz, P.wood); B(sign * a - .2, base + .4, -zz, sign * a + .2, base + .6, zz, P.wood); }
    for (let i = 0; i < 10; i++) { const t = i / 10, ww = q(hw + .6 - t * (hw + .2)), dd = q(hd + .6 - t * (hd + .2)); octagon(B, ww, dd, H + i * .2, H + (i + 1) * .2, i % 3 ? P.tile : P.tileLight, .6); }
    octagon(B, .4, .4, H + 2.0, H + 2.4, P.tileLight); B(-.2, H + 2.4, -.2, .2, H + 2.8, .2, P.darkStone);
    step(B, 2.4, hd, base);
    return result(s, w, d, ['viewing-pavilion', 'open-passage', 'eight-column-stepped-octagon', 'interpretive-form'], { floors: 1, eaveHeight: H, columnCount: 8, identityStatus: 'OSM viewpoint and officially mentioned Bajiaoting are not proven to be the same pavilion; octagonal form is an explicit interpretation', source: 'OSM viewpoint point and official near-summit eight-sided pavilion reports; saved photographs show forest trail and lake view, no verified pavilion body.' });
  }
  function archway(B, s) {
    const [w, d] = dimensions(s, [4.4, 1.6], [3.6, 7.2, .8, 3.2]), opening = q(w - 1.6), H = 3.2, midW = extent(w * .58);
    for (const x of [-w / 2 + .4, w / 2 - .4]) {
      B(x - .4, 0, -d / 2, x + .4, .4, d / 2, P.darkStone); B(x - .3, .4, -d / 2 + .2, x + .3, 4.4, d / 2 - .2, P.relief);
      B(x - .4, H - .2, -d / 2, x + .4, H + .2, d / 2, P.stone);
    }
    B(-w / 2, H, -d / 2 + .2, w / 2, H + .4, d / 2 - .2, P.relief);
    B(-w / 2 + .2, H + .4, -d / 2 + .2, w / 2 - .2, 4.2, d / 2 - .2, P.stone);
    // Three rooflets / rising central tablet distinguish the historical
    // narrow stone archway from the broad modern village entrance paifang.
    for (const sign of [-1, 1]) {
      const x = q(sign * (w / 2 - .7)), S = shift(B, x, 0, 0); tileRoof(S, 1.8, d, 4.2, { rise: .8, raisedEnds: true });
    }
    B(-midW / 2, 4.0, -d / 2 + .2, midW / 2, 5.2, d / 2 - .2, P.relief);
    B(-midW / 2 + .2, 4.2, d / 2 - .2, midW / 2 - .2, 4.8, d / 2, P.stone);
    // Sparse raised carving suggests relief, never fabricated readable text.
    for (const x of [-.6, 0, .6]) B(x - .2, 4.4, d / 2, x + .2, 4.6, d / 2 + .2, P.relief);
    tileRoof(B, midW, d, 5.2, { rise: 1.0, raisedEnds: true });
    return result(s, w, d, ['zishi-street-stone-archway', 'open-passage', 'three-rooflets', 'historic-lane-scale', 'interpretive-triplet-spacing'], { floors: 0, clearOpening: { width: opening, height: H }, source: 'Local-history Jieyuan archway reference: narrow single passage, stone relief and stepped grey tile rooflets. Huiyuan/Tanhua placement and exact details remain interpretive; not the modern village-entry gate.' });
  }
  function quay(B, s, stairs) {
    const [w, d] = dimensions(s, stairs ? [3.2, 3.2] : [8.8, 2.4], [1.6, 40, 1.6, 6.4]);
    const H = q(clamp(Number(s.height) || (stairs ? 1.2 : 1.6), .4, 2.4));
    if (stairs) {
      const n = Math.round(H / Q); for (let i = 0; i < n; i++) B(-w / 2, 0, -d / 2 + q(i * d / n), w / 2, q((n - i) * Q), Math.min(d / 2, -d / 2 + q((i + 1) * d / n)), i % 2 ? P.stone : P.plinth);
    } else {
      B(-w / 2, 0, -d / 2, w / 2, H, d / 2, P.plinth);
      for (let row = 0; row < Math.round(H / .4); row++) for (let x = -w / 2; x < w / 2; x += 1.4) {
        const l = q(Math.max(-w / 2, x + (row % 2) * .4)), r = q(Math.min(w / 2, x + 1.2 + (row % 2) * .4));
        B(l, q(row * .4), d / 2, r, Math.min(H, q(row * .4 + .4)), d / 2 + .2, (row + Math.round(x * 5)) % 3 ? P.stone : P.darkStone);
      }
      B(-w / 2, H, -d / 2, w / 2, H + .2, d / 2 + .2, P.stone);
      if (s.rail !== false) {
        for (let x = -w / 2 + .4; x < w / 2; x += 2.4) B(q(x), H + .2, d / 2 - .6, q(x) + .2, H + 1.2, d / 2 - .4, P.woodDark);
        B(-w / 2 + .4, H + .6, d / 2 - .6, w / 2 - .2, H + .8, d / 2 - .4, P.woodDark); B(-w / 2 + .4, H + 1.0, d / 2 - .6, w / 2 - .2, H + 1.2, d / 2 - .4, P.woodDark);
      }
    }
    return result(s, w, d, [stairs ? 'water-access-stairs' : 'stone-quay', 'waterfront-detail', 'interpretive-bank-section'], { floors: 0, source: 'Captioned Hanshan Port photograph: stone revetments, narrow watercourse and dark timber railings. Section dimensions inferred; no claim of measured water level or full harbour boundary.' });
  }
  const constructors = {
    moliSchoolBlock: (B, s) => school(B, s, false), primarySchoolBlock: (B, s) => school(B, s, true),
    moliSchoolGate: schoolGate, primarySchoolGate: primaryGate, busStationHall: busHall, busShelter, parkedBus: bus,
    templeHall: (B, s) => traditionalHall(B, s, true), templeGate: (B, s) => traditionalGate(B, s, true),
    viewingPavilion: pavilion, huihetangHall: (B, s) => traditionalHall(B, s, false), huihetangGate: (B, s) => traditionalGate(B, s, false),
    stoneArchway: archway, quayStairs: (B, s) => quay(B, s, true), stoneQuay: (B, s) => quay(B, s, false)
  };
  function build(builder, specification) {
    const s = specification || {}; if (!Object.prototype.hasOwnProperty.call(constructors, s.type)) return null;
    if (!builder || typeof builder.box !== 'function') throw new TypeError('DSPOIArchitecture requires builder.box(x,y,z,w,h,d,color).');
    const E = emitter(builder), data = constructors[s.type](E.box, s);
    data.bounds = { ...E.bounds }; data.height = q(E.bounds.maxY - E.bounds.minY); data.boxCount = E.count();data.windowOpenings=E.windowOpenings;
    data.actualWidth = q(E.bounds.maxX - E.bounds.minX); data.actualDepth = q(E.bounds.maxZ - E.bounds.minZ);
    return data;
  }
  global.DSPOIArchitecture = Object.freeze({ build, types: Object.freeze(Object.keys(constructors)), palette: P, grid: Q, version: '1.1.0' });
})(typeof window === 'undefined' ? globalThis : window);
