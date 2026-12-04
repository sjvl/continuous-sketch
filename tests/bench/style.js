const E = require(process.argv[2] + '/engine.js');
const S = process.argv[2], img = process.argv[3], tone = JSON.parse(process.argv[4]), rowsP = JSON.parse(process.argv[5]), colsP = JSON.parse(process.argv[6]), name = process.argv[7];
const src = E.readBMP(`${S}/src/${img}.bmp`), tiles=[];
for (const r of rowsP) for (const c of colsP){
  const p = { ...E.BASE, ...tone, ...r, ...c }, t0=Date.now(), res = E.sketch(p, src);
  tiles.push(E.rasterize(res, p, 2.4)); console.log(JSON.stringify({...r,...c}), 'm', Math.round(res.drawn), (Date.now()-t0)+'ms');
}
E.writePNG(`${S}/out/${name}.png`, E.grid(tiles, colsP.length));
