(function(global) {
  'use strict';
  const classes = 8;
  const bandOf = label => label >= 0 && label < classes ? label : 0;

  // Nonnegative cubic B-spline weights keep each band continuous at source pixel boundaries.
  function axis(count, min, step, sourceMin, sourceStep, sourceCount) {
    return Array.from({length:count},(_, index) => {
      const pos = (min + (index+.5)*step - sourceMin)/sourceStep - .5;
      const center = Math.floor(pos), t = pos-center, u = 1-t;
      const indices = [-1,0,1,2].map(offset => Math.max(0,Math.min(sourceCount-1,center+offset)));
      const weights = [u**3, 4-6*t*t+3*t**3, 4-6*u*u+3*u**3, t**3].map(w => w/6);
      return {indices, weights};
    });
  }

  function resample(source, target) {
    const columns = axis(target.cols,target.minX,target.step,source.minX,source.step,source.cols);
    const rows = axis(target.rows,target.minZ,target.step,source.minZ,source.step,source.rows);
    const span = target.cols*classes;
    const horizontal = new Float32Array(source.rows*span);
    for (let z=0; z<source.rows; z++) for (let x=0; x<target.cols; x++) {
      const {indices,weights} = columns[x];
      for (let tap=0; tap<indices.length; tap++) {
        const from = (z*source.cols+indices[tap])*classes, to = z*span+x*classes;
        for (let band=0; band<classes; band++) horizontal[to+band] += weights[tap]*source.weights[from+band];
      }
    }
    const cover = new Float32Array(target.rows*span);
    for (let z=0; z<target.rows; z++) {
      const {indices,weights} = rows[z];
      for (let tap=0; tap<indices.length; tap++) {
        const from = indices[tap]*span, to = z*span;
        for (let i=0; i<span; i++) cover[to+i] += weights[tap]*horizontal[from+i];
      }
    }
    for (let i=0; i<target.cols*target.rows; i++) {
      const offset = i*classes;
      let sum = 0;
      for (let band=0; band<classes; band++) sum += cover[offset+band];
      if (sum > 0) {
        for (let band=0; band<classes; band++) cover[offset+band] /= sum;
      } else {
        cover[offset+bandOf(target.fallback[i])] = 1;
      }
    }
    return cover;
  }

  function evidenceFromDisplay(grid, step) {
    const {pack, x0, z0, x1, z1, displayCover, paved, occupied} = grid;
    const minX = Math.floor(x0/step)*step, minZ = Math.floor(z0/step)*step;
    const cols = Math.ceil((x1-minX)/step), rows = Math.ceil((z1-minZ)/step);
    const area = new Uint32Array(cols*rows), weights = new Float32Array(cols*rows*classes);
    for (let z=0; z<pack.rows; z++) for (let x=0; x<pack.cols; x++) {
      const i = z*pack.cols+x;
      const col = Math.floor((x0+(x+.5)*pack.step-minX)/step);
      const row = Math.floor((z0+(z+.5)*pack.step-minZ)/step);
      const cell = row*cols+col;
      area[cell]++;
      if (grid.landAt(i) && !occupied[i] && !paved[i]) weights[cell*classes+bandOf(displayCover[i])]++;
    }
    for (let i=0; i<weights.length; i++) weights[i] /= Math.max(1,area[Math.floor(i/classes)]);
    return {minX,minZ,cols,rows,step,weights};
  }

  function reconstruct(grid, sourceStep) {
    const {pack, x0, z0, displayCover} = grid;
    const native = pack.materialCover;
    const source = native ? {...native,weights:Uint8Array.from(atob(native.weights),c => c.charCodeAt(0))} :
      evidenceFromDisplay(grid,sourceStep);
    if (source.weights.length !== source.cols*source.rows*classes) throw new Error('样区材质权重尺寸与数据长度不相符。');
    return resample(source,{cols:pack.cols,rows:pack.rows,step:pack.step,minX:x0,minZ:z0,fallback:displayCover});
  }

  global.XSNearviewMaterialCover = Object.freeze({classes,reconstruct,resample});
})(typeof window === 'undefined' ? globalThis : window);
