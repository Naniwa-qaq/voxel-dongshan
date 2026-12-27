/* Xishan trial meshes. All spatial queries use the same metre grid. */
window.XSNearviewMesh = (() => {
  'use strict';
  const T = THREE;
  const NO_WATER = -2147483648;
  const directions = [
    [-1, 0, [-1, 0, 0]], [1, 0, [1, 0, 0]],
    [0, -1, [0, 0, -1]], [0, 1, [0, 0, 1]],
  ];
  const natural = XSIslandTerrain.naturalPalette.map(value => new T.Color(value).toArray().map(c => Math.round(c*255)));
  const palette = [[146, 144, 117], [90, 119, 72], [158, 163, 99], [161, 145, 83],
    [176, 150, 119], [153, 150, 136], [119, 153, 121], [170, 151, 129]];
  const linearPalette = palette.map(([r,g,b]) => new T.Color((r<<16)|(g<<8)|b).toArray());
  const materialClasses = XSNearviewMaterialCover.classes;
  const grey = 0xcacbc1;
  const limited = (value, lo, hi) => Math.max(lo, Math.min(hi, value));
  const hash = (x, z, salt = 45) => {
    const seed = (Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ salt) >>> 0;
    return ((Math.imul(seed ^ (seed >>> 13), 1274126177) >>> 0) % 65521) / 65521;
  };

  class Batch {
    constructor() {
      this.positions = [];
      this.normals = [];
      this.colors = [];
      this.indices = [];
      this.palette = new Map();
    }
    quad(a, b, c, d, normal, rgb = 0xffffff) {
      const start = this.positions.length / 3;
      if (!this.palette.has(rgb)) this.palette.set(rgb, new T.Color(rgb).toArray());
      const col=this.palette.get(rgb);
      this.positions.push(a[0],a[1],a[2],b[0],b[1],b[2],c[0],c[1],c[2],d[0],d[1],d[2]);
      for(let i=0;i<4;i++){
        this.normals.push(normal[0],normal[1],normal[2]);
        this.colors.push(col[0],col[1],col[2]);
      }
      this.indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
    }
    geometry(bounds) {
      const geometry = new T.BufferGeometry();
      geometry.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3));
      // Keep metric vertices at full precision. Unit normals and linear RGB fit
      // normalized 8-bit attributes, including axial normals exactly.
      const normals=new Int8Array(this.normals.length), colors=new Uint8Array(this.colors.length);
      for(let i=0;i<normals.length;i++) {
        normals[i]=Math.round(127*this.normals[i]);
        colors[i]=Math.round(255*this.colors[i]);
      }
      geometry.setAttribute('normal', new T.BufferAttribute(normals, 3, true));
      geometry.setAttribute('color', new T.BufferAttribute(colors, 3, true));
      geometry.setIndex(this.indices);
      if (bounds) {
        const [x0, z0, x1, z1] = bounds;
        const uv = [];
        for (let i = 0; i < this.positions.length; i += 3) {
          uv.push((this.positions[i] - x0) / (x1 - x0), (this.positions[i + 2] - z0) / (z1 - z0));
        }
        geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
      }
      geometry.computeBoundingSphere();
      return geometry;
    }
    add(parent, material, bounds) {
      if (!this.indices.length) return null;
      const mesh = new T.Mesh(this.geometry(bounds), material);
      parent.add(mesh);
      return mesh;
    }
    box(x, y, z, width, height, depth, color, bottom=true) {
      const a = x-width/2, b = x+width/2, c = y-height/2, d = y+height/2, e = z-depth/2, f = z+depth/2;
      this.quad([a,d,f],[b,d,f],[b,d,e],[a,d,e],[0,1,0],color);
      if (bottom) this.quad([b,c,f],[b,c,e],[a,c,e],[a,c,f],[0,-1,0],color);
      this.quad([a,c,e],[a,d,e],[b,d,e],[b,c,e],[0,0,-1],color);
      this.quad([b,c,f],[b,d,f],[a,d,f],[a,c,f],[0,0,1],color);
      this.quad([a,c,f],[a,d,f],[a,d,e],[a,c,e],[-1,0,0],color);
      this.quad([b,c,e],[b,d,e],[b,d,f],[b,c,f],[1,0,0],color);
    }
  }

  function decode(pack) {
    const array = (key, Type) => new Type(Uint8Array.from(atob(pack[key]), letter => letter.charCodeAt(0)).buffer);
    const base = array('base', Int16Array), delta = array('delta', Int16Array), water = array('water', Int32Array);
    const cover = array('cover', Uint8Array), slope = array('slope', Uint8Array);
    const displayCover = pack.displayCover ? array('displayCover', Uint8Array) : cover;
    const wetDistance = array('wetDistance', Uint8Array), paved = array('paved', Uint8Array);
    const occupied = array('occupied', Uint8Array);
    const [x0, z0, x1, z1] = pack.bounds;
    const index = (x, z) => x < 0 || z < 0 || x >= pack.cols || z >= pack.rows ? -1 : z * pack.cols + x;
    const at = (x, z) => index(Math.floor((x-x0)/pack.step), Math.floor((z-z0)/pack.step));
    const height = (i, sculpt) => i < 0 ? -.8 : water[i] === NO_WATER ? (base[i]+(sculpt ? delta[i] : 0)) * .2 : water[i] / 1000;
    const point = (column, row) => [x0+column*pack.step, z0+row*pack.step];
    const ground = (x, z, sculpt) => height(at(x, z), sculpt);
    const landAt = i => i >= 0 && water[i] === NO_WATER;
    if ([base, delta, water, cover, displayCover, slope, wetDistance, paved, occupied].some(a => a.length !== pack.cols * pack.rows))
      throw new Error('样区网格尺寸与数据长度不相符。');
    const grid = {pack, x0, z0, x1, z1, at, index, height, point, landAt, ground, base, water, delta, cover, displayCover, slope,
      wetDistance, paved, occupied};
    grid.materialWeights = XSNearviewMaterialCover.reconstruct(grid,XSNearviewManifest.landCoverMetres);
    return grid;
  }

  function texture(grid, surface) {
    const {cols, rows, step} = grid.pack;
    const size = cols * rows;
    let data;
    if (surface === 'legacy') {
      const stride = XSNearviewManifest.baseStepMetres / step;
      const coarse = {cols: Math.ceil(cols/stride), rows: Math.ceil(rows/stride)};
      coarse.values = Uint8Array.from({length: coarse.cols*coarse.rows}, (_, i) => {
        const col = Math.min(cols-1, (i%coarse.cols)*stride + stride/2);
        const row = Math.min(rows-1, Math.floor(i/coarse.cols)*stride + stride/2);
        return grid.cover[row*cols+col];
      });
      data = XSIslandTerrain.palettePixels(coarse, natural, true);
      return colorTexture(data, coarse.cols, coarse.rows, T.LinearSRGBColorSpace);
    }
    data = new Uint8Array(size * 4);
    const weights = grid.materialWeights;
    const color = new T.Color();
    for (let i = 0; i < size; i++) {
      const start = i*materialClasses, offset = 4*i;
      const [x, z] = grid.point(i%cols, Math.floor(i/cols));
      const moist = 1 - limited((grid.wetDistance[i] - 1) / 9, 0, 1);
      const exposed = weights[start+4] * limited((grid.slope[i] - 8) / 20, 0, 1);
      const tint = grid.paved[i] ? [.86,.88,.84] : [1 + .04*exposed - .19*moist, 1 - .04*exposed - .13*moist, 1 - .05*exposed - .02*moist];
      const grain = .93 + .14*hash(x, z, 17) + .05*Math.sin((x + z*.31)*.17);
      color.setRGB(0,0,0);
      for (let band=0; band<materialClasses; band++) {
        const [r,g,b] = linearPalette[band], amount = weights[start+band];
        color.r += r*amount; color.g += g*amount; color.b += b*amount;
      }
      color.convertLinearToSRGB();
      data[offset] = limited(255*color.r*tint[0]*grain,0,255);
      data[offset+1] = limited(255*color.g*tint[1]*grain,0,255);
      data[offset+2] = limited(255*color.b*tint[2]*grain,0,255);
      // Opaque ground uses alpha as the continuously reconstructed cultivation mask.
      data[offset+3] = grid.paved[i] || grid.occupied[i] ? 0 : Math.round(255*weights[start+3]);
    }
    return colorTexture(data, cols, rows, T.SRGBColorSpace, true);
  }

  function colorTexture(data, cols, rows, colorSpace, mipmaps = false) {
    const map = new T.DataTexture(data, cols, rows);
    map.colorSpace = colorSpace;
    map.magFilter = T.LinearFilter;
    map.minFilter = mipmaps ? T.LinearMipmapLinearFilter : T.LinearFilter;
    map.generateMipmaps = mipmaps;
    map.needsUpdate = true;
    return map;
  }

  function terrainTile(tile, grid, sculpt, optimize, materials) {
    const {step, tileMetres, bounds} = grid.pack;
    const n = tileMetres/step, startX = (tile.x-grid.x0)/step, startZ = (tile.z-grid.z0)/step;
    const ground = new Batch(), water = new Batch(), bank = new Batch(), used = new Uint8Array(n*n);
    const sample = (x, z) => grid.index(startX+x, startZ+z);
    const same = (x, z, land, y) => x < n && z < n && !used[z*n+x] &&
      grid.landAt(sample(x,z)) === land && grid.height(sample(x,z),sculpt) === y;
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
      const i = sample(x,z), land = grid.landAt(i), height = grid.height(i,sculpt);
      const ax = tile.x + x*step, az = tile.z + z*step;
      if (!used[z*n+x]) {
        let w = 1, d = 1;
        if (optimize) {
          while (same(x+w,z,land,height)) w++;
          rows: while (z+d < n) {
            for (let offset = 0; offset < w; offset++) if (!same(x+offset,z+d,land,height)) break rows;
            d++;
          }
        }
        for (let row = 0; row < d; row++) used.fill(1, (z+row)*n+x, (z+row)*n+x+w);
        const bx = ax+w*step, bz = az+d*step;
        (land ? ground : water).quad([ax,height,bz],[bx,height,bz],[bx,height,az],[ax,height,az],[0,1,0]);
      }
      const bx = ax+step, bz = az+step;
      for (const [dx,dz,normal] of directions) {
        const neighbor = sample(x+dx,z+dz), low = grid.height(neighbor,sculpt);
        if (low >= height - .001 || (!land && neighbor < 0)) continue;
        const [a,b] = dx === -1 ? [[ax,bz],[ax,az]] : dx === 1 ? [[bx,az],[bx,bz]] :
          dz === -1 ? [[ax,az],[bx,az]] : [[bx,bz],[ax,bz]];
        const retaining = land && neighbor>=0 && grid.wetDistance[i]<=5 && height-low>.79;
        (retaining ? bank : land ? ground : water).quad([a[0],low,a[1]],[a[0],height,a[1]],[b[0],height,b[1]],
          [b[0],low,b[1]],normal,land ? 0xbfc4b0 : 0xb5c3c0);
      }
    }
    const dryMesh = ground.add(tile.group, materials.ground, bounds);
    const wetMesh = water.add(tile.group, materials.water, bounds);
    const bankMesh = bank.add(tile.group,materials.revetment);
    if (bankMesh) {bankMesh.name='revetment';bankMesh.receiveShadow=true;}
    if (dryMesh) { dryMesh.name = 'terrain'; dryMesh.receiveShadow = true; }
    if (wetMesh) {wetMesh.name = 'water'; wetMesh.receiveShadow = true;}
    return (ground.indices.length + water.indices.length + bank.indices.length)/6;
  }

  function inFootprint(x, z, house) {
    const [minX, minZ, maxX, maxZ] = house.range;
    if (x < minX || z < minZ || x > maxX || z > maxZ) return false;
    return insideRings(x,z,house.rings);
  }
  function insideRings(x,z,rings) {
    let inside = false;
    for (const ring of rings) for (let i = 0, j = ring.length-1; i < ring.length; j = i++) {
      const [a,b] = ring[i], [c,d] = ring[j];
      if ((b > z) !== (d > z) && x < (c-a)*(z-b)/(d-b)+a) inside = !inside;
    }
    return inside;
  }

  // Match the 80 cm cell centres used by emitHouse. Attaching a bracket
  // to the original polygon alone can leave a gap at a stepped corner.
  function inBuiltHouse(x,z,house) {
    const c=Math.cos(house.angle),s=Math.sin(house.angle);
    const dx=x-house.x,dz=z-house.z;
    const centre=v=>(Math.floor(v/.8)+.5)*.8;
    return insideRings(centre(dx*c+dz*s),centre(dz*c-dx*s),house.localRings);
  }

  function sourceLines(grid, sculpt) {
    const parent = new T.Group();
    const add = (points, color, extra) => {
      if (points.length < 2) return;
      const geometry = new T.BufferGeometry().setFromPoints(points.map(([x,z]) =>
        new T.Vector3(x,grid.ground(x,z,sculpt)+extra,z)));
      const material = new T.LineBasicMaterial({color, depthTest: false, depthWrite: false});
      const line = new T.Line(geometry,material);
      line.renderOrder = 8;
      parent.add(line);
    };
    for (const house of grid.pack.houses) for (const ring of house.rings) add(ring, 0xffc460, .24);
    for (const road of grid.pack.sourceRoadLines) add(road, 0xff6a4e, .45);
    for (const line of grid.pack.shorelines) add(line, 0x86e5ea, .36);
    return parent;
  }

  function triangleBox(house, base) {
    const vertices = ring => ring.slice(0,-1).map(([x,z]) => new T.Vector2(x-house.x,house.z-z));
    const shape = new T.Shape(vertices(house.rings[0]));
    for (const ring of house.rings.slice(1)) shape.holes.push(new T.Path(vertices(ring)));
    const floor = Math.max(.8, house.footing), top = house.totalHeight ?? house.floors*2.9 + 1.4;
    const geometry = new T.ExtrudeGeometry(shape, {depth:floor+top,bevelEnabled:false});
    geometry.rotateX(-Math.PI/2);
    const xyz = geometry.attributes.position;
    const color = [];
    for (let i = 0; i < xyz.count; i++) color.push(1,1,1);
    geometry.setAttribute('color',new T.Float32BufferAttribute(color,3));
    geometry.translate(house.x,base-floor,house.z);
    return geometry;
  }

  function buildHouses(tile, parent, cache, materials, level) {
    if (level === 'block') {
      for (const house of tile.houses) {
        const mesh = new T.Mesh(triangleBox(house, house.base),materials.block);
        mesh.castShadow = mesh.receiveShadow = true;
        parent.add(mesh);
      }
      return {houses:tile.houses.length, doors:0, windows:0};
    }
    // The house shell and its local coordinates depend only on the sample and LOD.
    const key = `${tile.x},${tile.z}/${level}`;
    if (!cache.has(key)) {
      const job=houseGeometry(tile.houses,level);
      let next;
      do { next=job.next(); } while (!next.done);
      cache.set(key,next.value);
    }
    const {geometry,counts} = cache.get(key);
    const mesh = new T.Mesh(geometry,materials.houses);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return counts;
  }

  function* houseGeometry(houses,level) {
    const batch = new Batch(), coords = [], counts = {houses:houses.length, doors:0, windows:0};
    for (const shape of houses) {
      const eave = XSMingyuewanFacades.section(shape).eave;
      const rise = shape.role === 'utility' ? .6 : Math.max(.8, Math.min(shape.role === 'worship' ? 2.9 : 2.4, shape.depth*.23));
      const scale = shape.totalHeight ? Math.max(.15,(shape.totalHeight-2.2)/(eave+rise-2.2)) : 1;
      const y = p=>scale===1 || p[1]<=shape.base+2.2 ? p :
        [p[0],shape.base+2.2+(p[1]-shape.base-2.2)*scale,p[2]];
      const details = XSNearviewHouses.emit(shape, (a,b,c,d,normal,color,uv) => {
        batch.quad(y(a),y(b),y(c),y(d),normal,color);
        coords.push(...uv);
      },level);
      counts.doors += details.doors;
      counts.windows += details.windows;
      yield;
    }
    const geometry = batch.geometry();
    XSNearviewHouses.attach({geometry},coords);
    return {geometry,counts};
  }

  function build(grid, opt) {
    const pack = grid.pack, sculpt = opt.terrain === 'sculpt', white = opt.surface === 'white';
    const map = white ? null : texture(grid,opt.surface);
    const dusk = {value:0}, life = {value:0}, density = {value:0};
    const detail = new T.MeshLambertMaterial({vertexColors:true});
    const shared = {grid,opt,Batch,grey,hash,material:detail,reserved:XSNearviewLife.reservations(grid)};
    const lake = XSNearviewLake.create({...shared,dusk,life});
    const materials = {
      ground: new T.MeshLambertMaterial({vertexColors:true, map, color:white ? grey : 0xffffff}),
      water: lake.water, detail, foliage: new T.MeshLambertMaterial({vertexColors:true}),
      revetment: XSNearviewLake.revetment(white,grey),
      houses: white ? new T.MeshLambertMaterial({color:grey}) : XSNearviewHouses.material(dusk,life),
      block: new T.MeshLambertMaterial({vertexColors:true,color:white ? grey : 0xc5c2ac}),
    };
    const center = [(grid.x0+grid.x1)/2,(grid.z0+grid.z1)/2];
    const root = new T.Group(); root.position.set(-center[0],0,-center[1]);
    if (!white) root.add(XSNearviewLake.sky(dusk));
    const {tileMetres} = pack, tiles = new Map();
    const houseCache = grid.houseCache ??= new Map();
    for (let z = grid.z0; z < grid.z1; z+=tileMetres) for (let x = grid.x0; x < grid.x1; x+=tileMetres) {
      const group = new T.Group(), detail = new T.Group();
      group.add(detail); root.add(group);
      tiles.set(`${x},${z}`,{x,z,group,detail,houses:[],level:null,counts:null,versions:new Map()});
    }
    const buckets = new Map(), bucket = (x,z)=>Math.floor(x/8)*65536+Math.floor(z/8);
    for (const house of pack.houses) {
      house.range = house.rings[0].reduce(([a,b,c,d],[x,z]) => [Math.min(a,x),Math.min(b,z),Math.max(c,x),Math.max(d,z)],
        [Infinity,Infinity,-Infinity,-Infinity]);
      tiles.get(house.tile.join(',')).houses.push(house);
      const [x0,z0,x1,z1] = house.range;
      // Allow for the outer half-cell of a rotated wall at a bucket edge.
      for(let x=Math.floor((x0-.8)/8)*8;x<=x1+.8;x+=8) for(let z=Math.floor((z0-.8)/8)*8;z<=z1+.8;z+=8) {
        const k=bucket(x,z);
        if (!buckets.has(k)) buckets.set(k,[]);
        buckets.get(k).push(house);
      }
    }
    const blocked = (x,z) => !!buckets.get(bucket(x,z))?.some(house => inFootprint(x,z,house));
    const builtAt = (x,z,h) => h ? inBuiltHouse(x,z,h) :
      !!buckets.get(bucket(x,z))?.some(house=>inBuiltHouse(x,z,house));
    const sampleAt = (x,z) => ({land:grid.landAt(grid.at(x,z)), h:grid.ground(x,z,sculpt),size:pack.step});
    const streets = XSNearviewStreets.create({...shared,blocked,sampleAt,life});
    const plants = XSNearviewVegetation.create({...shared,material:materials.foliage,blocked,lamps:streets.lamps});
    let surfaceQuads = 0, roadCells = 0;
    for (const tile of tiles.values()) {
      surfaceQuads += terrainTile(tile,grid,sculpt,opt.mesh === 'merged',materials);
      roadCells += streets.buildTile(tile);
      plants.buildTile(tile);
      lake.buildTile(tile);
    }
    const obstacles=[],marks=[];
    const gardens = XSNearviewVerges.edges({...shared,blocked,builtAt,lamps:streets.lamps,trees:plants.trees,lowPlants:plants.lowPlants,obstacles,marks},root);
    const props = !white && opt.building==='type' ? XSNearviewLife.create(
      {...shared,blocked,lamps:streets.lamps,trees:plants.trees,lowPlants:plants.lowPlants,
        stoneAt:streets.stoneAt,builtAt,obstacles,dusk},root) : null;
    const wear=props?.wear;
    const meadow=XSNearviewMeadow.create({...shared,marks,material:materials.foliage,trees:plants.trees,
      lamps:streets.lamps,blocked,wear,life},tiles);
    const contact = opt.surface==='material' ? XSNearviewVerges.groundFinish(materials.ground,grid,plants.trees,meadow,wear,life,marks) : null;
    const light = XSNearviewVerges.lighting(white ? [] : streets.lamps,root,dusk,detail);
    const overlay = sourceLines(grid,sculpt); root.add(overlay);

    // Build the other LOD of neighbouring tiles a house at a time while input is idle.
    // Visible tiles always take precedence. Never keep an unfinished task across rebuilds.
    let idleHandle=0, pending=null, lastFocus=null;
    function prefetch(deadline) {
      idleHandle=0;
      const started=performance.now();
      while (deadline.timeRemaining()>2 && performance.now()-started<5) {
        if (!pending) {
          const [x,z]=lastFocus;
          let closest=tileMetres*2.55;
          for (const tile of tiles.values()) {
            if (!tile.houses.length) continue;
            const d=Math.hypot(tile.x+tileMetres*.5-x,tile.z+tileMetres*.5-z)-(tile.waiting?256:0);
            const level=tile.level==='mid' ? 'near' : 'mid';
            const key=`${tile.x},${tile.z}/${level}`;
            if (d<closest && !houseCache.has(key)) {
              closest=d;
              pending={key,job:houseGeometry(tile.houses,level)};
            }
          }
          if (!pending) return;
        }
        if (houseCache.has(pending.key)) {pending=null;continue;}
        const next=pending.job.next();
        if (next.done) {
          houseCache.set(pending.key,next.value);
          pending=null;
        }
      }
      idleHandle=requestIdleCallback(prefetch);
    }

    function updateDetails(x,z,distance,eyeX=x,eyeZ=z,eyeY=0,moving=false) {
      plants.updateDetails?.(x,z,distance);
      streets.updateDetails(x,z,distance);
      meadow.update(eyeX,eyeZ,eyeY);
      props?.update(eyeX,eyeZ,eyeY,life.value,density.value);
      let nearTiles = 0, waiting=0;
      const counts = {houses:0,doors:0,windows:0};
      for (const tile of tiles.values()) {
        if (!tile.houses.length) continue;
        const reach = Math.hypot(tile.x+tileMetres*.5-x,tile.z+tileMetres*.5-z);
        let level = opt.building === 'block' ? 'block' : distance < 125 && reach < 102 ? 'near' : 'mid';
        // Only continuous input can defer a swap. Keep the complete existing house,
        // prioritise its replacement in the idle queue and always settle on release.
        tile.waiting=moving && distance<125 && tile.level && level!==tile.level &&
          !houseCache.has(tile.x+','+tile.z+'/'+level) && typeof requestIdleCallback==='function';
        if(tile.waiting){level=tile.level;waiting++}
        // First zoom-out should not build several busy streets in one frame.
        // Cache the cheaper shell for initially close tiles too. All others
        // already start at mid detail. Only the active version is attached.
        if(tile.level===null && level==='near'){
          const key=tile.x+','+tile.z+'/mid';
          if(!houseCache.has(key)){
            const job=houseGeometry(tile.houses,'mid');
            let result;
            do {result=job.next()} while(!result.done);
            houseCache.set(key,result.value);
          }
        }
        if (level !== tile.level) {
          // A sample has only two house levels. Keep visited variants until its model is disposed.
          // Hidden children are included in stats, so the extra residency is measured.
          tile.level = level;
          if (!tile.versions.has(level)) {
            const detail = new T.Group();
            tile.detail.add(detail);
            const counts = buildHouses(tile,detail,houseCache,materials,level);
            tile.versions.set(level,{detail,counts});
          }
          for (const [name,version] of tile.versions) version.detail.visible = name===level;
          tile.counts = tile.versions.get(level).counts;
        }
        nearTiles += Number(level === 'near');
        for (const key of Object.keys(counts)) counts[key] += tile.counts[key];
      }
      const activeLights = light.update(x,z);
      if (counts.houses && opt.building!=='block' && typeof requestIdleCallback==='function' &&
          (waiting || !lastFocus || Math.hypot(x-lastFocus[0],z-lastFocus[1])>16)) {
        lastFocus=[x,z];
        if (!idleHandle) idleHandle=requestIdleCallback(prefetch);
      }
      return {...counts,nearTiles,waiting,tiles:tiles.size,surfaceQuads,roadCells,activeLights};
    }

    function stats() {
      const buffers = new Set(), geometries = new Set();
      function include(geometry) {
        if (!geometry || geometries.has(geometry)) return;
        geometries.add(geometry);
        const attributes = Object.values(geometry.attributes);
        if (geometry.index) attributes.push(geometry.index);
        for (const attribute of attributes) buffers.add(attribute.array.buffer);
      }
      for (const {geometry} of houseCache.values()) include(geometry);
      for (const geometry of Object.values(plants.prototypes)) include(geometry);
      root.traverse(object => {
        include(object.geometry);
        if (object.instanceMatrix) buffers.add(object.instanceMatrix.array.buffer);
        if (object.instanceColor) buffers.add(object.instanceColor.array.buffer);
      });
      const terrainMapHasColor = map ? map.image.data.some((value,i) => i%4 !== 3 && value > 0) : null;
      const lakeStats = lake.stats();
      const textureBytes = (map?.image.data.byteLength ?? 0) +
        (contact?.image.data.byteLength ?? 0) + (wear?.image.data.byteLength ?? 0) + lakeStats.waterMapBytes + meadow.textureBytes;
      return {meshBytes:[...buffers].reduce((n,buffer) => n+buffer.byteLength,0)+textureBytes,
        terrainMapHasColor,vegetation:plants.counts,streets:streets.counts,lamps:streets.lamps.length,
        gardens,life:props?.stats,meadow:meadow.stats,lake:{...lake.counts,...lakeStats},
        geometries:geometries.size};
    }

    function dispose() {
      if (idleHandle) cancelIdleCallback(idleHandle);
      pending=null;
      const geometrySet = new Set(Object.values(plants.prototypes));
      const materialSet = new Set(Object.values(materials));
      root.traverse(object => {
        if (object.geometry) geometrySet.add(object.geometry);
        if (object.material) materialSet.add(object.material);
        if (object.isInstancedMesh) object.dispose();
      });
      for (const geometry of geometrySet) geometry.dispose();
      for (const material of materialSet) material.dispose();
      lake.dispose(); light.dispose(); streets.dispose(); meadow.dispose();
      map?.dispose(); contact?.dispose(); wear?.dispose(); root.removeFromParent();
    }
    const surfaces = [];
    root.traverse(object => { if (['terrain','water','revetment'].includes(object.name)) surfaces.push(object); });
    lake.wet.push(...surfaces.filter(surface=>surface.name==='water'));
    const reflect = (renderer,scene,camera,view)=>lake.reflect(renderer,scene,camera,view,center,overlay);
    return {root, center, overlay, surfaces, updateDetails, stats, dispose, dusk, life, density, reflect,
      paintHabitat:meadow.paint, waterClock:lake.clock, waterMeshes:lake.wet};
  }
  // Build the exact same standalone meshes for geometric QA without a loaded sample.
  const plantGeometry = (kind,near)=>XSNearviewVegetation.prototype(kind,Batch,false,grey,hash,near);
  return {decode, build, plantGeometry};
})();
