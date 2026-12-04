const E = require(process.argv[2] + '/engine.js');
const S = process.argv[2], spec = JSON.parse(process.argv[3]);   // {name, cols, jobs:[{img, p:{...}}]}
const tiles = [];
for (const j of spec.jobs){
  const src = E.readBMP(`${S}/src/${j.img}.bmp`), p = { ...E.BASE, ...j.p };
  const t0 = Date.now(), r = E.sketch(p, src);
  tiles.push(j.proc ? E.processed(src, p, spec.pxmm||3) : E.rasterize(r, p, spec.pxmm||3));
  console.log(j.img, JSON.stringify(j.p), 'segs', r.segs.length, 'm', Math.round(r.drawn), (Date.now()-t0)+'ms', JSON.stringify(E.stats(src,p)));
}
E.writePNG(`${S}/out/${spec.name}.png`, E.grid(tiles, spec.cols));
