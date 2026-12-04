// affiche la carte d'importance et la demande (balance donnée) pour quelques images
const E = require('./engine.js'), V2 = require('../../sketch-v2.js'), { hybridTone } = require('./hybrid.js');
const S = process.argv[2], imgs = process.argv[3].split(','), bal = +process.argv[4];
const tiles=[];
for (const img of imgs){
  const raw = E.readBMP(`${S}/src/${img}.bmp`), orient = raw.width>raw.height?'a5l':'a5p';
  const p0 = { brightness:0, contrast:8, gamma:1, invert:false, orient, fit:'cover', margin:10, weight:.15, length:0.5, balance:bal, fidelity:100, gesture:6, loose:55, seed:1, debug:1 };
  const p = { ...p0, ...hybridTone(raw, p0, .12, 1) }, d = V2.sketch(p, raw).debug;
  for (const a of [d.imp, d.need]){ const g=new Uint8Array(d.cols*d.rows); for (let i=0;i<g.length;i++) g[i]=255-Math.round(255*Math.min(1,a[i])); tiles.push({W:d.cols,H:d.rows,g}); }
}
E.writePNG(`${S}/out/impmap.png`, E.grid(tiles, tiles.length));
